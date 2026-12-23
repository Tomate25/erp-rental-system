import React, { useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import type { CompraInsumo } from '../types/purchases.types';
import { useCompanyProfile } from '../../../shared/hooks/useCompanyProfile';
import { resolveDocumentCompany } from '../../../shared/services/company.api';
import './compraPrint.css';

export interface InventarioPrintLine {
  id: string;
  codigo: string;
  descripcion: string;
  cantidad: number;
  unidad: string;
  costoUnitario: number;
  costoTotal: number;
}

export interface InventarioPrintGroup {
  tipo: string;
  items: InventarioPrintLine[];
}

/** Documento del formato "Transacción de Inventario Bodega" (compra o kardex). */
export interface InventarioPrintDocument {
  codigo: string;
  numeroDocumento: string;
  numeroDocumentoLabel?: string;
  fechaIso?: string | null;
  /** Texto de fecha ya formateado (rango). Si viene, se muestra tal cual. */
  fechaTexto?: string | null;
  contraparte: string;
  contraparteLabel?: string;
  equipoInicial?: string;
  condicion: string;
  plazoDias?: number;
  notas: string;
  anulada?: boolean;
  bodega: string;
  groups: InventarioPrintGroup[];
  subtotal: number;
  ivaTotal: number;
  total: number;
}

interface CompraTransaccionPrintViewProps {
  compra?: CompraInsumo;
  documento?: InventarioPrintDocument;
  onBack: () => void;
  backLabel?: string;
}

const fmtNumber = (value: number) =>
  Number(value || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtUnitCost = (value: number) =>
  Number(value || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 5,
  });

const formatPurchaseDate = (value?: string | null): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  // Si viene guardado a medianoche UTC (ej. 2026-12-15T00:00:00.000Z), formatear en UTC
  // para evitar el desfase de -1 día en America/Managua (UTC-6).
  const isUtcMidnight =
    parsed.getUTCHours() === 0 &&
    parsed.getUTCMinutes() === 0 &&
    parsed.getUTCSeconds() === 0;
  return new Intl.DateTimeFormat('es-NI', {
    timeZone: isUtcMidnight ? 'UTC' : 'America/Managua',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed);
};

export function compraToInventarioPrint(compra: CompraInsumo): InventarioPrintDocument {
  const anulada = compra.estado === 'ANULADA';
  return {
    codigo: compra.codigo,
    numeroDocumento: compra.numeroFactura || '—',
    fechaIso: compra.fechaCompra,
    contraparte: compra.proveedorNombre,
    condicion: compra.condicionPago,
    plazoDias: compra.plazoCreditoDias,
    notas: compra.notas || '—',
    anulada,
    bodega: compra.sucursal?.nombre?.toUpperCase() || 'BODEGA CENTRAL',
    groups: [
      {
        tipo: anulada ? 'ENTRADA (ANULADA)' : 'ENTRADA',
        items: (compra.items || []).map((item) => ({
          id: item.id,
          codigo: item.insumo?.codigo || '—',
          descripcion: item.insumo?.nombre || 'Insumo / Repuesto',
          cantidad: Number(item.cantidad),
          unidad: item.insumo?.unidadMedida || 'UNIDAD',
          costoUnitario: Number(item.costoUnitario),
          costoTotal: Number(item.subtotal),
        })),
      },
    ],
    subtotal: Number(compra.subtotal || 0),
    ivaTotal: Number(compra.ivaTotal || 0),
    total: Number(compra.total || 0),
  };
}

export const CompraTransaccionPrintView: React.FC<CompraTransaccionPrintViewProps> = ({
  compra,
  documento,
  onBack,
  backLabel = 'Volver a Compras',
}) => {
  const companyProfile = useCompanyProfile();
  const docCompany = resolveDocumentCompany(companyProfile);
  const doc = documento ?? (compra ? compraToInventarioPrint(compra) : null);
  const [equipoRef, setEquipoRef] = useState(doc?.equipoInicial || '');
  const [bodegaNombre, setBodegaNombre] = useState(doc?.bodega || 'BODEGA CENTRAL');

  if (!doc) return null;

  const subtotal = Number(doc.subtotal || 0);
  const ivaTotal = Number(doc.ivaTotal || 0);
  const total = Number(doc.total || 0);
  const logoSrc = '/bm-logo.png';
  const fecha =
    doc.fechaTexto?.trim() || formatPurchaseDate(doc.fechaIso);
  const condicion =
    doc.condicion +
    (doc.condicion === 'CREDITO' && (doc.plazoDias ?? 0) > 0
      ? ` (${doc.plazoDias} días)`
      : '');

  return (
    <div className="compra-print-preview">
      <div className="compra-print-controls">
        <button type="button" onClick={onBack} className="compra-print-btn">
          <ArrowLeft size={15} /> {backLabel}
        </button>

        <div className="compra-print-controls-fields">
          <label>
            Bodega:
            <input
              type="text"
              value={bodegaNombre}
              onChange={(e) => setBodegaNombre(e.target.value)}
              placeholder="Ej. BODEGA 10 1/5"
            />
          </label>
          <label>
            Equipo (opcional):
            <input
              type="text"
              value={equipoRef}
              onChange={(e) => setEquipoRef(e.target.value)}
              placeholder="Ej. ALLANADORA 02-116"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="compra-print-btn compra-print-btn-primary"
        >
          <Printer size={15} /> Imprimir / Guardar PDF
        </button>
      </div>

      <article className="compra-paper">
        <header className="compra-doc-header">
          <div className="compra-doc-logo">
            <img src={logoSrc} alt={docCompany.nombre} />
          </div>
          <div className="compra-doc-title-block">
            <div className="compra-doc-company">{docCompany.nombre}</div>
            <div className="compra-doc-subtitle">Transacción de Inventario Bodega</div>
          </div>
          <div />
        </header>

        {doc.anulada && (
          <div className="compra-void-watermark">DOCUMENTO ANULADO</div>
        )}

        <section className="compra-doc-meta-grid">
          <div className="compra-meta-row">
            <span className="compra-meta-label">No</span>
            <span className="compra-meta-value" style={{ fontWeight: 700 }}>
              {doc.codigo}
            </span>
          </div>
          <div className="compra-meta-row">
            <span className="compra-meta-label">{doc.numeroDocumentoLabel || 'Factura #'}</span>
            <span className="compra-meta-value" style={{ fontWeight: 700 }}>
              {doc.numeroDocumento || '—'}
            </span>
          </div>

          <div className="compra-meta-row">
            <span className="compra-meta-label">FECHA</span>
            <span className="compra-meta-value">{fecha}</span>
          </div>
          <div className="compra-meta-row">
            <span className="compra-meta-label">{doc.contraparteLabel || 'PROVEEDOR'}</span>
            <span className="compra-meta-value">{doc.contraparte}</span>
          </div>

          <div className="compra-meta-row">
            <span className="compra-meta-label">Equipo</span>
            <span className="compra-meta-value">{equipoRef.trim() || '—'}</span>
          </div>
          <div className="compra-meta-row">
            <span className="compra-meta-label">CONDICIÓN</span>
            <span className="compra-meta-value">{condicion}</span>
          </div>

          <div className="compra-meta-row compra-meta-full">
            <span className="compra-meta-label">OBSERVACION</span>
            <span className="compra-meta-value">{doc.notas || '—'}</span>
          </div>
        </section>

        <table className="compra-doc-table">
          <thead>
            <tr>
              <th style={{ width: '13%' }}>ARTICULO</th>
              <th style={{ width: '43%' }}>DESCRIPCION</th>
              <th className="num" style={{ width: '10%' }}>
                CANTIDAD
              </th>
              <th className="center" style={{ width: '10%' }}>
                U/M
              </th>
              <th className="num" style={{ width: '12%' }}>
                COSTO UNIT
              </th>
              <th className="num" style={{ width: '12%' }}>
                COSTO TOTAL
              </th>
            </tr>
          </thead>
          <tbody>
            {doc.groups.map((group) => (
              <React.Fragment key={group.tipo}>
                <tr className="compra-subhead-row">
                  <td>{group.tipo}</td>
                  <td colSpan={5}>{bodegaNombre.trim() || 'BODEGA CENTRAL'}</td>
                </tr>
                {group.items.map((item) => (
                  <tr key={item.id} className="compra-item-row">
                    <td>{item.codigo || '—'}</td>
                    <td>{item.descripcion}</td>
                    <td className="num">{fmtNumber(Number(item.cantidad))}</td>
                    <td className="center">{item.unidad || 'UNIDAD'}</td>
                    <td className="num">{fmtUnitCost(Number(item.costoUnitario))}</td>
                    <td className="num">{fmtNumber(Number(item.costoTotal))}</td>
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        <div className="compra-totals-section">
          {ivaTotal > 0 && (
            <>
              <div className="compra-total-line">
                <span>SUBTOTAL..........</span>
                <span>C$ {fmtNumber(subtotal)}</span>
              </div>
              <div className="compra-total-line">
                <span>IVA (15%)..........</span>
                <span>C$ {fmtNumber(ivaTotal)}</span>
              </div>
            </>
          )}
          <div className="compra-total-line grand">
            <span>TOTAL..........</span>
            <span>C$ {fmtNumber(total)}</span>
          </div>
        </div>

        <footer className="compra-signatures-footer">
          <div className="compra-sig-row-3">
            <div className="compra-sig-field">
              <span>ENTREGADO POR</span>
              <div className="compra-sig-line" />
            </div>
            <div className="compra-sig-field">
              <span>AUTORIZADO POR</span>
              <div className="compra-sig-line" />
            </div>
            <div className="compra-sig-field">
              <span>FIRMA CONDUCTOR</span>
              <div className="compra-sig-line" />
            </div>
          </div>

          <div className="compra-sig-row-2">
            <div className="compra-sig-field">
              <span>RECIBIDO POR</span>
              <div className="compra-sig-line" />
            </div>
            <div className="compra-sig-field">
              <span>REVISIÓN DE SALIDA</span>
              <div className="compra-sig-line" />
            </div>
          </div>

          <div className="compra-sig-row-2">
            <div className="compra-sig-field">
              <span>NOMBRE</span>
              <div className="compra-sig-line" />
            </div>
            <div className="compra-sig-field">
              <span>NOMBRE</span>
              <div className="compra-sig-line" />
            </div>
          </div>
        </footer>
      </article>
    </div>
  );
};
