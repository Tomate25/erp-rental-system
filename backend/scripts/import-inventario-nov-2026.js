/**
 * Script de Importación Idempotente de Inventario: INVENTARIO NOV 2026.xls
 * Hoja canónica más reciente: "Hoja1" (INVENTARIO NOVIEMBRE 2026)
 *
 * Reglas:
 * - Cero borrados destructivos (preserva tarifas, productos, subcategorías, contratos y reservas).
 * - Consolida códigos repetidos en el archivo (ej. 02-162 x2 -> cantidad_total = 2).
 * - Actualiza existencias (cantidad_total) ajustando cantidad_disponible proporcionalmente
 *   sin perder unidades actualmente rentadas/reservadas.
 * - Inserta los equipos nuevos con su categoría por prefijo (01..08), marca, modelo y serie.
 * - Ejecución transaccional (BEGIN...COMMIT) con verificación round-trip al 100%.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');
const XLSX = require('xlsx');

const DEFAULT_EXCEL_CANDIDATES = [
  path.resolve('C:/Users/abdia/Downloads/INVENTARIO NOV 2026 (1).xls'),
  path.resolve('C:/Users/abdia/Downloads/INVENTARIO NOV 2026.xls'),
];
const EXCEL_PATH =
  process.argv[2] ||
  DEFAULT_EXCEL_CANDIDATES.find((p) => fs.existsSync(p)) ||
  DEFAULT_EXCEL_CANDIDATES[0];

const PRICE_LIST_PATH =
  process.env.PRICE_LIST_PATH ||
  path.resolve('C:/Users/abdia/Downloads/hola.xlsx');

function loadReferencePrices(priceListPath) {
  const byCode = new Map();
  if (!priceListPath || !fs.existsSync(priceListPath)) return byCode;
  try {
    const wb = XLSX.readFile(priceListPath);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {
      header: 1,
      defval: '',
    });
    for (let i = 1; i < rows.length; i++) {
      const code = cleanText(rows[i][0]);
      const price = Number(rows[i][2]);
      if (code && Number.isFinite(price) && price > 0 && price < 15000) {
        byCode.set(code, price);
      }
    }
  } catch {
    // Si no se puede leer la lista de precios auxiliar, continuar solo con herencia de BD
  }
  return byCode;
}

function normalizeDescForPricing(val) {
  return cleanText(val)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\bMESCLADORA\b/g, 'MEZCLADORA')
    .replace(/\bALUMUNIO\b/g, 'ALUMINIO');
}

function buildTieredRates(precioDia) {
  const diaA = Number(precioDia || 0);
  if (diaA <= 0) {
    return {
      diaA: 0,
      diaB: null,
      diaC: null,
      horaA: null,
      horaB: null,
      horaC: null,
    };
  }
  const diaB = Math.round(diaA * 0.85 * 100) / 100;
  const diaC = Math.round(diaA * 0.75 * 100) / 100;
  const horaA = Math.round((diaA / 8) * 10000) / 10000;
  const horaB = Math.round(horaA * 0.85 * 100) / 100;
  const horaC = Math.round(horaA * 0.75 * 100) / 100;
  return { diaA, diaB, diaC, horaA, horaB, horaC };
}

const TARGET_EMPRESA_ID =
  process.env.TARGET_EMPRESA_ID || 'fedb4b05-e281-4956-9367-5a0530976e60';

const CATEGORIA_PREFIX_MAP = {
  '01': 'COMPACTACION',
  '02': 'CONCRETO Y ENCOFRADO',
  '03': 'GENERADORES E ILUMINACION',
  '04': 'BOMBAS E HIDROLAVADORAS',
  '05': 'DEMOLICION Y PERFORACION',
  '06': 'ANDAMIOS Y SEGURIDAD',
  '07': 'VEHICULOS Y TRANSPORTE',
  '08': 'MAQUINARIA PESADA',
};

const BRAND_NORMALIZATION = {
  HUSQVAENA: 'HUSQVARNA',
  'WAKER NEUSON': 'WACKER NEUSON',
  WAKER: 'WACKER NEUSON',
};

function cleanText(val) {
  return String(val ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s+\.$/, '')
    .trim();
}

function normalizeBrandName(raw) {
  const cleaned = cleanText(raw).toUpperCase();
  if (!cleaned) return 'N/D';
  return BRAND_NORMALIZATION[cleaned] || cleaned;
}

function parseNov2026Sheet(excelPath) {
  if (!fs.existsSync(excelPath)) {
    throw new Error(`Archivo de inventario no encontrado: ${excelPath}`);
  }
  const wb = XLSX.readFile(excelPath);
  const sheetName =
    wb.SheetNames.find((name) => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], {
        header: 1,
        defval: '',
      });
      const topText = rows
        .slice(0, 3)
        .flat()
        .map((c) => String(c || '').toUpperCase())
        .join(' ');
      return topText.includes('NOVIEMBRE 2026');
    }) || 'Hoja1';

  const rawRows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
    header: 1,
    defval: '',
  });

  // Ubicar fila de encabezados (Codigo | Descripción | Cantidad | Marca | Modelo | Serie)
  let headerIdx = rawRows.findIndex(
    (r) =>
      String(r[0] || '')
        .trim()
        .toUpperCase()
        .startsWith('COD') &&
      String(r[1] || '')
        .trim()
        .toUpperCase()
        .startsWith('DESC'),
  );
  if (headerIdx < 0) headerIdx = 2;

  const byCode = new Map();
  let rawCount = 0;

  for (let i = headerIdx + 1; i < rawRows.length; i++) {
    const r = rawRows[i];
    const codigo = cleanText(r[0]);
    const descripcion = cleanText(r[1]);
    if (!codigo && !descripcion) continue;
    if (!codigo) continue;

    rawCount++;
    const qtyRaw = String(r[2] ?? '').replace(/,/g, '').trim();
    const cantidad = Math.max(0, Math.round(parseFloat(qtyRaw) || 0));
    const marca = normalizeBrandName(r[3]);
    const modelo = cleanText(r[4]);
    const serie = cleanText(r[5]);

    if (byCode.has(codigo)) {
      const prev = byCode.get(codigo);
      prev.cantidad += cantidad;
      prev.mergedRows += 1;
      if (!prev.modelo && modelo) prev.modelo = modelo;
      if (!prev.serie && serie) prev.serie = serie;
      if (prev.marca === 'N/D' && marca !== 'N/D') prev.marca = marca;
    } else {
      byCode.set(codigo, {
        codigo,
        descripcion,
        cantidad,
        marca,
        modelo,
        serie,
        mergedRows: 1,
      });
    }
  }

  return {
    sheetName,
    rawCount,
    records: Array.from(byCode.values()),
  };
}

async function main() {
  console.log('======================================================================');
  console.log(' 🚀 IMPORTACIÓN INVENTARIO NOVIEMBRE 2026 (Idempotente / Transaccional)');
  console.log('======================================================================\n');

  const { sheetName, rawCount, records } = parseNov2026Sheet(EXCEL_PATH);
  console.log(
    `✓ Archivo leído: ${EXCEL_PATH}\n  Hoja seleccionada: "${sheetName}"\n  Filas de datos: ${rawCount} | Códigos únicos consolidados: ${records.length}`,
  );

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();

  try {
    const empRes = await client.query(
      'SELECT id, nombre FROM empresas WHERE id = $1',
      [TARGET_EMPRESA_ID],
    );
    if (empRes.rows.length === 0) {
      throw new Error(`Empresa destino no encontrada: ${TARGET_EMPRESA_ID}`);
    }
    console.log(`✓ Empresa activa: ${empRes.rows[0].nombre} (${TARGET_EMPRESA_ID})`);

    const sucRes = await client.query(
      'SELECT id, nombre FROM sucursales WHERE empresa_id = $1 ORDER BY created_at ASC LIMIT 1',
      [TARGET_EMPRESA_ID],
    );
    if (sucRes.rows.length === 0) {
      throw new Error(`No existe sucursal para la empresa ${TARGET_EMPRESA_ID}`);
    }
    const targetSucursalId = sucRes.rows[0].id;
    console.log(`✓ Sucursal central: ${sucRes.rows[0].nombre} (${targetSucursalId})`);

    // Mapear categorías activas preferidas por prefijo desde los equipos existentes
    const prefCatRes = await client.query(
      `SELECT split_part(e.codigo, '-', 1) as pref, e.categoria_id, count(*)::int as cnt
       FROM equipos e
       WHERE e.empresa_id = $1 AND e.codigo ~ '^[0-9]{2}-'
       GROUP BY 1, 2
       ORDER BY 1, 3 DESC`,
      [TARGET_EMPRESA_ID],
    );
    const prefixToCatId = new Map();
    for (const row of prefCatRes.rows) {
      if (!prefixToCatId.has(row.pref)) {
        prefixToCatId.set(row.pref, row.categoria_id);
      }
    }

    const catsRes = await client.query('SELECT id, nombre FROM categorias');
    const catNameToId = new Map();
    for (const c of catsRes.rows) {
      catNameToId.set(c.nombre.toUpperCase().trim(), c.id);
    }

    // Marcas existentes
    const marcasRes = await client.query('SELECT id, nombre FROM marcas');
    const marcaMap = new Map();
    for (const m of marcasRes.rows) {
      marcaMap.set(m.nombre.toUpperCase().trim(), m.id);
    }

    // Tarifas de referencia (hola.xlsx + hermanos con precio > 0 en BD)
    const refPricesByCode = loadReferencePrices(PRICE_LIST_PATH);
    const pricedSiblingsRes = await client.query(
      `SELECT categoria_id, descripcion, modelo, precio_renta_dia
       FROM equipos
       WHERE empresa_id = $1 AND precio_renta_dia > 0`,
      [TARGET_EMPRESA_ID],
    );
    const siblingByCatDesc = new Map();
    const siblingByCatModel = new Map();
    for (const s of pricedSiblingsRes.rows) {
      const nDesc = normalizeDescForPricing(s.descripcion || s.modelo);
      if (nDesc) siblingByCatDesc.set(`${s.categoria_id}::${nDesc}`, Number(s.precio_renta_dia));
      const nMod = normalizeDescForPricing(s.modelo);
      if (nMod && nMod.length >= 4 && !['S/M', 'N/D', 'STANDAR', 'NUEVO'].includes(nMod)) {
        siblingByCatModel.set(`${s.categoria_id}::${nMod}`, Number(s.precio_renta_dia));
      }
    }

    await client.query('BEGIN');

    // Garantizar categorías para todos los prefijos 01..08
    for (const [pref, catName] of Object.entries(CATEGORIA_PREFIX_MAP)) {
      if (!prefixToCatId.has(pref)) {
        let catId = catNameToId.get(catName.toUpperCase());
        if (!catId) {
          catId = crypto.randomUUID();
          await client.query(
            'INSERT INTO categorias (id, nombre, descripcion, is_linea_amarilla) VALUES ($1, $2, $3, $4)',
            [catId, catName, `Categoría prefijo ${pref}`, pref === '08'],
          );
          catNameToId.set(catName.toUpperCase(), catId);
        }
        prefixToCatId.set(pref, catId);
      }
    }

    async function ensureMarcaId(brandName) {
      const key = (brandName || 'N/D').toUpperCase().trim();
      if (marcaMap.has(key)) return marcaMap.get(key);
      const id = crypto.randomUUID();
      await client.query('INSERT INTO marcas (id, nombre) VALUES ($1, $2)', [
        id,
        brandName || 'N/D',
      ]);
      marcaMap.set(key, id);
      return id;
    }

    let createdCount = 0;
    let updatedCount = 0;
    let qtyChangedCount = 0;
    let unchangedCount = 0;

    for (const r of records) {
      const prefix = r.codigo.split('-')[0];
      const categoriaId =
        prefixToCatId.get(prefix) ||
        catNameToId.get('MAQUINARIA PESADA') ||
        Array.from(prefixToCatId.values())[0];
      const marcaId = await ensureMarcaId(r.marca);
      const numeroSerie = r.serie ? r.serie : null;
      const isLineaAmarilla = prefix === '08';

      const existingRes = await client.query(
        `SELECT id, descripcion, modelo, numero_serie, marca_id, cantidad_total,
                cantidad_disponible, tipo_control, estado
         FROM equipos
         WHERE empresa_id = $1 AND codigo = $2
         ORDER BY created_at ASC
         LIMIT 1`,
        [TARGET_EMPRESA_ID, r.codigo],
      );

      if (existingRes.rows.length > 0) {
        const eq = existingRes.rows[0];
        const oldTotal = Number(eq.cantidad_total ?? 0);
        const oldDisp = Number(eq.cantidad_disponible ?? 0);
        const rentedUnits = Math.max(0, oldTotal - oldDisp);
        const newTotal = r.cantidad;
        const newDisp = Math.max(0, newTotal - rentedUnits);
        const newTipoControl =
          newTotal > 1
            ? 'POR_CANTIDAD'
            : newTotal === 1 && (numeroSerie || eq.numero_serie)
              ? 'SERIALIZADO'
              : eq.tipo_control || 'POR_CANTIDAD';
        const newModelo = r.modelo || eq.modelo || 'S/M';
        const newSerie = numeroSerie !== null ? numeroSerie : eq.numero_serie;
        const newMarcaId = r.marca !== 'N/D' ? marcaId : eq.marca_id;

        const changed =
          oldTotal !== newTotal ||
          oldDisp !== newDisp ||
          (eq.descripcion || '').trim() !== r.descripcion ||
          (eq.modelo || '').trim() !== newModelo ||
          (eq.numero_serie || null) !== newSerie ||
          eq.marca_id !== newMarcaId ||
          eq.tipo_control !== newTipoControl;

        if (changed) {
          if (oldTotal !== newTotal) qtyChangedCount++;
          await client.query(
            `UPDATE equipos
             SET descripcion = $1,
                 modelo = $2,
                 numero_serie = $3,
                 marca_id = $4,
                 cantidad_total = $5,
                 cantidad_disponible = $6,
                 tipo_control = $7,
                 updated_at = NOW()
             WHERE id = $8`,
            [
              r.descripcion,
              newModelo,
              newSerie,
              newMarcaId,
              newTotal,
              newDisp,
              newTipoControl,
              eq.id,
            ],
          );
          updatedCount++;
        } else {
          unchangedCount++;
        }
      } else {
        const tipoControl =
          r.cantidad > 1 || !numeroSerie ? 'POR_CANTIDAD' : 'SERIALIZADO';
        const modalidadRenta = isLineaAmarilla ? 'SOLO_HORA' : 'SOLO_DIA';
        const nDesc = normalizeDescForPricing(r.descripcion || r.modelo);
        const nMod = normalizeDescForPricing(r.modelo);
        const inheritedDia =
          refPricesByCode.get(r.codigo) ||
          siblingByCatDesc.get(`${categoriaId}::${nDesc}`) ||
          siblingByCatModel.get(`${categoriaId}::${nMod}`) ||
          0;
        const rates = buildTieredRates(inheritedDia);

        await client.query(
          `INSERT INTO equipos (
             id, empresa_id, sucursal_id, categoria_id, marca_id,
             codigo, modelo, numero_serie, descripcion,
             precio_renta_dia, precio_dia_b, precio_dia_c,
             precio_renta_hora, precio_hora_b, precio_hora_c,
             modalidad_renta,
             tipo_control, estado, cantidad_total, cantidad_disponible,
             horometro, horometro_ultimo_servicio, intervalo_servicio_horas,
             origen_equipo, disponible_para_renta,
             created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5,
             $6, $7, $8, $9,
             $10, $11, $12,
             $13, $14, $15,
             $16,
             $17, 'DISPONIBLE', $18, $18,
             0.0, 0.0, 250.0,
             'PROPIO', true,
             NOW(), NOW()
           )`,
          [
            crypto.randomUUID(),
            TARGET_EMPRESA_ID,
            targetSucursalId,
            categoriaId,
            marcaId,
            r.codigo,
            r.modelo || 'S/M',
            numeroSerie,
            r.descripcion,
            rates.diaA,
            rates.diaB,
            rates.diaC,
            rates.horaA,
            rates.horaB,
            rates.horaC,
            modalidadRenta,
            tipoControl,
            r.cantidad,
          ],
        );
        createdCount++;
      }
    }

    await client.query('COMMIT');

    // Verificación round-trip
    const verifyRes = await client.query(
      `SELECT codigo, cantidad_total, cantidad_disponible
       FROM equipos
       WHERE empresa_id = $1 AND codigo = ANY($2::text[])`,
      [TARGET_EMPRESA_ID, records.map((r) => r.codigo)],
    );
    const verifyMap = new Map(verifyRes.rows.map((row) => [row.codigo, row]));
    let mismatches = 0;
    for (const r of records) {
      const row = verifyMap.get(r.codigo);
      if (!row || Number(row.cantidad_total) !== r.cantidad) {
        mismatches++;
        console.error(`❌ Discrepancia round-trip en ${r.codigo}`);
      }
    }
    if (mismatches > 0) {
      throw new Error(`Round-trip falló con ${mismatches} discrepancias.`);
    }

    const totalsRes = await client.query(
      `SELECT count(*)::int as total_registros,
              coalesce(sum(cantidad_total), 0)::int as total_unidades,
              coalesce(sum(cantidad_disponible), 0)::int as total_disponibles
       FROM equipos
       WHERE empresa_id = $1`,
      [TARGET_EMPRESA_ID],
    );

    console.log('\n✅ IMPORTACIÓN NOVIEMBRE 2026 COMPLETADA Y VERIFICADA (ROUND-TRIP 100%)');
    console.log(`  • Equipos nuevos creados: ${createdCount}`);
    console.log(`  • Equipos existentes actualizados: ${updatedCount} (${qtyChangedCount} con cambio de existencias)`);
    console.log(`  • Equipos sin cambios: ${unchangedCount}`);
    console.log(`  • Total códigos Nov 2026 verificados: ${verifyMap.size} / ${records.length}`);
    console.log('  • Totales actuales en empresa activa:', totalsRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('❌ Error en importación Noviembre 2026:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
