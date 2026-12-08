DROP FUNCTION IF EXISTS public.sat_cert_consume_link(text, uuid);
DROP TABLE IF EXISTS public.sat_certificate_upload_links;
DROP TABLE IF EXISTS public.sat_certificate_authorizations;
DROP FUNCTION IF EXISTS public.sat_certificate_upload_links_guard();
DROP FUNCTION IF EXISTS public.sat_certificate_authorizations_append_only();
