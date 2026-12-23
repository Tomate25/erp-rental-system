-- AlterTable
ALTER TABLE "cotizaciones" ADD COLUMN IF NOT EXISTS "aplica_iva" BOOLEAN NOT NULL DEFAULT true;
