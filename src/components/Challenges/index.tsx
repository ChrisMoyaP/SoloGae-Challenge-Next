"use client"

import Link from "next/link"
import { useMemo } from "react"
import { ENTRY_FEE_CLP, formatClp } from "@/constants/edition"
import { formatEventDate, getEventConfig, getEventPhase, type EventConfig } from "@/constants/events"
import { PRIZE_CATEGORIES, PRIZE_STATUS_LABEL, type PrizeCategory, type PrizeCategoryId } from "@/constants/prizes"
import { platformLabel } from "@/constants/regions"
import { useChallengesQuery, useLeaderboardQuery } from "@/hooks/useSharedQueries"
import { usePrizeDistribution } from "@/hooks/usePrizeDistribution"
import {
  computePerseverance,
  constantTiedLeaders,
  KDA_MIN_VALID_GAMES,
  perseverancePhase,
  perseveranceRequirements,
  riotIdKey,
  type PerseveranceResult,
  type PerseveranceRow,
  type RequirementState,
} from "@/lib/challenges"
import { leaderboardAdminFlags, prizeEligibleRows, prizeIneligibilityReason } from "@/lib/eligibility"
import { lastWeekWindow, PERSEVERANCE_MIN_LAST_WEEK_GAMES } from "@/lib/activity"
import type { ChallengeStanding, ChallengesResponse, PlayerChallengeStats } from "@/types/Challenges"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import { calcRankValue } from "@/utils/calcRankValue"
import { getChampionImageUrl } from "@/utils/dataDragon"
import { formatKda } from "@/utils/kda"
import { buildPlayerUrl, formatTierEs } from "@/utils/playerUrl"
import type { PrizeDistribution } from "@/utils/prizePool"
import FallbackImage from "@/components/FallbackImage"
import InfoTooltip from "@/components/InfoTooltip"
import "./styles.css"

const STATUS_CLASS: Record<PrizeCategory["status"], string> = {
  active: "sg-badge sg-badge-teal",
  criteria_pending: "sg-badge sg-badge-challenge",
  to_announce: "sg-badge sg-badge-tournament",
}

function prizeAmountFor(distribution: PrizeDistribution, id: PrizeCategoryId): number | null {
  if (!distribution.valid) return null
  return distribution.prizes.find((p) => p.id === id)?.amount ?? null
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const pct = (n: number | null | undefined) => (typeof n === "number" ? `${n.toFixed(1)} %` : "—")

// ─────────────────────────── Pozo ───────────────────────────

/**
 * RF-112 — Reglas del pozo en un tooltip (antes: dos párrafos fijos bajo la tabla).
 * Mismo contenido; la fórmula y los montos no cambian (src/utils/prizePool.ts).
 */
export function PrizePoolRules({ basis }: { basis: "confirmed" | "estimated" }) {
  return (
    <dl>
      <div>
        <dt>Campeón general</dt>
        <dd>50 % del pozo.</dd>
      </div>
      <div>
        <dt>Premios fijos</dt>
        <dd>Perseverancia y El Constante: {formatClp(ENTRY_FEE_CLP)} cada uno.</dd>
      </div>
      <div>
        <dt>Resto del pozo</dt>
        <dd>Se reparte en partes iguales entre Especialista, Mejor KDA y Mejor Racha.</dd>
      </div>
      <div>
        <dt>Redondeo</dt>
        <dd>Montos en pesos enteros; el sobrante se asigna en un orden fijo.</dd>
      </div>
      <div>
        <dt>{basis === "confirmed" ? "Pozo confirmado" : "Pozo estimado"}</dt>
        <dd>
          {basis === "confirmed"
            ? "Calculado con los pagos confirmados por la organización."
            : "Aún no hay pagos confirmados: se usan los participantes activos como referencia."}
        </dd>
      </div>
    </dl>
  )
}

/** Resumen del pozo y su distribución por categoría (RF-15, distribución oficial del ciclo 2). */
export function PrizePoolSummary() {
  const { distribution, basis, loading } = usePrizeDistribution()

  return (
    <section className="sg-card chl-pool" aria-labelledby="chl-pool-title">
      <div className="sg-section-header">
        <div className="chl-pool-titlerow">
          <h2 id="chl-pool-title" className="sg-section-title">Distribución de premios</h2>
          <InfoTooltip label="Cómo se reparte el pozo" title="Cómo se reparte el pozo">
            <PrizePoolRules basis={basis} />
          </InfoTooltip>
        </div>
        <span className={basis === "confirmed" ? "sg-badge sg-badge-teal" : "sg-badge sg-badge-challenge"}>
          {basis === "confirmed" ? "Pozo confirmado" : "Pozo estimado"}
        </span>
      </div>

      <div className="chl-pool-kpis">
        <div>
          <span className="chl-kpi-label">Pozo total</span>
          <strong className="chl-kpi-value" data-testid="prize-pool-total">
            {loading ? "…" : formatClp(distribution.total)}
          </strong>
        </div>
        <div>
          <span className="chl-kpi-label">{basis === "confirmed" ? "Pagos confirmados" : "Participantes activos (estimación)"}</span>
          <strong className="chl-kpi-value">{loading ? "…" : distribution.participants}</strong>
        </div>
        <div>
          <span className="chl-kpi-label">Inscripción</span>
          <strong className="chl-kpi-value">{formatClp(ENTRY_FEE_CLP)}</strong>
        </div>
      </div>

      {distribution.warning && !loading && <p className="chl-warning" role="status">{distribution.warning}</p>}

      <div className="chl-table-wrap">
        <table className="chl-table">
          <thead>
            <tr>
              <th>Categoría</th>
              <th>Estado</th>
              <th className="num">Premio</th>
              <th className="num">% del pozo</th>
            </tr>
          </thead>
          <tbody>
            {PRIZE_CATEGORIES.map((c) => {
              const prize = distribution.valid ? distribution.prizes.find((p) => p.id === c.id) : undefined
              return (
                <tr key={c.id} data-category-row={c.id}>
                  <td data-label="Categoría">{c.name}</td>
                  <td data-label="Estado"><span className={STATUS_CLASS[c.status]}>{PRIZE_STATUS_LABEL[c.status]}</span></td>
                  <td data-label="Premio" className="num">{prize && !loading ? formatClp(prize.amount) : "—"}</td>
                  <td data-label="% del pozo" className="num">{prize && !loading ? `${prize.percent.toFixed(1)} %` : "—"}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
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

function Board({ entries, empty, label, highlightKey }: { entries: BoardEntry[]; empty: string; label: string; highlightKey?: string | null }) {
  if (entries.length === 0) return <p className="chl-empty">{empty}</p>
  const withIcon = entries.some((e) => e.icon)
  return (
    <ol className={withIcon ? "chl-board chl-board--icon" : "chl-board"} aria-label={label}>
      {entries.map((e) => {
        const leader = highlightKey === undefined ? e.position === 1 : e.key === highlightKey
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

function CategoryCard({ category, amount, stage, children }: { category: PrizeCategory; amount: number | null; stage: EventStage; children: React.ReactNode }) {
  const badge = category.status === "active" ? STAGE_BADGE[stage] : { text: PRIZE_STATUS_LABEL[category.status], cls: STATUS_CLASS[category.status] }
  return (
    <article className="sg-card chl-card" data-category={category.id}>
      <header className="chl-card-head">
        <div className="chl-card-titlerow">
          <h3 className="chl-card-title">{category.name}</h3>
          <InfoTooltip label={`Reglas de ${category.name}`} title={category.name}>
            <CategoryRules category={category} />
          </InfoTooltip>
          <span className={`${badge.cls} chl-card-badge`}>{badge.text}</span>
        </div>
        <strong className="chl-card-amount">{amount !== null ? formatClp(amount) : "—"}</strong>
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

/**
 * Posiciones del ranking general (orden de /api/leaderboard). Para Perseverancia, quienes tienen
 * exactamente el mismo valor de rango comparten posición (no se inventa un desempate).
 */
export function generalRankingPositions(rows: ParticipantRow[]): { key: string; position: number }[] {
  let position = 0
  return rows.map((r, i) => {
    if (i === 0 || rankValueOf(rows[i - 1]) !== rankValueOf(r)) position = i + 1
    return { key: riotIdKey(r.base.gameName, r.base.tagLine), position }
  })
}

function championEntries(rows: ParticipantRow[], limit: number): BoardEntry[] {
  const eligible = prizeEligibleRows(rows)
  const leader = eligible[0] ? rankValueOf(eligible[0]) : 0
  return eligible.slice(0, limit).map((r, i) => {
    const s = r.data.soloQ
    const gap = leader - rankValueOf(r)
    return {
      key: `${r.base.gameName}#${r.base.tagLine}`,
      position: i + 1,
      alias: r.base.alias || r.base.gameName,
      gameName: r.base.gameName,
      tagLine: r.base.tagLine,
      value: s ? String(s.lp) : "—",
      unit: s ? "LP" : undefined,
      meta: [platformLabel(r.base.region), s ? formatTierEs(s.tier, s.rank) : "Sin clasificar", ...(i > 0 && gap > 0 ? [`−${gap} pts`] : [])],
    }
  })
}

function playersByKey(data: ChallengesResponse | undefined): Map<string, PlayerChallengeStats> {
  return new Map((data?.players ?? []).map((p) => [p.key, p]))
}

function base(s: ChallengeStanding) {
  return { key: s.key, position: s.position, alias: s.alias, gameName: s.gameName, tagLine: s.tagLine, flags: s.tied ? ["empate"] : [] }
}

function specialistEntries(data: ChallengesResponse, limit: number): BoardEntry[] {
  const players = playersByKey(data)
  return data.specialist.slice(0, limit).map((s) => {
    const c = players.get(s.key)?.specialist
    return {
      ...base(s),
      icon: { src: c ? getChampionImageUrl(c.championName) : null, name: c?.championName ?? "Sin campeón" },
      value: String(s.value),
      unit: s.value === 1 ? "victoria" : "victorias",
      meta: c ? [c.championName, `${pct(c.winrate)} WR`, `${c.games} PJ`] : ["—"],
      title: c
        ? `${s.alias} · ${c.championName}: ${c.wins} victorias y ${c.losses} derrotas en ${c.games} partidas · ${pct(c.winrate)} WR · KDA ${formatKda(c.kda)}`
        : undefined,
    }
  })
}

function kdaEntries(data: ChallengesResponse, limit: number): BoardEntry[] {
  const players = playersByKey(data)
  return data.kda.slice(0, limit).map((s) => {
    const p = players.get(s.key)
    return {
      ...base(s),
      value: formatKda(s.value),
      unit: "KDA",
      meta: [plural(s.games, "partida", "partidas"), plural(p?.perfectGames ?? 0, "perfecta", "perfectas")],
    }
  })
}

function streakEntries(data: ChallengesResponse, limit: number): BoardEntry[] {
  const players = playersByKey(data)
  return data.streak.slice(0, limit).map((s) => {
    const p = players.get(s.key)
    return {
      ...base(s),
      value: String(s.value),
      unit: s.value === 1 ? "victoria" : "victorias",
      meta: [`2.ª racha: ${p?.secondStreak ?? 0}`, `KDA de la racha: ${formatKda(p?.best?.kda)}`, ...(p?.best?.active ? ["en curso"] : [])],
    }
  })
}

function constantEntries(data: ChallengesResponse, limit: number): BoardEntry[] {
  const elapsed = data.constantDays.elapsed
  return data.constant.slice(0, limit).map((s) => ({
    ...base(s),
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
      <ul>
        {data.kdaPending.map((p) => (
          <li key={p.key}>
            <span>{p.alias}</span>
            <span className="chl-sub">
              {p.games} PJ · KDA {formatKda(p.kda)} · {plural(p.perfectGames, "perfecta", "perfectas")} · faltan {p.remaining}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

// ── Perseverancia (RF-95, RF-96) ──

function perseveranceStateText(result: PerseveranceResult, lastWeekFrom: string): string {
  const candidate = result.rows.find((r) => r.key === result.candidateKey)
  switch (result.phase) {
    case "not_started":
      return "El torneo aún no comienza: la clasificación se arma con las primeras partidas."
    case "closed":
      if (result.state === "final") return `Resultado al cierre del torneo. Ganador: ${candidate?.alias ?? "—"}.`
      if (result.state === "tie_pending") return "Empate en el ranking que impide identificar al penúltimo: pendiente de resolución administrativa."
      return "Menos de dos participantes cumplen los requisitos al cierre: no hay ganador."
    default: {
      const week = result.phase === "last_week"
        ? "Última semana en curso: cada participante necesita al menos 5 partidas válidas antes del cierre."
        : `La actividad de la última semana se evalúa desde el ${lastWeekFrom}; por ahora queda pendiente.`
      if (result.state === "tie_pending") return `${week} Empate en el ranking alrededor del penúltimo lugar (provisional).`
      if (!candidate) return `${week} Aún no hay dos participantes con más de 100 partidas válidas: el candidato se define con el avance del torneo.`
      return `${week} Candidato provisional: ${candidate.alias}.`
    }
  }
}

const REQ_ICON: Record<RequirementState, { icon: string; label: string; cls: string }> = {
  met: { icon: "✓", label: "cumple", cls: "chl-ok" },
  in_progress: { icon: "…", label: "en progreso", cls: "chl-progress-mark" },
  pending: { icon: "◷", label: "pendiente de evaluación", cls: "chl-pending-mark" },
  failed: { icon: "✗", label: "no cumple", cls: "chl-no" },
}

function Req({ state, children }: { state: RequirementState; children: React.ReactNode }) {
  const r = REQ_ICON[state]
  return (
    <span className="chl-req">
      <span className={r.cls} aria-label={r.label} role="img">{r.icon}</span> {children}
    </span>
  )
}

function lastWeekText(r: PerseveranceRow): string {
  if (r.lastWeekState === "pending") return "Últ. semana: pendiente"
  if (r.lastWeekState === "in_progress") return `Últ. semana: ${r.gamesLastWeek}/${PERSEVERANCE_MIN_LAST_WEEK_GAMES} (faltan ${r.lastWeekMissing})`
  return `Últ. semana: ${r.gamesLastWeek}`
}

function gamesText(r: PerseveranceRow): string {
  return r.gamesState === "in_progress" ? `${r.games} PJ (faltan ${r.gamesMissing})` : `${r.games} PJ`
}

function PerseveranceBoard({ result, players, cfg }: { result: PerseveranceResult; players: Map<string, PlayerChallengeStats>; cfg: EventConfig }) {
  const lastWeekFrom = formatEventDate(new Date(lastWeekWindow(cfg).fromMs))
  const closed = result.phase === "closed"
  const eligible = result.rows.filter((r) => r.eligible)
  // Vista compacta: los últimos elegibles (donde se decide el penúltimo), en orden del ranking.
  const shown = eligible.slice(-4)
  const tied = new Set(result.tiedKeys)
  const entries: BoardEntry[] = shown.map((r) => {
    const p = players.get(r.key)
    return {
      key: r.key,
      position: r.generalPosition,
      alias: r.alias,
      gameName: p?.gameName ?? r.alias,
      tagLine: p?.tagLine ?? "",
      value: r.key === result.candidateKey ? (closed ? "Ganador" : "Candidato") : `${r.eligiblePosition}.° elegible`,
      meta: [gamesText(r), lastWeekText(r)],
      flags: tied.has(r.key) ? ["empate"] : [],
    }
  })
  const statusClass = result.state === "final" ? "chl-note" : result.phase === "closed" ? "chl-warning" : "chl-info"
  return (
    <>
      <p className={statusClass} role="status" data-testid="perseverance-state" data-phase={result.phase}>
        {perseveranceStateText(result, lastWeekFrom)}
      </p>
      {result.rows.length === 0 ? (
        <p className="chl-empty">Aún no hay participantes en el ranking.</p>
      ) : (
        <>
          <Board
            label="Clasificación Perseverancia"
            entries={entries}
            highlightKey={result.candidateKey}
            empty={closed ? "Ningún participante cumple los requisitos." : "Aún nadie cumple los requisitos evaluables hasta ahora."}
          />
          <details className="chl-pending" data-testid="perseverance-full">
            <summary>Ver clasificación completa ({result.rows.length})</summary>
            <ul className="chl-req-list" aria-label="Requisitos de Perseverancia">
              {result.rows.map((r) => {
                const p = players.get(r.key)
                const reason = p ? prizeIneligibilityReason(p) : null
                return (
                  <li key={r.key} className={r.key === result.candidateKey ? "chl-row-highlight" : undefined}>
                    <span className="chl-req-who">
                      <span className="chl-pos">{r.generalPosition}</span>
                      <span>{r.alias}</span>
                      <span className={r.eligible ? "chl-flag chl-flag-ok" : "chl-flag"}>
                        {r.eligible ? (closed ? "Elegible" : "Elegible (provisional)") : reason ?? "No elegible"}
                      </span>
                    </span>
                    <span className="chl-req-items">
                      <Req state={r.gamesState}>{gamesText(r)}</Req>
                      <Req state={r.lastWeekState}>{lastWeekText(r)}</Req>
                      <Req state={r.meetsStatus ? "met" : "failed"}>{r.meetsStatus ? "Habilitado" : "No habilitado"}</Req>
                    </span>
                  </li>
                )
              })}
            </ul>
          </details>
        </>
      )}
    </>
  )
}

function ConstantTieNote({ data }: { data: ChallengesResponse }) {
  const tied = constantTiedLeaders(data.constant)
  if (data.constantDraw) {
    const winner = data.constant.find((s) => s.key === data.constantDraw!.winnerKey)
    return (
      <p className="chl-note" data-testid="constant-draw">
        Sorteo registrado ({formatEventDate(new Date(data.constantDraw.drawnAt))}):
        ganador {winner?.alias ?? "—"}. Método: {data.constantDraw.method}. Verificación: {data.constantDraw.verification}
      </p>
    )
  }
  if (tied.length === 0) return null
  return (
    <p className="chl-warning" data-testid="constant-tie">
      Empate en el primer lugar entre {tied.map((t) => t.alias).join(", ")}. Si persiste al cierre, se define por sorteo
      registrado por la administración.
    </p>
  )
}

/** Tarjetas de las seis categorías con su clasificación (RF-19, RF-66…RF-72, RF-90…RF-96). */
export function ChallengeBoards({ limit = 5 }: { limit?: number }) {
  const leaderboard = useLeaderboardQuery()
  const challenges = useChallengesQuery()
  const { distribution } = usePrizeDistribution()
  const rows = useMemo(() => leaderboard.data ?? [], [leaderboard.data])
  const data = challenges.data
  // El periodo viene de variables de build (constante en el cliente): no es dependencia.
  const cfg = getEventConfig()
  const nowMs = Date.now()
  const stage = getEventPhase(nowMs, cfg)

  const perseverance = useMemo(
    () => (data ? computePerseverance(generalRankingPositions(rows), data.players, { cfg: getEventConfig(), nowMs: Date.now() }) : null),
    [data, rows],
  )
  const players = useMemo(() => playersByKey(data), [data])

  const loading = <p className="chl-empty">Cargando…</p>
  const error = <p className="chl-empty">No se pudo cargar la clasificación. Intenta nuevamente más tarde.</p>
  const noGames = "Aún no hay partidas válidas en el torneo."
  const excluded = rows.length - prizeEligibleRows(rows).length

  return (
    <div className="chl-grid">
      {PRIZE_CATEGORIES.map((c) => {
        const amount = prizeAmountFor(distribution, c.id)
        let body: React.ReactNode
        if (c.id === "champion") {
          body = leaderboard.isLoading ? loading
            : leaderboard.isError ? error
            : (
              <>
                <Board label="Clasificación Campeón general" entries={championEntries(rows, limit)} empty="Aún no hay participantes en el ranking." />
                {excluded > 0 && (
                  <p className="chl-footnote" data-testid="champion-excluded">
                    No incluye a {plural(excluded, "participante", "participantes")} sin derecho a premios (descalificado, retirado o sin derecho).
                  </p>
                )}
              </>
            )
        } else if (challenges.isLoading || (c.id === "perseverance" && leaderboard.isLoading)) {
          body = loading
        } else if (challenges.isError || !data || (c.id === "perseverance" && leaderboard.isError)) {
          body = error
        } else if (c.id === "specialist") {
          body = <Board label="Clasificación Especialista" entries={specialistEntries(data, limit)} empty={noGames} />
        } else if (c.id === "kda") {
          body = (
            <>
              <Board
                label="Clasificación Mejor KDA"
                entries={kdaEntries(data, limit)}
                empty={`Nadie supera aún las 100 partidas válidas (mínimo: ${data.kdaMinGames}).`}
              />
              <KdaPendingList data={data} />
            </>
          )
        } else if (c.id === "streak") {
          body = <Board label="Clasificación Mejor Racha" entries={streakEntries(data, limit)} empty={noGames} />
        } else if (c.id === "constant") {
          body = (
            <>
              <Board label="Clasificación El Constante" entries={constantEntries(data, limit)} empty={noGames} />
              <ConstantTieNote data={data} />
            </>
          )
        } else {
          body = perseverance ? <PerseveranceBoard result={perseverance} players={players} cfg={cfg} /> : loading
        }
        return <CategoryCard key={c.id} category={c} amount={amount} stage={stage}>{body}</CategoryCard>
      })}
    </div>
  )
}

// ─────────────────────────── Partidas perfectas (RF-68) ───────────────────────────

/** Partidas con KDA perfecto (0 muertes y K + A ≥ 1), calculadas desde las partidas válidas. */
export function PerfectGamesBoard({ limit = 5 }: { limit?: number }) {
  const challenges = useChallengesQuery()
  const data = challenges.data
  const list = useMemo(
    () => (data?.players ?? [])
      .filter((p) => p.perfectGames > 0)
      .sort((a, b) => b.perfectGames - a.perfectGames || (b.perfectRate ?? 0) - (a.perfectRate ?? 0) || a.alias.localeCompare(b.alias, "es")),
    [data],
  )
  let position = 0
  const entries: BoardEntry[] = list.slice(0, limit).map((p, i) => {
    if (i === 0 || list[i - 1].perfectGames !== p.perfectGames) position = i + 1
    const reason = prizeIneligibilityReason(p)
    return {
      key: p.key, position, alias: p.alias, gameName: p.gameName, tagLine: p.tagLine,
      value: String(p.perfectGames),
      unit: p.perfectGames === 1 ? "perfecta" : "perfectas",
      meta: [platformLabel(p.region), `${pct(p.perfectRate)} de ${plural(p.games, "partida", "partidas")}`],
      // RF-92: estadística informativa; se identifica a quien no puede optar a premios.
      flags: reason ? [reason] : [],
    }
  })
  const total = (data?.players ?? []).reduce((n, p) => n + p.perfectGames, 0)
  return (
    <section className="sg-card chl-card" data-section="perfect-games" aria-labelledby="chl-perfect-title">
      <header className="chl-card-head">
        <div className="chl-card-titlerow">
          <h3 id="chl-perfect-title" className="chl-card-title">Partidas con KDA perfecto</h3>
          <span className="sg-badge sg-badge-teal chl-card-badge">Total</span>
        </div>
        <strong className="chl-card-amount">{data ? total : "—"}</strong>
        <p className="chl-card-desc">
          0 muertes y al menos un asesinato o asistencia, gane o pierda. Es el primer desempate de Mejor KDA.
        </p>
      </header>
      {challenges.isLoading ? <p className="chl-empty">Cargando…</p>
        : challenges.isError ? <p className="chl-empty">No se pudo cargar la clasificación. Intenta nuevamente más tarde.</p>
        : <Board label="Partidas con KDA perfecto" entries={entries} empty="Aún no hay partidas con KDA perfecto." />}
    </section>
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

/** RF-96 — Estado de Perseverancia de un participante según la fase del torneo. */
function perseveranceProgressText(me: PlayerChallengeStats): string {
  const phase = perseverancePhase(getEventConfig(), Date.now())
  const r = perseveranceRequirements(me, phase)
  const parts = [
    r.gamesState === "met" ? null : r.gamesState === "failed" ? "no alcanzó 101 partidas" : `faltan ${r.gamesMissing} partidas`,
    r.lastWeekState === "met" ? null
      : r.lastWeekState === "pending" ? "última semana: pendiente"
      : r.lastWeekState === "failed" ? `solo ${me.gamesLastWeek} en la última semana`
      : `faltan ${r.lastWeekMissing} en la última semana`,
  ].filter(Boolean)
  if (phase === "closed") return r.eligible ? "Elegible" : `No elegible: ${parts.join(" · ")}`
  return parts.length ? `Provisional: ${parts.join(" · ")}` : "Cumple los requisitos (provisional)"
}

/** Rendimiento de un participante en cada categoría (RF-17, actualizado en el ciclo 2). */
export function PlayerChallengeProgress({ gameName, tagLine }: { gameName: string; tagLine: string }) {
  const leaderboard = useLeaderboardQuery()
  const challenges = useChallengesQuery()
  const { distribution } = usePrizeDistribution()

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
      value: me?.specialist ? `${me.specialist.championName}: ${me.specialist.wins}V / ${me.specialist.games} PJ` : "Sin partidas",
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
      id: "perseverance",
      name: "Perseverancia",
      position: "Ver desafíos",
      value: me ? `${me.games} PJ · ${me.gamesLastWeek} en la última semana` : "—",
      leader: "—",
      gap: "—",
      games,
      eligibility: blocked ?? (me ? perseveranceProgressText(me) : "—"),
      prize: prizeOf("perseverance"),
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
    <section className="sg-card chl-progress" aria-labelledby="chl-progress-title">
      <div className="sg-section-header">
        <h2 id="chl-progress-title" className="sg-prof-card-title" style={{ margin: 0 }}>Progreso en desafíos</h2>
        <Link href="/stats" className="sg-btn-ghost">Ver desafíos →</Link>
      </div>
      {challenges.isError && <p className="chl-warning">No se pudieron cargar las clasificaciones de desafíos.</p>}
      <div className="chl-table-wrap">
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
      </div>
    </section>
  )
}
