-- Rollback for 20261209003000_add_numero_recibo_to_pagos
DROP INDEX IF EXISTS "pagos_numero_recibo_idx";
ALTER TABLE "pagos" DROP COLUMN IF EXISTS "numero_recibo";
