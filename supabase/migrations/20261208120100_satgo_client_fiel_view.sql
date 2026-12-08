-- A5: vista solo de e.firma para las descargas del SAT. Las funciones ya no leen la tabla completa
-- (donde también vive el certificado de sello). Solo la llave de servicio puede leerla.
CREATE OR REPLACE VIEW public.satgo_client_fiel
WITH (security_invoker = true) AS
  SELECT
    c.id,
    c.organization_id,
    c.client_id,
    c.cert_ciphertext,
    c.satgo_key_jwe,
    c.satgo_password_jwe,
    c.cert_subject_rfc,
    cl.rfc AS client_rfc,
    cl.portal_company_ref AS client_portal_company_ref
  FROM public.client_sat_certificates c
  LEFT JOIN public.clients cl ON cl.id = c.client_id
  WHERE c.cert_type = 'fiel';

REVOKE ALL ON public.satgo_client_fiel FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.satgo_client_fiel TO service_role;
COMMENT ON VIEW public.satgo_client_fiel IS 'Solo e.firma (cert_type=fiel) con lo necesario para descargar del SAT. Solo service_role.';
