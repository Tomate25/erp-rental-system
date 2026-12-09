-- AlterTable
ALTER TABLE "detalle_cotizacion"
ADD COLUMN "requiere_renta_externa" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "disponibilidad_externa_confirmada" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "proveedor_externo_nombre" TEXT,
ADD COLUMN "costo_renta_externa" DECIMAL(14,4),
ADD COLUMN "fecha_confirmacion_disponibilidad" TIMESTAMP(3),
ADD COLUMN "confirmado_por_id" TEXT,
ADD COLUMN "notas_renta_externa" TEXT,
ADD COLUMN "equipo_sustituto_id" TEXT;
