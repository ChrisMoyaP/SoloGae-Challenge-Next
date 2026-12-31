"use client"

import ClosureNotice from "@/components/ClosureNotice"
import Link from "next/link"
import { useMemo } from "react"
import { ENTRY_FEE_CLP, formatClp } from "@/constants/edition"
import { formatEventDate, getEventConfig, getEventPhase } from "@/constants/events"
import { ADMIN_ELIGIBILITY, getPrizeCategory, PRIZE_ACCUMULATION_RULES, PRIZE_CATEGORIES, PRIZE_STATUS_LABEL, type PrizeCategory, type PrizeCategoryId } from "@/constants/prizes"
import { platformLabel } from "@/constants/regions"
import { useChallengesQuery, useLeaderboardQuery } from "@/hooks/useSharedQueries"
import { usePrizeDistribution } from "@/hooks/usePrizeDistribution"
import { usePrizeAllocation } from "@/hooks/usePrizeAllocation"
import { outcomeLabel, type CategoryAllocation, type CategoryAmount } from "@/lib/prizeAllocation"
import { KDA_MIN_VALID_GAMES, riotIdKey } from "@/lib/challenges"
import { leaderboardAdminFlags, prizeEligibleRows, prizeIneligibilityReason } from "@/lib/eligibility"
import type { ChallengeStanding, ChallengesResponse, PlayerChallengeStats } from "@/types/Challenges"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import { calcRankValue } from "@/utils/calcRankValue"
import { getChampionImageUrl } from "@/utils/dataDragon"
import { formatKda } from "@/utils/kda"
import { buildPlayerUrl, formatTierEs } from "@/utils/playerUrl"
import type { PoolBasis, PrizeDistribution } from "@/utils/prizePool"
import FallbackImage from "@/components/FallbackImage"
import InfoTooltip from "@/components/InfoTooltip"
import { Paged } from "@/components/Pager"
import { Skeleton, SkeletonText, useLoading } from "@/components/Skeleton"
import "./styles.css"

const STATUS_CLASS: Record<PrizeCategory["status"], string> = {
  active: "sg-badge sg-badge-teal",
  criteria_pending: "sg-badge sg-badge-challenge",
  to_announce: "sg-badge sg-badge-tournament",
}

const OUTCOME_CLASS: Record<CategoryAllocation["outcome"], string> = {
  not_started: "sg-badge sg-badge-tournament",
  provisional: "sg-badge sg-badge-challenge",
  final: "sg-badge sg-badge-teal",
  pending_resolution: "sg-badge sg-badge-tournament",
  blocked: "sg-badge sg-badge-tournament",
  no_winner: "sg-badge",
}

const categoryName = (id: PrizeCategoryId) => getPrizeCategory(id).name

function prizeAmountFor(distribution: PrizeDistribution, id: PrizeCategoryId): number | null {
  if (!distribution.valid) return null
  return distribution.prizes.find((p) => p.id === id)?.amount ?? null
}

/** Monto fijo configurado de una categoría (`fixed`), desde la fuente única de premios. */
function fixedAmount(id: PrizeCategoryId): number {
  const a = getPrizeCategory(id).allocation
  return a.kind === "fixed" ? a.amount : 0
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const pct = (n: number | null | undefined) => (typeof n === "number" ? `${n.toFixed(1)} %` : "—")

/** Filas por página en cada clasificación. */
const BOARD_PAGE = 3

// ─────────────────────────── Pozo ───────────────────────────

/**
 * RF-112 — Reglas del pozo en un tooltip (antes: dos párrafos fijos bajo la tabla).
 * Mismo contenido; la fórmula y los montos no cambian (src/utils/prizePool.ts).
 */
export function PrizePoolRules({ basis }: { basis: PoolBasis }) {
  return (
    <dl>
      <div>
        <dt>Campeón general</dt>
        <dd>50 % del pozo.</dd>
      </div>
      <div>
        <dt>Premios fijos</dt>
        <dd>Top 2: {formatClp(fixedAmount("runner_up"))}. El Constante: {formatClp(fixedAmount("constant"))}.</dd>
      </div>
      <div>
        <dt>Resto del pozo</dt>
        <dd>Lo que queda tras el 50 % del campeón y los premios fijos se reparte en partes iguales entre Mejor Racha, Especialista y Mejor KDA.</dd>
      </div>
      <div>
        <dt>Sin ganador</dt>
        <dd>
          Al cierre, el monto de una categoría sin ganador se reparte en partes iguales entre Mejor Racha, Especialista
          y Mejor KDA (las que tengan ganador). El Campeón general conserva su 50 %; si ninguna de esas tres tiene
          ganador, el monto queda pendiente de resolución de la organización.
        </dd>
      </div>
      <div>
        <dt>Pozo insuficiente</dt>
        <dd>
          Si el pozo no alcanza, el campeón conserva su 50 % y el resto se asigna en orden: Top 2 (hasta{" "}
          {formatClp(fixedAmount("runner_up"))}), El Constante (hasta {formatClp(fixedAmount("constant"))}) y lo que
          quede en partes iguales entre Mejor Racha, Especialista y Mejor KDA. Un premio puede quedar reducido o en $0.
        </dd>
      </div>
      <div>
        <dt>Premio compartido</dt>
        <dd>Si persiste un empate en Racha, Especialista o KDA, el monto final se divide en partes iguales.</dd>
      </div>
      <div>
        <dt>Redondeo</dt>
        <dd>Montos en pesos enteros; el sobrante se asigna en un orden fijo.</dd>
      </div>
      <div>
        <dt>{basis === "frozen" ? "Pozo congelado" : "Pozo estimado"}</dt>
        <dd>
          {basis === "frozen"
            ? "Congelado al inicio con los participantes confirmados: no cambia por retiros, suspensiones ni descalificaciones."
            : "Calculado con los participantes confirmados (inscripciones no retiradas); se congela al inicio del torneo."}
        </dd>
      </div>
    </dl>
  )
}

/** Resumen del pozo y su distribución por categoría (RF-15, distribución oficial del ciclo 2). */
export function PrizePoolSummary({ preStart = 0 }: { preStart?: number }) {
  const { distribution, basis, allocation, amounts } = usePrizeAllocation(preStart)
  const leaderboard = useLeaderboardQuery()
  const challenges = useChallengesQuery()
  const loading = useLoading(leaderboard.isLoading || challenges.isLoading)
  // Antes del inicio las API están cerradas: se usa el conteo de la página; sin inscritos, por confirmar.
  const unknown = !preStart && !loading && !leaderboard.data && !challenges.data

  return (
    <section className="sg-card sg-parchment chl-pool" aria-labelledby="chl-pool-title">
      <div className="sg-section-header">
        <div className="chl-pool-titlerow">
          <h2 id="chl-pool-title" className="sg-section-title">Distribución de premios</h2>
        </div>
        <span className={basis === "frozen" ? "sg-badge sg-badge-teal" : "sg-badge sg-badge-challenge"} data-testid="prize-pool-basis" data-basis={basis}>
          {basis === "frozen" ? "Pozo congelado" : "Pozo estimado"}
        </span>
      </div>

      <div className="chl-pool-kpis">
        <div>
          <span className="chl-kpi-label">Pozo total</span>
          <strong className="chl-kpi-value" data-testid="prize-pool-total">
            {loading ? <SkeletonText width="6ch" /> : unknown ? "Por confirmar" : formatClp(distribution.total)}
          </strong>
        </div>
        <div>
          <span className="chl-kpi-label">{basis === "frozen" ? "Participantes confirmados (pozo congelado)" : "Participantes confirmados (estimación)"}</span>
          <strong className="chl-kpi-value">{loading ? <SkeletonText width="3ch" /> : unknown ? "Por confirmar" : distribution.participants}</strong>
        </div>
        <div>
          <span className="chl-kpi-label">Inscripción</span>
          <strong className="chl-kpi-value">{formatClp(ENTRY_FEE_CLP)}</strong>
        </div>
      </div>

      <ClosureNotice />
      {distribution.warning && !loading && !unknown && <p className="chl-warning" role="status">{distribution.warning}</p>}
      {!loading && amounts?.redistribution === "applied" && (
        <p className="chl-note" data-testid="prize-redistribution">
          Montos finales con redistribución de categorías sin ganador (base + redistribuido).
        </p>
      )}
      {!loading && amounts?.redistribution === "pending" && (
        <p className="chl-info" data-testid="prize-redistribution">
          Hay categorías sin ganador, pero la redistribución espera la resolución de un empate pendiente.
        </p>
      )}
      {!loading && amounts?.redistribution === "unassigned" && (
        <p className="chl-warning" data-testid="prize-redistribution">
          Hay categorías sin ganador y ninguna entre Mejor Racha, Especialista y Mejor KDA tiene ganador: ese monto
          queda pendiente de resolución de la organización.
        </p>
      )}
      {amounts?.valid && allocation?.phase === "closed" && !loading && (
        <p className="chl-note" data-testid="prize-assigned-pending">
          Asignado a ganadores definitivos: {formatClp(amounts.assigned)} · Pendiente de resolución: {formatClp(amounts.pending)}.
        </p>
      )}

      <div className="chl-table-wrap">
        <table className="chl-table">
          <thead>
            <tr>
              <th>Categoría</th>
              <th>Cómo se gana</th>
              <th className="num">Premio</th>
              <th className="num">% del pozo</th>
            </tr>
          </thead>
          <tbody>
            {PRIZE_CATEGORIES.map((c) => {
              const prize = distribution.valid ? distribution.prizes.find((p) => p.id === c.id) : undefined
              const result = allocation?.categories[c.id]
              const amount = amounts?.valid ? amounts.categories[c.id] : null
              const shown = amount ? amount.final : prize?.amount
              return (
                <tr key={c.id} data-category-row={c.id}>
                  <td data-label="Categoría">
                    <strong>{c.name}</strong>
                    {!loading && result && outcomeLabel(result) !== "Provisional" && (
                      <span className={`${OUTCOME_CLASS[result.outcome]} chl-card-badge`}>{outcomeLabel(result)}</span>
                    )}
                  </td>
                  <td data-label="Cómo se gana">{c.summary}</td>
                  <td data-label="Premio" className="num">
                    {loading ? <SkeletonText width="7ch" /> : prize && shown !== undefined ? formatClp(shown) : "—"}
                    {!loading && amount && amount.redistributed > 0 && (
                      <small className="chl-amount-detail" data-testid="prize-redistributed">
                        {formatClp(amount.base)} + {formatClp(amount.redistributed)} redistribuido
                      </small>
                    )}
                    {!loading && amount && amount.base > 0 && amount.status === "redistributed" && (
                      <small className="chl-amount-detail">Redistribuido ({formatClp(amount.base)})</small>
                    )}
                    {!loading && amount && amount.base > 0 && amount.status === "pending_resolution" && (
                      <small className="chl-amount-detail" data-testid="prize-pending">
                        Pendiente de resolución ({formatClp(amount.base)})
                      </small>
                    )}
                    {prize && !loading && prize.status !== "full" && (
                      <small className="chl-amount-detail chl-amount-reduced" data-testid="prize-reduced" data-status={prize.status}>
                        {prize.status === "zero" ? "$0 por pozo insuficiente" : `Reducido por pozo insuficiente (de ${formatClp(prize.nominal ?? 0)})`}
                      </small>
                    )}
                  </td>
                  <td data-label="% del pozo" className="num">
                    {loading ? <SkeletonText width="5ch" /> : prize && shown !== undefined && distribution.total > 0 ? `${((shown / distribution.total) * 100).toFixed(1)} %` : "—"}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="chl-note" data-testid="prize-common-requirement"><strong>Para optar a cualquier premio:</strong> {ADMIN_ELIGIBILITY}</p>
    </section>
  )
}

/**
 * Página /premios — Condiciones de obtención, reparto, redistribución y acumulación de premios.
 * Mismo contenido que antes estaba en Desafíos (tooltip del pozo) y en las reglas de cada categoría:
 * las reglas salen de las fuentes únicas (src/constants/prizes.ts, src/utils/prizePool.ts) sin cambios.
 */
export function PrizeConditions() {
  const { basis } = usePrizeAllocation()
  return (
    <section className="sg-card sg-parchment chl-conditions" aria-labelledby="chl-rules-title">
      <h2 id="chl-rules-title" className="sg-section-title">Reglas de los premios</h2>
      <details className="chl-fold" data-rules="pool">
        <summary>Reparto y redistribución del pozo</summary>
        <PrizePoolRules basis={basis} />
      </details>
      <details className="chl-fold" data-rules="accumulation">
        <summary>Acumulación de premios</summary>
        <ul>
          {PRIZE_ACCUMULATION_RULES.map((r) => <li key={r}>{r}</li>)}
        </ul>
      </details>
      <details className="chl-fold" data-rules="categories">
        <summary>Detalle por categoría</summary>
        <div className="chl-cond-grid">
          {PRIZE_CATEGORIES.map((c) => {
            // El requisito común ya se muestra bajo la tabla.
            const own = c.rules.eligibility.replace(ADMIN_ELIGIBILITY, "").trim()
            return (
              <article key={c.id} data-condition={c.id}>
                <h3 className="chl-card-title">{c.name}</h3>
                <dl>
                  <div><dt>Cómo se gana</dt><dd>{c.rules.ranking}</dd></div>
                  {own && <div><dt>Requisitos</dt><dd>{own}</dd></div>}
                  {c.rules.special && <div><dt>Condiciones especiales</dt><dd>{c.rules.special}</dd></div>}
                </dl>
              </article>
            )
          })}
        </div>
      </details>
      <p className="chl-note">
        Clasificaciones en vivo en <Link href="/stats">Desafíos</Link>. Reglas completas en el <Link href="/reglamento">Reglamento</Link>.
      </p>
    </section>
  )
}

// ─────────────────────────── Clasificaciones ───────────────────────────

/**
 * Fila de una clasificación (RF-90, RF-94). Distribución fija en columnas: posición · icono
 * (opcional, con su propio espacio) · participante + datos secundarios · métrica principal.
 * Los datos secundarios se envuelven en líneas en vez de cortarse con puntos suspensivos.
 */
interface BoardEntry {
  key: string
  position: number
  alias: string
  gameName: string
  tagLine: string
  /** Métrica principal y su unidad (p. ej. "98" + "victorias"). */
  value: string
  unit?: string
  /** Datos secundarios cortos, en orden de importancia. */
  meta: string[]
  /** Etiquetas destacadas (empate, estado administrativo…). */
  flags?: string[]
  /** Icono de campeón: `null` = sin imagen (se muestra la inicial). */
  icon?: { src: string | null; name: string }
  /** Descripción completa de la fila para lectores de pantalla y tooltip nativo. */
  title?: string
}

function ChampionIcon({ icon }: { icon: { src: string | null; name: string } }) {
  return (
    <span className="chl-icon" title={icon.name}>
      {icon.src ? (
        <FallbackImage src={icon.src} alt={icon.name} width={36} height={36} loading="lazy" decoding="async" />
      ) : (
        <span className="chl-icon-fallback" aria-label={icon.name}>{icon.name.slice(0, 1) || "?"}</span>
      )}
    </span>
  )
}

function Board({ entries, empty, label, highlightKeys }: { entries: BoardEntry[]; empty: string; label: string; highlightKeys?: ReadonlySet<string> }) {
  if (entries.length === 0) return <p className="chl-empty">{empty}</p>
  const withIcon = entries.some((e) => e.icon)
  return (
    <Paged items={entries} size={BOARD_PAGE} label={`Páginas de ${label}`} compact>
      {(rows) => (
        <ol className={withIcon ? "chl-board chl-board--icon" : "chl-board"} aria-label={label}>
          {rows.map((e) => {
            // Se destaca al GANADOR elegible (o candidato), no necesariamente al líder estadístico.
            const leader = highlightKeys === undefined ? e.position === 1 : highlightKeys.has(e.key)
            return (
              <li key={e.key} className={leader ? "leader" : undefined} title={e.title}>
                <span className="chl-pos">{e.position}</span>
                {withIcon && (e.icon ? <ChampionIcon icon={e.icon} /> : <span className="chl-icon" aria-hidden="true" />)}
                <span className="chl-who">
                  <Link href={buildPlayerUrl(e.gameName, e.tagLine)} className="chl-alias">{e.alias}</Link>
                  <span className="chl-meta">
                    {e.meta.map((m) => <span key={m}>{m}</span>)}
                    {e.flags?.map((f) => <span key={f} className="chl-flag">{f}</span>)}
                  </span>
                </span>
                <span className="chl-value">
                  <strong>{e.value}</strong>
                  {e.unit && <> <small>{e.unit}</small></>}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </Paged>
  )
}

type EventStage = "before" | "active" | "finished"

const STAGE_BADGE: Record<EventStage, { text: string; cls: string }> = {
  before: { text: "Próximamente", cls: "sg-badge sg-badge-tournament" },
  active: { text: "Provisional", cls: "sg-badge sg-badge-challenge" },
  finished: { text: "Resultado final", cls: "sg-badge sg-badge-teal" },
}

/** Reglas completas de una categoría (RF-91): misma fuente que la tarjeta. */
function CategoryRules({ category }: { category: PrizeCategory }) {
  return (
    <>
      <p>{category.description}</p>
      <dl>
        <div><dt>Clasificación</dt><dd>{category.rules.ranking}</dd></div>
        <div><dt>Desempate</dt><dd>{category.rules.tiebreak}</dd></div>
        <div><dt>Requisitos</dt><dd>{category.rules.eligibility}</dd></div>
        {category.rules.special && <div><dt>Condiciones especiales</dt><dd>{category.rules.special}</dd></div>}
      </dl>
    </>
  )
}

function CategoryCard({ category, amount, stage, result, children }: { category: PrizeCategory; /** `undefined` = cargando. */ amount: number | null | undefined; stage: EventStage; result?: CategoryAllocation; children: React.ReactNode }) {
  const badge = result
    ? { text: outcomeLabel(result), cls: OUTCOME_CLASS[result.outcome] }
    : category.status === "active" ? STAGE_BADGE[stage] : { text: PRIZE_STATUS_LABEL[category.status], cls: STATUS_CLASS[category.status] }
  return (
    <article className="sg-card sg-parchment chl-card" data-category={category.id} data-outcome={result?.outcome}>
      <header className="chl-card-head">
        <div className="chl-card-titlerow">
          <h3 className="chl-card-title">{category.name}</h3>
          <InfoTooltip label={`Reglas de ${category.name}`} title={category.name}>
            <CategoryRules category={category} />
          </InfoTooltip>
          {/* "Provisional" se indica una sola vez, sobre las tarjetas. */}
          {amount !== undefined && badge.text !== "Provisional" && <span className={`${badge.cls} chl-card-badge`}>{badge.text}</span>}
        </div>
        <strong className="chl-card-amount">{amount === undefined ? <SkeletonText width="5ch" /> : amount !== null ? formatClp(amount) : "—"}</strong>
        <p className="chl-card-desc">{category.summary}</p>
      </header>
      <div className="chl-card-body">{children}</div>
    </article>
  )
}

function rankValueOf(row: ParticipantRow): number {
  const s = row.data.soloQ
  return s ? calcRankValue(s.tier, s.rank, s.lp) : 0
}

function championEntries(rows: ParticipantRow[], result?: CategoryAllocation): BoardEntry[] {
  const eligible = prizeEligibleRows(rows)
  const leader = eligible[0] ? rankValueOf(eligible[0]) : 0
  const tied = new Set(result?.tiedKeys ?? [])
  return eligible.map((r, i) => {
    const s = r.data.soloQ
    const gap = leader - rankValueOf(r)
    const key = riotIdKey(r.base.gameName, r.base.tagLine)
    const t = r.tournament
    return {
      key,
      position: i + 1,
      alias: r.base.alias || r.base.gameName,
      gameName: r.base.gameName,
      tagLine: r.base.tagLine,
      value: s ? String(s.lp) : "—",
      unit: s ? "LP" : undefined,
      meta: [
        platformLabel(r.base.region), s ? formatTierEs(s.tier, s.rank) : "Sin clasificar", ...(i > 0 && gap > 0 ? [`−${gap} pts`] : []),
        ...(tied.has(key) && t ? [`${t.wins} V / ${t.games} PJ`] : []),
      ],
      flags: tied.has(key) ? ["empate"] : [],
    }
  })
}

/** RF-C6-02 — Top 2: el mismo ranking general, desde el segundo habilitado. */
function runnerUpEntries(rows: ParticipantRow[], result?: CategoryAllocation): BoardEntry[] {
  return championEntries(rows, result).slice(1)
}

function playersByKey(data: ChallengesResponse | undefined): Map<string, PlayerChallengeStats> {
  return new Map((data?.players ?? []).map((p) => [p.key, p]))
}

/** RF-118 — Indicador discreto de exclusión: el participante ya ganó una categoría anterior. */
function exclusionFlags(key: string, result: CategoryAllocation | undefined): { flags: string[]; title?: string } {
  const by = result?.excluded.get(key)
  if (!by) return { flags: [] }
  return {
    flags: [`Ganó ${categoryName(by)}`],
    title: `No opta a esta categoría: ya ganó ${categoryName(by)}. Sus estadísticas se conservan.`,
  }
}

function base(s: ChallengeStanding, result?: CategoryAllocation) {
  const ex = exclusionFlags(s.key, result)
  return {
    key: s.key, position: s.position, alias: s.alias, gameName: s.gameName, tagLine: s.tagLine,
    flags: [...(s.tied ? ["empate"] : []), ...ex.flags], title: ex.title,
  }
}

function specialistEntries(data: ChallengesResponse, result?: CategoryAllocation): BoardEntry[] {
  const players = playersByKey(data)
  return data.specialist.map((s) => {
    const c = players.get(s.key)?.specialist
    const b = base(s, result)
    return {
      ...b,
      icon: { src: c ? getChampionImageUrl(c.championName) : null, name: c?.championName ?? "Sin campeón" },
      value: String(s.value),
      unit: s.value === 1 ? "victoria" : "victorias",
      // RF-116: campeón · partidas con él · victorias · win rate.
      meta: c ? [c.championName, `${c.games} PJ`, `${c.wins} V`, `${pct(c.winrate)} WR`] : ["—"],
      title: b.title ?? (c
        ? `${s.alias} · ${c.championName}: ${c.wins} victorias y ${c.losses} derrotas en ${c.games} partidas · ${pct(c.winrate)} WR · KDA ${formatKda(c.kda)}`
        : undefined),
    }
  })
}

function kdaEntries(data: ChallengesResponse, result?: CategoryAllocation): BoardEntry[] {
  const players = playersByKey(data)
  return data.kda.map((s) => {
    const p = players.get(s.key)
    return {
      ...base(s, result),
      value: formatKda(s.value),
      unit: "KDA",
      meta: [plural(s.games, "partida", "partidas"), plural(p?.perfectGames ?? 0, "perfecta", "perfectas")],
    }
  })
}

function streakEntries(data: ChallengesResponse, result?: CategoryAllocation): BoardEntry[] {
  const players = playersByKey(data)
  return data.streak.map((s) => {
    const p = players.get(s.key)
    return {
      ...base(s, result),
      value: String(s.value),
      unit: s.value === 1 ? "victoria" : "victorias",
      meta: [`2.ª racha: ${p?.secondStreak ?? 0}`, `KDA de la racha: ${formatKda(p?.best?.kda)}`, ...(p?.best?.active ? ["en curso"] : [])],
    }
  })
}

function constantEntries(data: ChallengesResponse, result?: CategoryAllocation): BoardEntry[] {
  const elapsed = data.constantDays.elapsed
  return data.constant.map((s) => ({
    ...base(s, result),
    value: String(s.value),
    unit: s.value === 1 ? "día" : "días",
    meta: [`${pct(elapsed > 0 ? (s.value / elapsed) * 100 : null)} de constancia`, `de ${plural(elapsed, "día", "días")}`],
  }))
}

function KdaPendingList({ data }: { data: ChallengesResponse }) {
  if (data.kdaPending.length === 0) return null
  return (
    <details className="chl-pending">
      <summary>
        {plural(data.kdaPending.length, "participante aún no cumple", "participantes aún no cumplen")} las {data.kdaMinGames} partidas
      </summary>
      <Paged items={data.kdaPending} size={5} label="Páginas de participantes sin el mínimo" compact>
        {(rows) => (
          <ul>
            {rows.map((p) => (
              <li key={p.key}>
                <span>{p.alias}</span>
                <span className="chl-sub">
                  {p.games} PJ · KDA {formatKda(p.kda)} · {plural(p.perfectGames, "perfecta", "perfectas")} · faltan {p.remaining}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Paged>
    </details>
  )
}

// ── Resultado de la asignación central (RF-117…RF-121) ──

function aliasesOf(keys: readonly string[], names: ReadonlyMap<string, string>): string {
  return keys.map((k) => names.get(k) ?? k).join(", ")
}

/**
 * Línea de resultado de una categoría: distingue ganador provisional/definitivo, premio
 * compartido, resolución pendiente, etapa bloqueada y categoría sin ganador.
 */
function ResultLine({ result, amount, names, testId }: { result: CategoryAllocation; amount: CategoryAmount | null; names: ReadonlyMap<string, string>; testId?: string }) {
  const winners = result.winners.map((w) => w.alias).join(", ")
  const shares = amount?.shares.length && result.shared
    ? ` (${amount.shares.map((s) => `${s.alias}: ${formatClp(s.amount)}`).join(" · ")})`
    : ""
  let text: string
  let cls = "chl-info"
  switch (result.outcome) {
    case "not_started":
      return null
    case "provisional":
      if (result.tiedKeys.length > 1) text = `Empate provisional entre ${aliasesOf(result.tiedKeys, names)}.`
      else if (result.winners.length === 0) text = "Aún no hay candidatos que cumplan los requisitos."
      else text = result.shared ? `Candidatos provisionales (premio compartido): ${winners}.` : `Candidato provisional: ${winners}.`
      break
    case "final":
      cls = "chl-note"
      text = result.shared ? `Premio compartido: ${winners}${shares}.` : `Ganador: ${winners}.`
      if (result.resolvedByRecord) text += result.id === "constant" ? " Definido por sorteo registrado." : " Definido por resolución administrativa registrada."
      break
    case "pending_resolution":
      cls = "chl-warning"
      text = result.id === "constant"
        ? `Empate entre ${aliasesOf(result.tiedKeys, names)}: se define por sorteo verificable registrado por la organización.`
        : `Empate entre ${aliasesOf(result.tiedKeys, names)}: pendiente de resolución administrativa.`
      if (result.recordMismatch) text += " El sorteo registrado no coincide con los candidatos definitivos y no se considera."
      break
    case "blocked":
      cls = "chl-warning"
      text = `Pendiente: depende de la resolución del empate en ${categoryName(result.blockedBy ?? "champion")}.`
      break
    case "no_winner":
      cls = "chl-warning"
      text = "Sin ganador: su monto se redistribuye según el reglamento."
      break
  }
  return <p className={`${cls} chl-result`} data-testid={testId ?? `result-${result.id}`} data-outcome={result.outcome}>{text}</p>
}

/** El Constante: sorteo registrado o empate pendiente (sobre los candidatos definitivos, RF-122). */
function ConstantTieNote({ data, result, names }: { data: ChallengesResponse; result: CategoryAllocation; names: ReadonlyMap<string, string> }) {
  if (result.resolvedByRecord && data.constantDraw) {
    const winner = result.winners[0]
    return (
      <p className="chl-note" data-testid="constant-draw">
        Sorteo registrado ({formatEventDate(new Date(data.constantDraw.drawnAt))}):
        ganador {winner?.alias ?? "—"}. Método: {data.constantDraw.method}. Verificación: {data.constantDraw.verification}
      </p>
    )
  }
  if (result.tiedKeys.length < 2) return null
  return (
    <p className="chl-warning" data-testid="constant-tie">
      Empate en el primer lugar entre {aliasesOf(result.tiedKeys, names)}. Si persiste al cierre, se define por sorteo
      registrado por la administración.
      {result.recordMismatch && " El sorteo registrado no coincide con los candidatos definitivos y no se considera."}
    </p>
  )
}

/** Tarjetas de las seis categorías con su clasificación y su resultado (RF-19, RF-66…RF-72, RF-90…RF-96, RF-117…RF-122). */
export function ChallengeBoards() {
  const leaderboard = useLeaderboardQuery()
  const challenges = useChallengesQuery()
  const { allocation, amounts, distribution } = usePrizeAllocation()
  const rows = useMemo(() => leaderboard.data ?? [], [leaderboard.data])
  const data = challenges.data
  // El periodo viene de variables de build (constante en el cliente): no es dependencia.
  const cfg = getEventConfig()
  const nowMs = Date.now()
  const stage = getEventPhase(nowMs, cfg)
  const names = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of rows) m.set(riotIdKey(r.base.gameName, r.base.tagLine), r.base.alias || r.base.gameName)
    for (const p of data?.players ?? []) m.set(p.key, p.alias)
    return m
  }, [rows, data])

  const rankingBusy = useLoading(leaderboard.isLoading)
  const boardsBusy = useLoading(challenges.isLoading)
  const busy = rankingBusy || boardsBusy
  const loading = <Skeleton rows={BOARD_PAGE} height="3.3rem" />
  const error = <p className="chl-empty">No se pudo cargar la clasificación. Intenta nuevamente más tarde.</p>
  const noGames = "Aún no hay partidas válidas en el torneo."
  const excluded = rows.length - prizeEligibleRows(rows).length

  const provisional = allocation && nowMs < cfg.end.getTime()
    && PRIZE_CATEGORIES.some((c) => allocation.categories[c.id].outcome === "provisional")

  return (
    <>
    {busy ? <p className="chl-note chl-provisional"><SkeletonText width="22rem" /></p> : provisional && <p className="chl-note chl-provisional">Resultados provisionales: pueden cambiar hasta el cierre del torneo.</p>}
    <div className="chl-grid">
      {PRIZE_CATEGORIES.map((c) => {
        // Monto final (con redistribución al cierre); mientras carga la asignación, el monto base.
        const amount = amounts
          ? amounts.valid ? amounts.categories[c.id].final : null
          : prizeAmountFor(distribution, c.id)
        const result = allocation?.categories[c.id]
        const line = result ? <ResultLine result={result} amount={amounts?.categories[c.id] ?? null} names={names} /> : null
        const winners = new Set(result?.winners.map((w) => w.key) ?? [])
        // Un candidato provisional único ya se ve como fila destacada; la línea solo queda si no está a la vista.
        const lineFor = (entries: BoardEntry[]) =>
          result?.outcome === "provisional" && winners.size === 1 && result.tiedKeys.length < 2
            && entries.slice(0, BOARD_PAGE).some((e) => winners.has(e.key)) ? null : line
        let body: React.ReactNode
        if (c.id === "champion") {
          body = rankingBusy ? loading
            : leaderboard.isError ? error
            : (
              <>
                {lineFor(championEntries(rows, result))}
                <Board
                  label="Clasificación Campeón general"
                  entries={championEntries(rows, result)}
                  highlightKeys={result ? winners : undefined}
                  empty="Aún no hay participantes en el ranking."
                />
                {excluded > 0 && (
                  <p className="chl-footnote" data-testid="champion-excluded">
                    No incluye a {plural(excluded, "participante", "participantes")} sin derecho a premios (descalificado, retirado o sin derecho).
                  </p>
                )}
              </>
            )
        } else if (c.id === "runner_up") {
          body = rankingBusy ? loading
            : leaderboard.isError ? error
            : (
              <>
                {lineFor(runnerUpEntries(rows, result))}
                <Board
                  label="Clasificación Top 2"
                  entries={runnerUpEntries(rows, result)}
                  highlightKeys={result ? winners : undefined}
                  empty="Aún no hay un segundo participante habilitado en el ranking."
                />
              </>
            )
        } else if (boardsBusy) {
          body = loading
        } else if (challenges.isError || !data) {
          body = error
        } else if (c.id === "specialist") {
          body = (
            <>
              {lineFor(specialistEntries(data, result))}
              <Board
                label="Clasificación Especialista"
                entries={specialistEntries(data, result)}
                highlightKeys={result ? winners : undefined}
                empty="Aún nadie tiene victorias válidas en el torneo."
              />
            </>
          )
        } else if (c.id === "kda") {
          body = (
            <>
              {lineFor(kdaEntries(data, result))}
              <Board
                label="Clasificación Mejor KDA"
                entries={kdaEntries(data, result)}
                highlightKeys={result ? winners : undefined}
                empty={`Nadie llega aún a las ${data.kdaMinGames} partidas válidas.`}
              />
              <KdaPendingList data={data} />
            </>
          )
        } else if (c.id === "streak") {
          body = (
            <>
              {lineFor(streakEntries(data, result))}
              <Board label="Clasificación Mejor Racha" entries={streakEntries(data, result)} highlightKeys={result ? winners : undefined} empty={noGames} />
            </>
          )
        } else {
          body = (
            <>
              {result && result.tiedKeys.length < 2 && !result.resolvedByRecord && lineFor(constantEntries(data, result))}
              <Board label="Clasificación El Constante" entries={constantEntries(data, result)} highlightKeys={result ? winners : undefined} empty={noGames} />
              {result && <ConstantTieNote data={data} result={result} names={names} />}
            </>
          )
        }
        return <CategoryCard key={c.id} category={c} amount={busy ? undefined : amount} stage={stage} result={busy ? undefined : result}>{body}</CategoryCard>
      })}
    </div>
    </>
  )
}

// ─────────────────────────── Progreso del jugador ───────────────────────────

interface ProgressItem {
  id: PrizeCategoryId
  name: string
  position: string
  value: string
  leader: string
  gap: string
  games: string
  eligibility: string
  prize: string
}

function positionText(list: ChallengeStanding[] | undefined, key: string): string {
  const mine = list?.find((s) => s.key === key)
  return mine ? `${mine.position}° de ${list!.length}${mine.tied ? " (empate)" : ""}` : "—"
}

function gapText(list: ChallengeStanding[] | undefined, key: string, fmt: (n: number) => string): string {
  const mine = list?.find((s) => s.key === key)
  return mine ? (mine.position === 1 ? "Líder" : fmt(mine.gapToLeader)) : "—"
}

function leaderText(list: ChallengeStanding[] | undefined, fmt: (n: number) => string): string {
  const lead = list?.[0]
  return lead ? `${lead.alias} (${fmt(lead.value)})` : "—"
}

/** Rendimiento de un participante en cada categoría (RF-17, actualizado en el ciclo 2). */
export function PlayerChallengeProgress({ gameName, tagLine }: { gameName: string; tagLine: string }) {
  const leaderboard = useLeaderboardQuery()
  const challenges = useChallengesQuery()
  const { distribution } = usePrizeDistribution()
  const loading = useLoading(leaderboard.isLoading || challenges.isLoading)

  const items = useMemo<ProgressItem[]>(() => {
    const key = riotIdKey(gameName, tagLine)
    const prizeOf = (id: PrizeCategoryId) => {
      const amount = prizeAmountFor(distribution, id)
      return amount !== null ? formatClp(amount) : "—"
    }
    const out: ProgressItem[] = []

    // RF-92: la posición en Campeón general se cuenta solo entre participantes habilitados.
    const allRows = leaderboard.data ?? []
    const rows = prizeEligibleRows(allRows)
    const mineRow = allRows.find((r) => riotIdKey(r.base.gameName, r.base.tagLine) === key)
    const championBlocked = mineRow ? prizeIneligibilityReason(leaderboardAdminFlags(mineRow.base)) : null
    const idx = rows.findIndex((r) => riotIdKey(r.base.gameName, r.base.tagLine) === key)
    const leaderRow = rows[0]
    const solo = mineRow?.data.soloQ
    out.push({
      id: "champion",
      name: "Campeón general",
      position: idx >= 0 ? `${idx + 1}° de ${rows.length}` : "—",
      value: solo ? `${formatTierEs(solo.tier, solo.rank)} · ${solo.lp} LP` : "Sin clasificar",
      leader: leaderRow ? leaderRow.base.alias : "—",
      gap: idx > 0 && leaderRow ? `${rankValueOf(leaderRow) - rankValueOf(rows[idx])} pts` : idx === 0 ? "Líder" : "—",
      games: mineRow ? String(mineRow.tournament.games) : "—",
      eligibility: championBlocked ?? "Ranking general",
      prize: prizeOf("champion"),
    })
    // RF-C6-02 — Top 2: mismo ranking general; el objetivo es el segundo lugar habilitado.
    const secondRow = rows[1]
    out.push({
      id: "runner_up",
      name: "Top 2",
      position: idx >= 0 ? `${idx + 1}° de ${rows.length}` : "—",
      value: solo ? `${formatTierEs(solo.tier, solo.rank)} · ${solo.lp} LP` : "Sin clasificar",
      leader: secondRow ? secondRow.base.alias : "—",
      gap: idx > 1 && secondRow ? `${rankValueOf(secondRow) - rankValueOf(rows[idx])} pts` : idx === 1 ? "En 2.° lugar" : idx === 0 ? "1.er lugar" : "—",
      games: mineRow ? String(mineRow.tournament.games) : "—",
      eligibility: championBlocked ?? "Ranking general",
      prize: prizeOf("runner_up"),
    })

    const data = challenges.data
    const me = data?.players.find((p) => p.key === key)
    const noGames = !me || me.games === 0
    const reason = me ? prizeIneligibilityReason(me) : null
    const blocked = reason === null ? null : reason === "Sin derecho a premios" ? reason : `${reason} · sin derecho a premios`
    const games = me ? String(me.games) : "—"
    const count = (unit: [string, string]) => (n: number) => plural(Math.round(n), unit[0], unit[1])

    out.push({
      id: "specialist",
      name: "Especialista (OTP)",
      position: positionText(data?.specialist, key),
      // RF-C6-03: sin mínimo de partidas; se muestra el campeón con más victorias.
      value: me?.specialist
        ? `${me.specialist.championName}: ${me.specialist.wins}V / ${me.specialist.games} PJ`
        : "Sin partidas",
      leader: leaderText(data?.specialist, count(["victoria", "victorias"])),
      gap: gapText(data?.specialist, key, count(["victoria", "victorias"])),
      games,
      eligibility: blocked ?? (noGames ? "Sin partidas válidas" : "Participa"),
      prize: prizeOf("specialist"),
    })
    out.push({
      id: "kda",
      name: "Mejor KDA",
      position: positionText(data?.kda, key),
      value: me && me.games > 0 ? `${formatKda(me.kda)} · ${plural(me.perfectGames, "perfecta", "perfectas")}` : "Sin partidas",
      leader: leaderText(data?.kda, formatKda),
      gap: gapText(data?.kda, key, formatKda),
      games,
      eligibility: blocked ?? (noGames
        ? "Sin partidas válidas"
        : me!.games < KDA_MIN_VALID_GAMES
          ? `Faltan ${KDA_MIN_VALID_GAMES - me!.games} partidas para optar`
          : "Elegible"),
      prize: prizeOf("kda"),
    })
    out.push({
      id: "streak",
      name: "Mejor Racha",
      position: positionText(data?.streak, key),
      value: me && me.games > 0 ? `${me.bestStreak} (2.ª: ${me.secondStreak}) · actual ${me.currentStreak}` : "Sin partidas",
      leader: leaderText(data?.streak, count(["victoria", "victorias"])),
      gap: gapText(data?.streak, key, count(["victoria", "victorias"])),
      games,
      eligibility: blocked ?? (noGames ? "Sin partidas válidas" : "Participa"),
      prize: prizeOf("streak"),
    })
    out.push({
      id: "constant",
      name: "El Constante",
      position: positionText(data?.constant, key),
      value: me ? `${plural(me.constantDays, "día cumplido", "días cumplidos")}` : "—",
      leader: leaderText(data?.constant, count(["día", "días"])),
      gap: gapText(data?.constant, key, count(["día", "días"])),
      games,
      eligibility: blocked ?? (noGames ? "Sin partidas válidas" : "Participa"),
      prize: prizeOf("constant"),
    })
    return out
  }, [leaderboard.data, challenges.data, distribution, gameName, tagLine])

  return (
    <section className="sg-card sg-parchment chl-progress" aria-labelledby="chl-progress-title">
      <div className="sg-section-header">
        <h2 id="chl-progress-title" className="sg-prof-card-title" style={{ margin: 0 }}>Progreso en desafíos</h2>
        <Link href="/stats" className="sg-btn-ghost">Ver desafíos →</Link>
      </div>
      {challenges.isError && <p className="chl-warning">No se pudieron cargar las clasificaciones de desafíos.</p>}
      {loading ? <Skeleton rows={6} height="2.2rem" /> : <div className="chl-table-wrap">
        <table className="chl-table chl-progress-table">
          <thead>
            <tr>
              <th>Categoría</th><th>Posición</th><th>Valor</th><th>Líder</th><th>Diferencia</th><th className="num">Partidas</th><th>Estado</th><th className="num">Premio</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td data-label="Categoría">{i.name}</td>
                <td data-label="Posición">{i.position}</td>
                <td data-label="Valor">{i.value}</td>
                <td data-label="Líder">{i.leader}</td>
                <td data-label="Diferencia">{i.gap}</td>
                <td data-label="Partidas" className="num">{i.games}</td>
                <td data-label="Estado">{i.eligibility}</td>
                <td data-label="Premio" className="num">{i.prize}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    </section>
  )
}
