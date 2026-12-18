-- Guarda el total declarado de la factura del proveedor.
-- Nullable: las compras ya registradas no tienen ese dato.
-- No reescribe subtotal, IVA, total, inventario ni asientos.

ALTER TABLE "compras_insumos"
  ADD COLUMN "total_documento" DECIMAL(12, 2);
