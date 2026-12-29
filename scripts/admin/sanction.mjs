// RF-C7-09 — Registro MANUAL de una sanción (participant_sanctions). Nada es automático: la
// organización decide, este script solo registra lo que se le indica, con confirmación.
//
//   node scripts/admin/sanction.mjs --riot-id "Nombre#TAG" --kind suspension --reason "Motivo" \
//        --starts 2027-01-20T00:00:00-03:00 --ends 2027-01-22T00:00:00-03:00 --actor "Nombre" --confirm [--production]
//   kind: warning | suspension | prize_forfeit | disqualification
//
// Destino: rama Neon aislada verificada (por defecto) o producción con --production + ADMIN_DATABASE_URL.
// No cambia competition_status: si corresponde (p. ej. descalificación), se cambia aparte y de forma explícita.
import { AdminScriptError, connectAdminDb, logResult, main, parseArgs, requireWrite } from "./lib.mjs"

export const SANCTION_KINDS = ["warning", "suspension", "prize_forfeit", "disqualification"]

export function parseSanction(flags) {
  const [gameName, tagLine] = String(flags["riot-id"] ?? "").split("#")
  if (!gameName?.trim() || !tagLine?.trim()) throw new AdminScriptError("--riot-id \"Nombre#TAG\" es obligatorio.")
  const kind = String(flags.kind ?? "")
  if (!SANCTION_KINDS.includes(kind)) throw new AdminScriptError(`--kind debe ser uno de: ${SANCTION_KINDS.join(", ")}.`)
  const reason = typeof flags.reason === "string" ? flags.reason.trim() : ""
  if (reason.length < 5) throw new AdminScriptError("--reason es obligatorio (mínimo 5 caracteres).")
  const date = (v, name) => {
    if (v === undefined) return null
    const ms = Date.parse(String(v))
    if (!Number.isFinite(ms) || !/[zZ]|[+-]\d{2}:\d{2}$/.test(String(v))) throw new AdminScriptError(`${name} debe ser ISO 8601 con zona horaria.`)
    return new Date(ms).toISOString()
  }
  const startsAt = date(flags.starts, "--starts")
  const endsAt = date(flags.ends, "--ends")
  if (kind === "suspension" && (!startsAt || !endsAt)) throw new AdminScriptError("Una suspensión requiere --starts y --ends.")
  if (startsAt && endsAt && endsAt <= startsAt) throw new AdminScriptError("--ends debe ser posterior a --starts.")
  return { gameName: gameName.trim(), tagLine: tagLine.trim(), kind, reason: reason.slice(0, 500), startsAt, endsAt }
}

const isMain = process.argv[1] && import.meta.filename && process.argv[1].replace(/\\/g, "/").endsWith("scripts/admin/sanction.mjs")
if (isMain) {
  await main(async () => {
    const { flags } = parseArgs(process.argv.slice(2))
    const sanction = parseSanction(flags)
    const write = requireWrite(flags)
    console.log(`[admin] sanción: ${sanction.kind} a ${sanction.gameName}#${sanction.tagLine} · ${sanction.startsAt ?? "—"} → ${sanction.endsAt ?? "—"}`)
    if (!write.confirmed) {
      console.log("[admin] Simulación: agrega --confirm y --actor para registrar. No se hizo nada.")
      return 0
    }
    const db = await connectAdminDb(flags)
    console.log(`[admin] destino: ${db.label}`)
    const found = await db.sql`
      SELECT id FROM participants WHERE lower(game_name) = lower(${sanction.gameName}) AND lower(tag_line) = lower(${sanction.tagLine})`
    if (found.length !== 1) throw new AdminScriptError("Participante no encontrado (o ambiguo). Nada se registró.")
    const [row] = await db.sql`
      INSERT INTO participant_sanctions (participant_id, kind, reason, starts_at, ends_at)
      VALUES (${found[0].id}, ${sanction.kind}, ${sanction.reason}, ${sanction.startsAt}::timestamptz, ${sanction.endsAt}::timestamptz)
      RETURNING id`
    logResult({ script: "sanction", target: db.kind, actor: write.actor, kind: sanction.kind, riotId: `${sanction.gameName}#${sanction.tagLine}`, startsAt: sanction.startsAt, endsAt: sanction.endsAt, sanctionId: row.id })
    console.log(`[admin] Sanción registrada (${row.id}). Revisa /reglamento y el ranking tras la caché (≤ 5 min).`)
    return 0
  })
}
