// RF-64 — Comprobación de SOLO LECTURA: confirma que no quedan datos ficticios de pruebas en la
// rama Neon `testing` verificada. No imprime la cadena de conexión.
import { connectVerifiedTestingDb } from "./connection.mjs"

const { sql } = await connectVerifiedTestingDb()
const [p] = await sql`SELECT COUNT(*)::int AS n FROM participants WHERE game_name LIKE 'zzt%' AND tag_line = 'TST'`
const [m] = await sql`SELECT COUNT(*)::int AS n FROM match_participants WHERE match_id LIKE 'TST1\_%'`
const [d] = await sql`SELECT COUNT(*)::int AS n FROM prize_draws WHERE candidates::text LIKE '%zzt%'`
console.log(`[testing-db] restos ficticios → participantes: ${p.n}, partidas: ${m.n}, sorteos: ${d.n}`)
process.exit(p.n + m.n + d.n === 0 ? 0 : 1)
