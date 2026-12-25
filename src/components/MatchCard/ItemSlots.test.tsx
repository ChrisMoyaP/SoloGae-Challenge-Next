// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import ItemSlots from "./ItemSlots"
import { DATA_DRAGON_VERSION } from "@/utils/dataDragon"

describe("ItemSlots (OBS-05)", () => {
  it("usa PNG de Data Dragon y marca los espacios vacíos", () => {
    render(<ItemSlots items={[3031, 0, 6672, 0, 0, 3006]} trinket={3340} />)
    const imgs = screen.getAllByTestId("item-slot-image")
    expect(imgs).toHaveLength(4)
    expect(imgs[0].getAttribute("src")).toBe(`https://ddragon.leagueoflegends.com/cdn/${DATA_DRAGON_VERSION}/img/item/3031.png`)
    expect(imgs[3].getAttribute("alt")).toBe("Accesorio: objeto 3340")
    expect(screen.getAllByTestId("item-slot-empty")).toHaveLength(3)
  })

  it("distingue una imagen que no cargó de un espacio vacío", () => {
    render(<ItemSlots items={[999999, 0, 0, 0, 0, 0]} />)
    fireEvent.error(screen.getByTestId("item-slot-image"))
    const broken = screen.getByTestId("item-slot-broken")
    expect(broken.getAttribute("title")).toContain("999999")
    expect(screen.getAllByTestId("item-slot-empty")).toHaveLength(5)
  })

  it("sin dato de accesorio (Neon) no dibuja el séptimo espacio", () => {
    render(<ItemSlots items={[0, 0, 0, 0, 0, 0]} />)
    expect(screen.getAllByTestId("item-slot-empty")).toHaveLength(6)
  })
})
