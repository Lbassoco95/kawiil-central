-- Guardar un prospecto de etapa ganada como cliente de la cartera.
-- Desde esa ficha se crean proyectos y tareas, sin esperar la firma del contrato.
-- Si el contrato ya creó el cliente, se reutiliza. Al confirmar la firma, también
-- se reutiliza el cliente guardado aquí para no duplicar.

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS converted_client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.leads.converted_client_id IS
  'Cliente de la cartera creado o vinculado al cerrar el prospecto. Desde ahí se abren proyectos y tareas.';

CREATE INDEX IF NOT EXISTS idx_leads_converted_client
  ON public.leads (converted_client_id)
  WHERE converted_client_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.convert_lead_to_client(p_lead_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid;
  v_lead public.leads%ROWTYPE;
  v_stage_slug text;
  v_stage_name text;
  v_stage_terminal boolean;
  v_client_id uuid;
  v_name text;
  v_services public.service_area[];
  v_type public.client_type;
  v_phone text;
  v_reused boolean := false;
BEGIN
  v_org := public.user_pipeline_org_id();
  IF v_org IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'no_organization');
  END IF;

  SELECT * INTO v_lead
  FROM public.leads
  WHERE id = p_lead_id AND organization_id = v_org;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'lead_not_found');
  END IF;

  SELECT s.slug, s.name, s.is_terminal
    INTO v_stage_slug, v_stage_name, v_stage_terminal
  FROM public.pipeline_stages s
  WHERE s.id = v_lead.stage_id;

  IF NOT public.pipeline_stage_is_won(v_stage_slug, v_stage_name, v_stage_terminal) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'lead_not_converted',
      'stage', v_stage_slug,
      'stage_name', v_stage_name
    );
  END IF;

  IF v_lead.converted_client_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.clients c
    WHERE c.id = v_lead.converted_client_id AND c.organization_id = v_org
  ) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'client_id', v_lead.converted_client_id,
      'client_name', (SELECT name FROM public.clients WHERE id = v_lead.converted_client_id),
      'already', true
    );
  END IF;

  SELECT e.client_id INTO v_client_id
  FROM public.contract_engagements e
  WHERE e.lead_id = v_lead.id
    AND e.organization_id = v_org
    AND e.client_id IS NOT NULL
  ORDER BY e.signed_confirmed_at DESC NULLS LAST, e.updated_at DESC
  LIMIT 1;

  IF v_client_id IS NOT NULL THEN
    v_reused := true;
  ELSE
    v_name := COALESCE(
      NULLIF(trim(v_lead.billing_legal_name), ''),
      NULLIF(trim(v_lead.company_name), ''),
      NULLIF(trim(v_lead.full_name), ''),
      'Cliente'
    );
    v_services := COALESCE(v_lead.service_types, '{}'::public.service_area[]);
    v_type := CASE
      WHEN v_lead.person_type = 'fisica' THEN 'persona_fisica'::public.client_type
      ELSE 'persona_moral'::public.client_type
    END;
    v_phone := COALESCE(NULLIF(trim(v_lead.phone), ''), NULLIF(trim(v_lead.whatsapp), ''));

    INSERT INTO public.clients (
      organization_id, name, email, phone, rfc, contact_name, contact_position,
      services, status, client_type, created_by, responsible_user_id, notes, primary_area
    ) VALUES (
      v_org,
      v_name,
      NULLIF(trim(v_lead.email), ''),
      v_phone,
      NULLIF(trim(v_lead.billing_rfc), ''),
      NULLIF(trim(v_lead.full_name), ''),
      NULLIF(trim(v_lead.contact_role), ''),
      v_services,
      'activo',
      v_type,
      auth.uid(),
      COALESCE(v_lead.owner_id, auth.uid()),
      NULLIF(trim(concat_ws(E'\n\n',
        NULLIF(trim(v_lead.notes), ''),
        CASE
          WHEN NULLIF(trim(v_lead.billing_service_description), '') IS NOT NULL
            THEN 'Servicio: ' || trim(v_lead.billing_service_description)
        END,
        'Guardado desde el pipeline.'
      )), ''),
      CASE WHEN cardinality(v_services) > 0 THEN v_services[1] ELSE NULL END
    )
    RETURNING id INTO v_client_id;

    UPDATE public.contract_engagements
    SET client_id = v_client_id, updated_at = now()
    WHERE lead_id = v_lead.id
      AND organization_id = v_org
      AND client_id IS NULL
      AND status NOT IN ('void', 'expired');
  END IF;

  UPDATE public.leads
  SET converted_client_id = v_client_id, updated_at = now()
  WHERE id = v_lead.id;

  INSERT INTO public.lead_activities (lead_id, user_id, type, metadata)
  VALUES (
    v_lead.id,
    auth.uid(),
    'converted_to_client',
    jsonb_build_object(
      'client_id', v_client_id,
      'reused', v_reused,
      'client_name', (SELECT name FROM public.clients WHERE id = v_client_id)
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'client_id', v_client_id,
    'client_name', (SELECT name FROM public.clients WHERE id = v_client_id),
    'already', false,
    'reused', v_reused
  );
END;
$$;

COMMENT ON FUNCTION public.convert_lead_to_client(uuid) IS
  'Crea o vincula el cliente de cartera de un prospecto en etapa ganada, para abrir proyectos y tareas.';

GRANT EXECUTE ON FUNCTION public.convert_lead_to_client(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.convert_lead_to_client(uuid) TO service_role;

-- Confirmar firmado reutiliza el cliente ya guardado desde el pipeline.
CREATE OR REPLACE FUNCTION public.confirm_contract_signed(
  p_engagement_id uuid,
  p_signed_file_document_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid;
  v_eng public.contract_engagements%ROWTYPE;
  v_lead record;
  v_client_id uuid;
  v_svc public.service_area;
  v_name text;
  v_area text;
  v_proj_id uuid;
  v_created_projects jsonb := '[]'::jsonb;
  v_services public.service_area[];
BEGIN
  v_org := public.user_pipeline_org_id();
  IF v_org IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'no_organization');
  END IF;

  SELECT * INTO v_eng FROM public.contract_engagements
  WHERE id = p_engagement_id AND organization_id = v_org;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF v_eng.status = 'signed_confirmed' AND v_eng.client_id IS NOT NULL THEN
    IF v_eng.lead_id IS NOT NULL THEN
      UPDATE public.leads
      SET converted_client_id = v_eng.client_id, updated_at = now()
      WHERE id = v_eng.lead_id
        AND organization_id = v_org
        AND converted_client_id IS NULL;
    END IF;
    RETURN jsonb_build_object('ok', true, 'client_id', v_eng.client_id, 'already', true);
  END IF;

  v_client_id := v_eng.client_id;
  v_services := COALESCE(v_eng.service_types, '{}'::public.service_area[]);

  IF cardinality(v_services) = 0 THEN
    IF v_eng.package_kind = 'backoffice_pm' THEN
      v_services := ARRAY['legal','contabilidad']::public.service_area[];
    ELSE
      v_services := ARRAY['softlanding']::public.service_area[];
    END IF;
  END IF;

  IF v_client_id IS NULL AND v_eng.lead_id IS NOT NULL THEN
    SELECT l.converted_client_id INTO v_client_id
    FROM public.leads l
    WHERE l.id = v_eng.lead_id
      AND l.organization_id = v_org
      AND l.converted_client_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.clients c
        WHERE c.id = l.converted_client_id AND c.organization_id = v_org
      );
  END IF;

  IF v_client_id IS NULL AND v_eng.lead_id IS NOT NULL THEN
    SELECT * INTO v_lead FROM public.leads WHERE id = v_eng.lead_id AND organization_id = v_org;
    v_name := COALESCE(
      NULLIF(trim(v_eng.answers->>'client.legal_name'), ''),
      v_lead.billing_legal_name,
      v_lead.company_name,
      v_lead.full_name,
      'Cliente'
    );

    INSERT INTO public.clients (
      organization_id, name, email, phone, rfc, contact_name,
      services, status, client_type, created_by, responsible_user_id, notes
    ) VALUES (
      v_org,
      v_name,
      COALESCE(NULLIF(trim(v_eng.answers->>'client.email'), ''), v_lead.email),
      COALESCE(NULLIF(trim(v_eng.answers->>'client.phone'), ''), v_lead.phone),
      COALESCE(NULLIF(trim(v_eng.answers->>'client.rfc'), ''), v_lead.billing_rfc),
      COALESCE(NULLIF(trim(v_eng.answers->>'client.contact_name'), ''), v_lead.full_name),
      v_services,
      'activo',
      'persona_moral'::public.client_type,
      auth.uid(),
      COALESCE(v_lead.owner_id, auth.uid()),
      'Creado al confirmar contrato firmado (engagement ' || v_eng.id::text || ')'
    )
    RETURNING id INTO v_client_id;
  END IF;

  IF v_client_id IS NOT NULL AND cardinality(v_services) > 0 THEN
    UPDATE public.clients
    SET services = v_services, updated_at = now()
    WHERE id = v_client_id
      AND organization_id = v_org
      AND cardinality(COALESCE(services, '{}'::public.service_area[])) = 0;
  END IF;

  IF v_client_id IS NOT NULL THEN
    FOREACH v_svc IN ARRAY v_services LOOP
      v_area := v_svc::text;
      IF EXISTS (
        SELECT 1 FROM public.projects p
        WHERE p.client_id = v_client_id
          AND p.area = v_svc
          AND p.status IS DISTINCT FROM 'cancelado'::public.project_status
      ) THEN
        CONTINUE;
      END IF;

      IF v_area = 'contabilidad' AND 'softlanding' = ANY (v_services) THEN
        CONTINUE;
      END IF;

      INSERT INTO public.projects (
        name, client_id, area, organization_id, created_by, responsible_user_id, tax_obligations
      ) VALUES (
        initcap(replace(v_area, '_', ' ')) || ' - ' || (SELECT name FROM public.clients WHERE id = v_client_id),
        v_client_id,
        v_svc,
        v_org,
        auth.uid(),
        auth.uid(),
        '[]'::jsonb
      )
      RETURNING id INTO v_proj_id;

      v_created_projects := v_created_projects || jsonb_build_array(jsonb_build_object('id', v_proj_id, 'area', v_area));

      IF v_eng.package_kind = 'softlanding' AND v_area = 'softlanding' THEN
        UPDATE public.contract_package_items SET
          project_id = v_proj_id,
          updated_at = now()
        WHERE engagement_id = v_eng.id AND status = 'pending';
      END IF;
    END LOOP;
  END IF;

  IF v_client_id IS NOT NULL AND v_eng.lead_id IS NOT NULL THEN
    UPDATE public.leads
    SET converted_client_id = v_client_id, updated_at = now()
    WHERE id = v_eng.lead_id
      AND organization_id = v_org
      AND converted_client_id IS NULL;
  END IF;

  UPDATE public.contract_package_items SET
    status = 'signed_external',
    updated_at = now()
  WHERE engagement_id = v_eng.id
    AND status = 'issued'
    AND item_key IN ('marco', 'caratula_a1');

  UPDATE public.contract_versions SET status = 'signed_upload'
  WHERE id = v_eng.current_version_id;

  UPDATE public.contract_engagements SET
    status = 'signed_confirmed',
    signed_confirmed_at = now(),
    signed_confirmed_by = auth.uid(),
    signed_file_document_id = COALESCE(p_signed_file_document_id, signed_file_document_id),
    client_id = COALESCE(client_id, v_client_id),
    updated_at = now()
  WHERE id = v_eng.id;

  RETURN jsonb_build_object(
    'ok', true,
    'client_id', v_client_id,
    'projects', v_created_projects,
    'engagement_id', p_engagement_id
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
