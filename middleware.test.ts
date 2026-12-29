import { describe, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { middleware } from "./middleware"

function limitFor(path: string): string | null {
  const res = middleware(new NextRequest(`http://localhost${path}`, { headers: { "x-forwarded-for": `10.0.0.${path.length}` } }))
  return res.headers.get("X-RateLimit-Limit")
}

describe("middleware: clasificación de rutas (RF-57)", () => {
  it("las rutas de administración usan el límite estricto", () => {
    expect(limitFor("/api/snapshot")).toBe("5")
    expect(limitFor("/api/setup")).toBe("5")
    expect(limitFor("/api/admin/participants/import")).toBe("5")
  })

  it("/api/snapshots (pública) no cae en el límite de administración", () => {
    expect(limitFor("/api/snapshots")).toBe("60")
    expect(limitFor("/api/leaderboard")).toBe("60")
  })
})
