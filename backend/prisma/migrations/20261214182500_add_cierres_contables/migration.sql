-- CreateTable: cierres_contables (Histórico inmutable de Balanza, P&L, Balance General y Bancos)
CREATE TABLE IF NOT EXISTS "cierres_contables" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "codigo_periodo" TEXT NOT NULL,
    "nombre_periodo" TEXT NOT NULL,
    "tipo_cierre" TEXT NOT NULL DEFAULT 'MENSUAL',
    "fecha_corte" DATE NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'CERRADO',
    "bloquear_movimientos" BOOLEAN NOT NULL DEFAULT false,
    "cuadrada" BOOLEAN NOT NULL DEFAULT true,
    "total_activos" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_pasivos" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_patrimonio" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_ingresos" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_costos" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_gastos" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "utilidad_bruta" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "utilidad_neta" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "disponibilidad_caja_bancos" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_cxc" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_cxp" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_debe_balanza" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_haber_balanza" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "balanza_snapshot" JSONB NOT NULL,
    "pl_snapshot" JSONB NOT NULL,
    "balance_snapshot" JSONB NOT NULL,
    "bancos_snapshot" JSONB,
    "notas" TEXT,
    "motivo_reapertura" TEXT,
    "cerrado_por_id" TEXT,
    "cerrado_por_nombre" TEXT,
    "reabierto_por_id" TEXT,
    "reabierto_en" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cierres_contables_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "cierres_contables_empresa_id_codigo_periodo_key"
    ON "cierres_contables"("empresa_id", "codigo_periodo");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "cierres_contables_empresa_id_fecha_corte_idx"
    ON "cierres_contables"("empresa_id", "fecha_corte");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'cierres_contables_empresa_id_fkey'
    ) THEN
        ALTER TABLE "cierres_contables"
        ADD CONSTRAINT "cierres_contables_empresa_id_fkey"
        FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
