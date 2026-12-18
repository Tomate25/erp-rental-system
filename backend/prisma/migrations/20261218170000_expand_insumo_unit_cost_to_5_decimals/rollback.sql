-- Revierte la escala a DECIMAL(12, 2).
-- Achicar la escala SÍ redondea los decimales 3 a 5 que ya se hayan guardado.
-- Usar solo si todavía no hay costos con más de 2 decimales, o si esa pérdida es aceptable.

ALTER TABLE "insumos"
  ALTER COLUMN "costo_unitario" SET DATA TYPE DECIMAL(12, 2);

ALTER TABLE "insumo_movimientos"
  ALTER COLUMN "costo_unitario" SET DATA TYPE DECIMAL(12, 2);

ALTER TABLE "consumos_insumos"
  ALTER COLUMN "costo_unitario" SET DATA TYPE DECIMAL(12, 2);

ALTER TABLE "compras_insumos_items"
  ALTER COLUMN "costo_unitario" SET DATA TYPE DECIMAL(12, 2);
