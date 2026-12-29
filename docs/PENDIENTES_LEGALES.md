# Pendientes legales y administrativos (actualizado en el ciclo 5)

Revisión: 2026-12-08. Consolida este documento con `docs/DECISIONES_PENDIENTES_ORGANIZACION.md`
(RF-130). Allí está el detalle de cada punto y su estado; aquí, solo lo que **sigue pendiente** y un
registro breve de lo resuelto.

> Términos y privacidad publican decisiones confirmadas por la organización, pero **no afirman
> cumplimiento normativo** y se recomienda una revisión jurídica (punto 3). No se inventaron nombre
> legal, identificación, domicilio ni correo.

## 1. Resuelto en el ciclo 5 (ya publicado)

| Tema | Decisión | Dónde |
|---|---|---|
| Fechas | 15-ene-2027 00:00 → 16-feb-2027 00:00 exclusivo (America/Santiago), 32 días | Reglamento §1 |
| Cuentas | Una cuenta propia; sin Elo mínimo; máximo Maestro 100 LP (historial de la principal); cuenta principal obligatoria y revisión individual; cuenta nueva recomendada, o secundaria/existente ≤ Platino 1 | Reglamento §2 |
| Servidores | Todos los compatibles, ranking único | Reglamento §1–2 |
| Inscripción y pagos | Google Forms; sin inscripciones tardías; transferencia o PayPal (extranjeros); pozo confirmado al inicio; sin datos bancarios publicados | Reglamento §3 |
| Devoluciones | Total antes del inicio (retiro, rechazo, cancelación); ninguna después del inicio | Reglamento §3 |
| Suspensiones | Partidas iniciadas durante la suspensión no cuentan; no se borran; rango y LP según Riot | Reglamento §4 y §9 |
| Premios | Especialista ≥ 50 partidas con el campeón; desempates del Campeón; acumulación; premio sin ganador; premios compartidos; empates de Perseverancia | Reglamento §5–7 |
| Responsable | Persona natural que organiza SoloGae | Términos §1, privacidad §1 |
| Retirados | Sus perfiles siguen visibles | Privacidad §4 |
| Contacto | Mensajes: 12 meses tras resolver la consulta; meta interna de 5 días hábiles, respetando el plazo legal | Privacidad §6–7 |
| Proveedores | Riot, Twitch, Vercel, Neon, Google Forms, Resend (cuando se habilite) y PayPal | Privacidad §5 |

Discrepancias anteriores cerradas: cuenta de competición (habitual vs. nueva), horas de inicio y cierre,
efecto de suspensiones, acumulación, premio sin ganador, devoluciones y desempates no contemplados.

## 2. Sigue pendiente de la organización

| Pendiente | Tipo | Observación |
|---|---|---|
| Datos de identidad del responsable (nombre o medio de contacto adicional) | Decisión | Solo si se decide publicarlos. Hoy se publica "persona natural" y el formulario de contacto |
| Nombres de Riot ID de **otros jugadores** de cada partida (personas ajenas al torneo) | Decisión + jurídico | Siguen guardándose y mostrándose como antes. Alternativa técnica disponible: dejar de mostrarlos |
| Plazo de conservación de datos de otros jugadores y del histórico | Decisión | Estrategia futura documentada en `docs/RETENCION_HISTORICA.md` (RF-129); **no implementada** |
| Activar el formulario de contacto (Resend) | Configuración | `docs/CONFIGURACION_CONTACTO.md`. Hasta entonces, el canal de privacidad no está operativo (aviso legítimo visible en `/contacto`) |
| Fechas en Vercel | Configuración | `NEXT_PUBLIC_EVENT_START=2027-01-15T00:00:00-03:00`, `NEXT_PUBLIC_EVENT_END=2027-02-16T00:00:00-03:00` (`docs/CONFIGURAR_EDICION.md`). No se modificó Vercel ni `.env` |
| Pagos confirmados al inicio | Configuración | Registrar los pagos verificados para pasar de pozo estimado a confirmado |
| Migraciones RF-75 / RF-78 y tablas de RF-71 en producción | Configuración (con autorización) | Sin ellas, el sitio funciona: suspensiones y resoluciones simplemente no se aplican |

## 3. Revisión jurídica recomendada

- Bases de licitud de cada finalidad (la versión breve de privacidad no las detalla).
- Transferencias internacionales (los proveedores procesan datos fuera de Chile).
- Tratamiento de datos de terceros (jugadores ajenos al torneo).
- Fecha de vigencia y obligaciones de la Ley 21.719 (modifica la Ley 19.628) para un organizador persona natural.
- Texto general de términos y privacidad.

## 4. Riot Games — situación documentada (RF-130)

Políticas revisadas en el ciclo 4: <https://developer.riotgames.com/policies/general> y *LoL Esports
Community Competition Guidelines*. **Ninguna afirmación del sitio indica que SoloGae esté aprobado
por Riot.**

- **Naturaleza del evento:** competición entre amigos. La organización decidió realizarla **aunque haya
  menos de 20 participantes**. La política de torneos de 2025 menciona un mínimo de 20; las guías
  comunitarias de 2026 no fijan topes. Queda registrada la decisión y la discrepancia; no se presenta
  como cumplimiento.
- **Clave de producción:** la organización tiene la **intención** de solicitar una Production API Key.
  Solicitarla **no equivale a autorización**: hasta obtenerla no se afirma ningún estado ante Riot.
- **Sin elusión:** no se implementan mecanismos para eludir límites ni políticas de Riot y **no se
  automatiza la renovación de claves de desarrollo**.
- **Respaldo manual:** si la API no está disponible o la clave expira, la organización actualiza los
  datos manualmente con los procedimientos existentes y el sitio muestra la última información
  disponible.
- **Aviso legal:** texto oficial visible en el footer de todas las páginas (sin cambios).
- **Pozo:** 100 % de las inscripciones (compatible con el mínimo del 70 % de la política de 2025).
- **Predicción y desanonimización:** revisar en la solicitud de la clave que la predicción no se
  interprete como calculadora de MMR, y el uso de nombres de otros jugadores (punto 2).
