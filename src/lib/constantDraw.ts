import { createHash } from "node:crypto"

/**
 * RF-72 — Sorteo verificable de El Constante (solo uso administrativo, al cierre del torneo).
 *
 * - Candidatos: SOLO los participantes elegibles empatados en el primer lugar.
 * - Igual probabilidad: no influyen partidas, rango ni win rate; los candidatos se ordenan por
 *   su Riot ID normalizado (orden independiente del resultado).
 * - Verificable: ganador = SHA-256("<semilla>|<id1>,<id2>,…") mod n. La semilla debe ser un
 *   valor PÚBLICO e impredecible conocido DESPUÉS de fijar los candidatos (p. ej. el hash de un
 *   evento público anunciado con anticipación). Cualquiera puede recalcular el resultado.
 * - No se ejecuta al consultar páginas: se corre una vez con scripts/admin/constant-draw.mjs y
 *   el resultado se registra en la tabla prize_draws.
 *
 * Sin dependencias de alias (@/…) para poder importarse desde el script de Node.
 */
export interface DrawCandidate {
  gameName: string
  tagLine: string
  alias?: string
}

export interface DrawResult {
  candidates: DrawCandidate[]
  winner: DrawCandidate
  index: number
  digest: string
  method: string
}

export const DRAW_METHOD = 'SHA-256("<semilla>|<riot ids ordenados>") mod n'

export function normalizedRiotId(c: DrawCandidate): string {
  return `${c.gameName.trim().toLowerCase()}#${c.tagLine.trim().toLowerCase()}`
}

export function runConstantDraw(candidates: DrawCandidate[], seed: string): DrawResult {
  if (!seed || seed.trim().length < 8) throw new Error("La semilla pública debe tener al menos 8 caracteres.")
  const unique = new Map<string, DrawCandidate>()
  for (const c of candidates) unique.set(normalizedRiotId(c), c)
  if (unique.size < 2) throw new Error("El sorteo requiere al menos dos candidatos empatados distintos.")
  const ids = [...unique.keys()].sort()
  const digest = createHash("sha256").update(`${seed.trim()}|${ids.join(",")}`, "utf8").digest("hex")
  const index = Number(BigInt(`0x${digest}`) % BigInt(ids.length))
  return {
    candidates: ids.map((id) => unique.get(id)!),
    winner: unique.get(ids[index])!,
    index,
    digest,
    method: DRAW_METHOD,
  }
}
