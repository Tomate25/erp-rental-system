import { Prisma } from '@prisma/client';

/**
 * Tablas que admiten bloqueo pesimista mediante `lockRowForUpdate`.
 * El nombre de tabla se toma solo de esta lista cerrada (nunca de la entrada del usuario).
 */
export type LockableTable =
  | 'facturas'
  | 'recibos_caja'
  | 'notas_debito'
  | 'arreglos_pago'
  | 'anticipos_clientes'
  | 'compras_insumos'
  | 'subarriendos_proveedores'
  | 'planillas'
  | 'periodos_nomina'
  | 'liquidaciones_comision'
  | 'ajustes_comision'
  | 'cortes_facturacion'
  | 'contratos'
  | 'equipos'
  | 'cierres_contables';

interface RawExecutor {
  $executeRaw?: (query: Prisma.Sql) => Promise<unknown>;
}

/**
 * Ejecuta `SELECT id FROM <tabla> WHERE id = $1 FOR UPDATE` dentro de la transacción
 * para serializar operaciones concurrentes sobre el mismo documento.
 */
export async function lockRowForUpdate(
  tx: unknown,
  table: LockableTable,
  id: string,
): Promise<void> {
  const executor = tx as RawExecutor;
  if (typeof executor?.$executeRaw !== 'function') return;
  await executor.$executeRaw(
    Prisma.sql`SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE id = ${id} FOR UPDATE`,
  );
}

/**
 * Bloquea varias filas en orden determinista para evitar interbloqueos.
 */
export async function lockRowsForUpdate(
  tx: unknown,
  table: LockableTable,
  ids: string[],
): Promise<void> {
  const unique = Array.from(new Set(ids.filter(Boolean))).sort();
  for (const id of unique) {
    await lockRowForUpdate(tx, table, id);
  }
}
