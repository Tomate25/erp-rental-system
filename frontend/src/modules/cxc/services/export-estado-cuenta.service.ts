import ExcelJS from 'exceljs';
import type {
  AntiguedadResponse,
  ClienteCarteraGroup,
  DocumentoCarteraItem,
  EstadoCuentaResponse,
  MonedaTipo,
  TodosEstadosCuentaResponse,
} from '../types/cxc.types';

const BANNER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1D2B4E' },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1D2B4E' },
};

const TOTALS_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFEF0C7' },
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};

const BORDER_THIN: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

function currencyFmt(moneda: MonedaTipo): string {
  return moneda === 'USD' ? '"$"#,##0.00' : '"C$"#,##0.00';
}

function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned =
    raw
      .replace(/[\\/*?:[\]]/g, '')
      .trim()
      .slice(0, 31) || 'Cliente';
  let candidate = cleaned;
  let idx = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` ${idx}`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    idx += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function sanitizeFilename(raw: string): string {
  return (
    raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'estado_cuenta'
  );
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatDateEs(val?: string | Date | null): string {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('es-NI');
}

function formatMoneyText(val: number, moneda: MonedaTipo): string {
  const symbol = moneda === 'USD' ? '$' : 'C$';
  return `${symbol} ${(Number(val) || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeHtml(val?: string | null): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function populateClientStatementSheet(
  ws: ExcelJS.Worksheet,
  estado: EstadoCuentaResponse,
) {
  const moneda = estado.resumen.monedaVisualizacion || 'NIO';
  const numFmt = currencyFmt(moneda);

  ws.mergeCells('A1:G1');
  ws.getCell('A1').value = `${estado.empresa.nombre || 'BM Construcciones'} — ESTADO DE CUENTA OFICIAL`;
  ws.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  ws.getCell('A1').fill = BANNER_FILL;
  ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:G2');
  ws.getCell('A2').value = `Cliente: ${estado.cliente.nombre}  |  RUC/Cédula: ${estado.cliente.rfc}  |  Moneda: ${moneda} (TC BCN: ${estado.resumen.tipoCambioBcn})`;
  ws.getCell('A2').font = { bold: true, size: 10, color: { argb: 'FF1E293B' } };
  ws.getRow(2).height = 20;

  ws.getRow(4).values = [
    'Total Cargos',
    estado.resumen.totalCargos,
    'Total Abonos',
    estado.resumen.totalAbonos,
    'Saldo Actual',
    estado.resumen.saldoActualVisualizado,
    '',
  ];
  ws.getRow(4).font = { bold: true, size: 10 };
  ws.getCell('B4').numFmt = numFmt;
  ws.getCell('D4').numFmt = numFmt;
  ws.getCell('F4').numFmt = numFmt;
  ws.getCell('F4').fill = TOTALS_FILL;

  const headerRowIdx = 6;
  const headerRow = ws.getRow(headerRowIdx);
  headerRow.values = [
    'Fecha',
    'Tipo',
    'No. Documento',
    'Concepto / Detalle',
    `Cargo (${moneda})`,
    `Abono (${moneda})`,
    `Saldo Acumulado (${moneda})`,
  ];
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  if (estado.movimientos.length === 0) {
    ws.mergeCells(`A${headerRowIdx + 1}:G${headerRowIdx + 1}`);
    ws.getCell(`A${headerRowIdx + 1}`).value =
      'Sin movimientos registrados en el periodo seleccionado.';
    ws.getCell(`A${headerRowIdx + 1}`).font = { italic: true, color: { argb: 'FF64748B' } };
    ws.getCell(`A${headerRowIdx + 1}`).alignment = { horizontal: 'center' };
  } else {
    estado.movimientos.forEach((m, idx) => {
      const r = ws.getRow(headerRowIdx + 1 + idx);
      r.values = [
        formatDateEs(m.fecha),
        m.tipoMovimiento,
        m.numeroDocumento,
        m.concepto,
        Number(m.cargo || 0),
        Number(m.abono || 0),
        Number(m.saldoAcumulado || 0),
      ];
      r.eachCell((cell, colNumber) => {
        cell.border = BORDER_THIN;
        if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
        if (colNumber >= 5) {
          cell.numFmt = numFmt;
          cell.alignment = { horizontal: 'right' };
        }
      });
    });

    const totalsRowIdx = headerRowIdx + 1 + estado.movimientos.length;
    const totalsRow = ws.getRow(totalsRowIdx);
    totalsRow.values = [
      '',
      '',
      '',
      'TOTALES',
      estado.resumen.totalCargos,
      estado.resumen.totalAbonos,
      estado.resumen.saldoActualVisualizado,
    ];
    totalsRow.font = { bold: true, size: 10 };
    totalsRow.eachCell((cell, colNumber) => {
      cell.fill = TOTALS_FILL;
      cell.border = BORDER_THIN;
      if (colNumber >= 5) {
        cell.numFmt = numFmt;
        cell.alignment = { horizontal: 'right' };
      }
    });

    ws.autoFilter = {
      from: { row: headerRowIdx, column: 1 },
      to: { row: totalsRowIdx - 1, column: 7 },
    };
  }

  ws.views = [{ state: 'frozen', ySplit: headerRowIdx }];

  ws.columns = [
    { width: 14 },
    { width: 16 },
    { width: 22 },
    { width: 44 },
    { width: 18 },
    { width: 18 },
    { width: 20 },
  ];
}

export async function exportEstadoCuentaExcel(
  estado: EstadoCuentaResponse,
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BM Construcciones ERP';
  wb.created = new Date();

  const used = new Set<string>();
  const ws = wb.addWorksheet(sanitizeSheetName(estado.cliente.nombre, used));
  populateClientStatementSheet(ws, estado);

  const buffer = await wb.xlsx.writeBuffer();
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `Estado_Cuenta_${sanitizeFilename(estado.cliente.nombre)}_${estado.resumen.monedaVisualizacion}_${dateTag}.xlsx`;
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName,
  );
  return fileName;
}

export async function buildTodosEstadosCuentaWorkbook(
  payload: TodosEstadosCuentaResponse,
): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BM Construcciones ERP';
  wb.created = new Date();

  const moneda = payload.monedaVisualizacion || 'NIO';
  const numFmt = currencyFmt(moneda);
  const usedNames = new Set<string>();

  // HOJA 1: Resumen Consolidado de Todos los Estados de Cuenta
  const wsResumen = wb.addWorksheet(sanitizeSheetName('Resumen Estados Cuenta', usedNames));
  wsResumen.mergeCells('A1:H1');
  wsResumen.getCell('A1').value = `${payload.empresa.nombre || 'BM Construcciones'} — CONSOLIDADO GENERAL DE ESTADOS DE CUENTA (${moneda})`;
  wsResumen.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  wsResumen.getCell('A1').fill = BANNER_FILL;
  wsResumen.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsResumen.getRow(1).height = 28;

  wsResumen.mergeCells('A2:H2');
  const rango =
    payload.fechaDesde || payload.fechaHasta
      ? `Período: ${payload.fechaDesde || 'Inicio'} a ${payload.fechaHasta || 'Hoy'}`
      : 'Período: Histórico Completo';
  wsResumen.getCell('A2').value = `${rango}  |  Clientes incluidos: ${payload.resumenGlobal.totalClientes}  |  Con movimientos: ${payload.resumenGlobal.clientesConMovimientos}  |  TC BCN: ${payload.tipoCambioBcn}`;
  wsResumen.getCell('A2').font = { bold: true, size: 10, color: { argb: 'FF334155' } };

  const headerRowIdx = 4;
  const headerRow = wsResumen.getRow(headerRowIdx);
  headerRow.values = [
    'Cliente',
    'RUC / Cédula',
    'Teléfono',
    'Correo',
    'Movimientos',
    `Total Cargos (${moneda})`,
    `Total Abonos (${moneda})`,
    `Saldo Actual (${moneda})`,
  ];
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  payload.estadosCuenta.forEach((ec, idx) => {
    const r = wsResumen.getRow(headerRowIdx + 1 + idx);
    r.values = [
      ec.cliente.nombre,
      ec.cliente.rfc,
      ec.cliente.telefono || '',
      ec.cliente.email || '',
      ec.movimientos.length,
      Number(ec.resumen.totalCargos || 0),
      Number(ec.resumen.totalAbonos || 0),
      Number(ec.resumen.saldoActualVisualizado || 0),
    ];
    r.eachCell((cell, colNum) => {
      cell.border = BORDER_THIN;
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
      if (colNum === 5) cell.alignment = { horizontal: 'center' };
      if (colNum >= 6) {
        cell.numFmt = numFmt;
        cell.alignment = { horizontal: 'right' };
      }
    });
  });

  const totRowIdx = headerRowIdx + 1 + payload.estadosCuenta.length;
  const totRow = wsResumen.getRow(totRowIdx);
  totRow.values = [
    'TOTAL CONSOLIDADO',
    '',
    '',
    '',
    payload.estadosCuenta.reduce((s, e) => s + e.movimientos.length, 0),
    payload.resumenGlobal.totalCargos,
    payload.resumenGlobal.totalAbonos,
    payload.resumenGlobal.saldoTotal,
  ];
  totRow.font = { bold: true, size: 10 };
  totRow.eachCell((cell, colNum) => {
    cell.fill = TOTALS_FILL;
    cell.border = BORDER_THIN;
    if (colNum >= 6) {
      cell.numFmt = numFmt;
      cell.alignment = { horizontal: 'right' };
    }
  });

  if (payload.estadosCuenta.length > 0) {
    wsResumen.autoFilter = {
      from: { row: headerRowIdx, column: 1 },
      to: { row: totRowIdx - 1, column: 8 },
    };
  }
  wsResumen.columns = [
    { width: 34 },
    { width: 18 },
    { width: 16 },
    { width: 26 },
    { width: 14 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];

  // HOJA 2: Detalle Consolidado de Movimientos de Todos los Clientes
  const wsDetalle = wb.addWorksheet(sanitizeSheetName('Detalle Movimientos', usedNames));
  wsDetalle.mergeCells('A1:I1');
  wsDetalle.getCell('A1').value = `${payload.empresa.nombre || 'BM Construcciones'} — DETALLE CRONOLÓGICO DE TODOS LOS ESTADOS DE CUENTA (${moneda})`;
  wsDetalle.getCell('A1').font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  wsDetalle.getCell('A1').fill = BANNER_FILL;
  wsDetalle.getRow(1).height = 26;

  const detHeaderIdx = 3;
  const detHeader = wsDetalle.getRow(detHeaderIdx);
  detHeader.values = [
    'Cliente',
    'RUC / Cédula',
    'Fecha',
    'Tipo',
    'No. Documento',
    'Concepto',
    `Cargo (${moneda})`,
    `Abono (${moneda})`,
    `Saldo Acumulado (${moneda})`,
  ];
  detHeader.height = 22;
  detHeader.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  let detRowNum = detHeaderIdx + 1;
  payload.estadosCuenta.forEach((ec) => {
    ec.movimientos.forEach((m) => {
      const r = wsDetalle.getRow(detRowNum);
      r.values = [
        ec.cliente.nombre,
        ec.cliente.rfc,
        formatDateEs(m.fecha),
        m.tipoMovimiento,
        m.numeroDocumento,
        m.concepto,
        Number(m.cargo || 0),
        Number(m.abono || 0),
        Number(m.saldoAcumulado || 0),
      ];
      r.eachCell((cell, colNum) => {
        cell.border = BORDER_THIN;
        if ((detRowNum - detHeaderIdx) % 2 === 0) cell.fill = ZEBRA_FILL;
        if (colNum >= 7) {
          cell.numFmt = numFmt;
          cell.alignment = { horizontal: 'right' };
        }
      });
      detRowNum += 1;
    });
  });

  if (detRowNum > detHeaderIdx + 1) {
    wsDetalle.autoFilter = {
      from: { row: detHeaderIdx, column: 1 },
      to: { row: detRowNum - 1, column: 9 },
    };
  }
  wsDetalle.columns = [
    { width: 30 },
    { width: 16 },
    { width: 13 },
    { width: 15 },
    { width: 20 },
    { width: 40 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];

  // HOJAS INDIVIDUALES: hasta 40 clientes con movimientos para envío directo
  const clientesConMov = payload.estadosCuenta
    .filter((ec) => ec.movimientos.length > 0)
    .slice(0, 40);
  for (const ec of clientesConMov) {
    const wsCli = wb.addWorksheet(sanitizeSheetName(ec.cliente.nombre, usedNames));
    populateClientStatementSheet(wsCli, ec);
  }

  return wb;
}

export async function exportTodosEstadosCuentaExcel(
  payload: TodosEstadosCuentaResponse,
): Promise<string> {
  const wb = await buildTodosEstadosCuentaWorkbook(payload);
  const buffer = await wb.xlsx.writeBuffer();
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `Todos_Estados_de_Cuenta_${payload.monedaVisualizacion}_${dateTag}.xlsx`;
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName,
  );
  return fileName;
}

function renderClientStatementHtmlSection(ec: EstadoCuentaResponse): string {
  const moneda = ec.resumen.monedaVisualizacion || 'NIO';
  const rowsHtml =
    ec.movimientos.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:16px;">Sin movimientos registrados en el período.</td></tr>`
      : ec.movimientos
          .map(
            (m) => `
          <tr>
            <td>${escapeHtml(formatDateEs(m.fecha))}</td>
            <td><strong>${escapeHtml(m.tipoMovimiento)}</strong></td>
            <td style="font-family:monospace;">${escapeHtml(m.numeroDocumento)}</td>
            <td>${escapeHtml(m.concepto)}</td>
            <td style="text-align:right;font-family:monospace;">${m.cargo > 0 ? formatMoneyText(m.cargo, moneda) : '—'}</td>
            <td style="text-align:right;font-family:monospace;color:#047857;">${m.abono > 0 ? formatMoneyText(m.abono, moneda) : '—'}</td>
            <td style="text-align:right;font-family:monospace;font-weight:700;">${formatMoneyText(m.saldoAcumulado, moneda)}</td>
          </tr>`,
          )
          .join('');

  return `
    <section class="statement-page">
      <div class="header">
        <div>
          <div class="company">${escapeHtml(ec.empresa.nombre || 'BM Construcciones')}</div>
          <div class="subtitle">ESTADO DE CUENTA OFICIAL DE CLIENTE · Moneda: ${moneda} (TC BCN: ${ec.resumen.tipoCambioBcn})</div>
        </div>
        <div class="date">Generado: ${new Date().toLocaleDateString('es-NI')}</div>
      </div>

      <div class="client-card">
        <div>
          <div class="client-name">${escapeHtml(ec.cliente.nombre)}</div>
          <div class="client-meta">RUC / Cédula: <strong>${escapeHtml(ec.cliente.rfc)}</strong>${ec.cliente.direccion ? ` · ${escapeHtml(ec.cliente.direccion)}` : ''}${ec.cliente.telefono ? ` · Tel: ${escapeHtml(ec.cliente.telefono)}` : ''}</div>
        </div>
        <div class="kpis">
          <div class="kpi"><span>Total Cargos</span><strong>${formatMoneyText(ec.resumen.totalCargos, moneda)}</strong></div>
          <div class="kpi green"><span>Total Abonos</span><strong>${formatMoneyText(ec.resumen.totalAbonos, moneda)}</strong></div>
          <div class="kpi blue"><span>Saldo Actual</span><strong>${formatMoneyText(ec.resumen.saldoActualVisualizado, moneda)}</strong></div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Tipo</th>
            <th>No. Documento</th>
            <th>Concepto / Detalle</th>
            <th style="text-align:right;">Cargo</th>
            <th style="text-align:right;">Abono</th>
            <th style="text-align:right;">Saldo Acumulado</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </section>
  `;
}

function openPrintDocument(title: string, bodyHtml: string): void {
  const win = window.open('', '_blank', 'width=1024,height=768');
  if (!win) {
    window.print();
    return;
  }
  win.document.write(`<!doctype html>
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(title)}</title>
      <style>
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 20px; font-size: 11px; }
        .statement-page { page-break-after: always; margin-bottom: 24px; }
        .statement-page:last-child { page-break-after: auto; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
        .company { font-size: 16px; font-weight: 900; }
        .subtitle { font-size: 11px; color: #475569; margin-top: 2px; }
        .date { font-size: 10px; color: #475569; }
        .client-card { display: flex; justify-content: space-between; align-items: center; gap: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; }
        .client-name { font-size: 13px; font-weight: 800; }
        .client-meta { font-size: 10px; color: #475569; margin-top: 2px; }
        .kpis { display: flex; gap: 8px; }
        .kpi { background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; text-align: right; min-width: 95px; }
        .kpi span { display: block; font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
        .kpi strong { font-size: 12px; font-family: monospace; }
        .kpi.green { background: #ecfdf5; border-color: #a7f3d0; color: #047857; }
        .kpi.blue { background: #eff6ff; border-color: #bfdbfe; color: #1d4ed8; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        th { background: #1e293b; color: #fff; text-align: left; padding: 6px 8px; font-size: 10px; text-transform: uppercase; }
        td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; }
        tr:nth-child(even) td { background: #f8fafc; }
        @media print { body { margin: 8mm; } }
      </style>
    </head>
    <body>${bodyHtml}</body>
  </html>`);
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    win.print();
  }, 300);
}

export function printEstadoCuentaPdf(estado: EstadoCuentaResponse): void {
  openPrintDocument(
    `Estado de Cuenta - ${estado.cliente.nombre}`,
    renderClientStatementHtmlSection(estado),
  );
}

export function printTodosEstadosCuentaPdf(
  payload: TodosEstadosCuentaResponse,
): void {
  const sections = payload.estadosCuenta
    .map((ec) => renderClientStatementHtmlSection(ec))
    .join('\n');
  openPrintDocument(
    `Todos los Estados de Cuenta (${payload.monedaVisualizacion})`,
    sections || '<p>No se encontraron estados de cuenta para los filtros seleccionados.</p>',
  );
}

export async function exportAccountingEstadosFinancierosExcel(data: {
  cxcData?: any;
  cxpData?: any;
  plData?: any;
  balanceData?: any;
}): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BM Construcciones ERP';
  wb.created = new Date();
  const numFmt = '"C$"#,##0.00';

  // 1. CxC Clientes
  const wsCxc = wb.addWorksheet('CxC Clientes');
  wsCxc.mergeCells('A1:G1');
  wsCxc.getCell('A1').value = 'BM CONSTRUCCIONES — ESTADO DE CUENTAS POR COBRAR (CxC)';
  wsCxc.getCell('A1').font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  wsCxc.getCell('A1').fill = BANNER_FILL;
  wsCxc.getRow(1).height = 26;

  wsCxc.getRow(3).values = [
    'Cliente',
    'RUC / Cédula',
    'Folio',
    'Fecha Emisión',
    'Total Factura',
    'Monto Cobrado',
    'Saldo Pendiente',
  ];
  wsCxc.getRow(3).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = BORDER_THIN;
  });
  let rIdx = 4;
  for (const cl of data.cxcData?.clientes || []) {
    for (const f of cl.facturas || []) {
      const r = wsCxc.getRow(rIdx++);
      r.values = [
        cl.clienteNombre,
        cl.clienteRuc || '',
        f.folio,
        formatDateEs(f.fechaEmision),
        Number(f.total || 0),
        Number(f.montoPagado || 0),
        Number(f.saldoPendiente || 0),
      ];
      r.eachCell((cell, col) => {
        cell.border = BORDER_THIN;
        if (col >= 5) cell.numFmt = numFmt;
      });
    }
  }
  wsCxc.columns = [
    { width: 30 },
    { width: 18 },
    { width: 20 },
    { width: 15 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
  ];

  // 2. Estado de Resultados (P&L)
  const wsPl = wb.addWorksheet('Estado de Resultados');
  wsPl.mergeCells('A1:B1');
  wsPl.getCell('A1').value = 'BM CONSTRUCCIONES — ESTADO DE RESULTADOS (P&L)';
  wsPl.getCell('A1').font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  wsPl.getCell('A1').fill = BANNER_FILL;
  wsPl.getRow(1).height = 26;

  const plRows: Array<[string, number]> = [
    ['(+) Ingresos Operativos Brutos', Number(data.plData?.ingresos?.totalIngresosBrutos || 0)],
    ['  • Facturación por Alquiler', Number(data.plData?.ingresos?.facturacionAlquiler || 0)],
    ['  • Cargos por Daño y Taller', Number(data.plData?.ingresos?.cargosPorDanio || 0)],
    ['(-) Mantenimiento y Repuestos', Number(data.plData?.costosOperativos?.mantenimientoYRepuestos || 0)],
    ['(-) Subarrendamiento de Maquinaria', Number(data.plData?.costosOperativos?.subarriendoMaquinaria || 0)],
    ['(=) UTILIDAD BRUTA', Number(data.plData?.indicadoresFinancieros?.utilidadBruta || 0)],
    ['(-) Gastos Administrativos y Nómina', Number(data.plData?.costosOperativos?.gastosAdministrativos || 0)],
    ['(=) UTILIDAD NETA DEL EJERCICIO', Number(data.plData?.indicadoresFinancieros?.utilidadNeta || 0)],
  ];
  plRows.forEach(([label, val], i) => {
    const r = wsPl.getRow(3 + i);
    r.values = [label, val];
    r.getCell(1).border = BORDER_THIN;
    r.getCell(2).border = BORDER_THIN;
    r.getCell(2).numFmt = numFmt;
    if (label.startsWith('(=)')) {
      r.font = { bold: true };
      r.getCell(1).fill = TOTALS_FILL;
      r.getCell(2).fill = TOTALS_FILL;
    }
  });
  wsPl.columns = [{ width: 42 }, { width: 20 }];

  // 3. Balance General
  const wsBal = wb.addWorksheet('Balance General');
  wsBal.mergeCells('A1:B1');
  wsBal.getCell('A1').value = 'BM CONSTRUCCIONES — BALANCE GENERAL';
  wsBal.getCell('A1').font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  wsBal.getCell('A1').fill = BANNER_FILL;
  wsBal.getRow(1).height = 26;

  const balRows: Array<[string, number]> = [
    ['Efectivo y Bancos', Number(data.balanceData?.activos?.corrientes?.efectivoYBancos || 0)],
    ['Cuentas por Cobrar', Number(data.balanceData?.activos?.corrientes?.cuentasPorCobrar || 0)],
    ['Total Activo Corriente', Number(data.balanceData?.activos?.corrientes?.totalActivoCorriente || 0)],
    ['Flota Maquinaria y Equipos', Number(data.balanceData?.activos?.noCorrientes?.flotaMaquinariaYEquipos || 0)],
    ['TOTAL ACTIVOS', Number(data.balanceData?.activos?.totalActivos || 0)],
    ['Cuentas por Pagar', Number(data.balanceData?.pasivos?.corrientes?.cuentasPorPagar || 0)],
    ['TOTAL PASIVOS', Number(data.balanceData?.pasivos?.corrientes?.totalPasivos || 0)],
    ['TOTAL PATRIMONIO', Number(data.balanceData?.patrimonio?.totalPatrimonio || 0)],
  ];
  balRows.forEach(([label, val], i) => {
    const r = wsBal.getRow(3 + i);
    r.values = [label, val];
    r.getCell(1).border = BORDER_THIN;
    r.getCell(2).border = BORDER_THIN;
    r.getCell(2).numFmt = numFmt;
    if (label.startsWith('TOTAL')) {
      r.font = { bold: true };
      r.getCell(1).fill = TOTALS_FILL;
      r.getCell(2).fill = TOTALS_FILL;
    }
  });
  wsBal.columns = [{ width: 38 }, { width: 20 }];

  const buffer = await wb.xlsx.writeBuffer();
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `Estados_Cuenta_y_Financieros_BM_${dateTag}.xlsx`;
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName,
  );
  return fileName;
}


export async function buildAntiguedadCarteraWorkbook(params: {
  data: AntiguedadResponse;
  clientes: ClienteCarteraGroup[];
  documentos: DocumentoCarteraItem[];
  moneda: MonedaTipo;
}): Promise<ExcelJS.Workbook> {
  const { data, clientes, documentos, moneda } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BM Construcciones ERP';
  wb.created = new Date();

  const numFmt = currencyFmt(moneda);
  const tramos = data.tramosDefinidos || [];
  const fechaCorte = data.parametrosActivos?.fechaCorte || new Date().toISOString().slice(0, 10);
  const tasaBcn = data.parametrosActivos?.tipoCambioBcn || 36.6243;

  // =========================================================================
  // HOJA 1: Cartera por Cliente (con tramos, filtros y totales)
  // =========================================================================
  const wsClientes = wb.addWorksheet('Cartera por Cliente');
  const totalColsClientes = 5 + tramos.length + 2;
  const lastColClientes = wsClientes.getColumn(totalColsClientes).letter;

  wsClientes.mergeCells(`A1:${lastColClientes}1`);
  wsClientes.getCell('A1').value = `BM CONSTRUCCIONES — ANTIGÜEDAD DE CARTERA POR CLIENTE (${moneda})`;
  wsClientes.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  wsClientes.getCell('A1').fill = BANNER_FILL;
  wsClientes.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsClientes.getRow(1).height = 28;

  wsClientes.mergeCells(`A2:${lastColClientes}2`);
  wsClientes.getCell('A2').value = `Fecha corte: ${fechaCorte}  |  Criterio: ${data.parametrosActivos?.criterioFecha || 'VENCIMIENTO'}  |  TC BCN: ${tasaBcn}  |  Clientes: ${clientes.length}  |  Documentos: ${documentos.length}`;
  wsClientes.getCell('A2').font = { bold: true, size: 10, color: { argb: 'FF1D2B4E' } };
  wsClientes.getRow(2).height = 20;

  const headerCliRowIdx = 4;
  const headerCli = wsClientes.getRow(headerCliRowIdx);
  headerCli.values = [
    'Cliente',
    'RUC / Cédula',
    'Tipo Cliente',
    'Vendedor',
    'Docs',
    ...tramos.map((t) => `${t.nombre} (${moneda})`),
    `Saldo Total (${moneda})`,
    '% Cartera',
  ];
  headerCli.height = 24;
  headerCli.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  const sumTramos: Record<string, number> = {};
  tramos.forEach((t) => (sumTramos[t.id] = 0));
  let granTotalClientes = 0;

  clientes.forEach((c, idx) => {
    const r = wsClientes.getRow(headerCliRowIdx + 1 + idx);
    const tramoValues = tramos.map((t) => {
      const val = Number(c.tramos?.[t.id] || 0);
      sumTramos[t.id] += val;
      return val;
    });
    const saldoCli = Number(c.saldoTotalVisualizado || 0);
    granTotalClientes += saldoCli;

    r.values = [
      c.clienteNombre,
      c.clienteRuc || 'Sin RUC',
      c.tipoCliente || 'General',
      c.vendedorNombre || 'Sin asignar',
      c.totalDocumentos,
      ...tramoValues,
      saldoCli,
      Number(c.porcentajeTotal || 0) / 100,
    ];
    r.eachCell((cell, colNum) => {
      cell.border = BORDER_THIN;
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
      if (colNum === 5) cell.alignment = { horizontal: 'center' };
      if (colNum >= 6 && colNum <= 6 + tramos.length) {
        cell.numFmt = numFmt;
        cell.alignment = { horizontal: 'right' };
      }
      if (colNum === totalColsClientes) {
        cell.numFmt = '0.00%';
        cell.alignment = { horizontal: 'right' };
      }
    });
  });

  const totCliRowIdx = headerCliRowIdx + 1 + clientes.length;
  const totCliRow = wsClientes.getRow(totCliRowIdx);
  totCliRow.values = [
    'TOTAL CARTERA',
    '',
    '',
    '',
    clientes.reduce((s, c) => s + Number(c.totalDocumentos || 0), 0),
    ...tramos.map((t) => Math.round((sumTramos[t.id] || 0) * 100) / 100),
    Math.round(granTotalClientes * 100) / 100,
    clientes.length > 0 ? 1 : 0,
  ];
  totCliRow.font = { bold: true, size: 10, color: { argb: 'FF1D2B4E' } };
  totCliRow.eachCell((cell, colNum) => {
    cell.fill = TOTALS_FILL;
    cell.border = BORDER_THIN;
    if (colNum === 5) cell.alignment = { horizontal: 'center' };
    if (colNum >= 6 && colNum <= 6 + tramos.length) {
      cell.numFmt = numFmt;
      cell.alignment = { horizontal: 'right' };
    }
    if (colNum === totalColsClientes) {
      cell.numFmt = '0.00%';
      cell.alignment = { horizontal: 'right' };
    }
  });

  if (clientes.length > 0) {
    wsClientes.autoFilter = {
      from: { row: headerCliRowIdx, column: 1 },
      to: { row: totCliRowIdx - 1, column: totalColsClientes },
    };
  }
  wsClientes.views = [{ state: 'frozen', ySplit: headerCliRowIdx }];
  wsClientes.columns = [
    { width: 34 },
    { width: 18 },
    { width: 16 },
    { width: 22 },
    { width: 9 },
    ...tramos.map(() => ({ width: 17 })),
    { width: 20 },
    { width: 12 },
  ];

  // =========================================================================
  // HOJA 2: Detalle de Documentos (Facturas, ND y Cuotas de Arreglo)
  // =========================================================================
  const wsDocs = wb.addWorksheet('Detalle Documentos');
  wsDocs.mergeCells('A1:K1');
  wsDocs.getCell('A1').value = `BM CONSTRUCCIONES — DETALLE DE DOCUMENTOS EN CARTERA (${moneda})`;
  wsDocs.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  wsDocs.getCell('A1').fill = BANNER_FILL;
  wsDocs.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsDocs.getRow(1).height = 28;

  wsDocs.mergeCells('A2:K2');
  wsDocs.getCell('A2').value = `Fecha corte: ${fechaCorte}  |  Total documentos: ${documentos.length}  |  TC BCN: ${tasaBcn}`;
  wsDocs.getCell('A2').font = { bold: true, size: 10, color: { argb: 'FF1D2B4E' } };
  wsDocs.getRow(2).height = 20;

  const headerDocRowIdx = 4;
  const headerDoc = wsDocs.getRow(headerDocRowIdx);
  headerDoc.values = [
    'Folio',
    'Tipo Documento',
    'Cliente',
    'RUC / Cédula',
    'Sucursal',
    'Fecha Emisión',
    'Fecha Vence',
    'Días Mora',
    'Tramo',
    'Estado',
    `Saldo Pendiente (${moneda})`,
  ];
  headerDoc.height = 24;
  headerDoc.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  let totalDocsSaldo = 0;
  documentos.forEach((d, idx) => {
    const saldo = Number(d.saldoPendienteVisualizado || 0);
    totalDocsSaldo += saldo;
    const r = wsDocs.getRow(headerDocRowIdx + 1 + idx);
    r.values = [
      d.folio,
      d.tipoDocumento,
      d.clienteNombre,
      d.clienteRuc || 'Sin RUC',
      d.sucursalNombre || 'General',
      formatDateEs(d.fechaEmision),
      formatDateEs(d.fechaVence),
      Number(d.diasMora || 0),
      d.tramoNombre,
      d.estado,
      saldo,
    ];
    r.eachCell((cell, colNum) => {
      cell.border = BORDER_THIN;
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
      if (colNum === 6 || colNum === 7 || colNum === 8 || colNum === 10) {
        cell.alignment = { horizontal: 'center' };
      }
      if (colNum === 8 && Number(d.diasMora || 0) > 60) {
        cell.font = { bold: true, color: { argb: 'FFB91C1C' } };
      } else if (colNum === 8 && Number(d.diasMora || 0) > 0) {
        cell.font = { bold: true, color: { argb: 'FFB45309' } };
      }
      if (colNum === 11) {
        cell.numFmt = numFmt;
        cell.alignment = { horizontal: 'right' };
      }
    });
  });

  const totDocRowIdx = headerDocRowIdx + 1 + documentos.length;
  const totDocRow = wsDocs.getRow(totDocRowIdx);
  totDocRow.values = [
    'TOTAL DOCUMENTOS',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    documentos.length,
    Math.round(totalDocsSaldo * 100) / 100,
  ];
  totDocRow.font = { bold: true, size: 10, color: { argb: 'FF1D2B4E' } };
  totDocRow.eachCell((cell, colNum) => {
    cell.fill = TOTALS_FILL;
    cell.border = BORDER_THIN;
    if (colNum === 10) cell.alignment = { horizontal: 'center' };
    if (colNum === 11) {
      cell.numFmt = numFmt;
      cell.alignment = { horizontal: 'right' };
    }
  });

  if (documentos.length > 0) {
    wsDocs.autoFilter = {
      from: { row: headerDocRowIdx, column: 1 },
      to: { row: totDocRowIdx - 1, column: 11 },
    };
  }
  wsDocs.views = [{ state: 'frozen', ySplit: headerDocRowIdx }];
  wsDocs.columns = [
    { width: 22 },
    { width: 16 },
    { width: 32 },
    { width: 18 },
    { width: 18 },
    { width: 14 },
    { width: 14 },
    { width: 11 },
    { width: 16 },
    { width: 14 },
    { width: 20 },
  ];

  // =========================================================================
  // HOJA 3: Resumen por Tramo
  // =========================================================================
  const wsTramos = wb.addWorksheet('Resumen por Tramo');
  wsTramos.mergeCells('A1:E1');
  wsTramos.getCell('A1').value = `BM CONSTRUCCIONES — RESUMEN DE CARTERA POR TRAMO (${moneda})`;
  wsTramos.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  wsTramos.getCell('A1').fill = BANNER_FILL;
  wsTramos.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsTramos.getRow(1).height = 28;

  const hTramoRow = wsTramos.getRow(3);
  hTramoRow.values = [
    'Tramo de Antigüedad',
    'Documentos',
    `Monto (${moneda})`,
    'Monto (C$)',
    '% Participación',
  ];
  hTramoRow.height = 24;
  hTramoRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  (data.kpisPorTramo || []).forEach((k, idx) => {
    const r = wsTramos.getRow(4 + idx);
    r.values = [
      k.nombre,
      k.cantidadDocumentos,
      Number(k.montoVisualizado || 0),
      Number(k.montoCordobas || 0),
      Number(k.porcentaje || 0) / 100,
    ];
    r.eachCell((cell, colNum) => {
      cell.border = BORDER_THIN;
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
      if (colNum === 2) cell.alignment = { horizontal: 'center' };
      if (colNum === 3) {
        cell.numFmt = numFmt;
        cell.alignment = { horizontal: 'right' };
      }
      if (colNum === 4) {
        cell.numFmt = currencyFmt('NIO');
        cell.alignment = { horizontal: 'right' };
      }
      if (colNum === 5) {
        cell.numFmt = '0.00%';
        cell.alignment = { horizontal: 'right' };
      }
    });
  });

  const totTramoIdx = 4 + (data.kpisPorTramo || []).length;
  const totTramo = wsTramos.getRow(totTramoIdx);
  totTramo.values = [
    'TOTAL CARTERA',
    data.resumenGlobal?.totalDocumentos || 0,
    data.resumenGlobal?.totalCarteraVisualizada || 0,
    data.resumenGlobal?.totalCarteraCordobas || 0,
    1,
  ];
  totTramo.font = { bold: true, size: 10, color: { argb: 'FF1D2B4E' } };
  totTramo.eachCell((cell, colNum) => {
    cell.fill = TOTALS_FILL;
    cell.border = BORDER_THIN;
    if (colNum === 2) cell.alignment = { horizontal: 'center' };
    if (colNum === 3) {
      cell.numFmt = numFmt;
      cell.alignment = { horizontal: 'right' };
    }
    if (colNum === 4) {
      cell.numFmt = currencyFmt('NIO');
      cell.alignment = { horizontal: 'right' };
    }
    if (colNum === 5) {
      cell.numFmt = '0.00%';
      cell.alignment = { horizontal: 'right' };
    }
  });
  wsTramos.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: totTramoIdx - 1, column: 5 },
  };
  wsTramos.views = [{ state: 'frozen', ySplit: 3 }];
  wsTramos.columns = [
    { width: 28 },
    { width: 14 },
    { width: 20 },
    { width: 20 },
    { width: 16 },
  ];

  return wb;
}

export async function exportAntiguedadCarteraExcel(params: {
  data: AntiguedadResponse;
  clientes: ClienteCarteraGroup[];
  documentos: DocumentoCarteraItem[];
  moneda: MonedaTipo;
}): Promise<string> {
  const wb = await buildAntiguedadCarteraWorkbook(params);
  const buffer = await wb.xlsx.writeBuffer();
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `Antiguedad_Cartera_${params.moneda}_${dateTag}.xlsx`;
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName,
  );
  return fileName;
}
