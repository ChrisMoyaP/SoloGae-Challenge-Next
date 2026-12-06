"use client"

import Link from "next/link"
import { useMemo } from "react"
import { ENTRY_FEE_CLP, formatClp } from "@/constants/edition"
import { getEventConfig } from "@/constants/events"
import { PRIZE_CATEGORIES, PRIZE_STATUS_LABEL, type PrizeCategory, type PrizeCategoryId } from "@/constants/prizes"
import { platformLabel } from "@/constants/regions"
import { useChallengesQuery, useLeaderboardQuery } from "@/hooks/useSharedQueries"
import { usePrizeDistribution } from "@/hooks/usePrizeDistribution"
import {
  computePerseverance,
  constantTiedLeaders,
  KDA_MIN_VALID_GAMES,
  riotIdKey,
  type PerseveranceResult,
} from "@/lib/challenges"
import { PERSEVERANCE_MIN_LAST_WEEK_GAMES } from "@/lib/activity"
import type { ChallengeStanding, ChallengesResponse, PlayerChallengeStats } from "@/types/Challenges"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import { calcRankValue } from "@/utils/calcRankValue"
import { getChampionImageUrl } from "@/utils/dataDragon"
import { formatKda } from "@/utils/kda"
import { buildPlayerUrl, formatTierEs } from "@/utils/playerUrl"
import type { PrizeDistribution } from "@/utils/prizePool"
import FallbackImage from "@/components/FallbackImage"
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

/** Resumen del pozo y su distribución por categoría (RF-15, distribución oficial del ciclo 2). */
export function PrizePoolSummary() {
  const { distribution, basis, loading } = usePrizeDistribution()

  return (
    <section className="sg-card chl-pool" aria-labelledby="chl-pool-title">
      <div className="sg-section-header">
        <h2 id="chl-pool-title" className="sg-section-title">Distribución de premios</h2>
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

      {basis === "estimated" && (
        <p className="chl-note">
          Monto estimado: aún no hay una cantidad confirmada de pagos, así que se usan los participantes activos como
          referencia. El pozo definitivo depende de las inscripciones con pago confirmado.
        </p>
      )}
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
      <p className="chl-footnote">
        Campeón general: 50 % del pozo. Perseverancia y El Constante: {formatClp(ENTRY_FEE_CLP)} cada uno. El monto restante se
        reparte en partes iguales entre Especialista, Mejor KDA y Mejor Racha (pesos enteros; el sobrante del redondeo se
        asigna en un orden fijo).
      </p>
    </section>
  )
}

// ─────────────────────────── Clasificaciones ───────────────────────────

interface BoardEntry {
  key: string
  position: number
  alias: string
  gameName: string
  tagLine: string
  region: string | null | undefined
  value: string
  detail: string
  icon?: string | null
  tied?: boolean
}

function Board({ entries, empty, label }: { entries: BoardEntry[]; empty: string; label: string }) {
  if (entries.length === 0) return <p className="chl-empty">{empty}</p>
  return (
    <ol className="chl-board" aria-label={label}>
      {entries.map((e) => (
        <li key={e.key} className={e.position === 1 ? "leader" : undefined}>
          <span className="chl-pos">{e.position}</span>
          {e.icon !== undefined && (
            <FallbackImage src={e.icon ?? ""} alt="" className="chl-champ" />
          )}
          <span className="chl-who">
            <Link href={buildPlayerUrl(e.gameName, e.tagLine)} className="chl-alias">{e.alias}</Link>
            <span className="chl-sub">{platformLabel(e.region)} · {e.detail}{e.tied ? " · empate" : ""}</span>
          </span>
          <span className="chl-value">{e.value}</span>
        </li>
      ))}
    </ol>
  )
}

function CategoryCard({ category, amount, children }: { category: PrizeCategory; amount: number | null; children: React.ReactNode }) {
  return (
    <article className="sg-card chl-card" data-category={category.id}>
      <header className="chl-card-head">
        <div>
          <h3 className="chl-card-title">{category.name}</h3>
          <p className="chl-card-desc">{category.description}</p>
        </div>
        <div className="chl-card-prize">
          <span className={STATUS_CLASS[category.status]}>{PRIZE_STATUS_LABEL[category.status]}</span>
          <strong>{amount !== null ? formatClp(amount) : "—"}</strong>
        </div>
      </header>
      {children}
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
  const leader = rows[0] ? rankValueOf(rows[0]) : 0
  return rows.slice(0, limit).map((r, i) => {
    const s = r.data.soloQ
    const gap = leader - rankValueOf(r)
    return {
      key: `${r.base.gameName}#${r.base.tagLine}`,
      position: i + 1,
      alias: r.base.alias || r.base.gameName,
      gameName: r.base.gameName,
      tagLine: r.base.tagLine,
      region: r.base.region,
      value: s ? `${s.lp} LP` : "—",
      detail: `${s ? formatTierEs(s.tier, s.rank) : "Sin clasificar"}${i === 0 ? " · líder" : ` · −${gap} pts`}`,
    }
  })
}

function playersByKey(data: ChallengesResponse | undefined): Map<string, PlayerChallengeStats> {
  return new Map((data?.players ?? []).map((p) => [p.key, p]))
}

function base(s: ChallengeStanding) {
  return { key: s.key, position: s.position, alias: s.alias, gameName: s.gameName, tagLine: s.tagLine, region: s.region, tied: s.tied }
}

function specialistEntries(data: ChallengesResponse, limit: number): BoardEntry[] {
  const players = playersByKey(data)
  return data.specialist.slice(0, limit).map((s) => {
    const c = players.get(s.key)?.specialist
    return {
      ...base(s),
      icon: c ? getChampionImageUrl(c.championName) : null,
      value: plural(s.value, "victoria", "victorias"),
      detail: c
        ? `${c.championName} · ${c.games} PJ · ${c.wins}V ${c.losses}D · ${pct(c.winrate)} WR · KDA ${formatKda(c.kda)}${s.gapToLeader > 0 ? ` · −${s.gapToLeader} V` : ""}`
        : "—",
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
      detail: `${plural(s.games, "partida", "partidas")} · ${plural(p?.perfectGames ?? 0, "perfecta", "perfectas")} · Elegible`,
    }
  })
}

function streakEntries(data: ChallengesResponse, limit: number): BoardEntry[] {
  const players = playersByKey(data)
  return data.streak.slice(0, limit).map((s) => {
    const p = players.get(s.key)
    return {
      ...base(s),
      value: plural(s.value, "victoria", "victorias"),
      detail: `2.ª racha: ${p?.secondStreak ?? 0} · KDA en la racha ${formatKda(p?.best?.kda)}${p?.best?.active ? " · activa" : ""}`,
    }
  })
}

function constantEntries(data: ChallengesResponse, limit: number): BoardEntry[] {
  const elapsed = data.constantDays.elapsed
  return data.constant.slice(0, limit).map((s) => ({
    ...base(s),
    value: plural(s.value, "día", "días"),
    detail: `de ${elapsed} transcurridos · ${pct(elapsed > 0 ? (s.value / elapsed) * 100 : null)}${s.gapToLeader > 0 ? ` · −${s.gapToLeader} vs. líder` : ""}`,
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

const PERSEVERANCE_STATE_TEXT: Record<PerseveranceResult["state"], string> = {
  provisional: "Clasificación provisional: el ganador se define al cierre del torneo.",
  final: "Resultado al cierre del torneo.",
  insufficient: "Menos de dos participantes cumplen los requisitos: por ahora no hay ganador.",
  tie_pending: "Empate en el ranking que impide identificar al penúltimo: pendiente de resolución administrativa.",
}

function check(ok: boolean) {
  return <span className={ok ? "chl-ok" : "chl-no"} aria-label={ok ? "cumple" : "no cumple"}>{ok ? "✓" : "✗"}</span>
}

function PerseveranceBoard({ result }: { result: PerseveranceResult }) {
  const candidate = result.rows.find((r) => r.key === result.candidateKey)
  return (
    <>
      <p className={result.state === "final" ? "chl-note" : "chl-warning"} role="status" data-testid="perseverance-state">
        {PERSEVERANCE_STATE_TEXT[result.state]}
        {candidate && ` ${result.state === "final" ? "Ganador" : "Candidato provisional"}: ${candidate.alias}.`}
      </p>
      {result.rows.length === 0 ? (
        <p className="chl-empty">Aún no hay participantes en el ranking.</p>
      ) : (
        <div className="chl-table-wrap chl-scroll">
          <table className="chl-table chl-compact" aria-label="Requisitos de Perseverancia">
            <thead>
              <tr>
                <th className="num">Pos.</th><th>Jugador</th><th className="num">Elegibles</th><th className="num">Partidas</th>
                <th className="num">Últ. 7 días</th><th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r) => (
                <tr key={r.key} className={r.key === result.candidateKey ? "chl-row-highlight" : undefined}>
                  <td data-label="Pos." className="num">{r.generalPosition}</td>
                  <td data-label="Jugador">{r.alias}</td>
                  <td data-label="Elegibles" className="num">{r.eligiblePosition ?? "—"}</td>
                  <td data-label="Partidas" className="num">{check(r.meetsGames)} {r.games}</td>
                  <td data-label="Últ. 7 días" className="num">{check(r.meetsLastWeek)} {r.gamesLastWeek}</td>
                  <td data-label="Estado">{check(r.meetsStatus)} {r.meetsStatus ? "Habilitado" : "No habilitado"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="chl-footnote">
        Requisitos: más de 100 partidas válidas, al menos {PERSEVERANCE_MIN_LAST_WEEK_GAMES} en los últimos 7 días del
        torneo, y no estar retirado, descalificado ni sin derecho a premios. La actividad de la última semana se evalúa
        definitivamente con el cierre configurado del torneo.
      </p>
    </>
  )
}

function ConstantTieNote({ data }: { data: ChallengesResponse }) {
  const tied = constantTiedLeaders(data.constant)
  if (data.constantDraw) {
    const winner = data.constant.find((s) => s.key === data.constantDraw!.winnerKey)
    return (
      <p className="chl-note" data-testid="constant-draw">
        Sorteo registrado ({new Date(data.constantDraw.drawnAt).toLocaleDateString("es-CL", { timeZone: "America/Santiago" })}):
        ganador {winner?.alias ?? "—"}. Método: {data.constantDraw.method}. Verificación: {data.constantDraw.verification}
      </p>
    )
  }
  if (tied.length === 0) return null
  return (
    <p className="chl-warning" data-testid="constant-tie">
      Empate en el primer lugar entre {tied.map((t) => t.alias).join(", ")}. Si persiste al cierre, el ganador se define por
      sorteo entre ellos, con igual probabilidad, registrado por la administración.
    </p>
  )
}

/** Tarjetas de las seis categorías con su clasificación (RF-19, RF-66…RF-72). */
export function ChallengeBoards({ limit = 5 }: { limit?: number }) {
  const leaderboard = useLeaderboardQuery()
  const challenges = useChallengesQuery()
  const { distribution } = usePrizeDistribution()
  const rows = useMemo(() => leaderboard.data ?? [], [leaderboard.data])
  const data = challenges.data

  // El periodo viene de variables de build (constante en el cliente): no es dependencia.
  const perseverance = useMemo(
    () => (data ? computePerseverance(generalRankingPositions(rows), data.players, { cfg: getEventConfig(), nowMs: Date.now() }) : null),
    [data, rows],
  )

  const loading = <p className="chl-empty">Cargando…</p>
  const error = <p className="chl-empty">No se pudo cargar la clasificación. Intenta nuevamente más tarde.</p>
  const noGames = "Aún no hay partidas válidas en el torneo."

  return (
    <div className="chl-grid">
      {PRIZE_CATEGORIES.map((c) => {
        const amount = prizeAmountFor(distribution, c.id)
        let body: React.ReactNode
        if (c.id === "champion") {
          body = leaderboard.isLoading ? loading
            : leaderboard.isError ? error
            : <Board label="Clasificación Campeón general" entries={championEntries(rows, limit)} empty="Aún no hay participantes en el ranking." />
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
          body = perseverance ? <PerseveranceBoard result={perseverance} /> : loading
        }
        return <CategoryCard key={c.id} category={c} amount={amount}>{body}</CategoryCard>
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
    return {
      key: p.key, position, alias: p.alias, gameName: p.gameName, tagLine: p.tagLine, region: p.region,
      value: plural(p.perfectGames, "perfecta", "perfectas"),
      detail: `${pct(p.perfectRate)} de ${plural(p.games, "partida", "partidas")}`,
    }
  })
  const total = (data?.players ?? []).reduce((n, p) => n + p.perfectGames, 0)
  return (
    <section className="sg-card chl-card" data-section="perfect-games" aria-labelledby="chl-perfect-title">
      <header className="chl-card-head">
        <div>
          <h3 id="chl-perfect-title" className="chl-card-title">Partidas con KDA perfecto</h3>
          <p className="chl-card-desc">
            0 muertes y al menos un asesinato o asistencia, gane o pierda. Es el primer desempate de Mejor KDA.
          </p>
        </div>
        <div className="chl-card-prize"><span className="sg-badge sg-badge-teal">Total</span><strong>{data ? total : "—"}</strong></div>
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

    const rows = leaderboard.data ?? []
    const idx = rows.findIndex((r) => riotIdKey(r.base.gameName, r.base.tagLine) === key)
    const leaderRow = rows[0]
    out.push({
      id: "champion",
      name: "Campeón general",
      position: idx >= 0 ? `${idx + 1}° de ${rows.length}` : "—",
      value: idx >= 0 && rows[idx].data.soloQ ? `${formatTierEs(rows[idx].data.soloQ!.tier, rows[idx].data.soloQ!.rank)} · ${rows[idx].data.soloQ!.lp} LP` : "Sin clasificar",
      leader: leaderRow ? leaderRow.base.alias : "—",
      gap: idx > 0 && leaderRow ? `${rankValueOf(leaderRow) - rankValueOf(rows[idx])} pts` : idx === 0 ? "Líder" : "—",
      games: idx >= 0 ? String(rows[idx].tournament.games) : "—",
      eligibility: "Ranking general",
      prize: prizeOf("champion"),
    })

    const data = challenges.data
    const me = data?.players.find((p) => p.key === key)
    const noGames = !me || me.games === 0
    const eligibleStatus = (p: PlayerChallengeStats | undefined) =>
      !p ? "—" : !p.prizeEligible || p.retiredMarker || p.competitionStatus === "withdrawn" || p.competitionStatus === "disqualified"
        ? "Sin derecho a premios"
        : null
    const blocked = eligibleStatus(me)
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
      eligibility: blocked ?? (me
        ? [me.games >= 101 ? null : `faltan ${101 - me.games} partidas`, me.gamesLastWeek >= PERSEVERANCE_MIN_LAST_WEEK_GAMES ? null : `faltan ${PERSEVERANCE_MIN_LAST_WEEK_GAMES - me.gamesLastWeek} en la última semana`]
            .filter(Boolean).join(" · ") || "Cumple los requisitos (provisional)"
        : "—"),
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
