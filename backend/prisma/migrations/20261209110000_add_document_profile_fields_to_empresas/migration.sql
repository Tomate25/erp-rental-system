-- AlterTable (additive, preserves all existing records)
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "sitio_web" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "eslogan" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "representante_legal" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "licencia_mti" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "nota_pie_documento" TEXT;
