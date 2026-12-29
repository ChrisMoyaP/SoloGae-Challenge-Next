/**
 * Reloj simulado (RF-86): desplaza `Date.now()` y `new Date()` sin argumentos en un offset
 * constante. Se instala en el servidor (modo simulación) y en el navegador (script previo a
 * la hidratación). El reloj sigue avanzando en tiempo real desde el instante simulado.
 */
type DateCtor = DateConstructor

interface ClockGlobal {
  __sologaeRealDate?: DateCtor
  __sologaeClockOffset?: number
  /** Servidor: el desfase se calcula en cada lectura a partir del estado de la simulación. */
  __sologaeClockOffsetFn?: () => number
}

const g = globalThis as unknown as ClockGlobal & { Date: DateCtor }

/** Date original (sin desplazar), aunque el reloj ya esté instalado. */
export function realDate(): DateCtor {
  return g.__sologaeRealDate ?? g.Date
}

export function realNow(): number {
  return realDate().now()
}

export function setClockOffset(offsetMs: number) {
  g.__sologaeClockOffset = offsetMs
}

/** Instala (una sola vez) el Date desplazado. Idempotente. */
export function installSimulatedClock(offset: number | (() => number)) {
  if (typeof offset === "function") g.__sologaeClockOffsetFn = offset
  else setClockOffset(offset)
  if (g.__sologaeRealDate) return
  const Real = g.Date
  g.__sologaeRealDate = Real
  const off = () => (g.__sologaeClockOffsetFn ? g.__sologaeClockOffsetFn() : (g.__sologaeClockOffset ?? 0))
  function SimDate(this: unknown, ...args: unknown[]) {
    if (!new.target) return new Real(Real.now() + off()).toString()
    return Reflect.construct(Real, args.length ? args : [Real.now() + off()], new.target)
  }
  SimDate.prototype = Real.prototype
  SimDate.now = () => Real.now() + off()
  SimDate.parse = Real.parse
  SimDate.UTC = Real.UTC
  g.Date = SimDate as unknown as DateCtor
}

/** Código equivalente para el navegador (se inyecta antes de la hidratación). */
export function clockBootstrapScript(offsetMs: number, state: unknown): string {
  return `(()=>{var w=window;w.__SOLOGAE_MOCK__=${JSON.stringify(state).replace(/</g, "\u003c")};w.__sologaeClockOffset=${Math.round(offsetMs)};if(w.__sologaeRealDate)return;var R=Date;w.__sologaeRealDate=R;function o(){return w.__sologaeClockOffset||0}function S(){var a=[].slice.call(arguments);if(!new.target)return new R(R.now()+o()).toString();return Reflect.construct(R,a.length?a:[R.now()+o()],new.target)}S.prototype=R.prototype;S.now=function(){return R.now()+o()};S.parse=R.parse;S.UTC=R.UTC;w.Date=S})();`
}
