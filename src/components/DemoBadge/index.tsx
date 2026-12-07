import "./styles.css"

/** RF-101 — Indicador discreto del modo DEMO (solo se renderiza con DEMO_MODE=true). */
export default function DemoBadge() {
  return (
    <div className="sg-demo-badge" role="note" data-testid="demo-badge" title="Sitio de demostración: todos los datos de competencia son ficticios.">
      DEMO · Datos de prueba
    </div>
  )
}
