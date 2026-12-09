-- AlterTable
ALTER TABLE "pagos" ADD COLUMN IF NOT EXISTS "numero_recibo" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "pagos_numero_recibo_idx" ON "pagos"("numero_recibo");
