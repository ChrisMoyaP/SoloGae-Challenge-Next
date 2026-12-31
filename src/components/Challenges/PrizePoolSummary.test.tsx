import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"

vi.mock("@/hooks/useSharedQueries", () => ({
  useLeaderboardQuery: () => ({ data: undefined, isLoading: false }),
  useChallengesQuery: () => ({ data: undefined, isLoading: false }),
}))
vi.mock("@/components/ClosureNotice", () => ({ default: () => null }))

import { PrizePoolSummary } from "./index"

it("antes del inicio: por confirmar sin inscritos y pozo calculado en cuanto se importan", () => {
  expect(renderToStaticMarkup(<PrizePoolSummary preStart={0} />)).toContain("Por confirmar")
  const html = renderToStaticMarkup(<PrizePoolSummary preStart={20} />)
  expect(html).toContain("$300.000")
  expect(html).not.toContain("Por confirmar")
})
