import type { InsumoMovimiento, TipoMovimientoInsumo } from '../types/insumo.types';
import type { InventarioPrintDocument, InventarioPrintLine } from '../../purchases/components/CompraTransaccionPrintView';

const TIPO_ORDER: TipoMovimientoInsumo[] = ['ENTRADA', 'SALIDA', 'AJUSTE'];

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function formatCalendarDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  if (!year || !month || !day) return isoDate;
  return `${day}/${month}/${year}`;
}

function lineFromMovimiento(mov: InsumoMovimiento, includeMotivo: boolean): InventarioPrintLine {
  const cantidad = Math.abs(Number(mov.cantidad) || 0);
  const costoTotalRaw = Math.abs(Number(mov.costoTotal) || 0);
  const costoUnitarioRaw = Number(mov.costoUnitario);
  const costoUnitario =
    Number.isFinite(costoUnitarioRaw) && costoUnitarioRaw > 0
      ? costoUnitarioRaw
      : cantidad > 0
        ? costoTotalRaw / cantidad
        : 0;
  const costoTotal = costoTotalRaw > 0 ? costoTotalRaw : roundMoney(cantidad * costoUnitario);
  const nombre = mov.insumo?.nombre || 'Insumo';
  const motivo = mov.motivo?.trim();
  return {
    id: mov.id,
    codigo: mov.insumo?.codigo || '—',
    descripcion: includeMotivo && motivo ? `${nombre} · ${motivo}` : nombre,
    cantidad,
    unidad: mov.insumo?.unidadMedida || 'UNIDAD',
    costoUnitario,
    costoTotal,
  };
}

function documentCode(mov: InsumoMovimiento): string {
  const referencia = mov.referencia?.trim();
  if (referencia) return referencia;
  return `KDX-${mov.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

function contraparte(mov: InsumoMovimiento): string {
  if (mov.destino?.trim()) return mov.destino.trim();
  if (mov.usuario) {
    const apellido = mov.usuario.apellido?.trim();
    return `${mov.usuario.nombre}${apellido ? ` ${apellido}` : ''}`.trim();
  }
  return 'BODEGA DE INSUMOS';
}

function totals(lines: InventarioPrintLine[]) {
  const total = roundMoney(lines.reduce((sum, line) => sum + Number(line.costoTotal || 0), 0));
  return { subtotal: total, ivaTotal: 0, total };
}

/** Un movimiento del kardex, en el formato de transacción de inventario. */
export function kardexMovimientoToPrint(mov: InsumoMovimiento): InventarioPrintDocument {
  const line = lineFromMovimiento(mov, false);
  const money = totals([line]);
  return {
    codigo: documentCode(mov),
    numeroDocumento: mov.referencia?.trim() || '—',
    numeroDocumentoLabel: 'Referencia #',
    fechaIso: mov.createdAt,
    contraparte: contraparte(mov),
    contraparteLabel: mov.tipo === 'SALIDA' ? 'DESTINO / ÁREA' : 'ORIGEN / ÁREA',
    condicion: mov.tipo,
    notas: mov.motivo?.trim() || '—',
    bodega: 'BODEGA CENTRAL',
    groups: [{ tipo: mov.tipo, items: [line] }],
    ...money,
  };
}

/** Salida masiva (o lote de salidas con la misma referencia) en el formato oficial de Compras. */
export function salidaMasivaToPrint(
  movimientos: InsumoMovimiento[],
  options?: { referencia?: string; equipo?: string; bodega?: string },
): InventarioPrintDocument {
  const first = movimientos[0];
  const lines = movimientos.map((mov) => lineFromMovimiento(mov, false));
  const money = totals(lines);
  const ref = options?.referencia?.trim() || first?.referencia?.trim() || '';
  const codigo = ref || (first ? documentCode(first) : 'SALIDA');
  return {
    codigo,
    numeroDocumento: ref || '—',
    numeroDocumentoLabel: 'Referencia #',
    fechaIso: first?.createdAt || new Date().toISOString(),
    contraparte: first ? contraparte(first) : 'BODEGA DE INSUMOS',
    contraparteLabel: 'DESTINO / ÁREA',
    equipoInicial: options?.equipo?.trim() || '',
    condicion: 'SALIDA',
    notas: first?.motivo?.trim() || '—',
    bodega: options?.bodega?.trim() || 'BODEGA CENTRAL',
    groups: [{ tipo: 'SALIDA', items: lines }],
    ...money,
  };
}

export interface SalidaValeGroup {
  key: string;
  codigo: string;
  referencia: string;
  fecha: string;
  destino: string;
  motivo: string;
  usuarioNombre: string;
  movimientos: InsumoMovimiento[];
  totalItems: number;
  totalUnidades: number;
  totalCosto: number;
}

/** Agrupa movimientos SALIDA por referencia (vale compartido) o individualmente si no tienen referencia. */
export function groupSalidasByVale(movimientos: InsumoMovimiento[]): SalidaValeGroup[] {
  const map = new Map<string, InsumoMovimiento[]>();

  for (const mov of movimientos) {
    if (mov.tipo !== 'SALIDA') continue;
    const ref = mov.referencia?.trim() || '';
    const key = ref ? `REF:${ref}` : `MOV:${mov.id}`;
    const list = map.get(key);
    if (list) list.push(mov);
    else map.set(key, [mov]);
  }

  const groups: SalidaValeGroup[] = [];
  for (const [key, list] of map.entries()) {
    const sorted = [...list].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    const first = sorted[0];
    const latest = sorted[sorted.length - 1];
    const ref = first?.referencia?.trim() || '';
    const totalUnidades = roundMoney(
      sorted.reduce((sum, m) => sum + Math.abs(Number(m.cantidad) || 0), 0),
    );
    const totalCosto = roundMoney(
      sorted.reduce((sum, m) => {
        const rawTotal = Math.abs(Number(m.costoTotal) || 0);
        if (rawTotal > 0) return sum + rawTotal;
        const unit = Number(m.costoUnitario) || 0;
        return sum + roundMoney(Math.abs(Number(m.cantidad) || 0) * unit);
      }, 0),
    );
    const usuarioNombre = first?.usuario
      ? `${first.usuario.nombre || ''} ${first.usuario.apellido || ''}`.trim()
      : '';

    groups.push({
      key,
      codigo: ref || documentCode(first),
      referencia: ref,
      fecha: latest.createdAt,
      destino: first?.destino?.trim() || 'BODEGA DE INSUMOS',
      motivo: first?.motivo?.trim() || '—',
      usuarioNombre,
      movimientos: sorted,
      totalItems: sorted.length,
      totalUnidades,
      totalCosto,
    });
  }

  return groups.sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime(),
  );
}

/** Movimientos de un rango de fechas, agrupados por tipo en el mismo formato. */
export function kardexRangoToPrint(
  movimientos: InsumoMovimiento[],
  fechaDesde: string,
  fechaHasta: string,
): InventarioPrintDocument {
  const desde = fechaDesde <= fechaHasta ? fechaDesde : fechaHasta;
  const hasta = fechaDesde <= fechaHasta ? fechaHasta : fechaDesde;
  const groups = TIPO_ORDER
    .map((tipo) => ({
      tipo,
      items: movimientos
        .filter((mov) => mov.tipo === tipo)
        .map((mov) => lineFromMovimiento(mov, true)),
    }))
    .filter((group) => group.items.length > 0);

  const lines = groups.flatMap((group) => group.items);
  const stamp = desde === hasta ? desde.replace(/-/g, '') : `${desde.replace(/-/g, '')}-${hasta.replace(/-/g, '')}`;
  const fechaTexto =
    desde === hasta
      ? formatCalendarDate(desde)
      : `${formatCalendarDate(desde)} – ${formatCalendarDate(hasta)}`;

  return {
    codigo: `KARDEX-${stamp}`,
    numeroDocumento: '—',
    fechaTexto,
    contraparte: 'BODEGA DE INSUMOS',
    condicion: groups.length === 1 ? groups[0].tipo : 'VARIOS',
    notas: `Movimientos del ${formatCalendarDate(desde)} al ${formatCalendarDate(hasta)} (${lines.length})`,
    bodega: 'BODEGA CENTRAL',
    groups,
    ...totals(lines),
  };
}
