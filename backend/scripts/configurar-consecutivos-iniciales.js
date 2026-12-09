/**
 * Configura los consecutivos oficiales iniciales de Factura y Recibo de Caja
 * (por defecto: Factura desde 10046, Recibo desde 4497) a nivel global por empresa.
 *
 * Uso:
 *   node scripts/configurar-consecutivos-iniciales.js
 *   node scripts/configurar-consecutivos-iniciales.js --factura=10046 --recibo=4497
 *
 * Comportamiento:
 * - Desactiva series por sucursal (CENTRAL, CA, etc.) de FACTURA, FACTURA_DANIO y RECIBO_CAJA
 *   para garantizar un único consecutivo fiscal continuo por empresa.
 * - Crea o actualiza la serie global (sucursal_id IS NULL) para FACTURA y RECIBO_CAJA
 *   con plantilla '{numero}', sin prefijo, numero_desde = inicio, numero_actual = inicio - 1.
 */
require('dotenv').config();
const { Pool } = require('pg');
const crypto = require('crypto');

function parseNumberArg(name, fallback) {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  if (!found) return fallback;
  const parsed = Number.parseInt(found.slice(prefix.length), 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Argumento inválido ${found}. Debe ser un entero positivo.`);
  }
  return parsed;
}

async function upsertGlobalSerie(client, params) {
  const {
    empresaId,
    tipoDocumento,
    serie,
    relleno,
    numeroDesde,
    numeroHasta,
    anioActual,
  } = params;

  const numeroActual = Math.max(0, numeroDesde - 1);

  // Desactivar todas las series existentes del mismo tipo para esta empresa
  await client.query(
    `UPDATE series_documento
     SET estado = 'INACTIVA',
         updated_at = NOW()
     WHERE empresa_id = $1
       AND tipo_documento = $2::"TipoDocumentoSerie"`,
    [empresaId, tipoDocumento],
  );

  // Buscar si ya existe una serie global (sucursal_id IS NULL) con codigo de serie dado
  const existing = await client.query(
    `SELECT id
     FROM series_documento
     WHERE empresa_id = $1
       AND sucursal_id IS NULL
       AND tipo_documento = $2::"TipoDocumentoSerie"
       AND serie = $3
     LIMIT 1`,
    [empresaId, tipoDocumento, serie],
  );

  if (existing.rows.length > 0) {
    const serieId = existing.rows[0].id;
    await client.query(
      `UPDATE series_documento
       SET prefijo = NULL,
           plantilla = '{numero}',
           relleno = $2,
           numero_desde = $3,
           numero_hasta = $4,
           numero_actual = $5,
           reinicia_por_anio = false,
           anio_actual = $6,
           es_fiscal = true,
           estado = 'ACTIVA',
           updated_at = NOW()
       WHERE id = $1`,
      [serieId, relleno, numeroDesde, numeroHasta, numeroActual, anioActual],
    );
    return { id: serieId, action: 'UPDATED' };
  }

  const newId = crypto.randomUUID();
  await client.query(
    `INSERT INTO series_documento (
       id, empresa_id, sucursal_id, tipo_documento, serie, prefijo, plantilla,
       relleno, numero_desde, numero_hasta, numero_actual, reinicia_por_anio,
       anio_actual, es_fiscal, alerta_porcentaje, estado, created_at, updated_at
     ) VALUES (
       $1, $2, NULL, $3::"TipoDocumentoSerie", $4, NULL, '{numero}',
       $5, $6, $7, $8, false,
       $9, true, 80, 'ACTIVA', NOW(), NOW()
     )`,
    [
      newId,
      empresaId,
      tipoDocumento,
      serie,
      relleno,
      numeroDesde,
      numeroHasta,
      numeroActual,
      anioActual,
    ],
  );
  return { id: newId, action: 'CREATED' };
}

async function main() {
  const facturaInicio = parseNumberArg('factura', 10046);
  const reciboInicio = parseNumberArg('recibo', 4497);
  const anioActual = new Date().getFullYear();

  console.log('======================================================================');
  console.log(' 🔢 CONFIGURACIÓN DE CONSECUTIVOS OFICIALES (FACTURA Y RECIBO)');
  console.log('======================================================================');
  console.log(`  • Próxima Factura:     ${facturaInicio}`);
  console.log(`  • Próximo Recibo:      ${reciboInicio}\n`);

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const empresas = await client.query('SELECT id, nombre FROM empresas ORDER BY created_at ASC');
    if (empresas.rows.length === 0) {
      throw new Error('No se encontraron empresas registradas en la base de datos.');
    }

    for (const emp of empresas.rows) {
      // Desactivar FACTURA_DANIO para que no queden series duplicadas activas
      await client.query(
        `UPDATE series_documento
         SET estado = 'INACTIVA',
             updated_at = NOW()
         WHERE empresa_id = $1
           AND tipo_documento = 'FACTURA_DANIO'::"TipoDocumentoSerie"`,
        [emp.id],
      );

      const resFac = await upsertGlobalSerie(client, {
        empresaId: emp.id,
        tipoDocumento: 'FACTURA',
        serie: '001',
        relleno: Math.max(5, String(facturaInicio).length),
        numeroDesde: facturaInicio,
        numeroHasta: 999999,
        anioActual,
      });

      const resRec = await upsertGlobalSerie(client, {
        empresaId: emp.id,
        tipoDocumento: 'RECIBO_CAJA',
        serie: '001',
        relleno: Math.max(4, String(reciboInicio).length),
        numeroDesde: reciboInicio,
        numeroHasta: 999999,
        anioActual,
      });

      console.log(`  ✓ Empresa: ${emp.nombre} (${emp.id})`);
      console.log(`      - FACTURA     [${resFac.action}] -> siguiente: ${facturaInicio}`);
      console.log(`      - RECIBO_CAJA [${resRec.action}] -> siguiente: ${reciboInicio}`);
    }

    await client.query('COMMIT');

    const verify = await client.query(`
      SELECT e.nombre AS empresa,
             s.tipo_documento,
             s.sucursal_id,
             s.prefijo,
             s.serie,
             s.plantilla,
             s.relleno,
             s.numero_desde,
             s.numero_actual,
             GREATEST(s.numero_actual + 1, s.numero_desde) AS proximo_numero,
             s.estado
      FROM series_documento s
      JOIN empresas e ON e.id = s.empresa_id
      WHERE s.tipo_documento IN ('FACTURA', 'RECIBO_CAJA')
        AND s.estado = 'ACTIVA'
      ORDER BY e.nombre, s.tipo_documento
    `);

    console.log('\n--- Verificación de series activas FACTURA / RECIBO_CAJA ---');
    console.table(verify.rows);
    console.log('✅ Consecutivos oficiales configurados correctamente.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('❌ Error configurando consecutivos iniciales:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Error fatal:', err);
  process.exit(1);
});
