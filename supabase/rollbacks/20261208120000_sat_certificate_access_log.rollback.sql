DROP TRIGGER IF EXISTS sat_cert_access_log_no_change ON public.sat_certificate_access_log;
DROP FUNCTION IF EXISTS public.sat_certificate_access_log_append_only();
DROP TABLE IF EXISTS public.sat_certificate_access_log;
