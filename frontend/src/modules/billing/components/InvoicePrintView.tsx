import React from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import type { Factura } from '../types/billing.types';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { useCompanyProfile } from '../../../shared/hooks/useCompanyProfile';
import { resolveDocumentCompany } from '../../../shared/services/company.api';
import './billingPrint.css';

interface InvoicePrintViewProps {
  factura: Factura;
  onBack: () => void;
}

interface InvoicePrintItem {
  key: string;
  quantity: number;
  description: string;
  meta?: string;
  unitPrice: number;
  total: number;
}

const money = (value: number) =>
  `C$ ${Number(value || 0).toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatPrintDate = (value?: string | null) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('es-NI', {
    timeZone: 'America/Managua',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
};

const formatUnitsCount = (value: number) => {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};

export const InvoicePrintView: React.FC<InvoicePrintViewProps> = ({ factura, onBack }) => {
  const companyProfile = useCompanyProfile();
  const docCompany = resolveDocumentCompany(companyProfile, factura.empresa as any);
  const issueDate = new Date(factura.fechaEmision);
  const items: InvoicePrintItem[] = [];
  const contratoCodigo = factura.contrato?.codigo || '';
  const cortePeriodoTexto =
    factura.corte?.fechaInicio && factura.corte?.fechaFin
      ? `${formatPrintDate(factura.corte.fechaInicio)} al ${formatPrintDate(factura.corte.fechaFin)}`
      : '';
  const corteDiasCalendario =
    factura.corte?.fechaInicio && factura.corte?.fechaFin
      ? Math.max(
          1,
          Math.round(
            (new Date(factura.corte.fechaFin).getTime() -
              new Date(factura.corte.fechaInicio).getTime()) /
              86400000,
          ),
        )
      : 0;

  const contratoItemsByEquipo = new Map<string, any>();
  if (Array.isArray(factura.contrato?.items)) {
    factura.contrato!.items.forEach((it: any) => {
      if (it?.equipoId && it?.equipo) {
        contratoItemsByEquipo.set(it.equipoId, it.equipo);
      }
    });
  }

  // 1. Si la factura tiene detalleCorte guardado con líneas de equipo
  if (factura.corte && Array.isArray(factura.detalleCorte) && factura.detalleCorte.length > 0) {
    let allocatedNetCents = 0;
    const totalSubtotalCents = Math.round(Number(factura.subtotal) * 100);
    const sumImporte = factura.detalleCorte.reduce((s, l) => s + (Number(l.importe) || 0), 0);

    factura.detalleCorte.forEach((line, index) => {
      const isLast = index === factura.detalleCorte!.length - 1;
      const ratio = sumImporte > 0
        ? Number(line.importe) / sumImporte
        : 1 / factura.detalleCorte!.length;
      const netCents = isLast
        ? totalSubtotalCents - allocatedNetCents
        : Math.round(totalSubtotalCents * ratio);
      allocatedNetCents += netCents;
      const net = netCents / 100;

      const qty = Number(line.cantidad) || 1;
      const matchedEq = line.equipoId ? contratoItemsByEquipo.get(line.equipoId) : undefined;
      const descLine = matchedEq
        ? formatEquipmentFullName(
            {
              ...matchedEq,
              codigo: line.codigo || matchedEq.codigo,
              numeroSerie: line.numeroSerie || matchedEq.numeroSerie,
            },
            {
              fallback: line.descripcion || 'Equipo de renta',
              includeCode: true,
              includeSerial: true,
            },
          )
        : (() => {
            const code = line.codigo ? `[${line.codigo}] ` : '';
            const serial = line.numeroSerie ? ` (S/N: ${line.numeroSerie})` : '';
            const rawDesc = line.descripcion || 'Equipo de renta';
            const hasCode = line.codigo && rawDesc.includes(line.codigo);
            const hasSerial = line.numeroSerie && rawDesc.includes(line.numeroSerie);
            return `${hasCode ? '' : code}${rawDesc}${hasSerial ? '' : serial}`;
          })();

      const unidadesTotales = Number(line.unidades) || 0;
      const unidadTipo = line.unidad === 'HORA' ? 'HORA' : 'DIA';
      const unidadesPorEquipo =
        unidadesTotales > 0 && qty > 0 ? unidadesTotales / qty : corteDiasCalendario;
      const unidadLabel =
        unidadTipo === 'HORA'
          ? unidadesPorEquipo === 1
            ? 'hora'
            : 'horas'
          : unidadesPorEquipo === 1
            ? 'día'
            : 'días';
      const tarifaNum = Number(line.tarifa) || 0;
      const metaParts: string[] = [];
      if (unidadesPorEquipo > 0) {
        metaParts.push(
          `${formatUnitsCount(unidadesPorEquipo)} ${unidadLabel}${
            cortePeriodoTexto ? ` (${cortePeriodoTexto})` : ''
          }`,
        );
      } else if (cortePeriodoTexto) {
        metaParts.push(`Período: ${cortePeriodoTexto}`);
      }
      if (tarifaNum > 0) {
        metaParts.push(
          `Tarifa ${money(tarifaNum)}/${unidadTipo === 'HORA' ? 'hr' : 'día'}`,
        );
      }

      items.push({
        key: `${line.equipoId || index}-${index}`,
        quantity: qty,
        description: descLine,
        meta: metaParts.length > 0 ? metaParts.join(' · ') : undefined,
        unitPrice: qty > 0 ? net / qty : 0,
        total: net,
      });
    });
  }

  // 2. Si no hay detalleCorte, pero el contrato tiene equipos registrados (contrato.items)
  if (items.length === 0 && Array.isArray(factura.contrato?.items) && factura.contrato.items.length > 0) {
    let allocatedNetCents = 0;
    const totalSubtotalCents = Math.round(Number(factura.subtotal) * 100);

    const baseSum = factura.contrato.items.reduce((s: number, it: any) => {
      return s + (Number(it.cantidad) || 1) * (Number(it.precioRenta) || 1);
    }, 0);

    factura.contrato.items.forEach((item: any, index: number) => {
      const isLast = index === factura.contrato.items.length - 1;
      const itemBase = (Number(item.cantidad) || 1) * (Number(item.precioRenta) || 1);
      const ratio = baseSum > 0 ? itemBase / baseSum : 1 / factura.contrato.items.length;
      const netCents = isLast
        ? totalSubtotalCents - allocatedNetCents
        : Math.round(totalSubtotalCents * ratio);
      allocatedNetCents += netCents;
      const net = netCents / 100;

      const qty = Number(item.cantidad) || 1;
      const eq = item.equipo;
      const descLine = formatEquipmentFullName(eq, {
        fallback: item.descripcion || 'Equipo de renta',
        includeCode: true,
        includeSerial: true,
      });

      const tipoTarifa = String(item.tipoTarifa || 'DIA').toUpperCase();
      const tarifaItem = Number(item.precioRenta) || 0;
      const tiempoItem =
        tipoTarifa === 'HORA'
          ? Number(item.horasPactadas || item.dias || 0)
          : corteDiasCalendario || Number(item.dias || 0);
      const metaParts: string[] = [];
      if (tiempoItem > 0) {
        const uLabel =
          tipoTarifa === 'HORA'
            ? tiempoItem === 1
              ? 'hora'
              : 'horas'
            : tiempoItem === 1
              ? 'día'
              : 'días';
        metaParts.push(
          `${formatUnitsCount(tiempoItem)} ${uLabel}${
            cortePeriodoTexto ? ` (${cortePeriodoTexto})` : ''
          }`,
        );
      } else if (cortePeriodoTexto) {
        metaParts.push(`Período: ${cortePeriodoTexto}`);
      }
      if (tarifaItem > 0) {
        metaParts.push(
          `Tarifa ${money(tarifaItem)}/${tipoTarifa === 'HORA' ? 'hr' : 'día'}`,
        );
      }

      items.push({
        key: item.id || `${item.equipoId}-${index}`,
        quantity: qty,
        description: descLine,
        meta: metaParts.length > 0 ? metaParts.join(' · ') : undefined,
        unitPrice: qty > 0 ? net / qty : 0,
        total: net,
      });
    });
  }

  // 3. Si no hay contrato.items, pero la cotización tiene items (factura.cotizacion o contrato.cotizacion)
  const quoteItems = factura.cotizacion?.items || factura.contrato?.cotizacion?.items;
  if (items.length === 0 && Array.isArray(quoteItems) && quoteItems.length > 0) {
    let allocatedNetCents = 0;
    const totalSubtotalCents = Math.round(Number(factura.subtotal) * 100);
    const sumQuoteSubtotal = quoteItems.reduce(
      (s: number, it: any) => s + (Number(it.subtotal) || Number(it.precioUnitario) * Number(it.cantidad) || 1),
      0,
    );

    quoteItems.forEach((item: any, index: number) => {
      const isLast = index === quoteItems.length - 1;
      const itemVal = Number(item.subtotal) || Number(item.precioUnitario) * Number(item.cantidad) || 1;
      const ratio = sumQuoteSubtotal > 0 ? itemVal / sumQuoteSubtotal : 1 / quoteItems.length;
      const netCents = isLast
        ? totalSubtotalCents - allocatedNetCents
        : Math.round(totalSubtotalCents * ratio);
      allocatedNetCents += netCents;
      const net = netCents / 100;

      const qty = Number(item.cantidad) || 1;
      const descLine = item.equipo
        ? formatEquipmentFullName(item.equipo, {
            fallback: item.descripcion || 'Equipo de renta',
            includeCode: true,
            includeSerial: true,
          })
        : item.descripcion || 'Equipo de renta';

      items.push({
        key: item.id || `quote-${index}`,
        quantity: qty,
        description: descLine,
        unitPrice: qty > 0 ? net / qty : Number(item.precioUnitario) || 0,
        total: net,
      });
    });
  }

  // 4. Si es factura por cargo de daños/reparaciones (CARGO_DANOS)
  if (items.length === 0 && factura.tipoFactura === 'CARGO_DANOS' && Array.isArray(factura.detalleCargo)) {
    let assignedCents = 0;
    factura.detalleCargo.forEach((gasto, index) => {
      const last = index === factura.detalleCargo!.length - 1;
      let calculatedSubtotal: number;
      if (typeof gasto.subtotal === 'number' && Number.isFinite(gasto.subtotal)) {
        calculatedSubtotal = gasto.subtotal;
      } else if (gasto.aplicaIva === 'EXENTO') {
        calculatedSubtotal = Number(gasto.monto);
      } else if (gasto.aplicaIva === 'MAS_IVA') {
        calculatedSubtotal = Number(gasto.monto);
      } else {
        calculatedSubtotal = Number(gasto.monto) / 1.15;
      }

      const lineCents = last
        ? Math.round(Number(factura.subtotal) * 100) - assignedCents
        : Math.round(calculatedSubtotal * 100);
      assignedCents += lineCents;

      const ivaNote =
        gasto.aplicaIva === 'EXENTO'
          ? ' (Exento de IVA)'
          : gasto.aplicaIva === 'MAS_IVA'
            ? ' (+ 15% IVA)'
            : '';

      items.push({
        key: `${gasto.mantenimientoId}-${index}`,
        quantity: 1,
        description: `Reparación ${gasto.equipo} · ${gasto.descripcion}${ivaNote}`,
        unitPrice: lineCents / 100,
        total: lineCents / 100,
      });
    });
  }

  // 5. Fallback final solo si no se pudo resolver ningún producto en ninguna relación
  if (items.length === 0 && factura.corte) {
    items.push({
      key: factura.corteId || 'corte',
      quantity: 1,
      description: 'Renta de maquinaria y equipo',
      unitPrice: Number(factura.subtotal),
      total: Number(factura.subtotal),
    });
  }

  const missingDetails = items.length === 0;
  const computedTotal =
    factura.total !== undefined && factura.total !== null && Number.isFinite(Number(factura.total))
      ? Number(factura.total)
      : Math.max(
          0,
          Number(factura.subtotal || 0) -
            Number(factura.descuentoGlobal || 0) +
            Number(factura.iva || 0) -
            Number(factura.retencionIva || 0),
        );

  return (
    <div className="billing-print-preview">
      <style>{`@media print { @page { size: 8.5in 5.5in; margin: 0; } }`}</style>
      <div className="billing-print-controls">
        <button onClick={onBack}>
          <ArrowLeft size={16} /> Volver a Facturación
        </button>
        <button onClick={() => window.print()} disabled={missingDetails}>
          <Printer size={16} /> Imprimir factura / Guardar PDF
        </button>
      </div>
      {missingDetails && (
        <p className="billing-print-warning">
          No se encontraron los conceptos de esta factura. No se puede imprimir una factura sin detalle; actualiza la
          lista y vuelve a intentarlo.
        </p>
      )}
      <article className="billing-paper billing-invoice">
        <header className="billing-document-heading">
          <div className="billing-brand">{docCompany.nombre}</div>
          <div className="billing-company-lines">
            {docCompany.rfc && <span>RUC: {docCompany.rfc}</span>}
            {docCompany.direccion && <span>{docCompany.direccion}</span>}
            {docCompany.telefono && <span>Tel.: {docCompany.telefono}</span>}
            {docCompany.email && <span>{docCompany.email}</span>}
          </div>
          <strong className="billing-document-title">FACTURA</strong>
        </header>
        <div className="billing-invoice-top">
          <div className="billing-date-box">
            <span>DÍA</span>
            <span>MES</span>
            <span>AÑO</span>
            <b>{issueDate.getDate()}</b>
            <b>{issueDate.getMonth() + 1}</b>
            <b>{issueDate.getFullYear()}</b>
          </div>
          <div className="billing-payment-checks">
            <span>
              CRÉDITO <b>{factura.condicionPago === 'CREDITO' ? '☒' : '☐'}</b>
            </span>
            <span>
              CONTADO <b>{factura.condicionPago === 'CONTADO' ? '☒' : '☐'}</b>
            </span>
          </div>
          <div className="billing-document-number">
            N.º <strong>{factura.folio}</strong>
          </div>
        </div>
        <div className="billing-fill-line">
          <b>CLIENTE:</b>
          <span>{factura.cliente?.razonSocial || factura.cliente?.nombre || ''}</span>
        </div>
        <div className="billing-fill-line">
          <b>RUC:</b>
          <span>{factura.cliente?.rfc || factura.cliente?.cedula || ''}</span>
          {contratoCodigo && (
            <span style={{ marginLeft: '16px', flex: '0 0 auto', borderBottom: 'none' }}>
              <b>CONTRATO:</b>{' '}
              <span style={{ borderBottom: '1px solid #333', padding: '0 6px', fontWeight: 700, fontFamily: 'monospace' }}>
                {contratoCodigo}
              </span>
            </span>
          )}
          {cortePeriodoTexto && (
            <span style={{ marginLeft: '12px', flex: '0 0 auto', borderBottom: 'none' }}>
              <b>PERÍODO:</b>{' '}
              <span style={{ borderBottom: '1px solid #333', padding: '0 6px', fontWeight: 700 }}>
                {cortePeriodoTexto}
              </span>
            </span>
          )}
        </div>
        <table className="billing-invoice-table">
          <thead>
            <tr>
              <th>CANT.</th>
              <th>DESCRIPCIÓN</th>
              <th>P. UNIT.</th>
              <th>TOTAL</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.key}>
                <td>{item.quantity}</td>
                <td>
                  <div>{item.description}</div>
                  {item.meta && (
                    <div style={{ fontSize: '7px', color: '#444', marginTop: '1px' }}>
                      {item.meta}
                    </div>
                  )}
                </td>
                <td>{money(item.unitPrice)}</td>
                <td>{money(item.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="billing-invoice-bottom">
          <div className="billing-signatures">
            <div>Entregué conforme</div>
            <div>Recibí conforme</div>
          </div>
          <table className="billing-total-table">
            <tbody>
              <tr>
                <th>SUBTOTAL</th>
                <td>{money(factura.subtotal)}</td>
              </tr>
              {Number(factura.descuentoGlobal) > 0 && (
                <tr>
                  <th>DESCUENTO</th>
                  <td>−{money(factura.descuentoGlobal)}</td>
                </tr>
              )}
              <tr>
                <th>I.V.A.</th>
                <td>{money(factura.iva)}</td>
              </tr>
              {Number(factura.retencionIva) > 0 && (
                <tr>
                  <th>RETENCIÓN</th>
                  <td>−{money(factura.retencionIva)}</td>
                </tr>
              )}
              <tr className="billing-total-grand">
                <th>TOTAL</th>
                <td>{money(computedTotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
};
