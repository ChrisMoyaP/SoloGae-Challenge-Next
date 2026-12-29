# Decisiones de la organización — SoloGae 2 (estado tras el ciclo 5)

> Inventario consolidado al 2026-12-08 (rama `feature/legal-y-contacto`, sin commit).
> Fuentes revisadas: páginas públicas (`/reglamento`, `/terminos-y-condiciones`, `/politica-de-privacidad`,
> `/contacto`, footer, Inicio `/`, Desafíos `/stats`, ranking, perfiles), constantes (`src/constants/*`),
> `docs/PENDIENTES_LEGALES.md`, `docs/TAREAS_PENDIENTES.md`, `docs/INFORME_EJECUCION.md`,
> `docs/CONFIGURAR_EDICION.md`, `docs/MIGRACIONES.md`, `docs/CONFIGURACION_CONTACTO.md`.
>
> **Actualización ciclo 5 (2026-12-08):** la organización respondió la mayoría de los puntos. Las
> respuestas están aplicadas en el reglamento, los términos, la privacidad y la asignación de premios.
> Cada punto indica ahora su estado. **Solo siguen pendientes:** C1 (parcial: datos de identidad, si se
> decide publicarlos), C2, C3 (parcial), C7, C8, C9, C10 y las configuraciones D1–D4.
>
> Los números de línea son aproximados (pueden moverse al editar).

## Estado tras el ciclo 5

| Punto | Estado | Dónde se aplicó |
|---|---|---|
| A1 Horas de inicio y cierre | RESUELTO | `OFFICIAL_EVENT_PERIOD`, reglamento §1 |
| A2 Elo máximo | RESUELTO | Reglamento §2 |
| A3 Cuenta de competición | RESUELTO | Reglamento §2 |
| A4 Cuenta principal | RESUELTO | Reglamento §2–3 |
| A5 Servidores | RESUELTO | Reglamento §1–2 |
| A6 Especialista: mínimo 50 | RESUELTO | `SPECIALIST_MIN_CHAMPION_GAMES`, Desafíos, reglamento §6 |
| A7 Inscripción y pagos | RESUELTO | Reglamento §3 |
| B1 Suspensiones | RESUELTO | `src/lib/suspensions.ts`, reglamento §4 y §9 |
| B2 Acumulación de premios | RESUELTO | `src/lib/prizeAllocation.ts`, reglamento §7 |
| B3 Premio sin ganador | RESUELTO | `computeFinalAmounts`, reglamento §5 |
| B4 Devoluciones | RESUELTO | Reglamento §3 |
| B5 Desempate Campeón | RESUELTO | `compareChampion`, ranking, reglamento §6 |
| B6 Premio compartido | RESUELTO | `computeFinalAmounts`, reglamento §5 |
| B7 Empate Perseverancia | RESUELTO | `computePerseverance`, reglamento §6 |
| C1 Responsable | PARCIAL | Términos §1, privacidad §1 |
| C2 Otros jugadores de cada partida | PENDIENTE | — |
| C3 Conservación | PARCIAL | Privacidad §6, `docs/RETENCION_HISTORICA.md` |
| C4 Perfiles de retirados | RESUELTO | Privacidad §4 |
| C5 Plazo de respuesta | RESUELTO | Privacidad §7 |
| C6 Menos de 20 participantes | RESUELTO | `docs/PENDIENTES_LEGALES.md` |
| C7 Clave de producción de Riot | PENDIENTE | — |
| C8–C10 Revisión jurídica | PENDIENTE | — |
| D1–D4 Configuraciones | PENDIENTE | Requieren acción manual de la organización |

## Tipos de punto

| Marca | Significado |
|---|---|
| **[DECISIÓN]** | Pregunta que debe responder la organización |
| **[CONFIGURACIÓN]** | Acción que la organización debe realizar (Vercel, Resend, Riot…) |
| **[JURÍDICO]** | Requiere revisión de un abogado; la organización no puede cerrarlo sola |
| **[TÉCNICO]** | Puede resolverse sin consultar (solo requiere autorización para ejecutarlo) |

## Índice

**A. Reglas y requisitos del torneo**
- A1 Horas de inicio y cierre (y si el 15-feb está incluido)
- A2 Elo máximo
- A3 Cuenta de competición: habitual o nueva / sin clasificar
- A4 Cuándo se exige declarar la cuenta principal
- A5 Servidores admitidos
- A6 Especialista (OTP): mínimo de partidas con el campeón
- A7 Procedimiento de inscripción, pago y cierre de inscripciones

**B. Premios, desempates y sanciones**
- B1 Efecto de una suspensión sobre las partidas
- B2 Acumulación de premios
- B3 Destino de un premio sin ganador
- B4 Política de devoluciones
- B5 Desempate del Campeón general
- B6 "Empate compartido" en Mejor Racha, Especialista y Mejor KDA
- B7 Empate que impide identificar al penúltimo (Perseverancia)

**C. Privacidad, términos y decisiones administrativas**
- C1 Identificación del responsable
- C2 Nombres de otros jugadores de cada partida
- C3 Plazos de conservación
- C4 Perfiles de participantes retirados o descalificados
- C5 Plazo de respuesta a solicitudes de privacidad
- C6 Mínimo de 20 participantes (política de Riot)
- C7 Registro del producto en Riot antes de cobrar inscripciones
- C8 Bases de licitud
- C9 Transferencias internacionales
- C10 Revisión jurídica general de términos y privacidad

**D. Configuraciones técnicas pendientes**
- D1 Activar el formulario de contacto
- D2 Fechas y horas del torneo en Vercel
- D3 Pagos confirmados (pozo estimado → confirmado)
- D4 Migraciones RF-75 / RF-78 en producción
- D5 a D9 Tareas técnicas que no requieren respuesta

**E. Elementos revisados que NO requieren respuesta**

---

# A. Reglas y requisitos del torneo

## A1 — Horas exactas de inicio y cierre del torneo **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#informacion-general` | 1. Información general (recuadro bajo la tabla) | `app/reglamento/page.tsx` | 63–65 |
| Reglamento | `/reglamento#pendientes` | 9. Decisiones pendientes | `app/reglamento/page.tsx` | 284 |
| Documento interno | — | "Pendiente de definición" | `docs/CONFIGURAR_EDICION.md` | 28–33 |
| Documento interno | — | §2 | `docs/PENDIENTES_LEGALES.md` | — |

**Texto actual**
- §1: «Las horas exactas de inicio y cierre las confirmará la organización antes del comienzo.»
- §9: «Horas exactas de inicio y cierre.»
- La tabla del §1 publica «Inicio: 15 de enero de 2027» y «Finalización: 15 de febrero de 2027», sin hora.

**Preguntas**
1. ¿A qué hora (hora de Chile) empieza el torneo el 15 de enero de 2027?
2. ¿El 15 de febrero de 2027 está incluido? Es decir, ¿cuentan las partidas que empiezan ese día?

**Alternativas**
| Opción | Periodo | Valor técnico (`NEXT_PUBLIC_EVENT_START` / `_END`) |
|---|---|---|
| a) 15-feb incluido (recomendado) | 15-ene 00:00 → 15-feb 23:59 h | `2027-01-15T00:00:00-03:00` / `2027-02-16T00:00:00-03:00` |
| b) Termina al empezar el 15-feb | 15-ene 00:00 → 14-feb 23:59 h | `2027-01-15T00:00:00-03:00` / `2027-02-15T00:00:00-03:00` |
| c) Otra hora (p. ej. inicio a las 12:00) | Según respuesta | Según respuesta |

**Consecuencias**
- Define qué partidas son válidas.
- Define la ventana de "últimos 7 días" de Perseverancia y los días que cuentan para El Constante.
- Define cuándo se cierra el ranking.
- Una partida cuenta según su **hora de inicio**.
- En enero y febrero Chile continental usa UTC−3.

**Recomendación**
- Opción a): es la lectura natural de «finaliza el 15 de febrero».
- Publicarla como «15 de enero de 2027, 00:00 h – 15 de febrero de 2027, 23:59 h (hora de Chile)».

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-115). Inicio 15-ene-2027 00:00; último día incluido 15-feb-2027; fin exclusivo 16-feb-2027 00:00 (America/Santiago); 32 días. Valores para Vercel documentados en `docs/CONFIGURAR_EDICION.md` (no aplicados: ver D2).

---

## A2 — Elo máximo permitido **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#requisitos` | 2. Requisitos de participación (recuadro) | `app/reglamento/page.tsx` | 85–88 |
| Reglamento | `/reglamento#pendientes` | 9. Decisiones pendientes | `app/reglamento/page.tsx` | 282 |

**Texto actual**
- §2: «Pendiente de confirmación por la organización: el **Elo máximo** permitido y si la cuenta de competición puede ser la cuenta habitual del jugador o debe ser una cuenta nueva o sin clasificar.»
- §2 también dice: «No hay Elo mínimo para participar.»
- §9: «Elo máximo permitido.»

**Preguntas**
1. ¿Existe un Elo máximo?
2. Si existe:
   - ¿cuál es?
   - ¿sobre qué cuenta se mide (la de competición o la principal)?
   - ¿en qué momento se mide (rango actual al inscribirse, mejor rango de la temporada anterior o pico histórico)?

**Alternativas**
- a) Sin Elo máximo.
- b) Tope de liga (p. ej. "hasta Esmeralda I"), medido en la cuenta principal al momento de la inscripción.
- c) Tope de liga, medido según el mejor rango de la temporada anterior.

**Consecuencias**
- **a)** Más participación, pero menos equidad.
- **b) y c)**
  - Exigen revisar manualmente cada cuenta al inscribirse: el sitio no valida topes.
  - Superar el tope durante el torneo (subir de rango jugando) no debería descalificar, salvo que se decida lo contrario.
  - Requiere que la cuenta principal sea obligatoria (ver A4).

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-114). Sin Elo mínimo. Elo máximo: Maestro 100 LP, evaluado sobre el historial de la cuenta principal.

---

## A3 — Cuenta de competición: ¿habitual o nueva / sin clasificar? **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#requisitos` | 2. Requisitos de participación (recuadro) | `app/reglamento/page.tsx` | 85–88 |
| Reglamento | `/reglamento#pendientes` | 9. Decisiones pendientes («Requisitos definitivos de la cuenta de competición.») | `app/reglamento/page.tsx` | 283 |
| Documento interno | — | §2 y §5.1 (discrepancia) | `docs/PENDIENTES_LEGALES.md` | — |

**Texto actual**
Es el mismo recuadro de A2: «…si la cuenta de competición puede ser la cuenta habitual del jugador o debe ser una cuenta nueva o sin clasificar.»

**Discrepancia detectada**
- El reglamento anterior decía «No es obligatorio utilizar una cuenta nueva».
- Una versión posterior del formulario de inscripción exige «cuenta nueva o sin clasificar durante una temporada completa».

**Pregunta**
¿La cuenta de competición puede ser la cuenta habitual del jugador, o debe ser nueva o sin clasificar?

**Alternativas**
- a) Cualquier cuenta, incluida la habitual.
- b) Cuenta nueva o sin clasificar durante al menos una temporada completa.
- c) Cualquier cuenta, siempre que cumpla el Elo máximo (A2).

**Consecuencias**
- **b)**
  - Todos parten desde cero: más equidad.
  - Las cuentas sin partidas de clasificación aparecen al final del ranking como «Sin clasificar» hasta completar sus primeras partidas.
- **a)**
  - Favorece a jugadores de mayor nivel salvo que exista tope (A2).
- Cualquiera de las tres obliga a alinear el formulario de inscripción externo con el reglamento.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-114). Se recomienda cuenta nueva; también cuenta secundaria o existente que no supere Platino 1 al inscribirse. La cuenta principal puede ser la de competición tras evaluación individual. Una cuenta de competición propia por participante; prohibido compartirla.

---

## A4 — ¿Cuándo se exige declarar la cuenta principal? **[DECISIÓN]** (depende de A2 y A3)

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#requisitos` | 2. Requisitos de participación | `app/reglamento/page.tsx` | 71–75 |
| Privacidad | `/politica-de-privacidad#datos` | 2. Datos que tratamos | `app/politica-de-privacidad/page.tsx` | 99–102 |

**Texto actual**
- Reglamento: «Cuando la organización lo solicite, el participante informa también su **cuenta principal**, para revisar la elegibilidad.» y «La organización revisa la elegibilidad de cada cuenta antes de aceptar la inscripción.»
- Privacidad: «La cuenta principal y los datos de pago que la organización pueda solicitar durante la inscripción no se guardan en este sitio.»

**Pregunta**
¿Declarar la cuenta principal es obligatorio para todos, o solo cuando la organización lo pide?

**Alternativas**
- a) Obligatoria para todos.
- b) Solo a solicitud (texto actual).

**Consecuencias**
- Si hay Elo máximo (A2) o se exige cuenta nueva (A3), la opción a) es la única forma práctica de verificarlo.
- La cuenta principal no se guarda en el sitio en ningún caso; solo cambia lo que pide el formulario externo.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-114). Declarar la cuenta principal es obligatorio en la inscripción. Revisión individual por la organización, sin validación automática.

---

## A5 — Servidores admitidos **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#informacion-general` | 1. Información general (fila «Servidores») | `app/reglamento/page.tsx` | 58 |
| Reglamento | `/reglamento#requisitos` | 2. Requisitos de participación | `app/reglamento/page.tsx` | 79–82 |
| Constante | — | Lista técnica de servidores | `src/constants/regions.ts` | 27–49 |

**Texto actual**
- §1: «Se puede participar desde distintos servidores».
- §2: «La plataforma puede seguir cuentas de estos servidores: LAS, LAN, NA, BR, EUW, EUNE, TR, RU, ME, KR… La organización confirma en la inscripción qué servidores se admiten.»

**Pregunta**
¿Qué servidores se admiten oficialmente en SoloGae 2?

**Alternativas**
- a) Solo LAS.
- b) LAS y LAN.
- c) Servidores de América (LAS, LAN, NA, BR).
- d) Todos los que el sitio soporta.

**Consecuencias**
- Hay un único ranking para todos los servidores. Comparar ligas entre servidores de distinto nivel puede considerarse poco equitativo.
- **a) y b)** simplifican la revisión.
- El sitio ya soporta todos; restringir solo cambia el texto y la revisión de inscripciones.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-114). Todos los servidores compatibles; un único ranking.

---

## A6 — Especialista (OTP): mínimo de partidas con el campeón **[DECISIÓN]** (solicitado para revisión)

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#categorias` | 5. Categorías de premios › Especialista (OTP) | `app/reglamento/page.tsx` | 161–168 |
| Desafíos | `/stats` | Tarjeta "Especialista (OTP)" (descripción e ⓘ) | `src/constants/prizes.ts` | 104–117 |
| Cálculo | — | `bestSpecialistChampion` y clasificación | `src/lib/challenges.ts` | 67–, 219–221 |

**Texto actual**
- Reglamento: «Gana quien obtenga más victorias con un mismo campeón. No hay que declarar el campeón de antemano ni jugar un mínimo de partidas con él.»
- Desafíos: «Mayor cantidad de victorias con un mismo campeón. Desempates: win rate y luego KDA acumulado con ese campeón.»

**Pregunta**
¿Se mantiene que no hay mínimo de partidas con el campeón, o se fija uno?

**Alternativas**
| Opción | Consecuencia funcional |
|---|---|
| a) Sin mínimo (regla actual) | Sin cambios. El criterio ya premia el volumen: para tener más victorias hay que jugar muchas partidas con ese campeón |
| b) Mínimo de N partidas con el campeón | Cambio en `src/lib/challenges.ts` y pruebas. Afecta sobre todo al desempate por win rate (evita que pocas partidas den un 100 %) |
| c) Mínimo general de partidas válidas (como Mejor KDA, 101) | Excluye a quien juegue poco en total. Mismo tipo de cambio |
| d) Declarar el campeón al inscribirse | Requiere un dato nuevo de inscripción y un cambio mayor. No recomendado |

**Recomendación técnica**
- a) o b).
- Si se elige b), conviene un número bajo, ya que el ganador natural acumulará muchas partidas igualmente.
- **No se ha modificado** la regla ni su implementación.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-116). Mínimo 50 partidas válidas con el mismo campeón. Desempates: win rate → KDA con ese campeón → premio compartido.

---

## A7 — Procedimiento de inscripción, pago y cierre de inscripciones **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Privacidad | `/politica-de-privacidad#datos` | 2. Datos que tratamos (recuadro) | `app/politica-de-privacidad/page.tsx` | 103–106 |
| Reglamento | `/reglamento#informacion-general` | 1. Información general («Recolección de pagos: desde el 10 de enero de 2027») | `app/reglamento/page.tsx` | 55 |
| Documento interno | — | §2 «Procedimiento de inscripción, medios de pago…» | `docs/PENDIENTES_LEGALES.md` | — |

**Texto actual**
- Privacidad: «Si la inscripción se realiza mediante un formulario externo, aquí se indicará qué datos recoge, qué servicio se utiliza y cuánto tiempo se conservan.»

**Preguntas**
1. ¿Cómo se inscribe un participante (servicio y formulario)?
2. ¿Qué datos pide ese formulario?
3. ¿Cuál es el medio de pago?
4. ¿Cuándo cierran las inscripciones?
5. ¿Se admiten inscripciones con el torneo ya iniciado?

**Alternativas para el cierre**
- a) Antes del 15-ene.
- b) Hasta una fecha intermedia.
- c) Abiertas todo el torneo.

**Consecuencias**
- La privacidad debe describir el formulario externo: proveedor, datos y conservación.
- Admitir inscripciones tardías no cambia el cálculo: se cuentan todas las partidas válidas del periodo desde el inicio. Aun así, es una desventaja para quien entra tarde.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-124). Inscripción por Google Forms (cuenta principal obligatoria); inscripción y pago antes del inicio; sin inscripciones tardías; pago por transferencia o PayPal (extranjeros); pozo confirmado al inicio. Datos bancarios no se publican.

---

# B. Premios, desempates y sanciones

## B1 — Efecto de una suspensión sobre las partidas **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#sanciones` | 7. Sanciones (tabla: «Reincidencia: Suspensión de un día») | `app/reglamento/page.tsx` | 247–262 |
| Reglamento | `/reglamento#pendientes` | 9. Decisiones pendientes | `app/reglamento/page.tsx` | 285 |
| Desafíos | `/stats` | ⓘ de cada categoría › Requisitos | `src/constants/prizes.ts` | 61–62 |

**Texto actual**
- §9: «Efecto de las suspensiones sobre las partidas.»
- Desafíos: «No estar retirado ni descalificado y conservar el derecho a premios. Una suspensión, por sí sola, no quita la elegibilidad.»

**Pregunta**
Si un participante juega durante una suspensión, ¿esas partidas cuentan para las categorías de premios?

**Alternativas**
| Opción | Consecuencia funcional |
|---|---|
| a) Cuentan normalmente (la suspensión es una sanción disciplinaria) | Sin cambios técnicos (comportamiento actual) |
| b) No cuentan para las categorías (Racha, OTP, KDA, Constante, Perseverancia) | Requiere desarrollo: excluir del cálculo las partidas jugadas dentro del periodo de suspensión. El ranking por liga y LP no puede "descontar" partidas, ya que viene de Riot |
| c) No debe jugar; si juega, se aplica una sanción mayor | Sin cambio de cálculo; regla disciplinaria |

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-123). Las partidas iniciadas durante una suspensión no cuentan para nada competitivo; no se borran; rango y LP según Riot. Periodos explícitos de `participant_sanctions` (múltiples y superpuestos).

---

## B2 — ¿Una misma persona puede ganar más de un premio? **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#pendientes` | 9. Decisiones pendientes | `app/reglamento/page.tsx` | 286 |

**Texto actual**
«Si una misma persona puede ganar más de un premio.»

**Pregunta**
¿Se pueden acumular premios?

**Alternativas**
| Opción | Consecuencia funcional |
|---|---|
| a) Sí, puede ganar todos los que obtenga | Sin cambios: hoy cada categoría se calcula por separado |
| b) Máximo uno por persona (se queda el de mayor monto y el siguiente elegible pasa a ganar los demás) | Requiere desarrollo (asignación en cascada) y definir el orden |
| c) Máximo N premios | Igual que b) |

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-118). Orden: Campeón (excluido del resto) → Racha/OTP/KDA (acumulables entre sí) → El Constante (excluye campeón y ganadores individuales) → Perseverancia (excluye a todos). Un premio compartido cuenta como ganado.

---

## B3 — Destino de un premio sin ganador **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#pendientes` | 9. Decisiones pendientes | `app/reglamento/page.tsx` | 287 |
| Desafíos | `/stats` | Perseverancia › ⓘ › Condiciones especiales | `src/constants/prizes.ts` | 141–142 |

**Texto actual**
- §9: «Destino de un premio sin ganador.»
- Desafíos: «…Si al cierre hay menos de dos elegibles, no hay ganador.»

**Pregunta**
Si una categoría queda sin ganador, ¿qué se hace con su monto?

Casos posibles:
- Perseverancia con menos de 2 elegibles.
- Mejor KDA sin nadie con 101 partidas.
- Una categoría sin participantes elegibles.

**Alternativas**
- a) Se reparte en partes iguales entre las demás categorías variables (Racha, OTP, KDA).
- b) Se suma al Campeón general.
- c) Queda para la siguiente edición.
- d) Se devuelve proporcionalmente.

**Consecuencias**
- Cualquiera de ellas cambia la asignación en `src/constants/prizes.ts` y los montos que muestra `/stats`.
- Hoy no hay redistribución.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-119). Se reparte en partes iguales entre Racha, OTP y KDA con ganador; si ninguna tiene, al Campeón; sin ningún ganador, pozo pendiente. Solo al cierre y sin pendientes.

---

## B4 — Política de devoluciones **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Reglamento | `/reglamento#pendientes` | 9. Decisiones pendientes | `app/reglamento/page.tsx` | 288 |

**Texto actual**
«Política de devoluciones.»

**Preguntas**
1. ¿Se devuelve la inscripción? Si es así, ¿en qué casos?

**Casos posibles**
- Retiro voluntario antes del inicio.
- Retiro voluntario durante el torneo.
- Rechazo de la inscripción por no cumplir requisitos.
- Cancelación del torneo (ver C6).
- Descalificación.

**Alternativas**
- a) Sin devoluciones salvo cancelación o rechazo.
- b) Devolución total antes del inicio.
- c) Devolución en todos los casos.

**Consecuencias**
- Las devoluciones cambian el número de pagos confirmados y, por tanto, el pozo (D3).

**Recomendación**
Como mínimo, devolver la inscripción si se rechaza o si el torneo se cancela.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-124). Devolución total por retiro antes del inicio, inscripción rechazada o cancelación antes del inicio; sin devoluciones después del inicio.

---

## B5 — Desempate del Campeón general **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Desafíos | `/stats` | Campeón general › ⓘ › Desempate | `src/constants/prizes.ts` | 82 |
| Reglamento | `/reglamento#categorias` | 5. Categorías › Campeón general (no menciona desempate) | `app/reglamento/page.tsx` | 148–151 |
| Reglamento | `/reglamento#pendientes` | 9. «Resolución de empates no contemplados.» | `app/reglamento/page.tsx` | 289 |
| Cálculo | — | Orden del ranking (liga › división › LP) | `src/utils/sortByRank.ts` | 10–22 |

**Texto actual**
- Desafíos: «El reglamento no define un desempate adicional para esta categoría.»

**Pregunta**
Si al cierre dos participantes tienen la misma liga, división y LP, ¿quién gana?

**Alternativas**
| Opción | Consecuencia funcional |
|---|---|
| a) Mayor win rate del periodo | Desarrollo pequeño (el dato existe) |
| b) Más victorias válidas | Desarrollo pequeño |
| c) Sorteo verificable, como El Constante | Reutiliza el mecanismo de sorteo existente |
| d) Premio compartido | Cambio de asignación |

**Consecuencias**
Hoy, ante igualdad exacta, el orden no está definido.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-120). Rango → división → LP → win rate exacto → victorias; si persiste, resolución administrativa explícita y verificable (registro en `prize_draws`, categoría `champion`). Nunca alfabético ni por ID.

---

## B6 — "Empate compartido" en Mejor Racha, Especialista y Mejor KDA **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Desafíos | `/stats` | Mejor Racha › ⓘ › Desempate | `src/constants/prizes.ts` | 96 |
| Desafíos | `/stats` | Especialista › ⓘ › Desempate | `src/constants/prizes.ts` | 111 |
| Desafíos | `/stats` | Mejor KDA › ⓘ › Desempate | `src/constants/prizes.ts` | 125 |
| Reglamento | `/reglamento#categorias` | 5. Categorías (no menciona el empate compartido) | `app/reglamento/page.tsx` | 158, 167, 176 |
| Reglamento | `/reglamento#pendientes` | 9. «Resolución de empates no contemplados.» | `app/reglamento/page.tsx` | 289 |

**Texto actual (Desafíos)**
- Racha: «1) Segunda mejor racha (en un bloque distinto). 2) KDA acumulado durante la mejor racha. Si persiste, empate compartido.»
- Especialista: «1) Win rate con ese campeón. 2) KDA acumulado con ese campeón. Si persiste, empate compartido.»
- KDA: «Más partidas con KDA perfecto (0 muertes y al menos un asesinato o asistencia). Si persiste, empate compartido.»

**Inconsistencia**
`/stats` dice «empate compartido» y el reglamento no lo menciona.

**Pregunta**
Si el empate persiste después de los desempates, ¿qué se hace?

**Alternativas**
- a) Premio compartido en partes iguales: confirma lo que dice `/stats`.
- b) Sorteo verificable.
- c) Otro criterio adicional.

**Consecuencias**
- **a)** Solo hay que añadirlo al reglamento. Además hay que confirmar si el monto se divide.
- **b)** Exige cambiar los textos de `/stats`.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-121). Premio compartido solo en Racha, OTP y KDA: primero se redistribuye, luego se divide en pesos enteros con sobrante determinista.

---

## B7 — Perseverancia: empate que impide identificar al penúltimo **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Desafíos | `/stats` | Perseverancia › ⓘ › Desempate | `src/constants/prizes.ts` | 139 |
| Desafíos | `/stats` | Perseverancia › estado de la tarjeta | `src/components/Challenges/index.tsx` | 389, 395 |
| Reglamento | `/reglamento#pendientes` | 9. «Resolución de empates no contemplados.» | `app/reglamento/page.tsx` | 289 |

**Texto actual**
- «Si un empate en el ranking impide identificar al penúltimo, queda pendiente de resolución administrativa.»
- «Empate en el ranking que impide identificar al penúltimo: pendiente de resolución administrativa.»

**Pregunta**
¿Cómo se resuelve ese empate?

**Alternativas**
- a) Sorteo verificable, como El Constante.
- b) Más partidas válidas en la última semana.
- c) Más partidas válidas totales.
- d) Premio compartido.

**Consecuencias**
- **a)** Reutiliza el sorteo existente.
- **b) y c)** Desarrollo pequeño.
- Sin respuesta, el sitio seguirá mostrando «pendiente de resolución administrativa».

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-122). Desempates: partidas de la última semana → partidas totales; si persiste, pendiente de resolución administrativa (categoría `perseverance`). Menos de 2 elegibles: sin ganador.

---

# C. Privacidad, términos y decisiones administrativas

## C1 — Identificación del responsable (organización) **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Privacidad | `/politica-de-privacidad#responsable` | 1. Responsable del tratamiento (recuadro) | `app/politica-de-privacidad/page.tsx` | 46–49 |
| Términos | `/terminos-y-condiciones#alcance` | 1. Identificación y alcance (recuadro) | `app/terminos-y-condiciones/page.tsx` | 43–45 |

**Texto actual**
- Privacidad: «Pendiente de publicación: nombre o razón social del responsable, su identificación y un correo o domicilio de contacto para temas de privacidad.»
- Términos: «Los datos de identificación de la organización responsable se publicarán en esta sección.»

**Pregunta**
¿Quién es el responsable legal de SoloGae, y qué datos se publicarán?

Datos a definir:
- nombre o razón social;
- RUT (opcional según la asesoría);
- correo o domicilio.

**Alternativas**
- a) Persona natural, publicando nombre y correo.
- b) Persona jurídica o agrupación, publicando su razón social.

**Consecuencias**
Es la base de la política de privacidad y de la Ley 21.719.

**Respuesta de la organización:** PARCIAL (ciclo 5, RF-127/RF-128). El responsable es la persona natural que organiza SoloGae (publicado así). **Sigue pendiente** solo si se decide publicar nombre o medio de contacto adicional: no se inventaron datos de identidad.

---

## C2 — Nombres de otros jugadores de cada partida (personas ajenas al torneo) **[DECISIÓN + JURÍDICO]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Privacidad | `/politica-de-privacidad#datos` | 2. Datos que tratamos (fila «Nombre de Riot ID, campeón y equipo de los otros jugadores…») | `app/politica-de-privacidad/page.tsx` | 80–83 |
| Privacidad | `/politica-de-privacidad#finalidades` | 3. Finalidades («Interés legítimo (pendiente de evaluación)») | `app/politica-de-privacidad/page.tsx` | 126–130 |
| Perfiles | `/player/<RiotID>` | Partidas › composición de los equipos | `src/components/PlayerProfile/index.tsx` | — |
| Documento interno | — | §3 y §4 (desanonimización) | `docs/PENDIENTES_LEGALES.md` | — |

**Texto actual**
- «Nombre de Riot ID, campeón y equipo de los otros jugadores de cada partida, incluidos quienes no participan en SoloGae.»
- «Interés legítimo (pendiente de evaluación).»

**Pregunta**
¿Se siguen mostrando los Riot ID de los otros 9 jugadores de cada partida?

**Alternativas**
| Opción | Consecuencia funcional |
|---|---|
| a) Mantener (como hoy; también son visibles en el cliente del juego) | Requiere justificar el interés legítimo y revisarlo con Riot en la solicitud de Production Key |
| b) Mostrar solo el campeón (sin nombre) de los no participantes | Desarrollo pequeño. Reduce datos de terceros |
| c) No mostrar la composición | Pierde información en el perfil |

**Respuesta de la organización:** PENDIENTE (sin cambios en el ciclo 5)

---

## C3 — Plazos de conservación **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Privacidad | `/politica-de-privacidad#conservacion` | 7. Conservación (recuadro) | `app/politica-de-privacidad/page.tsx` | 241–244 |

**Texto actual**
«Los plazos concretos de conservación, incluidos los datos de otros jugadores de cada partida, están pendientes de definición por la organización.»

**Preguntas**
1. ¿Cuánto tiempo se conservan, tras el cierre del torneo, los siguientes datos?
   - Datos de los participantes.
   - Partidas, incluidos otros jugadores.
   - Sanciones.
   - Correos de contacto en el buzón.

**Alternativas**
- a) Indefinidamente, como historial público.
- b) N meses tras el cierre y luego eliminación.
- c) Conservar los resultados, pero anonimizar a los jugadores ajenos al torneo tras N meses.

**Consecuencias**
- **b) y c)** requieren un script de limpieza (hoy no existe).
- **a)** exige justificarlo en la política.

**Respuesta de la organización:** PARCIAL (ciclo 5, RF-128/RF-129). Mensajes de contacto: 12 meses desde que se resuelve la consulta. Datos de la competición: mientras se publiquen sus resultados; la estrategia futura de retención histórica está documentada en `docs/RETENCION_HISTORICA.md` (sin implementar). Pendiente: plazo para datos de otros jugadores (ver C2).

---

## C4 — Perfiles de participantes retirados o descalificados **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Privacidad | `/politica-de-privacidad#publico-privado` | 4. Información pública y privada | `app/politica-de-privacidad/page.tsx` | 172–175 |
| Reglamento | `/reglamento#abandonos` | 8. Abandonos y descalificaciones | `app/reglamento/page.tsx` | 271 |
| API | `/api/player`, `/api/player/history` | Responden aunque el participante esté inactivo | `app/api/player/history/route.ts` | — |
| Documento interno | — | §3 última fila; Informe ciclo 4 RF-109 | `docs/PENDIENTES_LEGALES.md` | — |

**Texto actual**
- Privacidad: «Si un participante se retira o es descalificado, su historial puede seguir visible como parte de los resultados de la competición, identificado como no elegible para premios.»
- Reglamento: «Sus estadísticas pueden seguir visibles como parte del historial de la competición.»

**Pregunta**
¿El perfil de quien se retira o es descalificado sigue siendo consultable?

**Alternativas**
| Opción | Consecuencia funcional |
|---|---|
| a) Sí (como hoy) | Sin cambios |
| b) Sí, salvo que la persona pida la supresión | Procedimiento manual |
| c) No | Filtrar `active` en las API del perfil; el enlace del perfil deja de funcionar |

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-128). Los perfiles de retirados y descalificados siguen visibles, identificados como no elegibles.

---

## C5 — Plazo de respuesta a solicitudes de privacidad **[DECISIÓN + JURÍDICO]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Privacidad | `/politica-de-privacidad#derechos` | 9. Tus derechos (no indica plazo) | `app/politica-de-privacidad/page.tsx` | 255–270 |
| Documento interno | — | §7 «(pendiente de definición…)» | `docs/CONFIGURACION_CONTACTO.md` | 72–74 |

**Texto actual**
«Las consultas de "Privacidad y datos personales" deben atenderse dentro del plazo legal aplicable (pendiente de definición, ver `docs/PENDIENTES_LEGALES.md`).»

**Pregunta**
¿En qué plazo se compromete la organización a responder?

**Alternativas**
- a) El plazo legal que indique la asesoría.
- b) Un plazo propio menor, publicado en la política.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-128). Meta interna de 5 días hábiles, respetando siempre el plazo legal. La validación jurídica sigue en C10.

---

## C6 — Mínimo de 20 participantes (política de torneos de Riot) **[DECISIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Documento interno | — | §4 fila «Participantes» y §5.2 | `docs/PENDIENTES_LEGALES.md` | — |
| Sitio | — | No se publica nada al respecto | — | — |

**Texto actual (interno)**
«Política de torneos (2025): **al menos 20 participantes** — No hay mínimo definido en el reglamento — **Discrepancia potencial**.»

**Pregunta**
Si se inscriben menos de 20 personas, ¿qué se hace?

**Alternativas**
- a) Fijar un mínimo de 20 en el reglamento; por debajo, el torneo se cancela con devolución (ver B4).
- b) Realizarlo igualmente, tras confirmarlo con Riot.
- c) Consultar a Riot antes de decidir.

**Consecuencias**
- **a)** Agrega una regla al reglamento y condiciona la política de devoluciones.
- Las guías de LoL Esports de 2026 no mencionan este mínimo. Hay que confirmar cuál aplica.

**Respuesta de la organización:** RESUELTO (ciclo 5, RF-130). Competición entre amigos, que puede realizarse aunque haya menos de 20 participantes. Ver la situación de Riot en `docs/PENDIENTES_LEGALES.md`.

---

## C7 — Registro del producto en Riot antes de cobrar inscripciones **[CONFIGURACIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Documento interno | — | §4 «Torneos con inscripción», «Production API Key», «Sistemas de ranking alternativos» | `docs/PENDIENTES_LEGALES.md` | — |

**Texto actual (interno)**
«**Pendiente:** registrar el producto y obtener el estado requerido antes de cobrar inscripciones.»

**Acción**
1. Registrar SoloGae en el Developer Portal de Riot y obtener el estado *Approved* o *Acknowledged* antes del 10-ene-2027 (inicio de la recolección de pagos).
2. Leer los *Developer Terms*.
3. Opcional: registrar el evento en el formulario de visibilidad de LoL Esports.
4. En la solicitud, describir la «predicción del ganador», para que no se interprete como calculadora de MMR.

**Pregunta**
¿Quién lo gestiona y para qué fecha?

**Respuesta de la organización:** PENDIENTE [CONFIGURACIÓN] (actualizado ciclo 5). La organización tiene la intención de solicitar una clave de producción. Solicitarla no equivale a autorización. Mientras no exista, se usa el respaldo manual documentado; no se eluden las políticas de Riot ni se automatiza la renovación de claves.

---

## C8 — Bases de licitud **[JURÍDICO]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Privacidad | `/politica-de-privacidad#finalidades` | 3. Finalidades y bases de licitud (recuadro) | `app/politica-de-privacidad/page.tsx` | 150–153 |

**Texto actual**
«Las bases de licitud indicadas son una propuesta y deben ser validadas jurídicamente conforme a la Ley 19.628 y sus modificaciones (Ley 21.719).»

**Acción**
Validar la tabla con asesoría jurídica. No requiere una respuesta administrativa.

**Respuesta de la organización:** PENDIENTE (sin cambios en el ciclo 5)

---

## C9 — Transferencias internacionales **[JURÍDICO]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Privacidad | `/politica-de-privacidad#terceros` | 5. Servicios de terceros (recuadro) | `app/politica-de-privacidad/page.tsx` | 207–209 |

**Texto actual**
«Las garantías aplicables a las transferencias internacionales están pendientes de revisión jurídica.»

**Acción**
Revisión jurídica de Vercel, Neon, Resend, Riot y Twitch.

**Respuesta de la organización:** PENDIENTE (sin cambios en el ciclo 5)

---

## C10 — Revisión jurídica general de términos y privacidad **[JURÍDICO]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Términos | `/terminos-y-condiciones` | Completa | `app/terminos-y-condiciones/page.tsx` | 13 (comentario) |
| Privacidad | `/politica-de-privacidad` | Completa | `app/politica-de-privacidad/page.tsx` | 18 (comentario) |
| Documento interno | — | §6 | `docs/PENDIENTES_LEGALES.md` | — |

**Texto actual**
Comentario interno: «Texto sujeto a revisión jurídica». No hay aviso visible.

**Acción**
Revisar ambos textos antes de la publicación definitiva, incluido el uso de la casilla «He leído la política de privacidad» del formulario.

**Pregunta**
¿Se publica antes o después de esa revisión?

**Respuesta de la organización:** PENDIENTE (sin cambios en el ciclo 5)

---

# D. Configuraciones técnicas pendientes

## D1 — Activar el formulario de contacto **[CONFIGURACIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Contacto | `/contacto` | Aviso sobre el formulario | `src/components/ContactForm/index.tsx` | 35 |
| Privacidad | `/politica-de-privacidad#terceros` | «Resend (cuando se habilite el formulario de contacto)» | `app/politica-de-privacidad/page.tsx` | 197–201 |
| Guía | — | Paso a paso | `docs/CONFIGURACION_CONTACTO.md` | — |

**Texto actual**
«El formulario de contacto estará disponible próximamente.»

**Acción**
1. Crear o elegir el buzón de la organización.
2. Verificar un dominio en Resend.
3. En Vercel, configurar:
   - `CONTACT_ENABLED=true`
   - `CONTACT_TO_EMAIL`
   - `CONTACT_FROM_EMAIL`
   - `RESEND_API_KEY`
4. Hacer un envío de prueba real.

**Preguntas**
1. ¿Qué buzón recibirá las consultas?
2. ¿Hay un dominio propio para el remitente?

**Consecuencias**
Mientras no esté activo, el canal de derechos de privacidad (C5) no funciona.

**Respuesta de la organización:** PENDIENTE (sin cambios en el ciclo 5)

---

## D2 — Fechas y horas del torneo en Vercel **[CONFIGURACIÓN]** (depende de A1)

**Ubicaciones**
- `src/constants/events.ts` (líneas 89–115): lee `NEXT_PUBLIC_EVENT_START` y `NEXT_PUBLIC_EVENT_END`.
- `docs/CONFIGURAR_EDICION.md`.

**Texto actual**
El ejemplo de `docs/CONFIGURAR_EDICION.md` está marcado como «**provisional** (confirmar la hora antes de usarlo)».

**Acción**
Tras responder A1, cargar los valores en Vercel y volver a desplegar. Hoy el periodo efectivo del ranking lo definen esas variables, no las fechas anunciadas.

**Respuesta de la organización:** PENDIENTE [CONFIGURACIÓN] (valores definidos en ciclo 5). Configurar en Vercel `NEXT_PUBLIC_EVENT_START=2027-01-15T00:00:00-03:00` y `NEXT_PUBLIC_EVENT_END=2027-02-16T00:00:00-03:00`. No se modificó Vercel ni `.env`.

---

## D3 — Pagos confirmados (pozo estimado → confirmado) **[CONFIGURACIÓN]**

**Ubicaciones**
| Página | URL | Sección | Archivo | Línea |
|---|---|---|---|---|
| Inicio | `/` | Total del pozo («Total estimado») | `app/page.tsx` | 132 |
| Desafíos | `/stats` | Distribución de premios («Pozo estimado») | `src/components/Challenges/index.tsx` | 75, 100 |
| Reglamento | `/reglamento#pozo` | 4. Distribución del pozo | `app/reglamento/page.tsx` | 122–124 |
| Constante | — | `CONFIRMED_PAYMENTS` | `src/constants/edition.ts` | 36–41 |

**Texto actual**
«Mientras no haya una cantidad confirmada de pagos, el sitio muestra un **pozo estimado**; el **pozo confirmado** considera solo los pagos verificados por la organización.»

**Acción**
Al cerrar la recolección de pagos, configurar `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS=<n>` en Vercel y volver a desplegar.

**Pregunta**
¿Cuándo se considera cerrado el conteo de pagos (relacionado con A7)?

**Respuesta de la organización:** PENDIENTE (sin cambios en el ciclo 5)

---

## D4 — Migraciones RF-75 / RF-78 en producción **[CONFIGURACIÓN]** (requiere autorización)

**Ubicaciones**
- `docs/INFORME_EJECUCION.md`, sección «Pendiente de decisión administrativa».
- `docs/MIGRACIONES.md`.

**Texto actual**
«Aplicar las migraciones de RF-75 y RF-78.»

**Acción**
Ejecutar los scripts SQL en producción con respaldo previo.

Sin la migración RF-75, el estado de sincronización por participante usa una estimación global (comentario en `app/api/player/history/route.ts:16`).

**Respuesta de la organización:** PENDIENTE (sin cambios en el ciclo 5)

---

## D5–D9 — Técnicos que NO requieren respuesta **[TÉCNICO]**

| N.º | Tema | Fuente | Qué hacer |
|---|---|---|---|
| D5 | `reset-sologae2.sql` hace `TRUNCATE` sin incluir `participant_sanctions` ni `participant_sync_status` | `docs/MIGRACIONES.md` §«Hallazgo pendiente…» | Corregir el script antes de volver a usarlo. Solo requiere autorización para editarlo |
| D6 | `.env.example`: añadir `CONTACT_*` vacías y retirar `NEXT_PUBLIC_CONTACT_URL/LABEL`, que ya no se usan | `docs/PENDIENTES_LEGALES.md` §5.5 | Solo requiere autorización (no se modificó por restricción) |
| D7 | Spectator / En vivo: omitir descalificados (los retirados ya se excluyen con `active = true`) | `docs/INFORME_EJECUCION.md` | Ajuste técnico menor |
| D8 | Medir el rendimiento de RF-82 con `EXPLAIN ANALYZE` en Neon testing | `docs/INFORME_EJECUCION.md` | Requiere acceso a la base de pruebas |
| D9 | Integración del ciclo 4 en la rama DEMO (avisos de datos simulados, bloqueo del contacto) | `docs/INTEGRACION_DEMO_CICLO4.md` | Tras el merge del ciclo 4 |

---

# E. Elementos revisados que NO requieren respuesta

| Elemento | Dónde | Motivo |
|---|---|---|
| «Próximamente», «Provisional», «Elegible (provisional)», «pendiente de evaluación», «Últ. semana: pendiente» | `/stats` (`src/components/Challenges/index.tsx` 222–223, 405, 419, 476, 672–677) | Estados automáticos según la fase del torneo; no son decisiones |
| «PRÓXIMAMENTE» | `src/components/HomeHiddenSections/index.tsx:16` | Sección oculta en esta edición (no se reactiva) |
| «Mientras la competición está en curso, todas las clasificaciones son provisionales.» / «La elegibilidad es provisional hasta que finaliza la competición.» | `/reglamento` §5 (líneas 146, 198) | Regla confirmada |
| «Quedaron partidas pendientes para la próxima sincronización» | `src/lib/syncStatusShared.ts:14` | Estado técnico de sincronización |
| Aviso de Riot (texto oficial en inglés siempre visible + traducción) | Footer (`src/components/RiotLegalNotice`) | Cumple de forma conservadora. Solo se cambiaría si Riot confirma que basta un desplegable |
| Pozo = 100 % de las inscripciones | `/reglamento` §4 | Compatible con el mínimo del 70 % de Riot |
| Sanciones progresivas («suspensiones progresivamente mayores») | `/reglamento` §7 | Regla confirmada en el ciclo 2 (RF-71). Si se quiere una escala exacta, puede añadirse como mejora |

---

## Orden sugerido para responder

1. **A1, A2, A3, A4, A5, A7.** Definen quién puede inscribirse y cuándo; son urgentes antes del 10-ene-2027.
2. **B1 a B7.** Definen cómo se reparten los premios; pueden requerir pequeños desarrollos.
3. **C1, C6 y C7.** Hay que gestionarlos antes de cobrar inscripciones.
4. **C2 a C5 y C8 a C10**, junto con la asesoría jurídica.
5. **D1 a D4.** Configuración, una vez respondido lo anterior.
