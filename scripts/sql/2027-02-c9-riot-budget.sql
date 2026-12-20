-- Ciclo 9 — Presupuesto de solicitudes a Riot compartido entre procesos e instancias.
-- Cada solicitud se RESERVA de forma atómica antes de enviarse (src/lib/ingest/riotBudget.ts): una fila
-- por host de Riot (región) y segundo; la reserva bloquea el host con pg_advisory_xact_lock y solo suma si
-- la ventana (15/1 s y 80/120 s) lo permite. Las reservas vencen solas con la ventana: una ejecución
-- interrumpida no deja consumo contabilizado más allá de 120 s. Sin esta tabla, el límite es por proceso.
-- Aditiva e idempotente.
CREATE TABLE IF NOT EXISTS riot_request_budget (
  host        TEXT NOT NULL,
  bucket      TIMESTAMPTZ NOT NULL,
  used        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (host, bucket)
);
