import type { MockDataset } from "../../mocks/types"
import type { LiveStream } from "@/types/TwitchLive"

/**
 * RF-101 — Modo DEMO (ver src/mock/guard.ts → isDemoMode).
 *
 * Sin acceso a disco: lo usa también el layout para el reloj del navegador.
 */

/** Participante real de la demostración (estadísticas ficticias de un participante adaptado). */
export const DEMO_STREAMER = {
  alias: "Flyypy Peladito",
  gameName: "Flyypy",
  tagLine: "6969",
  region: "LA2",
  twitch: "flyypy",
} as const

/** Canal de la demo cuando no se puede comprobar su estado (sin espectadores ni hora de inicio). */
export function demoUnverifiedStream(): LiveStream {
  return {
    key: `twitch:${DEMO_STREAMER.twitch}`,
    platform: "twitch",
    channelUrl: `https://www.twitch.tv/${DEMO_STREAMER.twitch}`,
    videoId: null,
    username: DEMO_STREAMER.twitch,
    alias: DEMO_STREAMER.alias,
    gameName: DEMO_STREAMER.gameName,
    tagLine: DEMO_STREAMER.tagLine,
    thumbnailUrl: "",
    title: "",
    viewers: 0,
    startedAt: null,
    avatarUrl: null,
  }
}

/** Participante ficticio que se adapta (LAS, con partidas, snapshots y stream): Racha Dorada. */
export const DEMO_ADAPTED_KEY = "p04"

/** Día del torneo que muestra la demo (0 = primero): día 20 de 31, torneo en curso. */
export const DEMO_DAY_INDEX = 19

const DAY = 86_400_000
const puuidKey = (puuid: string | null | undefined) => /^sim-puuid-(p\d+)-/.exec(puuid ?? "")?.[1] ?? null

/**
 * Datos de la demo a partir de los JSON (sin modificarlos):
 *  - Racha Dorada pasa a ser Flyypy (alias, Riot ID, LAS, canal flyypy), también en las partidas.
 *  - Ningún otro participante tiene canal de Twitch (sin streams ficticios); se conserva el
 *    marcador administrativo RETIRADO.
 *  - Sin streams simulados.
 */
export function applyDemoOverrides(data: MockDataset): MockDataset {
  const target = data.participants.find((p) => puuidKey(p.puuid) === DEMO_ADAPTED_KEY)
  if (!target) throw new Error("Datos de la demo incompletos: falta el participante adaptado.")
  const participants = data.participants.map((p) =>
    p.id === target.id
      ? { ...p, alias: DEMO_STREAMER.alias, gameName: DEMO_STREAMER.gameName, tagLine: DEMO_STREAMER.tagLine, region: DEMO_STREAMER.region, twitchUsername: DEMO_STREAMER.twitch }
      : { ...p, twitchUsername: p.twitchUsername === "RETIRADO" ? "RETIRADO" : null },
  )
  const matches = data.matches.map((m) =>
    m.participants.some((pt) => pt.puuid === target.puuid)
      ? { ...m, participants: m.participants.map((pt) => (pt.puuid === target.puuid ? { ...pt, name: DEMO_STREAMER.gameName } : pt)) }
      : m,
  )
  return { ...data, participants, matches, streams: [] }
}

/** Milisegundos transcurridos desde la medianoche de Chile en `realMs`. */
export function msSinceChileMidnight(realMs: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Santiago", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(realMs))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
  return ((get("hour") * 60 + get("minute")) * 60 + get("second")) * 1000 + (realMs % 1000)
}

/** Medianoche (hora de Chile) del primer día: el torneo empieza a las 21:00, los días se cuentan desde aquí. */
export function firstMidnightMs(eventStartMs: number): number {
  return eventStartMs - msSinceChileMidnight(eventStartMs)
}

/** Medianoche (hora de Chile) del día que muestra la demo. */
export function demoAnchorMidnightMs(eventStartMs: number): number {
  return firstMidnightMs(eventStartMs) + DEMO_DAY_INDEX * DAY
}

/**
 * Desfase del reloj de la demo: muestra siempre el día DEMO_DAY_INDEX del torneo a la hora actual
 * de Chile. Es determinista (no depende del instante en que arrancó cada instancia): todas las
 * instancias de Vercel y todos los navegadores ven el mismo momento del torneo.
 */
export function demoClockOffset(realMs: number, eventStartMs: number): number {
  const chileMidnight = realMs - msSinceChileMidnight(realMs)
  return demoAnchorMidnightMs(eventStartMs) - chileMidnight
}

/** Script previo a la hidratación: instala en el navegador el mismo reloj que el servidor. */
export function demoClockBootstrapScript(eventStartMs: number): string {
  const anchor = Math.round(demoAnchorMidnightMs(eventStartMs))
  return `(()=>{var w=window;if(w.__sologaeRealDate)return;var R=Date,n=R.now(),p=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Santiago",hourCycle:"h23",hour:"2-digit",minute:"2-digit",second:"2-digit"}).formatToParts(new R(n)),g=function(t){for(var i=0;i<p.length;i++)if(p[i].type===t)return +p[i].value;return 0},o=${anchor}-(n-(((g("hour")*60+g("minute"))*60+g("second"))*1000+n%1000));w.__sologaeRealDate=R;function S(){var a=[].slice.call(arguments);if(!new.target)return new R(R.now()+o).toString();return Reflect.construct(R,a.length?a:[R.now()+o],new.target)}S.prototype=R.prototype;S.now=function(){return R.now()+o};S.parse=R.parse;S.UTC=R.UTC;w.Date=S})();`
}
