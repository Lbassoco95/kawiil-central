# Revisión del hueco de `satgo-facturas` — consultas para central (`qppfampapbxdgednkofc`)

Las consultas son de solo lectura. La función aceptaba cualquier sesión válida desde que existe el código con ese comentario («JWT de staff»); la migración del cron es del 4-oct-2026.

## (a) Explorador de registros del panel (Logs → Edge Functions → «Query»)
Quién la invocó: sesión de usuario (rol y usuario del token), o sin token (cron o rechazo). El cron manda solo `x-cron-secret`, sin token: 200 = cron válido; 401 = intento sin secreto ni sesión.
**El esquema de los registros no pude verificarlo desde aquí; si el panel marca error de columna, mándeme el mensaje.**

```sql
select
  datetime(timestamp, "America/Mexico_City") as fecha_hora_cdmx,
  response.status_code as estado,
  jwt_payload.role as rol_del_token,
  jwt_payload.subject as usuario,
  case
    when jwt_payload.subject is null and response.status_code = 200 then 'cron (secreto válido)'
    when jwt_payload.subject is null then 'sin sesión y sin secreto (rechazada)'
    else 'SESIÓN DE USUARIO: revisar si es del equipo'
  end as origen,
  request.headers.user_agent as user_agent
from function_edge_logs
cross join unnest(metadata) as m
cross join unnest(m.request) as request
cross join unnest(m.response) as response
left join unnest(request.sb) as sb
left join unnest(sb.jwt) as jwt
left join unnest(jwt.authorization) as auth
left join unnest(auth.payload) as jwt_payload
where request.url like '%/functions/v1/satgo-facturas%'
order by timestamp desc
limit 1000
```
**Periodo que cubren:** el que permita el plan de Supabase de central (según su documentación: Free 1 día, Pro 7, Team 28, Enterprise 90; confirmen el plan en Settings → Billing). Más atrás no hay registros: ahí solo sirve la consulta (b).

### Para saber si cada `usuario` del resultado es del equipo (base de central, solo lectura)
Sustituya la lista por los `usuario` distintos que salgan:
```sql
select u.id as usuario, u.email,
       p.organization_id is not null as tiene_perfil_de_organizacion,
       p.organization_id
from auth.users u
left join public.profiles p on p.user_id = u.id
where u.id in ('00000000-0000-0000-0000-000000000000');
```
Sin perfil de organización = sesión que el código anterior dejaba pasar y el actual rechaza (cliente externo del portal de central).

## (b) SQL en la base de central: descargas fuera de las ventanas automáticas
Existe marca de cuándo se descargó: `satgo_cfdi_runs.created_at` (inicio de cada ciclo por cliente), `trigger` (`cron`/`manual`) y `local_hour_cdmx`. **No guarda quién la disparó**; por eso se cruza con (a). Solo hay ciclos desde el 4-oct-2026.
```sql
select
  c.name                                         as cliente,
  r.client_id,
  r.rfc,
  r.trigger                                      as disparo,
  (r.created_at at time zone 'America/Mexico_City') as inicio_cdmx,
  r.local_hour_cdmx                              as hora_local,
  r.status,
  r.emitidas_count, r.recibidas_count,
  r.error_message
from public.satgo_cfdi_runs r
join public.clients c on c.id = r.client_id
where r.trigger = 'manual'
   or r.local_hour_cdmx is null
   or r.local_hour_cdmx not in (8, 15, 21)
order by r.created_at desc;
```
Lectura: toda fila `manual` o con hora distinta de 8, 15 y 21 es una descarga que alguien disparó fuera del cron. Las del equipo son normales; las que coincidan en fecha y hora con una «SESIÓN DE USUARIO» sin perfil de organización de (a) son el hallazgo.
