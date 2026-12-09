# Pendientes legales y administrativos (ciclo 4)

Decisiones que **no** se inventaron en el código ni en los textos publicados. Cada punto indica dónde
aparece hoy como "pendiente" y qué hay que hacer para cerrarlo. Revisión: 2026-12-08.

> Los textos de términos y privacidad son una base de trabajo y requieren **revisión jurídica y
> administrativa** antes de su publicación definitiva. No afirman cumplimiento normativo.

## 1. Responsable del tratamiento y organización

| Pendiente | Dónde se muestra | Acción |
|---|---|---|
| Nombre o razón social del responsable, RUT o identificación, domicilio o correo para privacidad | Privacidad §1, Términos §1 (aviso "pendiente") | La organización define quién es el responsable (persona natural o jurídica) y publica sus datos |
| Representante, si corresponde | — | Revisión jurídica |

## 2. Reglamento — condiciones de la competición

| Pendiente | Estado actual | Observación |
|---|---|---|
| **Requisitos de la cuenta de competición** | Reglamento §2: pendiente | **Discrepancia detectada:** el reglamento anterior decía "No es obligatorio utilizar una cuenta nueva", pero una versión posterior del formulario de inscripción exige una cuenta nueva o sin clasificar durante una temporada completa. No se resolvió: la organización debe elegir una y publicarla en ambos lugares |
| **Elo máximo** | Reglamento §2 y §9: pendiente | No se fijó ningún valor |
| **Horas exactas de inicio y cierre**, y si el 15-feb-2027 está incluido | Reglamento §1: pendiente | Las fechas efectivas del ranking las definen `NEXT_PUBLIC_EVENT_START/END`; no se modificaron |
| Servidores admitidos | Reglamento §2: se listan los técnicamente compatibles y se indica que la organización confirma | Confirmar la lista oficial |
| **Efecto de las suspensiones sobre las partidas** (ya jugadas / jugadas durante la suspensión) | Reglamento §9 | — |
| **Acumulación de premios** por una misma persona | Reglamento §9 | — |
| **Destino de un premio sin ganador** (p. ej. Perseverancia con < 2 elegibles) | Reglamento §9 | — |
| **Política de devoluciones** de la inscripción | Reglamento §9 | No se inventaron condiciones económicas |
| **Empates no contemplados** (fuera de los desempates confirmados; p. ej. empate que impide identificar al penúltimo en Perseverancia) | Reglamento §9 | El Constante ya tiene sorteo verificable (sin cambios) |
| Procedimiento de inscripción, medios de pago y fecha de cierre de inscripciones | No publicado | Publicar cuando se definan |

## 3. Privacidad (Ley 19.628 y modificaciones de la Ley 21.719)

Fuente oficial: <https://www.bcn.cl/leychile/>. La Ley 21.719 (publicada el 13-dic-2024) modifica la
Ley 19.628; su entrada en vigencia general está prevista para diciembre de 2026, es decir, **coincide
con la preparación de SoloGae 2**. Confirmar fecha exacta y obligaciones aplicables con asesoría jurídica.

| Pendiente | Estado actual |
|---|---|
| **Bases de licitud** por finalidad | Privacidad §3 muestra una propuesta marcada como pendiente de validación (ejecución de la relación con el participante, interés legítimo, consentimiento, solicitud del titular) |
| Interés legítimo para mostrar **datos de otros jugadores** de cada partida (nombre de Riot ID, campeón, equipo) | Propuesto; requiere evaluación. Alternativa técnica: dejar de guardar/mostrar esos nombres |
| **Plazos de conservación**: datos del torneo, historial de otros jugadores, sanciones, mensajes de contacto en el buzón | Privacidad §7: pendiente. Hoy no existe eliminación automática |
| **Transferencias internacionales** (Vercel, Neon, Resend, Riot, Twitch procesan fuera de Chile) | Privacidad §5: pendiente de revisión |
| **Canal efectivo para ejercer derechos** | El canal previsto es `/contacto` (motivo "Privacidad y datos personales"). **Hoy está deshabilitado** hasta configurar Resend (`docs/CONFIGURACION_CONTACTO.md`). Antes de tratar datos personales reales debe estar operativo |
| Plazo de respuesta a solicitudes de derechos | No publicado |
| Datos de inscripción recogidos fuera del sitio (formulario externo: proveedor, datos, cuenta principal, pago, conservación) | Privacidad §2: pendiente |
| Perfiles de participantes **retirados o inactivos**: `/api/player/history` y `/api/player` responden aunque `active = false` | Se documentó como "historial visible" en privacidad §4 y reglamento §8. Decidir si un participante dado de baja debe dejar de ser consultable (RF-109) |

## 4. Riot Games — políticas oficiales

Revisado el 2026-12-08: <https://developer.riotgames.com/policies/general> (fecha de la página: 29-may-2025)
y *LoL Esports Community Competition Guidelines* (3-ago-2026), enlazadas desde la política de torneos
de Norteamérica. **Ninguna afirmación del sitio indica que SoloGae esté aprobado por Riot.**

| Tema | Lo que dicen las políticas | Situación de SoloGae | Estado |
|---|---|---|---|
| Aviso legal | Debe publicarse el texto oficial "en un lugar fácilmente visible para los jugadores" (*readily visible*) | Footer: texto oficial en inglés siempre visible (compacto, sin desplegable) + traducción al español. Sin duplicarlo en términos | Cumplido de forma conservadora. Pendiente: confirmar con Riot si un desplegable o solo la traducción serían aceptables (no se asumió) |
| Torneos con inscripción | Las inscripciones pagadas son una forma de monetización aceptada; requieren producto *Approved* o *Acknowledged* y un acceso gratuito para jugadores | El sitio es gratuito; la inscripción pagada es del torneo | **Pendiente:** registrar el producto y obtener el estado requerido antes de cobrar inscripciones |
| Pozo | Política de torneos (2025): destinar **al menos el 70 %** de las inscripciones al pozo | El pozo es pagos × $15.000 (100 % de las inscripciones) | Compatible según el cálculo actual |
| Participantes | Política de torneos (2025): **al menos 20 participantes** | No hay mínimo definido en el reglamento | **Discrepancia potencial:** si se inscriben menos de 20, revisar con Riot. No se cambió el reglamento |
| Límites de premios / inscripción | Guías comunitarias (2026): sin topes fijos; actuar razonablemente, sin prácticas engañosas; aviso opcional por formulario de visibilidad | — | Considerar registrar el evento en el formulario de visibilidad |
| Conflicto entre documentos | La guía 2026 elimina topes pero no menciona el 70 % ni los 20 participantes de la política 2025 | — | Interpretación conservadora: cumplir ambos. Confirmar con Riot |
| Sistemas de ranking alternativos | Prohibido crear alternativas a sistemas oficiales (calculadoras de MMR/Elo) | El ranking usa el rango y LP oficiales. La "predicción del ganador" combina rango, win rate y snapshots | Revisar en la solicitud de Production Key que la predicción no se interprete como calculadora de MMR |
| Desanonimización | No identificar a jugadores que no puedan identificarse razonablemente | Se muestran nombres de Riot ID de los 10 jugadores de cada partida (visibles también en el cliente del juego). PUUID ya no se publica (RF-109) | Revisar en la solicitud |
| Production API Key | Registro y auditoría en el Developer Portal; nuevas funciones requieren auditoría | — | Pendiente. No se leyeron los *Developer Terms* (privacidad/retención): revisarlos antes de solicitar |
| Uso de marca | Sin logos de Riot ni marca LoL Esports; no presentarse como oficial | Cumplido (aviso + "no es un evento oficial") | — |

## 5. Discrepancias detectadas

1. Cuenta de competición: "cuenta habitual permitida" (reglamento anterior) vs. "cuenta nueva o sin clasificar" (formulario posterior).
2. Mínimo de 20 participantes de la política de torneos de Riot vs. ausencia de mínimo en el reglamento.
3. Política de torneos 2025 (70 % / 20 participantes) vs. guías comunitarias 2026 (sin topes).
4. Canal de privacidad declarado (`/contacto`) vs. formulario aún deshabilitado.
5. Variables `NEXT_PUBLIC_CONTACT_URL/LABEL` (ciclos anteriores) ya no se usan: el contacto es `/contacto`. Pueden quitarse de `.env.example` cuando la organización lo decida.

## 6. Puntos que requieren revisión jurídica

- Términos y condiciones completos (en especial §3 uso permitido, §7 disponibilidad) — sin exenciones absolutas ni renuncias de derechos.
- Política de privacidad completa: responsable, bases de licitud, transferencias, conservación, derechos y plazos.
- Tratamiento de datos de terceros (jugadores ajenos al torneo).
- Condiciones económicas: devoluciones, premios sin ganador, acumulación.
- Uso de la casilla "He leído la política de privacidad": se usa solo como constancia de información para responder la consulta, no como consentimiento genérico.
