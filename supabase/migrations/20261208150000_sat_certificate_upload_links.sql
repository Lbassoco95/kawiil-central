-- E2: la carga del sello (CSD) ocurre solo en el canal seguro de Kawiil (client-sat-certificates).
-- Antes de subir hay una autorización firmada por la persona responsable de la empresa y un enlace
-- de un solo uso que caduca. Nada de esto guarda el material del certificado.
CREATE TABLE IF NOT EXISTS public.sat_certificate_authorizations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  client_id        uuid NOT NULL,
  organization_id  uuid NOT NULL,
  signer_name      text NOT NULL,
  signer_rfc       text,
  credential_kind  text NOT NULL CHECK (credential_kind IN ('csd_sello')),
  purpose          text NOT NULL,
  text_version     text NOT NULL,           -- versión del texto de autorización que se aceptó
  accepted_ip_hash text,
  recorded_by      uuid                      -- persona de Kawiil que registró la autorización
);
CREATE INDEX IF NOT EXISTS sat_cert_auth_client_idx ON public.sat_certificate_authorizations (client_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sat_certificate_upload_links (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  client_id        uuid NOT NULL,
  organization_id  uuid NOT NULL,
  authorization_id uuid NOT NULL REFERENCES public.sat_certificate_authorizations(id),
  token_hash       text NOT NULL UNIQUE,     -- solo el resumen; el enlace en claro nunca se guarda
  expires_at       timestamptz NOT NULL,
  used_at          timestamptz,
  issued_by        uuid,
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '48 hours')
);
CREATE INDEX IF NOT EXISTS sat_cert_links_client_idx ON public.sat_certificate_upload_links (client_id, created_at DESC);

ALTER TABLE public.sat_certificate_authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sat_certificate_upload_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sat_certificate_authorizations, public.sat_certificate_upload_links FROM PUBLIC, anon, authenticated;

-- Las autorizaciones son de solo agregar.
CREATE OR REPLACE FUNCTION public.sat_certificate_authorizations_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'sat_certificate_authorizations es de solo agregar'; END $$;
DROP TRIGGER IF EXISTS sat_cert_auth_no_change ON public.sat_certificate_authorizations;
CREATE TRIGGER sat_cert_auth_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON public.sat_certificate_authorizations
  FOR EACH STATEMENT EXECUTE FUNCTION public.sat_certificate_authorizations_append_only();

-- Un enlace solo puede pasar de «sin usar» a «usado» una vez; no se reabre ni se alarga.
CREATE OR REPLACE FUNCTION public.sat_certificate_upload_links_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'los enlaces de carga no se borran'; END IF;
  IF OLD.used_at IS NOT NULL OR NEW.token_hash <> OLD.token_hash OR NEW.expires_at <> OLD.expires_at
     OR NEW.client_id <> OLD.client_id OR NEW.authorization_id <> OLD.authorization_id THEN
    RAISE EXCEPTION 'el enlace de carga ya no se puede modificar';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sat_cert_links_guard ON public.sat_certificate_upload_links;
CREATE TRIGGER sat_cert_links_guard BEFORE UPDATE OR DELETE ON public.sat_certificate_upload_links
  FOR EACH ROW EXECUTE FUNCTION public.sat_certificate_upload_links_guard();

-- Consumo atómico: devuelve la autorización si el enlace es válido para esa empresa; si no, nada.
CREATE OR REPLACE FUNCTION public.sat_cert_consume_link(_token_hash text, _client_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid;
BEGIN
  UPDATE public.sat_certificate_upload_links
     SET used_at = now()
   WHERE token_hash = _token_hash AND client_id = _client_id AND used_at IS NULL AND expires_at > now()
  RETURNING authorization_id INTO v;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.sat_cert_consume_link(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sat_cert_consume_link(text, uuid) TO service_role;
