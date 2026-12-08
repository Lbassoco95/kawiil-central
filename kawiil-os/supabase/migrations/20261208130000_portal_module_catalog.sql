-- C: catálogo único de módulos y activación por empresa y por persona.
-- Sustituye a los interruptores sueltos (fiscal_enabled, tickets_enabled, rh_enabled, emission_enabled) y los migra.
CREATE TABLE public.portal_modules (
  key         text PRIMARY KEY,
  name        text NOT NULL,
  description text NOT NULL,
  status      text NOT NULL DEFAULT 'disponible' CHECK (status IN ('disponible','proximamente','retirado')),
  sort        smallint NOT NULL DEFAULT 0,
  commercial  jsonb NOT NULL DEFAULT '{}'::jsonb,  -- textos para la página web; nunca llegan a la app
  created_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.portal_modules (key, name, description, status, sort) VALUES
 ('resumen','Resumen','Su gasto e ingreso del mes, con las cifras más recientes.','disponible',10),
 ('facturas','Facturas','Consulte sus facturas emitidas y recibidas.','disponible',20),
 ('emision','Emisión de facturas','Emita sus facturas desde la aplicación.','disponible',30),
 ('tickets','Tickets','Suba el ticket de un gasto y Kawiil emite su factura.','disponible',40),
 ('constancia_opinion','Constancia y opinión','Su constancia de situación fiscal y su opinión de cumplimiento.','disponible',50),
 ('buzon','Buzón tributario','Los avisos del SAT en su buzón, con un resumen claro.','disponible',60),
 ('documentos','Documentos y declaraciones','Los documentos y declaraciones que su equipo publica.','disponible',70),
 ('mensajes','Mensajes','Hable con su equipo de Kawiil.','disponible',80),
 ('seguimientos','Seguimientos','Los temas que su equipo atiende por usted.','disponible',90),
 ('contabilidad','Contabilidad','Sus estados financieros. Disponible desde enero de 2027.','proximamente',100),
 ('reloj_checador','Reloj checador','Registre la asistencia de su personal en Meya.','disponible',110);

CREATE TABLE public.portal_company_modules (
  client_id  uuid NOT NULL REFERENCES public.portal_companies(id) ON DELETE CASCADE,
  module_key text NOT NULL REFERENCES public.portal_modules(key),
  enabled    boolean NOT NULL DEFAULT true,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by uuid,
  PRIMARY KEY (client_id, module_key)
);

CREATE TABLE public.portal_membership_modules (
  membership_id uuid NOT NULL REFERENCES public.portal_memberships(id) ON DELETE CASCADE,
  module_key    text NOT NULL REFERENCES public.portal_modules(key),
  enabled       boolean NOT NULL DEFAULT true,
  changed_at    timestamptz NOT NULL DEFAULT now(),
  changed_by    uuid,
  PRIMARY KEY (membership_id, module_key)
);

-- Registro de cambios: solo se agrega.
CREATE TABLE public.portal_module_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at          timestamptz NOT NULL DEFAULT now(),
  client_id   uuid NOT NULL,
  module_key  text NOT NULL,
  subject_user_id uuid,                -- null = cambio a nivel empresa
  action      text NOT NULL CHECK (action IN ('empresa_activa','empresa_retira','usuario_activa','usuario_retira')),
  actor_id    uuid NOT NULL,
  actor_kind  text NOT NULL CHECK (actor_kind IN ('equipo_kawiil','administrador_empresa','migracion')),
  reason      text
);
CREATE FUNCTION public.portal_module_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'portal_module_log es de solo agregar'; END $$;
CREATE TRIGGER portal_module_log_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON public.portal_module_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.portal_module_log_append_only();

-- «Qué cambió»: aviso breve para la persona cuando se le activa un módulo.
CREATE TABLE public.portal_module_notices (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL,
  client_id  uuid NOT NULL,
  module_key text NOT NULL REFERENCES public.portal_modules(key),
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at    timestamptz
);

ALTER TABLE public.portal_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_company_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_membership_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_module_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_module_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal_modules, public.portal_company_modules, public.portal_membership_modules,
              public.portal_module_log, public.portal_module_notices FROM PUBLIC, anon, authenticated;
-- La app solo lee el catálogo sin los campos comerciales.
GRANT SELECT (key, name, description, status, sort) ON public.portal_modules TO authenticated;
CREATE POLICY portal_modules_read ON public.portal_modules FOR SELECT TO authenticated USING (status <> 'retirado');

-- Módulos que una persona puede usar en una empresa.
CREATE FUNCTION public.portal_modules_of(_user uuid, _client_id uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT COALESCE(array_agg(cm.module_key ORDER BY m.sort), ARRAY[]::text[])
  FROM public.portal_memberships ms
  JOIN public.portal_accounts a ON a.user_id = ms.user_id AND a.status = 'activa'
  JOIN public.portal_company_modules cm ON cm.client_id = ms.client_id AND cm.enabled
  JOIN public.portal_modules m ON m.key = cm.module_key AND m.status = 'disponible'
  WHERE ms.user_id = _user AND ms.client_id = _client_id AND ms.active
    AND (ms.role = 'administrador'
         OR EXISTS (SELECT 1 FROM public.portal_membership_modules mm
                    WHERE mm.membership_id = ms.id AND mm.module_key = cm.module_key AND mm.enabled))
$$;
REVOKE ALL ON FUNCTION public.portal_modules_of(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_modules_of(uuid, uuid) TO service_role;

CREATE FUNCTION public.portal_my_modules(_client_id uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT public.portal_modules_of(auth.uid(), _client_id)
$$;
REVOKE ALL ON FUNCTION public.portal_my_modules(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_modules(uuid) TO authenticated;

-- Equipo de Kawiil: activar o retirar un módulo para una empresa.
CREATE FUNCTION public.portal_staff_set_company_module(_client_id uuid, _module text, _enabled boolean, _reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT public.portal_staff_has_company_access(_client_id, 'administration') THEN
    RAISE EXCEPTION 'Sin permiso' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public.portal_company_modules(client_id, module_key, enabled, changed_by)
  VALUES (_client_id, _module, _enabled, auth.uid())
  ON CONFLICT (client_id, module_key) DO UPDATE SET enabled = EXCLUDED.enabled, changed_at = now(), changed_by = auth.uid();
  INSERT INTO public.portal_module_log(client_id, module_key, action, actor_id, actor_kind, reason)
  VALUES (_client_id, _module, CASE WHEN _enabled THEN 'empresa_activa' ELSE 'empresa_retira' END, auth.uid(), 'equipo_kawiil', _reason);
END $$;
REVOKE ALL ON FUNCTION public.portal_staff_set_company_module(uuid, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_staff_set_company_module(uuid, text, boolean, text) TO authenticated;

-- Equipo de Kawiil o administrador de la empresa: módulos de una persona, solo dentro de lo que la empresa tiene activo.
CREATE FUNCTION public.portal_set_user_module(_client_id uuid, _user_id uuid, _module text, _enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_ms uuid; v_kind text;
BEGIN
  IF public.portal_staff_has_company_access(_client_id, 'administration') THEN v_kind := 'equipo_kawiil';
  ELSIF public.portal_has_company_role(_client_id, ARRAY['administrador']::public.portal_role[]) THEN v_kind := 'administrador_empresa';
  ELSE RAISE EXCEPTION 'Sin permiso' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF _enabled AND NOT EXISTS (SELECT 1 FROM public.portal_company_modules WHERE client_id = _client_id AND module_key = _module AND enabled) THEN
    RAISE EXCEPTION 'La empresa no tiene activo ese módulo' USING ERRCODE = 'check_violation';
  END IF;
  SELECT id INTO v_ms FROM public.portal_memberships WHERE user_id = _user_id AND client_id = _client_id AND active;
  IF v_ms IS NULL THEN RAISE EXCEPTION 'La persona no pertenece a la empresa' USING ERRCODE = 'no_data_found'; END IF;
  INSERT INTO public.portal_membership_modules(membership_id, module_key, enabled, changed_by)
  VALUES (v_ms, _module, _enabled, auth.uid())
  ON CONFLICT (membership_id, module_key) DO UPDATE SET enabled = EXCLUDED.enabled, changed_at = now(), changed_by = auth.uid();
  INSERT INTO public.portal_module_log(client_id, module_key, subject_user_id, action, actor_id, actor_kind)
  VALUES (_client_id, _module, _user_id, CASE WHEN _enabled THEN 'usuario_activa' ELSE 'usuario_retira' END, auth.uid(), v_kind);
  IF _enabled THEN
    INSERT INTO public.portal_module_notices(user_id, client_id, module_key) VALUES (_user_id, _client_id, _module);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.portal_set_user_module(uuid, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_set_user_module(uuid, uuid, text, boolean) TO authenticated;

-- Avisos de «qué cambió» pendientes de la persona, y marcarlos vistos.
CREATE FUNCTION public.portal_my_module_notices() RETURNS TABLE(id uuid, client_id uuid, module_key text, name text, description text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT n.id, n.client_id, n.module_key, m.name, m.description
  FROM public.portal_module_notices n JOIN public.portal_modules m ON m.key = n.module_key
  WHERE n.user_id = auth.uid() AND n.seen_at IS NULL ORDER BY n.created_at
$$;
CREATE FUNCTION public.portal_mark_module_notices_seen() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.portal_module_notices SET seen_at = now() WHERE user_id = auth.uid() AND seen_at IS NULL
$$;
REVOKE ALL ON FUNCTION public.portal_my_module_notices(), public.portal_mark_module_notices_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_my_module_notices(), public.portal_mark_module_notices_seen() TO authenticated;

-- Migración de los interruptores sueltos: nada de lo que hoy está encendido se pierde.
INSERT INTO public.portal_company_modules(client_id, module_key, enabled, changed_by)
SELECT c.id, k.module_key, k.enabled, NULL FROM public.portal_companies c
LEFT JOIN public.portal_client_settings s ON s.client_id = c.id
CROSS JOIN LATERAL (VALUES
  ('resumen', c.fiscal_enabled), ('facturas', c.fiscal_enabled), ('constancia_opinion', c.fiscal_enabled), ('buzon', c.fiscal_enabled),
  ('emision', COALESCE(s.emission_enabled, false)), ('tickets', c.tickets_enabled), ('reloj_checador', c.rh_enabled),
  ('documentos', true), ('mensajes', true), ('seguimientos', true), ('contabilidad', false)
) AS k(module_key, enabled);
INSERT INTO public.portal_module_log(client_id, module_key, action, actor_id, actor_kind, reason)
SELECT client_id, module_key, 'empresa_activa', '00000000-0000-0000-0000-000000000000', 'migracion', 'Migrado de los interruptores anteriores'
FROM public.portal_company_modules WHERE enabled;
-- Las personas que ya existen conservan lo que veían: todos los módulos de su empresa.
INSERT INTO public.portal_membership_modules(membership_id, module_key)
SELECT ms.id, cm.module_key FROM public.portal_memberships ms
JOIN public.portal_company_modules cm ON cm.client_id = ms.client_id AND cm.enabled
WHERE ms.role <> 'administrador';
