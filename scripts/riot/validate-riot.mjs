// Ciclo 9 — Validación controlada contra Riot real, SOLO LECTURA (no escribe en ninguna base de datos).
// Uso: RIOT_API_KEY=... node scripts/riot/validate-riot.mjs [LA2,LA1,...]
//   Sin argumentos valida todos los servidores admitidos (src/constants/regions.ts, PLATFORM_IDS).
// Por servidor toma UNA cuenta del Challenger de SoloQ (conjunto pequeño, sin datos de participantes) y
// comprueba: Riot ID ↔ PUUID, rango y LP (league-v4 por PUUID), lista de partidas SoloQ y detalle de una
// partida (match-v5, enrutamiento regional). Además: Riot ID inexistente → 404 y cabeceras de límites.
// Ritmo: ≤ 4 solicitudes/s (la clave de desarrollo permite 20/s y 100 cada 120 s). Nunca imprime la clave.
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const KEY = process.env.RIOT_API_KEY
if (!KEY) {
  console.log("[riot] RIOT_API_KEY no definida: validación PENDIENTE.")
  process.exit(2)
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..")
const regionsTs = readFileSync(path.join(root, "src/constants/regions.ts"), "utf8")
const supported = [...regionsTs.match(/PLATFORM_IDS = \[([\s\S]*?)\]/)[1].matchAll(/"([A-Z0-9]+)"/g)].map((m) => m[1])
const routes = Object.fromEntries(
  [...regionsTs.matchAll(/(\w+): \{ id: "\w+".*?matchRoute: "(\w+)", accountRoute: "(\w+)" \}/g)].map((m) => [m[1], { match: m[2], account: m[3] }]),
)
const platforms = (process.argv[2]?.split(",") ?? supported).filter((p) => supported.includes(p))

let calls = 0
const limits = {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function get(host, pathname) {
  await sleep(260)
  calls++
  const res = await fetch(`https://${host}.api.riotgames.com${pathname}`, { headers: { "X-Riot-Token": KEY } })
  limits.app = res.headers.get("x-app-rate-limit") ?? limits.app
  limits.count = res.headers.get("x-app-rate-limit-count") ?? limits.count
  if (res.status === 429) {
    const wait = Number(res.headers.get("retry-after") ?? "5")
    console.log(`[riot] 429 (límite): espera ${wait}s y reintenta una vez`)
    await sleep(wait * 1000)
    return get(host, pathname)
  }
  return { status: res.status, body: res.ok ? await res.json() : null }
}
const mask = (s) => (s ? `${s.slice(0, 3)}…` : "—")
const results = []

for (const p of platforms) {
  const host = p.toLowerCase()
  const r = routes[p]
  const row = { server: p, steps: [] }
  const step = (name, ok, detail = "") => row.steps.push({ name, ok, detail })
  try {
    const league = await get(host, "/lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5")
    const entry = league.body?.entries?.find((e) => e.puuid)
    step("challenger (cuenta de prueba)", league.status === 200 && !!entry, `HTTP ${league.status}`)
    if (!entry) throw new Error("sin cuenta de prueba")
    const acc = await get(r.account, `/riot/account/v1/accounts/by-puuid/${entry.puuid}`)
    step("PUUID → Riot ID", acc.status === 200, `${mask(acc.body?.gameName)}#${acc.body?.tagLine ?? "—"}`)
    const byId = await get(r.account, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(acc.body.gameName)}/${encodeURIComponent(acc.body.tagLine)}`)
    step("Riot ID → PUUID", byId.status === 200 && byId.body?.puuid === entry.puuid, `HTTP ${byId.status}`)
    const entries = await get(host, `/lol/league/v4/entries/by-puuid/${entry.puuid}`)
    const solo = entries.body?.find?.((e) => e.queueType === "RANKED_SOLO_5x5")
    step("rango y LP (SoloQ)", entries.status === 200 && !!solo, solo ? `${solo.tier} ${solo.rank} ${solo.leaguePoints} LP` : `HTTP ${entries.status}`)
    const ids = await get(r.match, `/lol/match/v5/matches/by-puuid/${entry.puuid}/ids?queue=420&start=0&count=3`)
    step("partidas SoloQ (ids)", ids.status === 200 && Array.isArray(ids.body), `${ids.body?.length ?? 0} ids`)
    if (ids.body?.[0]) {
      const m = await get(r.match, `/lol/match/v5/matches/${ids.body[0]}`)
      const ok = m.status === 200 && m.body?.info?.participants?.some((x) => x.puuid === entry.puuid)
      step("detalle de partida", ok, `${ids.body[0].split("_")[0]} · ${m.body?.info?.queueId ?? "?"}`)
    } else step("detalle de partida", true, "sin partidas recientes (no aplica)")
  } catch (err) {
    step("error", false, err instanceof Error ? err.message : String(err))
  }
  results.push(row)
}

const nf = await get("americas", "/riot/account/v1/accounts/by-riot-id/zz%20no%20existe%20sologae/0000")
for (const row of results) {
  const ok = row.steps.every((s) => s.ok)
  console.log(`${ok ? "OK  " : "FALLA"} ${row.server.padEnd(5)} ${row.steps.map((s) => `${s.ok ? "✓" : "✗"} ${s.name}${s.detail ? ` (${s.detail})` : ""}`).join(" | ")}`)
}
console.log(`${nf.status === 404 ? "OK  " : "FALLA"} Riot ID inexistente → HTTP ${nf.status} (esperado 404)`)
console.log(`[riot] solicitudes: ${calls} · límite de la aplicación: ${limits.app} · uso en la ventana: ${limits.count}`)
const standard = (limits.app ?? "").split(",").sort().join(",") === "100:120,20:1"
// Las claves de desarrollo y las personales tienen el mismo límite (20/1 s, 100/120 s): Riot no permite
// distinguirlas por la API. La de desarrollo deja de funcionar 24 h después de generada.
console.log(`[riot] límite de la clave: ${standard ? "20/1 s y 100/120 s (desarrollo o personal; confirmar en el portal de Riot que es la de la app 920493)" : "ampliado (producción)"}`)
process.exit(results.every((r) => r.steps.every((s) => s.ok)) && nf.status === 404 ? 0 : 1)
