-- A5: registro de lecturas de credenciales del SAT. Solo se agrega; nunca guarda la credencial.
CREATE TABLE IF NOT EXISTS public.sat_certificate_access_log (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  function_name text NOT NULL,
  client_id     uuid,
  organization_id uuid,
  credential_kind text NOT NULL CHECK (credential_kind IN ('fiel','csd_sello','ciec')),
  purpose       text NOT NULL,
  trigger_kind  text NOT NULL CHECK (trigger_kind IN ('cron','staff','operator_tool')),
  actor_user_id uuid,
  outcome       text NOT NULL CHECK (outcome IN ('requested','completed','failed')),
  request_id    uuid,   -- une la fila 'requested' con su resultado
  detail        text    -- solo códigos de error; nunca material de la credencial
);
CREATE INDEX IF NOT EXISTS sat_cert_access_log_client_idx ON public.sat_certificate_access_log (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sat_cert_access_log_fn_idx ON public.sat_certificate_access_log (function_name, created_at DESC);

ALTER TABLE public.sat_certificate_access_log ENABLE ROW LEVEL SECURITY;
-- Sin políticas: ninguna sesión (staff o externa) lee ni escribe. Solo la llave de servicio inserta.
REVOKE ALL ON public.sat_certificate_access_log FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sat_certificate_access_log_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'sat_certificate_access_log es de solo agregar';
END $$;

DROP TRIGGER IF EXISTS sat_cert_access_log_no_change ON public.sat_certificate_access_log;
CREATE TRIGGER sat_cert_access_log_no_change
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.sat_certificate_access_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.sat_certificate_access_log_append_only();
