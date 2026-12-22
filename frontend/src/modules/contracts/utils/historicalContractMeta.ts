export const HISTORICAL_CONTRACT_MARKER = '[HISTORIAL_EXCEL_2024]';

export interface HistoricalContractMeta {
  acta: string;
  tipo: string;
  estadoOriginal: string;
  total: number | null;
  vendedor: string;
  condicionPago: string;
  proyecto: string;
  ubicacion: string;
  facturaProlongo: string;
}

export function isHistoricalContract(
  contract?: { condiciones?: string | null } | null,
): boolean {
  return Boolean(contract?.condiciones?.includes(HISTORICAL_CONTRACT_MARKER));
}

export function parseHistoricalContractMeta(
  condiciones?: string | null,
): HistoricalContractMeta | null {
  if (!condiciones || !condiciones.includes(HISTORICAL_CONTRACT_MARKER)) {
    return null;
  }

  const meta: HistoricalContractMeta = {
    acta: '',
    tipo: 'RENTA',
    estadoOriginal: '',
    total: null,
    vendedor: '',
    condicionPago: '',
    proyecto: '',
    ubicacion: '',
    facturaProlongo: '',
  };

  const lines = condiciones.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === HISTORICAL_CONTRACT_MARKER) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line
      .slice(0, colonIdx)
      .trim()
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const value = line.slice(colonIdx + 1).trim();

    if (key === 'ACTA') {
      meta.acta = value;
    } else if (key === 'TIPO') {
      meta.tipo = value || 'RENTA';
    } else if (key === 'ESTADO ORIGINAL') {
      meta.estadoOriginal = value;
    } else if (key === 'TOTAL') {
      const cleaned = value.replace(/[^0-9.,-]/g, '').replace(/,/g, '');
      const parsed = Number(cleaned);
      meta.total = Number.isFinite(parsed) ? parsed : null;
    } else if (key === 'VENDEDOR') {
      meta.vendedor = value;
    } else if (key === 'CONDICION DE PAGO') {
      meta.condicionPago = value;
    } else if (key === 'PROYECTO') {
      meta.proyecto = value;
    } else if (key === 'UBICACION') {
      meta.ubicacion = value;
    } else if (key === 'FACTURA QUE PROLONGO') {
      meta.facturaProlongo = value;
    }
  }

  return meta;
}

export function isHistoricalContado(meta: HistoricalContractMeta): boolean {
  const cond = (meta.condicionPago || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (cond.includes('CREDITO')) return false;
  if (cond.includes('CONTADO')) return true;
  return true;
}

export function formatHistoricalSummaryText(meta: HistoricalContractMeta): string {
  const parts: string[] = [];
  if (meta.acta) parts.push(`Acta #${meta.acta}`);
  if (meta.tipo) parts.push(`Tipo: ${meta.tipo}`);
  if (meta.estadoOriginal) parts.push(`Estado original: ${meta.estadoOriginal}`);
  if (meta.condicionPago) parts.push(`Condición: ${meta.condicionPago}`);
  if (meta.vendedor) parts.push(`Vendedor: ${meta.vendedor}`);
  if (meta.proyecto) parts.push(`Proyecto: ${meta.proyecto}`);
  if (meta.ubicacion) parts.push(`Ubicación: ${meta.ubicacion}`);
  if (meta.facturaProlongo) parts.push(`Factura que prolongó: ${meta.facturaProlongo}`);
  return `Registro histórico importado (Excel 2024–2026). ${parts.join(' · ')}.`;
}
