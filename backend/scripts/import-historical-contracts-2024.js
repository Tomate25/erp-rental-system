/**
 * Script idempotente para importar contratos históricos desde Excel (2024-2026)
 * hacia la base de datos local `erp_dev` (NUNCA producción sin --allow-non-dev).
 *
 * Uso:
 *   node scripts/import-historical-contracts-2024.js --dry-run
 *   node scripts/import-historical-contracts-2024.js --apply
 *   node scripts/import-historical-contracts-2024.js --file "C:\\ruta\\archivo.xlsx" --dry-run
 */

const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const { Pool } = require('pg');
try {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
} catch (_) {
  // En contenedor de producción DATABASE_URL viene del entorno
}

const HISTORICAL_CONTRACT_MARKER = '[HISTORIAL_EXCEL_2024]';
const DEFAULT_EXCEL_PATH = 'C:\\Users\\abdia\\Downloads\\LISTA DE CONTRATOS DESDE 2024.xlsx';
const GENERIC_CLIENT_NAME = 'CLIENTE HISTÓRICO SIN NOMBRE';
const REASSIGN_TO_CARLOS_VENDORS = new Set(['ARLES DAVID CENTENO', 'SANDRA RIVERA']);
const CARLOS_EMAIL = 'carlos.sanchez@rental.com.ni';
const BATCH_SIZE = 250;

const REQUIRED_COLUMNS = [
  'Acta',
  'Cliente',
  'Vendedor',
  'Fecha',
  'Fecha que Vence',
  'Total',
  'Proyecto',
  'Ubicación',
  'Estado',
  'Condición de Pago',
  'Factura que Prolongo',
  'Tipo de Factura',
];

function parseArgs(argv) {
  const args = {
    file: DEFAULT_EXCEL_PATH,
    apply: false,
    allowNonDev: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--apply') {
      args.apply = true;
    } else if (token === '--dry-run') {
      args.apply = false;
    } else if (token === '--allow-non-dev') {
      args.allowNonDev = true;
    } else if (token === '--file' && argv[i + 1]) {
      args.file = argv[i + 1];
      i++;
    } else if (token.startsWith('--file=')) {
      args.file = token.slice('--file='.length);
    }
  }
  return args;
}

function normStrict(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function normLoose(value) {
  return normStrict(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:'"`´’/\\()\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanText(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function toUtcNoonDate(rawValue, rowNumber, colName) {
  if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
    const y = rawValue.getFullYear();
    const m = String(rawValue.getMonth() + 1).padStart(2, '0');
    const d = String(rawValue.getDate()).padStart(2, '0');
    return new Date(`${y}-${m}-${d}T12:00:00.000Z`);
  }
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    const parsed = XLSX.SSF.parse_date_code(rawValue);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return new Date(`${parsed.y}-${m}-${d}T12:00:00.000Z`);
    }
  }
  const str = String(rawValue ?? '').trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return new Date(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T12:00:00.000Z`);
  }
  const latamMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (latamMatch) {
    const d = latamMatch[1].padStart(2, '0');
    const m = latamMatch[2].padStart(2, '0');
    return new Date(`${latamMatch[3]}-${m}-${d}T12:00:00.000Z`);
  }
  throw new Error(`Fila ${rowNumber}: fecha inválida en "${colName}": ${JSON.stringify(rawValue)}`);
}

function parseCreditDays(condicionPago) {
  const norm = normLoose(condicionPago);
  if (!norm || norm.includes('CONTADO')) return 0;
  const match = norm.match(/\b(\d{1,3})\b/);
  if (match) return Number(match[1]);
  return 30;
}

function pickMostFrequent(countsMap, fallback = '') {
  let best = fallback;
  let max = -1;
  for (const [val, count] of countsMap.entries()) {
    if (count > max) {
      max = count;
      best = val;
    }
  }
  return best;
}

function buildVendorMatcher(users) {
  const normalizedUsers = users.map((u) => {
    const fullName = cleanText(`${u.nombre || ''} ${u.apellido || ''}`);
    const fullNorm = normLoose(fullName);
    const tokens = new Set(fullNorm.split(' ').filter((t) => t.length >= 2));
    return { id: u.id, fullName, fullNorm, tokens };
  });

  const VENDOR_ALIASES = {
    'BISMARK MURILLO': 'BISMARCK MURILLO',
  };

  const cache = new Map();
  return function matchVendor(rawVendor) {
    const rawKey = normLoose(rawVendor);
    if (!rawKey) return null;
    const key = VENDOR_ALIASES[rawKey] || rawKey;
    if (cache.has(rawKey)) return cache.get(rawKey);

    // 1. Coincidencia exacta normalizada
    const exact = normalizedUsers.find((u) => u.fullNorm === key);
    if (exact) {
      cache.set(rawKey, exact);
      return exact;
    }

    // 2. Todos los tokens del vendedor de Excel existen en el nombre completo del usuario
    const vendorTokens = key.split(' ').filter((t) => t.length >= 2);
    if (vendorTokens.length >= 2) {
      const candidates = normalizedUsers.filter((u) =>
        vendorTokens.every((t) => u.tokens.has(t)),
      );
      if (candidates.length === 1) {
        cache.set(rawKey, candidates[0]);
        return candidates[0];
      }
    }

    cache.set(rawKey, null);
    return null;
  };
}

function buildHistoricalCondiciones(entry) {
  const lines = [
    HISTORICAL_CONTRACT_MARKER,
    `Acta: ${entry.acta}`,
    `Tipo: ${entry.tipoFactura || 'RENTA'}`,
    `Estado original: ${entry.estadoOriginal}`,
    `Total: ${entry.total.toFixed(2)}`,
  ];
  if (entry.vendedor) lines.push(`Vendedor: ${entry.vendedor}`);
  if (entry.condicionPago) lines.push(`Condición de pago: ${entry.condicionPago}`);
  if (entry.proyecto) lines.push(`Proyecto: ${entry.proyecto}`);
  if (entry.ubicacion) lines.push(`Ubicación: ${entry.ubicacion}`);
  if (entry.facturaProlongo) lines.push(`Factura que prolongó: ${entry.facturaProlongo}`);
  return lines.join('\n');
}

function loadExcelRows(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`No existe el archivo Excel: ${filePath}`);
  }
  const wb = XLSX.readFile(filePath, { cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('El libro Excel no contiene hojas.');
  const ws = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json(ws, { defval: '' });
  if (!rawRows.length) throw new Error('La hoja Excel está vacía.');

  // Trim de encabezados (ej. " Total " -> "Total")
  const trimmedRows = rawRows.map((raw) => {
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      out[k.trim()] = v;
    }
    return out;
  });

  const headers = Object.keys(trimmedRows[0]);
  const missingCols = REQUIRED_COLUMNS.filter((col) => !headers.includes(col));
  if (missingCols.length > 0) {
    throw new Error(`Faltan columnas requeridas en Excel: ${missingCols.join(', ')}`);
  }

  return { sheetName, rows: trimmedRows };
}

async function queryTableCounts(client) {
  const tables = [
    'clientes',
    'contratos',
    'detalle_contratos',
    'reservas',
    'despachos',
    'devoluciones',
    'cortes_facturacion',
    'facturas',
    'asientos_contables',
    'equipos',
  ];
  const counts = {};
  for (const t of tables) {
    const res = await client.query(`SELECT COUNT(*)::int AS cnt FROM "${t}"`);
    counts[t] = res.rows[0].cnt;
  }
  return counts;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL no está definido en backend/.env');
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();

  try {
    const dbRes = await client.query('SELECT current_database() AS db');
    const dbName = dbRes.rows[0].db;
    console.log(`[Import] Base de datos conectada: ${dbName} | Modo: ${args.apply ? 'APPLY' : 'DRY-RUN'}`);

    if (dbName !== 'erp_dev' && !args.allowNonDev) {
      throw new Error(
        `GUARDIA DE SEGURIDAD: Este script solo permite ejecutar en "erp_dev" por defecto (conectado a "${dbName}"). Usa --allow-non-dev solo con autorización explícita.`,
      );
    }

    const countsBefore = await queryTableCounts(client);
    console.log('[Import] Conteos previos:', JSON.stringify(countsBefore));

    // Resolver empresa activa (mayor cantidad de clientes)
    const empRes = await client.query(`
      SELECT e.id, e.nombre, COUNT(c.id)::int AS clientes_cnt
      FROM empresas e
      LEFT JOIN clientes c ON c.empresa_id = e.id
      GROUP BY e.id, e.nombre
      ORDER BY clientes_cnt DESC, e.created_at ASC
      LIMIT 1
    `);
    if (!empRes.rows.length) throw new Error('No se encontró ninguna empresa en la base de datos.');
    const empresa = empRes.rows[0];

    // Resolver sucursal principal (que ya tenga contratos o SUC-CENTRAL)
    const sucRes = await client.query(
      `
      SELECT s.id, s.nombre, s.codigo, COUNT(ct.id)::int AS contratos_cnt
      FROM sucursales s
      LEFT JOIN contratos ct ON ct.sucursal_id = s.id
      WHERE s.empresa_id = $1
      GROUP BY s.id, s.nombre, s.codigo
      ORDER BY contratos_cnt DESC, (CASE WHEN s.codigo = 'SUC-CENTRAL' THEN 0 ELSE 1 END), s.id ASC
      LIMIT 1
      `,
      [empresa.id],
    );
    if (!sucRes.rows.length) throw new Error(`No se encontró sucursal para empresa ${empresa.id}.`);
    const sucursal = sucRes.rows[0];
    console.log(`[Import] Empresa activa: ${empresa.nombre} (${empresa.id}) | Sucursal: ${sucursal.codigo} (${sucursal.id})`);

    // Cargar usuarios y mapear vendedores
    const usersRes = await client.query(
      `SELECT id, nombre, apellido, email, activo FROM usuarios WHERE empresa_id = $1 ORDER BY nombre ASC`,
      [empresa.id],
    );
    const matchVendor = buildVendorMatcher(usersRes.rows);

    // Cargar Excel
    const { sheetName, rows } = loadExcelRows(args.file);
    console.log(`[Import] Excel leído: ${args.file} | Hoja: ${sheetName} | Filas: ${rows.length}`);

    // Validar y parsear todas las filas en memoria
    const actaOccurrences = new Map();
    const duplicateActas = [];
    const parsedEntries = [];
    const vendorStats = new Map();
    let countFinalizado = 0;
    let countCancelado = 0;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const excelRowNum = i + 2;

      const acta = cleanText(r['Acta']);
      if (!acta) throw new Error(`Fila ${excelRowNum}: columna "Acta" vacía.`);

      const rawEstado = normStrict(r['Estado']);
      let estado;
      let tipoCierre;
      if (rawEstado === 'FACTURADO') {
        estado = 'FINALIZADO';
        tipoCierre = 'NORMAL';
        countFinalizado++;
      } else if (rawEstado === 'ANULADO') {
        estado = 'CANCELADO';
        tipoCierre = null;
        countCancelado++;
      } else {
        throw new Error(`Fila ${excelRowNum}: estado inesperado "${r['Estado']}".`);
      }

      const fechaInicio = toUtcNoonDate(r['Fecha'], excelRowNum, 'Fecha');
      const fechaFin = toUtcNoonDate(r['Fecha que Vence'], excelRowNum, 'Fecha que Vence');

      const totalNum = Number(r['Total']);
      if (!Number.isFinite(totalNum)) {
        throw new Error(`Fila ${excelRowNum}: total no numérico: ${JSON.stringify(r['Total'])}`);
      }

      const clienteNombreRaw = cleanText(r['Cliente']);
      const vendedor = cleanText(r['Vendedor']);
      const condicionPago = cleanText(r['Condición de Pago']);
      const proyecto = cleanText(r['Proyecto']);
      const ubicacion = cleanText(r['Ubicación']);
      const facturaProlongo = cleanText(r['Factura que Prolongo']);
      const tipoFactura = cleanText(r['Tipo de Factura']) || 'RENTA';

      const prevCount = actaOccurrences.get(acta) || 0;
      const nextCount = prevCount + 1;
      actaOccurrences.set(acta, nextCount);
      const codigo = nextCount === 1 ? `ACTA-${acta}` : `ACTA-${acta}-${nextCount}`;
      if (nextCount > 1) {
        duplicateActas.push({ acta, codigo, cliente: clienteNombreRaw || GENERIC_CLIENT_NAME, total: totalNum });
      }

      if (vendedor) {
        const matched = matchVendor(vendedor);
        if (!vendorStats.has(vendedor)) {
          vendorStats.set(vendedor, { count: 0, matchedUser: matched ? matched.fullName : null, matchedId: matched ? matched.id : null });
        }
        vendorStats.get(vendedor).count++;
      }

      parsedEntries.push({
        excelRowNum,
        acta,
        codigo,
        clienteNombreRaw,
        vendedor,
        condicionPago,
        proyecto,
        ubicacion,
        facturaProlongo,
        tipoFactura,
        estadoOriginal: rawEstado,
        estado,
        tipoCierre,
        fechaInicio,
        fechaFin,
        total: totalNum,
      });
    }

    console.log('[Import] Mapeo de vendedores:', JSON.stringify(Object.fromEntries(vendorStats), null, 2));

    // Cargar clientes existentes de la empresa activa
    const dbClientsRes = await client.query(
      `SELECT id, nombre, razon_social, nombre_original FROM clientes WHERE empresa_id = $1`,
      [empresa.id],
    );

    const exactMap = new Map();
    const looseMap = new Map();
    for (const c of dbClientsRes.rows) {
      for (const field of [c.nombre, c.razon_social, c.nombre_original]) {
        if (!field) continue;
        const ns = normStrict(field);
        if (ns && !exactMap.has(ns)) exactMap.set(ns, c);
        const nl = normLoose(field);
        if (nl && !looseMap.has(nl)) looseMap.set(nl, c);
      }
    }

    // Resolver clientes existentes vs nuevos a crear
    const newClientsMap = new Map(); // normKey -> { nombre, condiciones: Map, vendedores: Map }
    let matchedExactCount = 0;
    let matchedLooseCount = 0;
    let emptyClientRows = 0;

    const resolvedClientKeyByRow = [];
    for (const entry of parsedEntries) {
      if (!entry.clienteNombreRaw) {
        emptyClientRows++;
        const genKey = normStrict(GENERIC_CLIENT_NAME);
        const existingGen = exactMap.get(genKey) || looseMap.get(normLoose(GENERIC_CLIENT_NAME));
        if (existingGen) {
          resolvedClientKeyByRow.push({ type: 'existing', id: existingGen.id });
        } else {
          if (!newClientsMap.has(genKey)) {
            newClientsMap.set(genKey, {
              nombre: GENERIC_CLIENT_NAME,
              isGeneric: true,
              condiciones: new Map(),
              vendedores: new Map(),
            });
          }
          resolvedClientKeyByRow.push({ type: 'new', key: genKey });
        }
        continue;
      }

      const ns = normStrict(entry.clienteNombreRaw);
      const nl = normLoose(entry.clienteNombreRaw);
      const exactMatch = exactMap.get(ns);
      if (exactMatch) {
        matchedExactCount++;
        resolvedClientKeyByRow.push({ type: 'existing', id: exactMatch.id });
        continue;
      }
      const looseMatch = looseMap.get(nl);
      if (looseMatch) {
        matchedLooseCount++;
        resolvedClientKeyByRow.push({ type: 'existing', id: looseMatch.id });
        continue;
      }

      if (!newClientsMap.has(ns)) {
        newClientsMap.set(ns, {
          nombre: entry.clienteNombreRaw,
          isGeneric: false,
          condiciones: new Map(),
          vendedores: new Map(),
        });
      }
      const bucket = newClientsMap.get(ns);
      if (entry.condicionPago) {
        bucket.condiciones.set(entry.condicionPago, (bucket.condiciones.get(entry.condicionPago) || 0) + 1);
      }
      if (entry.vendedor) {
        bucket.vendedores.set(entry.vendedor, (bucket.vendedores.get(entry.vendedor) || 0) + 1);
      }
      resolvedClientKeyByRow.push({ type: 'new', key: ns });
    }

    // Verificar colisiones con contratos existentes
    const codigos = parsedEntries.map((e) => e.codigo);
    const existingContractsRes = await client.query(
      `SELECT codigo, condiciones FROM contratos WHERE codigo = ANY($1::text[])`,
      [codigos],
    );
    const existingCodes = new Set();
    const nonHistoricalCollisions = [];
    for (const row of existingContractsRes.rows) {
      existingCodes.add(row.codigo);
      if (!String(row.condiciones || '').includes(HISTORICAL_CONTRACT_MARKER)) {
        nonHistoricalCollisions.push(row.codigo);
      }
    }

    if (nonHistoricalCollisions.length > 0) {
      throw new Error(
        `COLISIÓN con contratos operativos existentes: ${nonHistoricalCollisions.slice(0, 10).join(', ')}`,
      );
    }

    const carlosUser =
      usersRes.rows.find((u) => String(u.email || '').toLowerCase() === CARLOS_EMAIL) ||
      usersRes.rows.find(
        (u) => normLoose(`${u.nombre || ''} ${u.apellido || ''}`) === 'CARLOS JUAN SANCHEZ RIOS',
      );
    const carlosFullName = carlosUser
      ? cleanText(`${carlosUser.nombre || ''} ${carlosUser.apellido || ''}`)
      : null;

    let plannedReassignedToCarlos = 0;
    for (const data of newClientsMap.values()) {
      const rawVend = data.isGeneric ? null : (pickMostFrequent(data.vendedores, '') || null);
      const rawVendNorm = rawVend ? normLoose(rawVend) : '';
      if (
        carlosUser &&
        (data.isGeneric || !rawVendNorm || REASSIGN_TO_CARLOS_VENDORS.has(rawVendNorm))
      ) {
        plannedReassignedToCarlos++;
      }
    }

    const summary = {
      db: dbName,
      mode: args.apply ? 'APPLY' : 'DRY-RUN',
      empresaId: empresa.id,
      sucursalId: sucursal.id,
      totalRows: parsedEntries.length,
      estados: { FINALIZADO: countFinalizado, CANCELADO: countCancelado },
      emptyClientRows,
      matchedExistingRowRefs: { exact: matchedExactCount, loose: matchedLooseCount },
      newClientsToCreate: newClientsMap.size,
      includesGenericClient: newClientsMap.has(normStrict(GENERIC_CLIENT_NAME)),
      carlosReassignTarget: carlosUser
        ? { id: carlosUser.id, email: carlosUser.email, nombre: carlosFullName }
        : null,
      clientsReassignedToCarlos: plannedReassignedToCarlos,
      duplicateActasResolved: duplicateActas,
      alreadyImportedToSkip: existingCodes.size,
      contractsToInsert: parsedEntries.length - existingCodes.size,
    };

    console.log('[Import] Resumen:', JSON.stringify(summary, null, 2));

    if (!args.apply) {
      console.log('[Import] DRY-RUN completado. Ningún dato fue modificado.');
      return;
    }

    // Ejecutar importación en una sola transacción
    await client.query('BEGIN');
    try {
      const createdClientIdByKey = new Map();
      let insertedClients = 0;

      for (const [key, data] of newClientsMap.entries()) {
        const id = crypto.randomUUID();
        const cond = data.isGeneric ? 'CONTADO' : pickMostFrequent(data.condiciones, 'CONTADO');
        const rawVend = data.isGeneric ? null : (pickMostFrequent(data.vendedores, '') || null);
        const rawVendNorm = rawVend ? normLoose(rawVend) : '';
        const shouldReassignToCarlos =
          Boolean(carlosUser) &&
          (data.isGeneric || !rawVendNorm || REASSIGN_TO_CARLOS_VENDORS.has(rawVendNorm));

        const vend = shouldReassignToCarlos ? carlosFullName : rawVend;
        const matchedVendor = shouldReassignToCarlos
          ? { id: carlosUser.id, fullName: carlosFullName }
          : (rawVend ? matchVendor(rawVend) : null);
        const diasCredito = data.isGeneric ? 0 : parseCreditDays(cond);

        await client.query(
          `
          INSERT INTO clientes (
            id, empresa_id, nombre, razon_social, nombre_original,
            condicion_pago, vendedor, vendedor_id, dias_credito_pactados,
            tipo_identificacion, es_retenedor, exento_iva, whatsapp_habilitado,
            observaciones, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            $6, $7, $8, $9,
            'RUC', false, false, false,
            $10, NOW(), NOW()
          )
          `,
          [
            id,
            empresa.id,
            data.nombre,
            data.nombre,
            data.nombre,
            cond,
            vend,
            matchedVendor ? matchedVendor.id : null,
            diasCredito,
            data.isGeneric
              ? 'Cliente genérico para contratos históricos sin nombre en Excel 2024-2026.'
              : 'Cliente importado desde historial de contratos 2024-2026 (Excel).',
          ],
        );
        createdClientIdByKey.set(key, id);
        insertedClients++;
      }

      let insertedContracts = 0;
      let skippedContracts = 0;

      for (let start = 0; start < parsedEntries.length; start += BATCH_SIZE) {
        const slice = parsedEntries.slice(start, start + BATCH_SIZE);
        const values = [];
        const placeholders = [];

        for (let j = 0; j < slice.length; j++) {
          const entry = slice[j];
          const clientRef = resolvedClientKeyByRow[start + j];
          const clienteId =
            clientRef.type === 'existing'
              ? clientRef.id
              : createdClientIdByKey.get(clientRef.key);

          if (!clienteId) {
            throw new Error(`No se resolvió clienteId para fila Excel ${entry.excelRowNum}`);
          }

          const condiciones = buildHistoricalCondiciones(entry);
          const base = values.length;
          placeholders.push(
            `($${base + 1}, $${base + 2}, $${base + 3}, NULL, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}::"EstadoContrato", 0.0, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}::"TipoCierreContrato", $${base + 12}, $${base + 13})`,
          );
          values.push(
            crypto.randomUUID(),
            sucursal.id,
            clienteId,
            entry.codigo,
            entry.fechaInicio,
            entry.fechaFin,
            entry.estado,
            condiciones,
            entry.fechaFin, // fecha_fin_pactada
            entry.fechaFin, // fecha_cierre_real
            entry.tipoCierre,
            entry.fechaInicio, // created_at
            entry.fechaInicio, // updated_at
          );
        }

        const insertRes = await client.query(
          `
          INSERT INTO contratos (
            id, sucursal_id, cliente_id, cotizacion_id, codigo,
            fecha_inicio, fecha_fin, estado, deposito_garantia, condiciones,
            fecha_fin_pactada, fecha_cierre_real, tipo_cierre, created_at, updated_at
          ) VALUES ${placeholders.join(', ')}
          ON CONFLICT (codigo) DO NOTHING
          `,
          values,
        );
        insertedContracts += insertRes.rowCount || 0;
        skippedContracts += slice.length - (insertRes.rowCount || 0);
      }

      await client.query('COMMIT');

      const countsAfter = await queryTableCounts(client);
      const estadoRes = await client.query(
        `SELECT estado, COUNT(*)::int AS cnt FROM contratos GROUP BY estado ORDER BY estado`,
      );
      console.log(
        '[Import] APPLY completado:',
        JSON.stringify(
          {
            insertedClients,
            insertedContracts,
            skippedContracts,
            countsBefore,
            countsAfter,
            contratosPorEstado: estadoRes.rows,
          },
          null,
          2,
        ),
      );
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    }
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[Import] ERROR:', err.message || err);
  process.exit(1);
});
