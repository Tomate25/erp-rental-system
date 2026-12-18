-- Amplía el costo unitario de insumos de 2 a 5 decimales.
-- DECIMAL(12, 2) -> DECIMAL(15, 5) conserva los 10 dígitos enteros.
-- PostgreSQL no trunca estos valores: 12.35 pasa a leerse como 12.35000.
-- No borra tablas ni reescribe importes. Subtotal, IVA, total, costo_total
-- y los asientos siguen en 2 decimales.

ALTER TABLE "insumos"
  ALTER COLUMN "costo_unitario" SET DATA TYPE DECIMAL(15, 5);

ALTER TABLE "insumo_movimientos"
  ALTER COLUMN "costo_unitario" SET DATA TYPE DECIMAL(15, 5);

ALTER TABLE "consumos_insumos"
  ALTER COLUMN "costo_unitario" SET DATA TYPE DECIMAL(15, 5);

ALTER TABLE "compras_insumos_items"
  ALTER COLUMN "costo_unitario" SET DATA TYPE DECIMAL(15, 5);
