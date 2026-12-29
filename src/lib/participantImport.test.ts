import { describe, it, expect } from "vitest"
import fs from "node:fs"
import path from "node:path"
import {
  analyzeParticipantCsv,
  applyRiotVerification,
  canonicalImportPayload,
  CsvParseError,
  detectDelimiter,
  IMPORT_TEMPLATE_CSV,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  normalizeHeader,
  parseActiveInput,
  parseCsv,
  resolveHeader,
  splitRiotId,
  stripBom,
  summarizeRows,
  validateGameName,
  validateTagLine,
  type RiotLookupOutcome,
} from "./participantImport"
import type { ImportRow } from "@/types/ParticipantImport"

const HEADER = "riot_id,alias,region,twitch,cuenta_principal,estado"

function analyze(csv: string, existing: { gameName: string; tagLine: string; puuid?: string | null }[] = []) {
  const result = analyzeParticipantCsv(
    csv,
    existing.map((e) => ({ gameName: e.gameName.toLowerCase(), tagLine: e.tagLine.toLowerCase(), puuid: e.puuid ?? null })),
  )
  if (!result.ok) throw new Error(`esperaba ok: ${result.error}`)
  return result
}

function analyzeError(csv: string): string {
  const result = analyzeParticipantCsv(csv, [])
  if (result.ok) throw new Error("esperaba error")
  return result.error
}

describe("parseCsv (RFC 4180)", () => {
  it("separa campos simples con LF y CRLF", () => {
    expect(parseCsv("a,b\r\nc,d\ne,f")).toEqual([
      { line: 1, fields: ["a", "b"] },
      { line: 2, fields: ["c", "d"] },
      { line: 3, fields: ["e", "f"] },
    ])
  })

  it("acepta CR solo como fin de línea", () => {
    expect(parseCsv("a\rb").map((r) => r.fields)).toEqual([["a"], ["b"]])
  })

  it("respeta comillas, comillas escapadas, comas y saltos de línea dentro de comillas", () => {
    const records = parseCsv('"Uno, Dos","Dice ""hola""","línea1\nlínea2"\nx,y,z')
    expect(records[0]).toEqual({ line: 1, fields: ["Uno, Dos", 'Dice "hola"', "línea1\nlínea2"] })
    // El segundo registro empieza en la línea física 3.
    expect(records[1]).toEqual({ line: 3, fields: ["x", "y", "z"] })
  })

  it("campo vacío entre comillas y final sin salto de línea", () => {
    expect(parseCsv('a,""')).toEqual([{ line: 1, fields: ["a", ""] }])
    expect(parseCsv('""')).toEqual([{ line: 1, fields: [""] }])
  })

  it("no agrega un registro vacío por el salto de línea final", () => {
    expect(parseCsv("a,b\n")).toHaveLength(1)
  })

  it("conserva literal una comilla suelta dentro de un campo sin comillas", () => {
    expect(parseCsv('ab"c,d')[0].fields).toEqual(['ab"c', "d"])
  })

  it("usa el separador indicado", () => {
    expect(parseCsv("a;b,c", ";")[0].fields).toEqual(["a", "b,c"])
  })

  it("lanza CsvParseError con comillas sin cerrar", () => {
    expect(() => parseCsv('a\n"sin cerrar')).toThrow(CsvParseError)
    try {
      parseCsv('a\n"sin cerrar')
    } catch (e) {
      expect((e as CsvParseError).line).toBe(2)
    }
  })
})

describe("utilidades", () => {
  it("stripBom elimina solo el BOM inicial", () => {
    expect(stripBom("﻿abc")).toBe("abc")
    expect(stripBom("abc")).toBe("abc")
  })

  it("detectDelimiter usa ';' solo si predomina en la primera línea fuera de comillas", () => {
    expect(detectDelimiter("a;b;c\n1,2")).toBe(";")
    expect(detectDelimiter("a,b\n1;2;3;4")).toBe(",")
    expect(detectDelimiter('"x;y;z",b')).toBe(",")
    expect(detectDelimiter("solo")).toBe(",")
  })

  it("normalizeHeader ignora mayúsculas, tildes, espacios y guiones", () => {
    expect(normalizeHeader(" Riot ID ")).toBe("riot_id")
    expect(normalizeHeader("Región")).toBe("region")
    expect(normalizeHeader("Cuenta-Principal")).toBe("cuenta_principal")
  })

  it("splitRiotId exige exactamente un '#'", () => {
    expect(splitRiotId(" Ana Bot #LAS ")).toEqual({ gameName: "Ana Bot", tagLine: "LAS" })
    expect(splitRiotId("SinTag")).toBeNull()
    expect(splitRiotId("a#b#c")).toBeNull()
  })

  it("validateGameName aplica 3–16 caracteres y prohíbe '#' y controles", () => {
    expect(validateGameName("Ana")).toBeNull()
    expect(validateGameName("Ñandú Señor 1234")).toBeNull() // 16 caracteres con tildes
    expect(validateGameName("")).toMatch(/obligatorio/)
    expect(validateGameName("ab")).toMatch(/entre 3 y 16/)
    expect(validateGameName("a".repeat(17))).toMatch(/entre 3 y 16/)
    expect(validateGameName("a#bc")).toMatch(/#/)
    expect(validateGameName("ab\u0007c")).toMatch(/no permitidos/)
  })

  it("validateTagLine exige 3–5 alfanuméricos", () => {
    expect(validateTagLine("LAS")).toBeNull()
    expect(validateTagLine("LAS12")).toBeNull()
    expect(validateTagLine("")).toMatch(/obligatorio/)
    expect(validateTagLine("LA")).toMatch(/3 y 5/)
    expect(validateTagLine("LAS123")).toMatch(/3 y 5/)
    expect(validateTagLine("LA-S")).toMatch(/alfanum/)
  })

  // Ciclo 8: la columna de Twitch pasa a ser un enlace de streaming (Twitch, Kick o YouTube).
  it("columna de streaming: @, usuario, URL y vacío (Twitch); Kick y YouTube por enlace", () => {
    const rows = analyze([HEADER,
      "Uno#LAS,Uno,LAS,@canal_uno,,", "Dos#LAS,Dos,LAS,twitch.tv/CanalDos?x=1,,", "Tres#LAS,Tres,LAS,https://kick.com/Canal-Tres,,",
      "Cuatro#LAS,Cuatro,LAS,https://www.youtube.com/@Canal.Cuatro/live,,", "Cinco#LAS,Cinco,LAS,,,",
      "Seis#LAS,Seis,LAS,abc,,", "Siete#LAS,Siete,LAS,https://www.twitch.tv/canal_uno/videos,,", "Ocho#LAS,Ocho,LAS,https://example.com/canal,,",
      "Nueve#LAS,Nueve,LAS,https://www.youtube.com/watch?v=abcdefghijk,,",
    ].join("\n")).rows
    expect(rows.slice(0, 5).map((r) => [r.streamPlatform, r.streamUrl, r.twitchUsername])).toEqual([
      ["twitch", "https://www.twitch.tv/canal_uno", "canal_uno"],
      ["twitch", "https://www.twitch.tv/canaldos", "canaldos"],
      ["kick", "https://kick.com/canal-tres", null],
      ["youtube", "https://www.youtube.com/@canal.cuatro", null],
      [null, null, null],
    ])
    for (const r of rows.slice(5)) expect(r.errors.map((e) => e.field)).toEqual(["stream"])
    expect(rows[5].errors[0].message).toMatch(/Twitch/)
    expect(rows[8].errors[0].message).toMatch(/video/)
  })

  it("parseActiveInput: activo por defecto, valores en español e inglés", () => {
    expect(parseActiveInput("")).toEqual({ active: true, error: null })
    expect(parseActiveInput("Activo").active).toBe(true)
    expect(parseActiveInput("true").active).toBe(true)
    expect(parseActiveInput("Sí").active).toBe(true)
    expect(parseActiveInput("INACTIVO").active).toBe(false)
    expect(parseActiveInput("false").active).toBe(false)
    expect(parseActiveInput("no").active).toBe(false)
    expect(parseActiveInput("quizás").error).toMatch(/no válido/)
  })
})

describe("resolveHeader", () => {
  it("acepta alias de columnas", () => {
    const r = resolveHeader(["Riot ID", "Nombre", "Servidor", "Twitch", "Activo"])
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.mapping.columns).toEqual({ riot_id: 0, alias: 1, region: 2, stream: 3, estado: 4 })
  })

  it("acepta game_name + tag_line en vez de riot_id", () => {
    const r = resolveHeader(["game_name", "tag_line", "alias", "region"])
    expect(r.ok).toBe(true)
  })

  it("advierte columnas desconocidas, cuenta_principal y riot_id junto a game_name", () => {
    const r = resolveHeader(["riot_id", "game_name", "alias", "region", "cuenta_principal", "comentario"])
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.mapping.warnings.join(" ")).toMatch(/comentario/)
      expect(r.mapping.warnings.join(" ")).toMatch(/informativa/)
      expect(r.mapping.warnings.join(" ")).toMatch(/solo se usan si/)
    }
  })

  it("falla sin Riot ID, sin alias, sin región o con columnas repetidas", () => {
    const missing = resolveHeader(["twitch"])
    expect(missing.ok).toBe(false)
    if (!missing.ok) {
      expect(missing.error).toMatch(/Riot ID/)
      expect(missing.error).toMatch(/alias/)
      expect(missing.error).toMatch(/region/)
    }
    const onlyGameName = resolveHeader(["game_name", "alias", "region"])
    expect(onlyGameName.ok).toBe(false)
    const repeated = resolveHeader(["riot_id", "alias", "nombre", "region"])
    expect(repeated.ok).toBe(false)
    if (!repeated.ok) expect(repeated.error).toMatch(/más de una vez/)
  })

  it("ignora encabezados vacíos", () => {
    expect(resolveHeader(["riot_id", "", "alias", "region"]).ok).toBe(true)
  })
})

describe("analyzeParticipantCsv", () => {
  it("la plantilla es válida y coincide con public/plantillas/participantes.csv", () => {
    const r = analyze(IMPORT_TEMPLATE_CSV)
    expect(r.summary).toEqual({ total: 2, valid: 2, duplicates: 0, existing: 0, invalid: 0 })
    expect(r.rows[0]).toMatchObject({
      line: 2,
      riotId: "EjemploUno#LAS1",
      region: "LA2",
      twitchUsername: "canal_ejemplo_uno",
      streamUrl: "https://www.twitch.tv/canal_ejemplo_uno",
      streamPlatform: "twitch",
      cuentaPrincipal: "si",
      active: true,
      puuid: null,
    })
    expect(r.rows[1]).toMatchObject({ region: "EUW1", twitchUsername: null })
    const file = fs.readFileSync(path.resolve(import.meta.dirname, "../../public/plantillas/participantes.csv"), "utf8")
    expect(file.replace(/\r\n/g, "\n")).toBe(IMPORT_TEMPLATE_CSV)
  })

  it("quita el BOM UTF-8 y acepta CRLF", () => {
    const r = analyze(`﻿${HEADER}\r\nAna#LAS,Ana,LAS,,,\r\n`)
    expect(r.summary.valid).toBe(1)
  })

  it("acepta ';' como separador y comillas con comas", () => {
    const r = analyze('riot_id;alias;region\nAna#LAS;"Ana; la ""Reina""";las\n')
    expect(r.rows[0]).toMatchObject({ alias: 'Ana; la "Reina"', region: "LA2", status: "valid" })
  })

  it("acepta game_name + tag_line, encabezados con tildes y quita '#' del tag", () => {
    const r = analyze("Game Name,Tag Line,Nombre,Región,Estado\nAna Bot,#LAS,Ana,LAN,inactivo\n")
    expect(r.rows[0]).toMatchObject({ gameName: "Ana Bot", tagLine: "LAS", riotId: "Ana Bot#LAS", region: "LA1", active: false })
  })

  it("filas multirregión", () => {
    const csv = [
      "riot_id,alias,region",
      "Uno#LAS,Uno,LAS",
      "Dos#EUW,Dos,euw",
      "Tres#KR1,Tres,KR",
      "Cuatro#NA1,Cuatro,NA1",
      "Cinco#OCE,Cinco,oce",
    ].join("\n")
    expect(analyze(csv).rows.map((r) => r.region)).toEqual(["LA2", "EUW1", "KR", "NA1", "OC1"])
  })

  it("rechaza regiones inválidas o vacías con mensaje en español", () => {
    const r = analyze("riot_id,alias,region\nUno#LAS,Uno,MARTE\nDos#LAS,Dos,\n")
    expect(r.rows[0].status).toBe("invalid")
    expect(r.rows[0].errors).toEqual([expect.objectContaining({ field: "region", message: expect.stringMatching(/MARTE.*no válida/) })])
    expect(r.rows[0].regionInput).toBe("MARTE")
    expect(r.rows[1].errors[0].message).toMatch(/obligatoria/)
  })

  it("reporta errores por campo y número de línea", () => {
    const csv = [
      HEADER,
      "SinTag,Alias,LAS,,,",
      `Ana#LAS,${"x".repeat(41)},LAS,ab,,talvez`,
      ",,LAS,,,",
      "Bo#LAS,Bo,LAS,,,",
      "Ana2#LAS,Ana,LAS,,,,extra",
    ].join("\n")
    const r = analyze(csv)
    expect(r.rows.map((x) => x.line)).toEqual([2, 3, 4, 5, 6])
    expect(r.rows.every((x) => x.status === "invalid")).toBe(true)
    expect(r.rows[0].errors[0]).toMatchObject({ field: "riot_id", message: expect.stringMatching(/Nombre#TAG/) })
    expect(r.rows[1].errors.map((e) => e.field)).toEqual(["alias", "stream", "estado"])
    expect(r.rows[2].errors.map((e) => e.field)).toEqual(["riot_id", "alias"])
    expect(r.rows[2].riotId).toBe("")
    expect(r.rows[3].errors[0].message).toMatch(/entre 3 y 16/)
    expect(r.rows[4].errors[0]).toMatchObject({ field: "row" })
    expect(r.summary).toEqual({ total: 5, valid: 0, duplicates: 0, existing: 0, invalid: 5 })
  })

  it("rechaza alias con caracteres de control", () => {
    const r = analyze(`riot_id,alias,region\nAna#LAS,"a\u0007b",LAS\n`)
    expect(r.rows[0].errors[0]).toMatchObject({ field: "alias" })
  })

  it("ignora líneas vacías y columnas sobrantes vacías", () => {
    const r = analyze("riot_id,alias,region\n\nAna#LAS,Ana,LAS,,\n,,\n")
    expect(r.rows).toHaveLength(1)
    expect(r.rows[0]).toMatchObject({ line: 3, status: "valid" })
  })

  it("detecta duplicados en el archivo sin distinguir mayúsculas", () => {
    const r = analyze("riot_id,alias,region\nAna#LAS,Ana,LAS\nana#las,Ana 2,LAS\nANA#LAS,Ana 3,EUW\n")
    expect(r.rows.map((x) => x.status)).toEqual(["valid", "duplicate_in_file", "duplicate_in_file"])
    expect(r.rows[1].errors[0].message).toMatch(/línea 2/)
    expect(r.summary.duplicates).toBe(2)
  })

  it("detecta participantes ya registrados (prioridad sobre duplicado)", () => {
    const r = analyze("riot_id,alias,region\nAna#LAS,Ana,LAS\nANA#las,Ana,LAS\nBeto#LAS,Beto,LAS\n", [
      { gameName: "Ana", tagLine: "LAS" },
    ])
    expect(r.rows.map((x) => x.status)).toEqual(["already_exists", "already_exists", "valid"])
    expect(r.summary).toEqual({ total: 3, valid: 1, duplicates: 0, existing: 2, invalid: 0 })
  })

  it("errores de archivo: vacío, sin filas, encabezado inválido, comillas sin cerrar", () => {
    expect(analyzeError("")).toMatch(/vacío/)
    expect(analyzeError("﻿ \n")).toMatch(/vacío/)
    expect(analyzeError("\n,,\n")).toMatch(/vacío/)
    expect(analyzeError("riot_id,alias,region\n")).toMatch(/no contiene filas/)
    expect(analyzeError("nombre,region\nAna,LAS")).toMatch(/Encabezado inválido/)
    expect(analyzeError('riot_id,alias,region\n"Ana#LAS,Ana,LAS')).toMatch(/Comillas sin cerrar/)
  })

  it("límite de filas", () => {
    const rows = Array.from({ length: MAX_IMPORT_ROWS }, (_, i) => `Jugador${i}#LAS,J${i},LAS`)
    expect(analyze(["riot_id,alias,region", ...rows].join("\n")).summary.total).toBe(MAX_IMPORT_ROWS)
    expect(analyzeError(["riot_id,alias,region", ...rows, "Extra#LAS,E,LAS"].join("\n"))).toMatch(
      new RegExp(`${MAX_IMPORT_ROWS + 1} filas.*máximo.*${MAX_IMPORT_ROWS}`),
    )
  })

  it("límite de tamaño en bytes UTF-8", () => {
    const big = `riot_id,alias,region\n${"ñ".repeat(MAX_IMPORT_BYTES / 2)}`
    expect(analyzeError(big)).toMatch(/tamaño máximo/)
  })
})

describe("applyRiotVerification", () => {
  const base = analyze("riot_id,alias,region\nUno#LAS,Uno,LAS\nDos#EUW,Dos,EUW\nTres#LAS,Tres,LAS\nCuatro#LAS,Cuatro,LAS\nCinco#LAS,Cinco,LAS\nSeis#LAS,Seis,LAS\nx,y,z\n").rows

  it("marca no encontrados, errores, interrumpidos y PUUID duplicados o existentes", () => {
    const outcomes = new Map<number, RiotLookupOutcome>([
      [2, { kind: "found", puuid: "p-uno" }],
      [3, { kind: "found", puuid: "p-uno" }],
      [4, { kind: "not_found" }],
      [5, { kind: "error" }],
      [6, { kind: "skipped" }],
      [7, { kind: "found", puuid: "p-existente" }],
      [8, { kind: "found", puuid: "ignorado" }],
    ])
    const rows = applyRiotVerification(base, outcomes, new Set(["p-existente"]))
    expect(rows.map((r) => r.status)).toEqual([
      "valid",
      "duplicate_in_file",
      "invalid",
      "invalid",
      "invalid",
      "already_exists",
      "invalid",
    ])
    expect(rows[0].puuid).toBe("p-uno")
    expect(rows[1].errors[0].message).toMatch(/línea 2/)
    expect(rows[2].errors[0].message).toMatch(/no existe en Riot/)
    expect(rows[3].errors[0].message).toMatch(/No se pudo verificar/)
    expect(rows[4].errors[0].message).toMatch(/interrumpida/)
    expect(rows[5].errors[0].message).toMatch(/PUUID/)
    // La fila inválida original no se modifica.
    expect(rows[6]).toBe(base[6])
    // No muta la entrada.
    expect(base[0].puuid).toBeNull()
  })

  it("deja intactas las filas sin resultado", () => {
    const rows = applyRiotVerification(base, new Map(), new Set())
    expect(rows).toEqual(base)
  })
})

describe("summarizeRows y canonicalImportPayload", () => {
  it("resume por estado", () => {
    const statuses: ImportRow["status"][] = ["valid", "invalid", "duplicate_in_file", "already_exists", "valid"]
    const rows = statuses.map((status, i) => ({ ...analyze("riot_id,alias,region\nAna#LAS,Ana,LAS").rows[0], line: i, status }))
    expect(summarizeRows(rows)).toEqual({ total: 5, valid: 2, duplicates: 1, existing: 1, invalid: 1 })
  })

  it("es determinista y cambia si cambian los datos válidos o la verificación", () => {
    const a = analyze("riot_id,alias,region\nAna#LAS,Ana,LAS\nmal,x,LAS\n").rows
    const b = analyze("riot_id,alias,region\nAna#LAS,Ana,LAS\nmal,otro,LAS\n").rows
    const c = analyze("riot_id,alias,region\nAna#LAS,Ana Cambiada,LAS\n").rows
    expect(canonicalImportPayload(a, false)).toBe(canonicalImportPayload(b, false))
    expect(canonicalImportPayload(a, false)).not.toBe(canonicalImportPayload(c, false))
    expect(canonicalImportPayload(a, false)).not.toBe(canonicalImportPayload(a, true))
  })
})
