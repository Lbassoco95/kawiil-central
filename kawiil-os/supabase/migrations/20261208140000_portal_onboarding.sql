-- D/E: solicitudes de alta por enlace y ficha de onboarding (de «Recibida» a «Activa»).
ALTER TABLE public.portal_accounts ADD COLUMN IF NOT EXISTS is_demo_operator boolean NOT NULL DEFAULT false;
ALTER TABLE public.portal_companies ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

CREATE TABLE public.portal_signup_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  link_origin     text,
  is_demo         boolean NOT NULL DEFAULT false,
  person_type     text NOT NULL CHECK (person_type IN ('fisica','moral')),
  rfc             text NOT NULL,
  legal_name      text NOT NULL,
  regimes         text[] NOT NULL,
  fiscal_zip      text NOT NULL CHECK (fiscal_zip ~ '^[0-9]{5}$'),
  contact_name    text NOT NULL,
  contact_role    text,
  contact_email   text NOT NULL,
  contact_phone   text,
  legal_rep_name  text,
  legal_rep_email text,
  module_keys     text[] NOT NULL DEFAULT '{}',
  constancia_path text,
  constancia_rfc  text,
  authority_doc_path text,                 -- Sin confirmar: lo define Cumplimiento; opcional y marcado
  needs_manual_review boolean NOT NULL DEFAULT false,
  possible_duplicate  boolean NOT NULL DEFAULT false,
  privacy_version text NOT NULL,
  terms_version   text NOT NULL,
  accepted_at     timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'recibida' CHECK (status IN ('recibida','en_validacion','aprobada','rechazada')),
  reject_reason   text,
  checked_69b     boolean NOT NULL DEFAULT false,
  checked_69b_by  uuid,
  checked_69b_at  timestamptz,
  delete_after    timestamptz              -- rechazadas: plazo que define Cumplimiento (propuesta 30 días)
);
CREATE INDEX portal_signup_rfc_idx ON public.portal_signup_requests (rfc);

-- Una sola empresa por RFC.
CREATE UNIQUE INDEX portal_companies_rfc_uniq ON public.portal_companies (upper(rfc)) WHERE rfc IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE public.portal_onboarding (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id   uuid NOT NULL REFERENCES public.portal_signup_requests(id),
  client_id    uuid REFERENCES public.portal_companies(id),
  is_demo      boolean NOT NULL DEFAULT false,
  status       text NOT NULL DEFAULT 'recibida' CHECK (status IN
    ('recibida','en_validacion','aprobada_contratada','credenciales_sat','carga_inicial','lista_para_invitar','invitada','activa','rechazada')),
  sat_credentials text NOT NULL DEFAULT 'pendiente' CHECK (sat_credentials IN ('no_aplica','pendiente','recibidas','omitidas_autorizadas')),
  skip_reason  text,
  module_progress jsonb NOT NULL DEFAULT '{}'::jsonb,   -- módulo -> pendiente | descargando | publicado | sin_datos_explicado | error
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.portal_onboarding_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at timestamptz NOT NULL DEFAULT now(),
  onboarding_id uuid NOT NULL,
  from_status text, to_status text NOT NULL,
  actor_id uuid, actor_kind text NOT NULL CHECK (actor_kind IN ('sistema','equipo_kawiil','contribuyente')),
  note text
);
CREATE FUNCTION public.portal_onboarding_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'portal_onboarding_log es de solo agregar'; END $$;
CREATE TRIGGER portal_onboarding_log_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON public.portal_onboarding_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.portal_onboarding_log_append_only();

ALTER TABLE public.portal_signup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_onboarding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_onboarding_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal_signup_requests, public.portal_onboarding, public.portal_onboarding_log FROM PUBLIC, anon, authenticated;

-- ¿Es operador de Kawiil activo del tipo correcto? Los de demostración solo tocan lo de demostración, y viceversa.
CREATE FUNCTION public.portal_operator_for(_demo boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.portal_accounts a
                 WHERE a.user_id = auth.uid() AND a.is_kawiil_operator AND a.status = 'activa' AND a.is_demo_operator = _demo)
$$;
REVOKE ALL ON FUNCTION public.portal_operator_for(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_operator_for(boolean) TO authenticated;

-- Bandeja del equipo: solo lo de su tipo.
CREATE FUNCTION public.portal_staff_list_requests() RETURNS SETOF public.portal_signup_requests
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.* FROM public.portal_signup_requests r
  WHERE public.portal_operator_for(r.is_demo) ORDER BY r.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.portal_staff_list_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_staff_list_requests() TO authenticated;

-- Recibir una solicitud (solo la llave de servicio, después de validar en la Edge). La respuesta es igual exista o no el RFC.
CREATE FUNCTION public.portal_signup_submit(_p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_dup boolean; v_req uuid; v_onb uuid; v_rfc text := upper(_p->>'rfc');
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.portal_companies WHERE upper(rfc) = v_rfc AND deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.portal_signup_requests WHERE rfc = v_rfc AND status IN ('recibida','en_validacion','aprobada'))
    INTO v_dup;
  INSERT INTO public.portal_signup_requests(link_origin, is_demo, person_type, rfc, legal_name, regimes, fiscal_zip,
      contact_name, contact_role, contact_email, contact_phone, legal_rep_name, legal_rep_email, module_keys,
      constancia_path, constancia_rfc, authority_doc_path, needs_manual_review, possible_duplicate,
      privacy_version, terms_version, accepted_at)
  VALUES (_p->>'link_origin', COALESCE((_p->>'is_demo')::boolean, false), _p->>'person_type', v_rfc, _p->>'legal_name',
      ARRAY(SELECT jsonb_array_elements_text(_p->'regimes')), _p->>'fiscal_zip', _p->>'contact_name', _p->>'contact_role',
      lower(_p->>'contact_email'), _p->>'contact_phone', _p->>'legal_rep_name', _p->>'legal_rep_email',
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(_p->'module_keys','[]'::jsonb))),
      _p->>'constancia_path', upper(_p->>'constancia_rfc'), _p->>'authority_doc_path',
      COALESCE((_p->>'constancia_rfc') IS NULL OR upper(_p->>'constancia_rfc') <> v_rfc, true), v_dup,
      _p->>'privacy_version', _p->>'terms_version', (_p->>'accepted_at')::timestamptz)
  RETURNING id INTO v_req;
  INSERT INTO public.portal_onboarding(request_id, is_demo) VALUES (v_req, COALESCE((_p->>'is_demo')::boolean, false)) RETURNING id INTO v_onb;
  INSERT INTO public.portal_onboarding_log(onboarding_id, from_status, to_status, actor_kind, note) VALUES (v_onb, NULL, 'recibida', 'sistema', 'Solicitud recibida por el enlace de alta');
  RETURN jsonb_build_object('ok', true);   -- siempre lo mismo: no revela si el RFC ya existe
END $$;
REVOKE ALL ON FUNCTION public.portal_signup_submit(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_signup_submit(jsonb) TO service_role;

-- Transiciones permitidas y quién las mueve.
CREATE FUNCTION public.portal_onboarding_advance(_id uuid, _to text, _note text DEFAULT NULL, _skip_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE o public.portal_onboarding; r public.portal_signup_requests; v_company uuid; k text;
BEGIN
  SELECT * INTO o FROM public.portal_onboarding WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la ficha' USING ERRCODE = 'no_data_found'; END IF;
  IF NOT public.portal_operator_for(o.is_demo) THEN RAISE EXCEPTION 'Sin permiso' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO r FROM public.portal_signup_requests WHERE id = o.request_id;

  IF NOT ((o.status, _to) IN (('recibida','en_validacion'),('recibida','rechazada'),('en_validacion','rechazada'),
        ('en_validacion','aprobada_contratada'),('aprobada_contratada','credenciales_sat'),('aprobada_contratada','carga_inicial'),
        ('credenciales_sat','carga_inicial'),('carga_inicial','lista_para_invitar'),('lista_para_invitar','invitada'),('invitada','activa'))) THEN
    RAISE EXCEPTION 'No se puede pasar de % a %', o.status, _to USING ERRCODE = 'check_violation';
  END IF;

  IF _to = 'aprobada_contratada' THEN
    IF r.possible_duplicate AND coalesce(_note,'') = '' THEN
      RAISE EXCEPTION 'Posible duplicado: indique en la nota por qué se aprueba' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT r.checked_69b THEN RAISE EXCEPTION 'Falta marcar la revisión de la lista 69-B' USING ERRCODE = 'check_violation'; END IF;
    INSERT INTO public.portal_companies(external_ref, name, rfc, is_demo, tier)
    VALUES ('alta-' || r.id, r.legal_name, r.rfc, r.is_demo, 'premier') RETURNING id INTO v_company;
    INSERT INTO public.portal_client_settings(client_id) VALUES (v_company);
    FOREACH k IN ARRAY r.module_keys LOOP
      INSERT INTO public.portal_company_modules(client_id, module_key, enabled, changed_by) VALUES (v_company, k, true, auth.uid());
      INSERT INTO public.portal_module_log(client_id, module_key, action, actor_id, actor_kind, reason)
      VALUES (v_company, k, 'empresa_activa', auth.uid(), 'equipo_kawiil', 'Contratación registrada al aprobar el alta');
    END LOOP;
    UPDATE public.portal_onboarding SET client_id = v_company,
      sat_credentials = CASE WHEN r.module_keys && ARRAY['facturas','constancia_opinion','buzon','resumen'] THEN 'pendiente' ELSE 'no_aplica' END
      WHERE id = _id;
    UPDATE public.portal_signup_requests SET status = 'aprobada' WHERE id = r.id;
  ELSIF _to = 'rechazada' THEN
    IF coalesce(_note,'') = '' THEN RAISE EXCEPTION 'Indique el motivo del rechazo' USING ERRCODE = 'check_violation'; END IF;
    UPDATE public.portal_signup_requests SET status = 'rechazada', reject_reason = _note, delete_after = now() + interval '30 days' WHERE id = r.id;
  ELSIF _to = 'en_validacion' THEN
    UPDATE public.portal_signup_requests SET status = 'en_validacion' WHERE id = r.id;
  ELSIF _to = 'carga_inicial' THEN
    IF o.sat_credentials = 'pendiente' THEN RAISE EXCEPTION 'Faltan las credenciales del SAT' USING ERRCODE = 'check_violation'; END IF;
  ELSIF _to = 'lista_para_invitar' THEN
    IF o.sat_credentials = 'pendiente' THEN RAISE EXCEPTION 'Faltan las credenciales del SAT' USING ERRCODE = 'check_violation'; END IF;
    IF EXISTS (SELECT 1 FROM public.portal_company_modules cm
               WHERE cm.client_id = o.client_id AND cm.enabled
                 AND coalesce(o.module_progress->>cm.module_key, 'pendiente') NOT IN ('publicado','sin_datos_explicado')) THEN
      RAISE EXCEPTION 'Hay módulos activos sin datos ni explicación' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  UPDATE public.portal_onboarding SET status = _to, updated_at = now() WHERE id = _id;
  INSERT INTO public.portal_onboarding_log(onboarding_id, from_status, to_status, actor_id, actor_kind, note)
  VALUES (_id, o.status, _to, auth.uid(), 'equipo_kawiil', _note);
END $$;
REVOKE ALL ON FUNCTION public.portal_onboarding_advance(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_onboarding_advance(uuid, text, text, text) TO authenticated;

-- Omitir credenciales del SAT: solo con autorización expresa, motivo y registro.
CREATE FUNCTION public.portal_onboarding_skip_sat(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE o public.portal_onboarding;
BEGIN
  SELECT * INTO o FROM public.portal_onboarding WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR NOT public.portal_operator_for(o.is_demo) THEN RAISE EXCEPTION 'Sin permiso' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF coalesce(_reason,'') = '' THEN RAISE EXCEPTION 'Indique el motivo' USING ERRCODE = 'check_violation'; END IF;
  UPDATE public.portal_onboarding SET sat_credentials = 'omitidas_autorizadas', skip_reason = _reason, updated_at = now() WHERE id = _id;
  INSERT INTO public.portal_onboarding_log(onboarding_id, from_status, to_status, actor_id, actor_kind, note)
  VALUES (_id, o.status, o.status, auth.uid(), 'equipo_kawiil', 'Credenciales del SAT omitidas con autorización: ' || _reason);
END $$;
REVOKE ALL ON FUNCTION public.portal_onboarding_skip_sat(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_onboarding_skip_sat(uuid, text) TO authenticated;

-- El servidor impide invitar antes de «Lista para invitar». Lo usa la operación de invitar.
CREATE FUNCTION public.portal_invite_allowed(_client_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT COALESCE((SELECT o.status IN ('lista_para_invitar','invitada','activa') FROM public.portal_onboarding o WHERE o.client_id = _client_id), true)
$$;
REVOKE ALL ON FUNCTION public.portal_invite_allowed(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_invite_allowed(uuid) TO service_role;
-- Nota: una empresa sin ficha de onboarding (clientes ya existentes) no se bloquea aquí; E6 los lleva por la ficha.
