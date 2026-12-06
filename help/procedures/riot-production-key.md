# Solicitud de Riot Production API Key — SoloGae

Estado de preparación del sitio (https://www.sologae-challenge.cl/) para solicitar una
Production API Key en el Riot Developer Portal, y tareas pendientes antes de enviarla.

Fuentes consultadas (diciembre 2026):
- https://developer.riotgames.com/policies/general
- https://developer.riotgames.com/docs/lol
- https://developer.riotgames.com/docs/faqs
- Guía de verificación de sitio del Developer Portal (`how-to-verify-site`).

---

## 1. Verificación del dominio con `public/riot.txt`

Riot entrega un código al registrar la aplicación. **No crear el archivo con un código
inventado**: el archivo debe contener exactamente el texto entregado por Riot.

1. En el Developer Portal, registrar la aplicación (o abrir *Apps*) e indicar el dominio
   `https://www.sologae-challenge.cl`. Copiar el código de verificación que entrega Riot.
2. Crear `public/riot.txt` con un editor de texto plano:
   - Contenido: **solo** el código, sin espacios, comillas ni saltos de línea extra.
   - Codificación UTF-8 sin BOM (en VS Code: "UTF-8", no "UTF-8 with BOM").
3. Commit + despliegue en Vercel (Next.js sirve `public/` en la raíz del dominio).
4. Comprobar desde un navegador o con `curl -i https://www.sologae-challenge.cl/riot.txt`:
   - Respuesta `200`, `Content-Type: text/plain` y cuerpo idéntico al código.
   - Verificar también que **no** redirija a otra URL (p. ej. sin `www`) ni pida login.
5. En el Developer Portal, pulsar *Verify* / enviar el dominio en el formulario.
6. Una vez verificado, Riot indica que el archivo puede retirarse; conservarlo no expone
   información sensible. Si se retira, hacerlo en un commit aparte.

Notas:
- `middleware.ts` solo aplica a `/api/*`, así que no interfiere con `/riot.txt`.
- El dominio con `www` es el que se debe declarar y verificar (es el que publica el sitio).

---

## 2. Información legal pendiente de confirmar (administración)

Las páginas `/terminos-y-condiciones`, `/politica-de-privacidad` y `/reglamento` se
redactaron solo con información confirmada. Falta definir:

- [ ] **Canal de contacto oficial** (correo o enlace). Configurar `NEXT_PUBLIC_CONTACT_URL`
      (y opcionalmente `NEXT_PUBLIC_CONTACT_LABEL`) en Vercel y redeploy. Hasta entonces
      las páginas muestran "se publicará en esta sección".
- [ ] **Responsable del tratamiento**: nombre (persona u organización) y país a indicar en
      la política de privacidad.
- [ ] **Legislación aplicable** (p. ej. Ley 19.628 de Chile) y si se desea mencionarla.
- [ ] **Datos solicitados fuera del sitio en la inscripción** (contacto, pago, RUT, etc.),
      quién los guarda y por cuánto tiempo.
- [ ] **Plazo de conservación** de los datos tras cada edición (hoy no hay borrado
      automático; existe `scripts/sql/reset-sologae2.sql`, de ejecución manual).
- [ ] **Titularidad de la marca SoloGae** (los términos dicen "sus respectivos titulares").
- [ ] Revisión de los textos por la administración (y asesoría legal si se estima necesaria).

## 3. Reglamento: información faltante

- [ ] Procedimiento de inscripción, medios de pago y fecha de cierre de inscripciones.
- [ ] Restricciones de Elo (límites exactos y en qué momento se verifican).
- [ ] Servidores admitidos.
- [ ] Etapas del sistema progresivo de advertencias y suspensiones.
- [ ] Categorías de premios, montos o porcentajes y criterio de asignación de cada una.
- [ ] Criterio de desempate y qué ocurre con jugadores retirados o sancionados.
- [ ] Número mínimo de participantes y qué ocurre si no se alcanza.

---

## 4. Requisitos de competición a validar con Riot

Políticas de torneos (General Policies → Tournament Policies). Los torneos deben:

| Requisito de Riot | Estado en SoloGae 2 |
|---|---|
| Destinar **al menos el 70 % de las inscripciones** al pozo de premios | ⚠️ **Revisar.** La tarjeta "Pozo del torneo" de Inicio calcula `jugadores activos × $10.000` (`app/page.tsx`, `PRICE_PER_PLAYER`), con inscripción de $15.000 → 66,7 %. No se modificó (fuera de alcance); la organización debe confirmar el pozo real y ajustar el cálculo si corresponde. |
| Tener **al menos 20 participantes** | Pendiente de confirmar. |
| Condiciones de victoria **justas y transparentes** | Pendiente: publicar categorías y criterios de premios en `/reglamento`. |
| **Sin apuestas** ni gambling | Cumple: la "Predicción de ganador" es informativa, sin apuestas. Mantenerlo así. |
| Cumplir las políticas de monetización (cobro de inscripción permitido; acceso gratuito para jugadores) | Cumple: el sitio es gratuito; solo se cobra la inscripción. |

Otros puntos a revisar:
- **Varios servidores**: el reglamento admite jugadores de distintos servidores, pero la
  aplicación consulta rango y partida en vivo solo en `la2` (LAS) y partidas vía `americas`.
  Jugadores de otros servidores no tendrían datos correctos. Definir servidores admitidos
  y adaptar la ingesta antes del inicio (cambio de lógica, fuera de este requerimiento).
- **Partidas en vivo (spectator)**: la sección Torneos (`/live`) está oculta, pero
  `/api/riot/live-games` y `/api/riot/active-game` siguen públicos y el ranking muestra el
  indicador "jugando en vivo". La política de LoL prohíbe mostrar información de la partida
  que el jugador no conocería y que dé ventaja competitiva; revisar antes de reactivar `/live`.
- **Rankings alternativos**: Riot prohíbe crear alternativas al ranking oficial (calculadoras
  de MMR/ELO). El ranking de SoloGae ordena por el rango oficial; la predicción usa una
  fórmula propia (rango + winrate). Describirla en la solicitud como estadística de la
  competición, no como sistema de ranking.
- **Uso actual de la Development Key en un sitio público**: las claves de desarrollo y
  personales no están autorizadas para productos públicos. El sitio ya es público, así que
  conviene enviar la solicitud cuanto antes.

---

## 5. Checklist de políticas de Riot

- [x] Aviso legal oficial (boilerplate) visible en todas las páginas (footer), en inglés y
      con traducción al español.
- [x] SoloGae no se presenta como oficial, patrocinado ni respaldado por Riot.
- [x] Términos y condiciones públicos: `/terminos-y-condiciones`.
- [x] Política de privacidad pública: `/politica-de-privacidad`.
- [x] Clave de Riot solo en el servidor, enviada en el header `X-Riot-Token`.
- [x] Sitio con HTTPS y acceso gratuito, sin login.
- [x] Riot IDs (no summoner names) en la interfaz.
- [x] Manejo de 429 con `Retry-After` en la ingesta; caché y concurrencia limitada (4) en
      consultas on-demand.
- [x] Endpoints públicos limitados a participantes registrados (sin proxy abierto a Riot).
- [ ] Dominio verificado con `riot.txt` (sección 1).
- [ ] Canal de contacto configurado.
- [ ] Reglamento completo (premios, criterios, Elo) y requisito del 70 % confirmado.
- [ ] Producto registrado en el Developer Portal con descripción del caso de uso.

## 6. Tareas antes de solicitar la Production Key

1. Completar los puntos legales (sección 2) y configurar el contacto.
2. Completar el reglamento (sección 3) y confirmar el requisito del 70 % (sección 4).
3. Desplegar estos cambios en producción y revisar el footer y las páginas legales en
   escritorio y móvil.
4. Registrar la app en el Developer Portal: descripción, URL del sitio, flujos de uso,
   endpoints de Riot utilizados (account-v1, league-v4, match-v5, spectator-v5) y volumen
   estimado de llamadas (participantes × frecuencia de ingesta/snapshot).
5. Verificar el dominio con `riot.txt` (sección 1).
6. Tras recibir la clave: actualizar `RIOT_API_KEY` en Vercel y redeploy. Revisar el
   espaciado de la ingesta (`DEFAULT_MIN_INTERVAL_MS` en `src/lib/ingest/riotClient.ts`,
   pensado para la dev key) según los nuevos límites.
