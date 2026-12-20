# Importación masiva de participantes desde CSV (RF-04)

Permite registrar muchos participantes a la vez a partir de un archivo CSV, con una vista previa obligatoria antes de guardar.

- Página: `/admin/importar-participantes` (no enlazada desde la navegación y marcada `noindex, nofollow`).
- API: `POST /api/admin/participants/import`.
- Lógica de validación (pura, con pruebas): `src/lib/participantImport.ts`.
- Plantilla: `public/plantillas/participantes.csv` (también se descarga desde la página).

## Requisito previo: migración de la columna `region`

La importación guarda el servidor de cada participante en `participants.region`. Esa columna la agrega la migración RF-02, que **no se aplica automáticamente**:

```sql
-- scripts/sql/2026-12-rf02-participants-region.sql
ALTER TABLE participants ADD COLUMN IF NOT EXISTS region TEXT NOT NULL DEFAULT 'LA2';
```

Se puede aplicar ejecutando ese script en Neon (es idempotente y no destructivo) o llamando a `GET /api/setup` con `Authorization: Bearer <SNAPSHOT_SECRET>`. Confirma el entorno (producción o rama de pruebas) antes de hacerlo.

Mientras la columna no exista:

- La **vista previa funciona** con normalidad.
- La **confirmación responde 409** con el mensaje «La columna «region» no existe…». La API nunca ejecuta la migración por su cuenta.

## Formato del archivo

- Codificación **UTF-8** (con o sin BOM). Al guardar desde Excel, usa «CSV UTF-8».
- Separador **coma** (`,`). También se acepta **punto y coma** (`;`) si la línea de encabezado lo usa (configuración regional de Excel en español).
- Comillas dobles según RFC 4180: un campo que contenga comas, punto y coma, comillas o saltos de línea va entre comillas, y una comilla dentro del campo se escribe `""`.
- Fin de línea CRLF o LF. Las líneas vacías se ignoran.
- La primera línea con contenido es el encabezado.

### Columnas

Los nombres de columna no distinguen mayúsculas ni tildes, y los espacios o guiones equivalen a `_` (por ejemplo, `Riot ID` = `riot_id`, `Región` = `region`).

| Columna | Alias aceptados | Obligatoria | Reglas |
|---|---|---|---|
| `riot_id` | `riotid`, `id_riot` | Sí (o el par siguiente) | Formato `Nombre#TAG`, con exactamente un `#`. |
| `game_name` + `tag_line` | `gamename`, `nombre_de_juego` / `tagline`, `tag` | Alternativa a `riot_id` | Se usan si no hay `riot_id` o si viene vacío en la fila. Se admite el tag con `#` inicial. |
| `alias` | `nombre`, `apodo` | Sí | De 1 a 40 caracteres tras recortar espacios. |
| `region` | `servidor`, `server`, `plataforma` | Sí | Abreviatura (`LAS`, `LAN`, `NA`, `BR`, `EUW`, `EUNE`, `TR`, `RU`, `ME`, `KR`, `JP`, `OCE`, `SEA`, `TW`, `VN`) o código de plataforma (`LA2`, `EUW1`…). Se guarda el código de plataforma. |
| `twitch` | `twitch_username`, `usuario_twitch`, `canal_twitch` | No | Usuario de 4 a 25 caracteres (letras, números, `_`). Se aceptan `@usuario` y `https://twitch.tv/usuario`. |
| `cuenta_principal` | `principal` | No | **Solo informativa**: se muestra en la vista previa pero no se guarda (no existe columna en la base de datos). |
| `estado` | `active`, `activo` | No | `activo`/`inactivo`, `true`/`false`, `sí`/`no`, `1`/`0`. Vacío = activo. |

Las columnas desconocidas se ignoran con un aviso. Una columna repetida (por ejemplo, `alias` y `nombre` a la vez) invalida el encabezado.

Reglas del Riot ID (las de Riot Games): nombre de 3 a 16 caracteres, sin `#`; tag de 3 a 5 caracteres alfanuméricos. La comparación de duplicados no distingue mayúsculas.

### Ejemplo

```csv
riot_id,alias,region,twitch,cuenta_principal,estado
EjemploUno#LAS1,Jugador Ejemplo Uno,LAS,canal_ejemplo_uno,si,activo
EjemploDos#EUW,Jugador Ejemplo Dos,EUW,,no,activo
```

Con punto y coma, comillas y columnas separadas:

```csv
game_name;tag_line;nombre;servidor;estado
Ejemplo Tres;LAN1;"Tres; el ""Ejemplo""";LAN;inactivo
```

## Estados de cada fila

| Estado | Significado | ¿Se importa? |
|---|---|---|
| Válida (`valid`) | Cumple todas las reglas. | Sí |
| Duplicada en archivo (`duplicate_in_file`) | Mismo Riot ID (o mismo PUUID si se verifica en Riot) que una fila anterior; se indica la línea. | No |
| Ya registrada (`already_exists`) | El Riot ID (o el PUUID) ya está en `participants`, activo o no. | No |
| Inválida (`invalid`) | Uno o más campos con error; cada error indica el campo y el motivo. | No |

Cada fila muestra el número de línea del CSV (base 1, contando el encabezado) donde empieza el registro.

La importación **no registra pagos** ni marca a nadie como pagado: solo crea el participante.

## Uso de la página

1. Abre `/admin/importar-participantes`.
2. Escribe la clave de importación (`ADMIN_IMPORT_SECRET`, exclusiva de esta operación). Solo se mantiene en memoria mientras la página está abierta, no se guarda en el navegador y se descarta tras una importación exitosa.
3. Selecciona el archivo `.csv` o pega su contenido en el cuadro de texto. Puedes descargar la plantilla con «Descargar plantilla».
4. Opcional: marca «Verificar cuentas en Riot» para comprobar que cada cuenta existe (ver más abajo).
5. Pulsa «Previsualizar» y revisa el resumen (total, válidas, duplicadas, ya registradas, inválidas) y la tabla con los errores por fila.
6. Corrige el archivo si es necesario y vuelve a previsualizar. Cualquier cambio en el contenido o en la casilla de verificación descarta la vista previa.
7. Marca la casilla de confirmación y pulsa «Confirmar importación (N)». Se muestra el resultado: importadas, omitidas (ya existían), rechazadas y filas con error.

En móvil la tabla se desplaza horizontalmente dentro de su recuadro.

## Verificación en Riot (opcional)

- Consulta `account-v1` (`/riot/account/v1/accounts/by-riot-id/{nombre}/{tag}`) en el clúster regional de cada fila (`americas`, `europe` o `asia`), con concurrencia 2.
- Solo se verifican las filas válidas, con un máximo de **50 por solicitud**; si hay más, la API responde 400 y hay que dividir el archivo o desactivar la verificación.
- Cuenta inexistente (404) → fila inválida. Dos filas con el mismo PUUID → duplicada. PUUID ya guardado en la base → ya registrada.
- Ante cualquier otro error de Riot (429, 403, 5xx o red) se deja de consultar: esa fila y las pendientes quedan inválidas con un aviso. Vuelve a intentarlo más tarde.
- Con verificación, el PUUID se guarda en `participants.puuid`, lo que ahorra llamadas a `account-v1` en snapshots e ingesta.
- Requiere `RIOT_API_KEY`; si falta, la API responde 503.

## API

`POST /api/admin/participants/import` con `Authorization: Bearer <ADMIN_IMPORT_SECRET>` y cuerpo JSON:

```json
{ "csv": "riot_id,alias,region\n...", "mode": "preview", "verifyRiot": false }
```

- **preview** → `{ mode, importId, rows[], summary, warnings[], verifiedRiot }`. No escribe nada.
- **commit** → requiere `"confirm": true`, el `importId` de la vista previa y el mismo `csv` y `verifyRiot`. Responde `{ mode, imported, skipped, rejected, errors[], summary, warnings }`.

El `importId` es el SHA-256 del contenido canónico de las filas válidas (y de si se verificó en Riot). En la confirmación se recalcula: si el archivo, la base de datos (por ejemplo, alguien registró a uno de los jugadores) o el resultado de Riot cambiaron, responde 409 y hay que volver a previsualizar.

| Código | Caso |
|---|---|
| 200 | Vista previa o importación realizada. |
| 400 | JSON inválido, parámetros incorrectos, archivo vacío o mayor que el máximo, encabezado inválido, demasiadas filas, falta `confirm` o `importId`, más de 50 filas para verificar. |
| 401 | Falta el token, es incorrecto, `ADMIN_IMPORT_SECRET` no está configurado, tiene menos de 32 caracteres o reutiliza `SNAPSHOT_SECRET`/`CRON_SECRET` (falla cerrado). |
| 409 | La columna `region` no existe, o el `importId` no coincide. |
| 429 | Límite del middleware (5 solicitudes por minuto por IP en rutas de administración). |
| 500 | Error interno (mensaje genérico). |
| 503 | Verificación en Riot pedida sin `RIOT_API_KEY`. |

### Inserción e idempotencia

Cada fila válida se inserta por separado:

```sql
INSERT INTO participants (game_name, tag_line, alias, stream_url, active, region, puuid)
VALUES (...) ON CONFLICT (game_name, tag_line) DO NOTHING RETURNING id
```

Ciclo 9: solo se guarda el enlace canónico `stream_url` (`https://www.twitch.tv/<usuario>`, Kick o YouTube).
La columna histórica `twitch_username` ya no se escribe y se elimina según `docs/SALIDA_PRODUCCION.md` §4.3.

- Si otra fila ya ocupa el Riot ID, se cuenta como **omitida** (`skipped`).
- Si una fila falla, se registra en `errors` y las demás continúan.
- Repetir la misma importación no crea duplicados: la vista previa marca las filas como «Ya registrada» y `ON CONFLICT` protege ante carreras.
- No se actualizan ni borran participantes existentes.

## Límites

| Límite | Valor |
|---|---|
| Tamaño del archivo | 200 KB (bytes UTF-8) |
| Filas de datos | 500 |
| Filas verificadas en Riot por solicitud | 50 |
| Alias | 40 caracteres |
| Solicitudes a la API | 5 por minuto por IP |

## Seguridad

- La API exige `Authorization: Bearer <ADMIN_IMPORT_SECRET>` (RF-62: secreto exclusivo, separado de los secretos de procesos automáticos; comparación en tiempo constante) y falla cerrada (401) si el secreto no está configurado o es débil. La ruta está incluida en el límite de administración de `middleware.ts`.
- La clave se escribe en un campo de tipo contraseña y solo vive en el estado del componente: no se guarda en `localStorage`, cookies ni en la URL.
- Todas las consultas usan la interpolación parametrizada de `sql`; nunca se concatena texto en SQL.
- El Riot ID se codifica con `encodeURIComponent` al llamar a Riot. Los cuerpos de error de Riot y los errores de base de datos no se devuelven al cliente ni se registran completos.
- Las respuestas llevan `Cache-Control: no-store`.
- La página no está enlazada y no se indexa, pero eso no es una medida de seguridad: la protección real es el secreto en la API.
- Usa archivos con datos reales solo en el entorno correcto; para pruebas, usa datos ficticios como los de la plantilla.

## Seguridad (RF-62, ciclo 2)

- **Secreto dedicado:** `ADMIN_IMPORT_SECRET` (solo servidor, nunca `NEXT_PUBLIC_*`). `SNAPSHOT_SECRET` y `CRON_SECRET` ya **no** autorizan la importación: filtrar uno no compromete el otro.
- **Bloqueada por defecto:** si `ADMIN_IMPORT_SECRET` no está configurado, tiene menos de 32 caracteres o es igual a un secreto automático, la API responde 401 y la importación web no funciona.
- **Habilitarla (manual):** generar un valor aleatorio largo (p. ej. `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`), guardarlo en Vercel como variable de entorno *sensible* del entorno deseado y redeploy. Compartirlo solo con la administración. Rotarlo después de cada jornada de importación.
- **Navegador:** la clave se escribe en un campo de contraseña, vive en memoria (estado de React), viaja solo en la cabecera `Authorization` por HTTPS y se descarta tras confirmar. No hay localStorage/sessionStorage, ni la clave aparece en URLs, respuestas ni logs.
- **Escritura:** inserciones con concurrencia acotada (4), `ON CONFLICT DO NOTHING` (cubre `UNIQUE (game_name, tag_line)` y el índice único sin mayúsculas `participants_riot_id_ci`), e invalidación de las cachés de API tras importar.
- **Pruebas reales:** `pnpm test:db` ejecuta la importación contra la rama Neon `testing` verificada (ver `docs/PRUEBAS_BD_TESTING.md`).
