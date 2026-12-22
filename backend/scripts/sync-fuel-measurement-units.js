/**
 * Syncs `tipo_medicion_combustible` and motor/horometro flags for BM equipment.
 *
 * Usage:
 *   node scripts/sync-fuel-measurement-units.js --dry-run
 *   node scripts/sync-fuel-measurement-units.js --apply
 *
 * Safety guard:
 *   Refuses to run against any database other than `erp_dev` unless `--allow-prod`
 *   is explicitly passed.
 *   Only performs UPDATE statements inside a single transaction (no DELETE/INSERT/DDL).
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const ALLOW_PROD = args.includes('--allow-prod');

function getDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(__dirname, '..', '.env');
  const envText = fs.readFileSync(envPath, 'utf8');
  const dbLine = envText.split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
  return dbLine ? dbLine.slice('DATABASE_URL='.length).replace(/^["']|["']$/g, '') : '';
}

const BARRAS_CODES = ['08-01', '08-02', '08-03', '08-04', '01-59'];

const PORCENTAJE_COMPRESORES = ['05-11', '05-12', '05-27', '05-69', '05-70'];
const PORCENTAJE_GENERADORES = [
  '03-03', '03-04', '03-17', '03-19', '03-20', '03-21', '03-22', '03-23',
  '03-32', '03-33', '03-39', '03-43',
];
const PORCENTAJE_CODES = [...PORCENTAJE_COMPRESORES, ...PORCENTAJE_GENERADORES];

const PULGADAS_TORRES = ['03-12', '03-13', '03-14', '03-26', '03-31'];
const PULGADAS_GEN_PEQ = ['03-15', '03-34', '03-35', '03-36'];
const PULGADAS_BOMBAS = [
  '04-04', '04-05', '04-06', '04-11', '04-12', '04-13', '04-14', '04-15',
];
const PULGADAS_CON_HOROMETRO_CODES = [
  ...PULGADAS_TORRES,
  ...PULGADAS_GEN_PEQ,
  ...PULGADAS_BOMBAS,
];

const PULGADAS_SIN_HOROMETRO_CODES = [
  // Mezcladoras
  '02-20', '02-21', '02-22', '02-24', '02-26', '02-27', '02-30', '02-122',
  '02-123', '02-130', '02-135', '02-136', '02-153', '02-154', '02-158', '02-159',
  // Allanadoras
  '02-01', '02-02', '02-32', '02-33', '02-116', '02-147',
  // Cortadoras a combustión (excluye 02-140 eléctrica)
  '02-06', '02-94', '02-95', '02-124', '02-126', '02-161',
  // Vibradores a combustión (excluye eléctricos)
  '02-13', '02-14', '02-15', '02-16', '02-150', '02-151', '02-152', '02-163',
];

const EXTENSIONES_ELECTRICAS_CODES = ['03-37', '03-38'];

async function main() {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    console.error('ERROR: DATABASE_URL not found.');
    process.exit(1);
  }
  const u = new URL(dbUrl);
  const dbName = u.pathname.replace(/^\//, '');
  console.log(`Target DB: host=${u.hostname}, db=${dbName}, mode=${APPLY ? 'APPLY' : 'DRY-RUN'}`);

  if (dbName !== 'erp_dev' && !ALLOW_PROD) {
    console.error(`SAFETY ABORT: Refusing to run against "${dbName}" without --allow-prod.`);
    process.exit(1);
  }

  const pool = new Pool({ connectionString: dbUrl });
  const client = await pool.connect();

  try {
    const beforeTotal = (await client.query('SELECT count(*)::int AS c FROM equipos')).rows[0].c;
    const beforeDist = (
      await client.query(`
        SELECT tipo_medicion_combustible, tiene_horometro, count(*)::int AS total
        FROM equipos
        GROUP BY tipo_medicion_combustible, tiene_horometro
        ORDER BY tipo_medicion_combustible NULLS LAST, tiene_horometro DESC
      `)
    ).rows;
    console.log('BEFORE total:', beforeTotal);
    console.log('BEFORE dist:', JSON.stringify(beforeDist, null, 2));

    await client.query('BEGIN');

    // 1. BARRAS + tiene_horometro = true
    const rBarras = await client.query(
      `UPDATE equipos
       SET tipo_medicion_combustible = 'BARRAS'::"TipoMedicionCombustible",
           tiene_horometro = true
       WHERE codigo = ANY($1::text[])
       RETURNING codigo`,
      [BARRAS_CODES],
    );

    // 2. PORCENTAJE + tiene_horometro = true (compresores, generadores grandes/soldadores)
    const rPctCodes = await client.query(
      `UPDATE equipos
       SET tipo_medicion_combustible = 'PORCENTAJE'::"TipoMedicionCombustible",
           tiene_horometro = true
       WHERE codigo = ANY($1::text[])
       RETURNING codigo`,
      [PORCENTAJE_CODES],
    );

    // 2b. DEMO-A-% generadores con horómetro en local
    const rPctDemo = await client.query(
      `UPDATE equipos
       SET tipo_medicion_combustible = 'PORCENTAJE'::"TipoMedicionCombustible"
       WHERE codigo LIKE 'DEMO-A-%' AND tiene_horometro = true
       RETURNING codigo`,
    );

    // 3a. PULGADAS + tiene_horometro = true (COMPACTACION 01-% excepto 01-59)
    const rPulgCompact = await client.query(
      `UPDATE equipos
       SET tipo_medicion_combustible = 'PULGADAS'::"TipoMedicionCombustible",
           tiene_horometro = true
       WHERE codigo LIKE '01-%' AND codigo <> '01-59'
       RETURNING codigo`,
    );

    // 3b. PULGADAS + tiene_horometro = true (torres, generadores pequeños, bombas/hidrolavadoras)
    const rPulgHoroCodes = await client.query(
      `UPDATE equipos
       SET tipo_medicion_combustible = 'PULGADAS'::"TipoMedicionCombustible",
           tiene_horometro = true
       WHERE codigo = ANY($1::text[])
       RETURNING codigo`,
      [PULGADAS_CON_HOROMETRO_CODES],
    );

    // 4. PULGADAS sin alterar tiene_horometro (mezcladoras, allanadoras, cortadoras y vibradores a combustión)
    const rPulgSinHoro = await client.query(
      `UPDATE equipos
       SET tipo_medicion_combustible = 'PULGADAS'::"TipoMedicionCombustible"
       WHERE codigo = ANY($1::text[])
       RETURNING codigo`,
      [PULGADAS_SIN_HOROMETRO_CODES],
    );

    // 5. Fix extensiones eléctricas certificadas (no motorizadas)
    const rExt = await client.query(
      `UPDATE equipos
       SET tipo_medicion_combustible = NULL,
           tiene_horometro = false
       WHERE codigo = ANY($1::text[])
       RETURNING codigo`,
      [EXTENSIONES_ELECTRICAS_CODES],
    );

    const afterTotal = (await client.query('SELECT count(*)::int AS c FROM equipos')).rows[0].c;
    const afterDist = (
      await client.query(`
        SELECT tipo_medicion_combustible, tiene_horometro, count(*)::int AS total
        FROM equipos
        GROUP BY tipo_medicion_combustible, tiene_horometro
        ORDER BY tipo_medicion_combustible NULLS LAST, tiene_horometro DESC
      `)
    ).rows;

    console.log('UPDATED counts:', {
      barras: rBarras.rowCount,
      porcentajeCodes: rPctCodes.rowCount,
      porcentajeDemo: rPctDemo.rowCount,
      pulgadasCompactacion: rPulgCompact.rowCount,
      pulgadasTorresGenBombas: rPulgHoroCodes.rowCount,
      pulgadasCombustionSinHorometro: rPulgSinHoro.rowCount,
      extensionesElectricasFixed: rExt.rowCount,
    });
    console.log('AFTER total:', afterTotal);
    console.log('AFTER dist:', JSON.stringify(afterDist, null, 2));

    if (afterTotal !== beforeTotal) {
      throw new Error(`Row count mismatch: before=${beforeTotal}, after=${afterTotal}`);
    }

    if (APPLY) {
      await client.query('COMMIT');
      console.log('COMMITTED successfully.');
    } else {
      await client.query('ROLLBACK');
      console.log('DRY-RUN completed (ROLLBACK executed, zero changes persisted).');
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('ERROR:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
