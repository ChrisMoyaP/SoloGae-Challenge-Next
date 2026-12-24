# Configuración del formulario de contacto (RF-104)

El formulario `/contacto` envía cada consulta por correo a la organización usando la API HTTPS de
[Resend](https://resend.com/docs). **No guarda mensajes en la base de datos** (no usa Neon).
Mientras no se configure, la página se ve completa pero el envío está deshabilitado y muestra
"El formulario de contacto estará disponible próximamente".

> Durante el ciclo 4 no se crearon cuentas, dominios ni credenciales, y no se envió ningún correo real.

## 1. Crear el correo oficial de SoloGae

1. Elegir dónde vivirá el buzón que **recibirá** las consultas (p. ej. Google Workspace, Zoho Mail o
   el proveedor del dominio). Recomendado: una dirección propia del dominio, por ejemplo
   `contacto@<dominio-de-sologae>`.
2. Activar la verificación en dos pasos en esa cuenta y compartir el acceso solo con la organización.
3. Ese buzón será `CONTACT_TO_EMAIL`. Debe ser un canal efectivo: es también el canal para ejercer
   los derechos de privacidad (ver `docs/PENDIENTES_LEGALES.md`).

## 2. Configurar Resend y verificar el dominio remitente

1. Crear una cuenta en <https://resend.com> con el correo oficial.
2. *Domains* → *Add Domain* → ingresar el dominio (o un subdominio, p. ej. `mail.<dominio>`).
3. Agregar en el DNS del dominio los registros que indica Resend (SPF/MX y DKIM; DMARC recomendado).
4. Esperar el estado **Verified**. Sin dominio verificado Resend solo permite enviar a la propia cuenta.
5. El remitente (`CONTACT_FROM_EMAIL`) debe ser de ese dominio, p. ej.
   `SoloGae <no-responder@mail.<dominio>>`. Se aceptan los formatos `correo@dominio` y `Nombre <correo@dominio>`.

## 3. Generar la API Key

1. Resend → *API Keys* → *Create API Key*.
2. Permiso: **Sending access** (solo envío), limitado al dominio verificado.
3. Copiarla una sola vez y guardarla directamente en Vercel (paso 4). No pegarla en el código, en
   `.env.example`, en issues ni en chats.

## 4. Variables en Vercel

*Project → Settings → Environment Variables* (entorno **Production**; opcionalmente *Preview*):

| Variable | Valor | Tipo |
|---|---|---|
| `CONTACT_ENABLED` | `true` para habilitar, `false` para deshabilitar | Servidor |
| `CONTACT_TO_EMAIL` | Buzón que recibe las consultas | Servidor |
| `CONTACT_FROM_EMAIL` | Remitente verificado en Resend | Servidor |
| `RESEND_API_KEY` | API Key de Resend (marcar como *Sensitive*) | Servidor, secreto |

- Ninguna lleva el prefijo `NEXT_PUBLIC_`: nunca llegan al navegador. `GET /api/contact` solo
  responde `{ "enabled": true|false }`.
- Se leen en cada solicitud: tras cambiarlas basta un **Redeploy** (no requieren cambios de código).
- Si `CONTACT_ENABLED` no es exactamente `true`, o falta/es inválida cualquiera de las otras tres, el
  formulario queda deshabilitado (falla cerrado). La compilación nunca depende de ellas.
- No se modificó `.env.example` en este ciclo (regla del ciclo: no modificar archivos `.env`). Se
  recomienda que la organización agregue estas cuatro variables, **sin valores**, a `.env.example`.

## 5. Habilitar y deshabilitar

- Habilitar: completar las cuatro variables con `CONTACT_ENABLED=true` → Redeploy.
- Deshabilitar (p. ej. ante spam): `CONTACT_ENABLED=false` → Redeploy. El formulario sigue visible con el aviso.
- Revocar una clave comprometida: Resend → *API Keys* → *Revoke*, crear una nueva y actualizar Vercel.

## 6. Prueba real posterior (una sola vez)

1. Con las variables configuradas en *Preview* o *Production*, abrir `/contacto`.
2. Enviar una consulta con un correo propio, motivo "Consultas generales" y un mensaje de prueba.
3. Verificar en el buzón oficial: asunto `[SoloGae] Nueva consulta — Consultas generales`, cuerpo con
   correo, motivo, mensaje y fecha/hora de Chile; y que *Responder* dirige al correo ingresado (Reply-To).
4. Verificar en Resend → *Emails* que el envío figure como *Delivered*.
5. Reenviar exactamente el mismo mensaje: debe indicar "Ya recibimos esta misma consulta".

## 7. Responder las consultas

Responder desde el buzón oficial con *Responder*: el Reply-To es el correo de quien escribió, por lo
que la respuesta le llega directamente. El remitente técnico (`CONTACT_FROM_EMAIL`) no necesita buzón.
Las consultas de "Privacidad y datos personales" deben atenderse dentro del plazo legal aplicable
(pendiente de definición, ver `docs/PENDIENTES_LEGALES.md`).

## 8. Límites y seguridad

| Medida | Detalle |
|---|---|
| Validación | Navegador y servidor (`src/lib/contact/shared.ts`): correo con formato y ≤ 254 caracteres, motivo de lista cerrada, mensaje de 10 a 2.000 caracteres, casilla de privacidad |
| Tamaño | Cuerpo JSON ≤ 8 KiB (413); solo `application/json` (415) |
| Cabeceras | El correo no admite saltos de línea, comas ni `<>`; asunto y Reply-To pasan por `headerSafe`. El correo se envía **solo en texto plano** (sin HTML) |
| Honeypot | Campo oculto `website`; si viene relleno se responde como enviado sin enviar nada |
| Rate limiting | 5 envíos por IP cada 10 minutos (además del límite general de 60 req/min de `/api/*`) |
| Duplicados | Huella SHA-256 (correo + motivo + mensaje) durante 10 minutos → 409; además `Idempotency-Key` en Resend (24 h): si Resend responde `invalid_idempotent_request`, también se informa como duplicado |
| Origen | Se rechazan POST con cabecera `Origin` de otro sitio (403) |
| Errores | Respuestas genéricas (`status`: sent, invalid, unavailable, rate_limited, duplicate, error). Solo se muestra éxito si Resend respondió 2xx con un id |
| Registros | Solo el código de estado del proveedor; nunca el correo, el mensaje ni la clave |
| CAPTCHA | No se incorporó: honeypot + límites bastan para el volumen esperado. Reevaluar si llega spam |

**Limitación del rate limiting y de los duplicados en Vercel:** ambos se guardan en memoria del
proceso. Vercel puede ejecutar varias instancias y reiniciarlas en cualquier momento, por lo que el
límite es por instancia y "best effort", no una garantía global. Si hubiera abuso, la alternativa es
un almacén compartido (p. ej. Vercel KV/Upstash), lo que implicaría una dependencia nueva a evaluar,
o deshabilitar temporalmente con `CONTACT_ENABLED=false`.

## 9. Comportamiento por entorno

| Entorno | Comportamiento |
|---|---|
| Desarrollo (`pnpm dev`) | Igual que producción: deshabilitado salvo que se definan las variables en el shell o `.env.local`. No se recomienda configurar la clave real en desarrollo |
| Simulación (`pnpm dev:mock`) | Nunca envía: el panel *Formulario de contacto* elige el resultado (envío exitoso, error del proveedor, deshabilitado, límite de solicitudes). La validación de campos es la real |
| E2E (`pnpm test:e2e`) | El servidor de pruebas fuerza `CONTACT_ENABLED=false` y claves vacías; el navegador simula las respuestas de `/api/contact` |
| Build de verificación (`pnpm build:isolated`) | Fuerza `CONTACT_ENABLED=false` |
| DEMO | Debe mostrar el formulario y bloquear todo envío real (ver `docs/INTEGRACION_DEMO_CICLO4.md`) |
| Producción | Envía solo con las cuatro variables válidas |

## Archivos

- `app/contacto/page.tsx`, `src/components/ContactForm/` — página y formulario.
- `app/api/contact/route.ts` — `GET` (disponibilidad) y `POST` (envío).
- `src/lib/contact/shared.ts` (validación compartida) y `src/lib/contact/server.ts` (configuración, correo, Resend, duplicados).
- Pruebas: `src/lib/contact/*.test.ts`, `app/api/contact/route.test.ts`, `tests/e2e/req-rf104-contacto.spec.ts`.

## Ciclo 7 — Alertas operativas por correo (RF-C7-08 / RF-C7-11)

Revisión del 2026-12-19. Las **alertas de los trabajos programados** reutilizan el mismo proveedor y
remitente que el formulario de contacto; no se creó otra integración ni otra dependencia.

| Variable | Uso en alertas |
|---|---|
| `RESEND_API_KEY` | Misma clave (permiso *Sending access*) |
| `CONTACT_FROM_EMAIL` | Mismo remitente verificado |
| `ALERT_EMAIL_TO` | **Nueva.** Destinatario de las alertas (puede ser el mismo buzón de contacto o uno solo de la organización) |

- Las alertas **no dependen de `CONTACT_ENABLED`**: deshabilitar el formulario (p. ej. por spam) no apaga las alertas.
- Sin `ALERT_EMAIL_TO`, `RESEND_API_KEY` o `CONTACT_FROM_EMAIL` válidos, las alertas solo quedan en los logs
  de Vercel (`[alertas] … solo registro`). Nunca se envía un correo por un error aislado.
- Qué genera correo: 3 ejecuciones fallidas seguidas de un trabajo (incluye errores de base de datos),
  4 ejecuciones seguidas sin completar (trabajo pendiente acumulado), clave de Riot rechazada en 2
  ejecuciones seguidas. Un correo consolidado por evaluación, recordatorio cada 6 h como máximo y aviso de recuperación.
- Asunto: `[SoloGae] Operación: N alerta(s), M recuperada(s)`. El cuerpo no incluye secretos, PUUID ni respuestas de Riot.
- En simulación y DEMO nunca se envían correos.
- `.env.example` incluye ahora los nombres (sin valores) de `ALERT_EMAIL_TO`, `CONTACT_FROM_EMAIL` y `RESEND_API_KEY`.

### Checklist de configuración (organización)

1. [ ] Dominio verificado en Resend y `CONTACT_FROM_EMAIL` de ese dominio (§2).
2. [ ] `RESEND_API_KEY` en Vercel como *Sensitive* (Production y, si se valida allí, Preview) (§3–4).
3. [ ] `ALERT_EMAIL_TO` en Vercel (Production).
4. [ ] Redeploy.
5. [ ] Prueba: en un Preview con una rama Neon aislada y una clave de Riot inválida, ejecutar dos veces
   `node scripts/admin/run-job.mjs ingest --target <preview> --actor "…" --confirm` → llega un correo
   "riot:key_invalid"; con la clave válida, una ejecución exitosa → correo de recuperación.
6. [ ] Formulario de contacto (independiente): `CONTACT_ENABLED=true` y `CONTACT_TO_EMAIL` si se habilita.
