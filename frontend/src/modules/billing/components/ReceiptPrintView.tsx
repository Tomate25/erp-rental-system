import React from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import type { Factura, FacturaPago } from '../types/billing.types';
import { moneyWords } from '../utils/moneyWords';
import { resolveCuentaDestinoLabel } from '../../../shared/constants/bank-accounts';
import { useCompanyProfile } from '../../../shared/hooks/useCompanyProfile';
import { resolveDocumentCompany } from '../../../shared/services/company.api';
import './billingPrint.css';

interface ReceiptPrintViewProps {
  factura: Factura;
  pago: FacturaPago;
  onBack: () => void;
}

export const ReceiptPrintView: React.FC<ReceiptPrintViewProps> = ({ factura, pago, onBack }) => {
  const companyProfile = useCompanyProfile();
  const docCompany = resolveDocumentCompany(companyProfile, factura.empresa as any);
  const paymentDate = new Date(pago.fechaPago);
  const amount = `C$ ${Number(pago.monto).toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const paymentKind = pago.metodo === 'CHEQUE' ? 'Cheque' : pago.metodo === 'EFECTIVO' ? 'Efectivo' : pago.metodo === 'TARJETA' ? 'Tarjeta' : 'Transferencia';

  const saldoRestante =
    factura.saldoPendiente !== undefined
      ? Number(factura.saldoPendiente)
      : Math.max(0, Number(factura.total) - Number(pago.monto));
  const isCancelacion = factura.estado === 'PAGADA' || saldoRestante <= 0.005;
  const isMantenimiento = factura.tipoFactura === 'CARGO_DANOS' || Boolean(factura.devolucionId);
  const conceptPrefix = isMantenimiento
    ? (isCancelacion ? 'Cancelación de factura por mantenimiento y taller' : 'Pago a cuenta de factura por mantenimiento y taller')
    : (isCancelacion ? 'Cancelación de factura' : 'Pago a cuenta de factura');

  return <div className="billing-print-preview">
    <style>{`@media print { @page { size: 8.5in 5.5in; margin: 0; } }`}</style>
    <div className="billing-print-controls">
      <button onClick={onBack}><ArrowLeft size={16} /> Volver a Facturación</button>
      <button onClick={() => window.print()}><Printer size={16} /> Imprimir recibo / Guardar PDF</button>
    </div>
    <article className="billing-paper billing-receipt">
      <header className="billing-document-heading">
        <div className="billing-brand">{docCompany.nombre}</div>
        <div className="billing-company-lines">
          {docCompany.rfc && <span>RUC: {docCompany.rfc}</span>}
          {docCompany.direccion && <span>{docCompany.direccion}</span>}
          {docCompany.telefono && <span>Tel.: {docCompany.telefono}</span>}
          {docCompany.email && <span>{docCompany.email}</span>}
        </div>
        <strong className="billing-receipt-title">RECIBO DE CAJA</strong>
      </header>
      <div className="billing-receipt-top">
        <div className="billing-date-box"><span>DÍA</span><span>MES</span><span>AÑO</span><b>{paymentDate.getDate()}</b><b>{paymentDate.getMonth() + 1}</b><b>{paymentDate.getFullYear()}</b></div>
        <div className="billing-document-number">N.º <strong>{pago.numeroRecibo || pago.referencia || pago.id.slice(0, 8).toUpperCase()}</strong></div>
        <div className="billing-receipt-amount">Por {amount}</div>
      </div>
      <div className="billing-receipt-fields">
        <div className="billing-fill-line"><b>Recibí de:</b><span>{factura.cliente?.razonSocial || factura.cliente?.nombre || ''}</span></div>
        <div className="billing-fill-line"><b>La suma de en letras:</b><span>{moneyWords(Number(pago.monto))}</span></div>
        <div className="billing-receipt-concept"><b>En concepto de:</b> {conceptPrefix} {factura.folio}{factura.contrato?.codigo ? ` · Contrato ${factura.contrato.codigo}` : ''}.</div>
      </div>
      <div className="billing-receipt-payment">
        <div><b>{paymentKind}:</b><span>{amount}</span></div>
        {pago.metodo === 'CHEQUE' && <div><b>Cheque N.º:</b><span>{pago.referencia || ''}</span></div>}
        {pago.metodo === 'TRANSFERENCIA' && <div><b>Referencia:</b><span>{pago.referencia || ''}</span></div>}
        {(pago.metodo === 'CHEQUE' || pago.metodo === 'TRANSFERENCIA') && (
          <div>
            <b>Cuenta Destino:</b>
            <span>{(() => {
              const cta = resolveCuentaDestinoLabel(pago.banco, pago.metodo);
              return `${cta.codigo} - ${cta.nombre}`;
            })()}</span>
          </div>
        )}
      </div>
      <div className="billing-receipt-signatures"><div>Entregué conforme</div><div>Recibí conforme</div></div>
    </article>
  </div>;
};
