import { describe, expect, it, vi } from "vitest"
vi.mock("@/lib/db", () => ({ default: vi.fn() }))
import { buildPlayerRecords, type RecordRow } from "./playerRecords"

const row = (participant_id: string, record: RecordRow["record"], value: number): RecordRow =>
  ({ participant_id, record, value, champion_name: "Ahri", game_start_timestamp: "1766000000000" })

describe("buildPlayerRecords", () => {
  it("puesto por récord, con empates compartidos y sin exponer ids", () => {
    const out = buildPlayerRecords("yo", [row("a", "kills", 20), row("yo", "kills", 15), row("b", "kills", 15), row("yo", "duration", 2400)])
    expect(out).toEqual([
      { id: "kills", value: 15, championName: "Ahri", ts: 1766000000000, position: 2, players: 3 },
      { id: "duration", value: 2400, championName: "Ahri", ts: 1766000000000, position: 1, players: 1 },
    ])
  })

  it("sin partidas no hay récords", () => {
    expect(buildPlayerRecords("yo", [row("a", "kills", 20)])).toEqual([])
  })
})
