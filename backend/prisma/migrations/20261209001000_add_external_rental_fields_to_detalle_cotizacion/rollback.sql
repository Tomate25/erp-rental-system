-- Rollback
ALTER TABLE "detalle_cotizacion"
DROP COLUMN IF EXISTS "equipo_sustituto_id",
DROP COLUMN IF EXISTS "notas_renta_externa",
DROP COLUMN IF EXISTS "confirmado_por_id",
DROP COLUMN IF EXISTS "fecha_confirmacion_disponibilidad",
DROP COLUMN IF EXISTS "costo_renta_externa",
DROP COLUMN IF EXISTS "proveedor_externo_nombre",
DROP COLUMN IF EXISTS "disponibilidad_externa_confirmada",
DROP COLUMN IF EXISTS "requiere_renta_externa";
