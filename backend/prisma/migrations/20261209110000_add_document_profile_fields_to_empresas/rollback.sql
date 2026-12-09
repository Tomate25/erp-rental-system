-- Rollback for 20261209110000_add_document_profile_fields_to_empresas
ALTER TABLE "empresas" DROP COLUMN IF EXISTS "nota_pie_documento";
ALTER TABLE "empresas" DROP COLUMN IF EXISTS "licencia_mti";
ALTER TABLE "empresas" DROP COLUMN IF EXISTS "representante_legal";
ALTER TABLE "empresas" DROP COLUMN IF EXISTS "eslogan";
ALTER TABLE "empresas" DROP COLUMN IF EXISTS "sitio_web";
