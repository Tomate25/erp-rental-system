-- Additive migration: Delivery-on-site confirmation (Despacho) + Hourly/Overtime policy (Empresa)
-- Safe for live production databases: preserves all existing rows with backwards-compatible defaults.

ALTER TABLE "empresas"
  ADD COLUMN IF NOT EXISTS "horas_promedio_jornada" DOUBLE PRECISION NOT NULL DEFAULT 8.0,
  ADD COLUMN IF NOT EXISTS "tolerancia_atraso_minutos" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "modo_calculo_horas_extra" TEXT NOT NULL DEFAULT 'HOROMETRO_O_RELOJ';

ALTER TABLE "despachos"
  ADD COLUMN IF NOT EXISTS "estado_entrega" TEXT NOT NULL DEFAULT 'ENTREGADO_EN_OBRA',
  ADD COLUMN IF NOT EXISTS "fecha_entrega_obra" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "confirmado_entrega_por" TEXT;
