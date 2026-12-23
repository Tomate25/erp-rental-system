import React from 'react';
import type { Cotizacion } from '../types/quotation.types';
import { formatCurrency } from '../../../shared/utils/formatters';
import { formatDuracion, toNum } from '../../../shared/utils/numbers';
import { ArrowLeft, Printer } from 'lucide-react';
import { isContractContado } from '../../contracts/utils/contractCondition';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { useCompanyProfile } from '../../../shared/hooks/useCompanyProfile';
import { resolveDocumentCompany } from '../../../shared/services/company.api';

interface QuotationPrintViewProps {
  quotation: Cotizacion;
  onBack: () => void;
}

export const QuotationPrintView: React.FC<QuotationPrintViewProps> = ({ quotation, onBack }) => {
  const companyProfile = useCompanyProfile();
  const docCompany = resolveDocumentCompany(companyProfile, quotation.empresa as any);
  const logoSrc = (docCompany as any)?.logoUrl || '/bm-logo.png';
  const totalDescuentoItems = (quotation.items || []).reduce((acc, it) => acc + (toNum(it.descuento) || 0), 0);
  const subtotalBruto = (quotation.items || []).reduce((acc, it) => {
    const cant = toNum(it.cantidad) || 0;
    const dur = toNum(it.dias) || 1;
    const pu = toNum(it.precioUnitario) || 0;
    return acc + (cant * dur * pu);
  }, 0);
  const descuentoGlobal = toNum(quotation.descuento) || 0;
  const subtotalNeto = Math.max(0, subtotalBruto - totalDescuentoItems - descuentoGlobal);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="bg-[#F1F5F9] min-h-screen py-8 px-4 print:bg-white print:p-0 print:m-0 animate-fadeIn font-sans w-full">
      <style>{`
        @media print {
          @page {
            size: letter portrait;
            margin: 8mm;
          }
          html, body, #root, #root > div, main {
            background: white !important;
            background-color: white !important;
            box-shadow: none !important;
            text-shadow: none !important;
            font-size: 9.5px !important;
          }
          body {
            margin: 0 !important;
            padding: 0 !important;
            color: black !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          * {
            box-shadow: none !important;
            text-shadow: none !important;
            border-radius: 0 !important;
          }
          tr {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          thead {
            display: table-header-group !important;
          }
          .avoid-break, .signature-section {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .print\\:hidden, nav, header, sidebar, footer, button {
            display: none !important;
          }
          .print-container {
            position: relative !important;
            display: flex !important;
            flex-direction: column !important;
            min-height: 255mm !important;
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            background: white !important;
            background-color: white !important;
          }
          .quotation-watermark {
            position: fixed !important;
            inset: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            pointer-events: none !important;
            z-index: 0 !important;
            background: transparent !important;
          }
          .quotation-watermark img {
            width: 115mm !important;
            max-width: 65% !important;
            opacity: 0.08 !important;
            object-fit: contain !important;
          }
          .quotation-print-content {
            position: relative !important;
            z-index: 1 !important;
            display: flex !important;
            flex-direction: column !important;
            flex: 1 1 auto !important;
            background: transparent !important;
          }
          .signature-section {
            margin-top: auto !important;
            padding-top: 22mm !important;
            padding-bottom: 2mm !important;
          }
          .quotation-print-content > div,
          .quotation-print-content table,
          .quotation-print-content tr,
          .quotation-print-content td {
            background-color: transparent !important;
          }
          .quotation-print-content thead tr {
            background: #f1f5f9 !important;
            background-color: #f1f5f9 !important;
          }
          .print-total-row {
            background: #e2e8f0 !important;
            background-color: #e2e8f0 !important;
            color: #000000 !important;
            border-top: 2px solid #000000 !important;
          }
          .print-total-row span {
            color: #000000 !important;
          }
        }
      `}</style>
      
      {/* Controles NO imprimibles */}
      <div className="max-w-[215mm] mx-auto mb-6 flex items-center justify-between print:hidden">
        <button 
          onClick={onBack}
          className="flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-slate-900 transition-colors bg-white px-4 py-2 rounded-xl border border-slate-200 shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" /> Volver
        </button>
        <button 
          onClick={handlePrint}
          className="flex items-center gap-2 text-sm font-bold text-white bg-slate-900 hover:bg-black transition-colors px-6 py-2 rounded-xl shadow-md"
        >
          <Printer className="w-4 h-4" /> Imprimir Cotización Formato Oficial
        </button>
      </div>

      {/* HOJA DE PAPEL FÍSICA PROPORCIONADA (ESTILO VISOR PDF / CARTA) */}
      <div className="max-w-[215mm] min-h-[255mm] flex flex-col mx-auto bg-white border border-slate-300 shadow-sm rounded-sm p-6 print-container print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-full relative overflow-hidden print:overflow-visible">
        {/* Marca de agua centrada */}
        <div
          className="quotation-watermark pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
          aria-hidden="true"
        >
          <img
            src={logoSrc}
            alt=""
            className="w-[340px] max-w-[65%] opacity-[0.07] object-contain"
          />
        </div>

        <div className="quotation-print-content relative z-10 flex-1 flex flex-col">
        <div className="space-y-4">
        
        {/* Header con Logo Oficial */}
        <div className="flex justify-between items-start gap-4 border-b-2 border-[#1D2B4E] print:border-slate-900 pb-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={logoSrc}
              alt={docCompany.nombre}
              className="h-12 sm:h-14 print:h-[14mm] w-auto object-contain shrink-0 select-none"
            />
            <div className="space-y-0.5 min-w-0">
              <h1 className="text-lg font-black text-slate-900 tracking-tight uppercase leading-tight">{docCompany.nombre}</h1>
              <div className="text-[9.5px] text-slate-600 space-y-0.5 font-medium leading-snug">
                {docCompany.direccion && <p>{docCompany.direccion}</p>}
                {(docCompany.telefono || docCompany.rfc) && (
                  <p>
                    {docCompany.telefono ? `Tel.: ${docCompany.telefono}` : ''}
                    {docCompany.telefono && docCompany.rfc ? ' | ' : ''}
                    {docCompany.rfc ? `RUC: ${docCompany.rfc}` : ''}
                  </p>
                )}
                {(docCompany.email || docCompany.sitioWeb) && (
                  <p>
                    {docCompany.email ? `Correo: ${docCompany.email}` : ''}
                    {docCompany.email && docCompany.sitioWeb ? ' | ' : ''}
                    {docCompany.sitioWeb || ''}
                  </p>
                )}
              </div>
            </div>
          </div>
          
          <div className="text-right">
            <h2 className="text-base font-black text-slate-900 mb-1 uppercase tracking-wider">COTIZACIÓN</h2>
            <div className="inline-block bg-slate-100 text-slate-900 px-3 py-1 rounded border border-slate-300">
              <p className="text-xs font-bold">N°: <span className="font-mono text-sm font-black text-red-600">{quotation.numeroCotizacion || 'COT-2026-0001'}</span></p>
              <p className="text-[9px] uppercase font-bold text-slate-600">Versión {quotation.version || 1}</p>
            </div>
            <div className="mt-2 text-[10px] text-slate-600 font-bold space-y-0.5">
              <p>Fecha Emisión: <span className="font-mono">{new Date(quotation.fechaEmision).toLocaleDateString('es-NI')}</span></p>
              <p>Validez de la Oferta: <span className="font-mono">{quotation.validezDias || 15} días</span></p>
              {quotation.fechaInicioRenta && quotation.fechaFinRenta && (() => {
                const start = quotation.fechaInicioRenta.slice(0, 10);
                const end = quotation.fechaFinRenta.slice(0, 10);
                const days = Math.round((Date.parse(`${end}T12:00:00.000Z`) - Date.parse(`${start}T12:00:00.000Z`)) / 86400000);
                return (
                  <p>Período de renta: <span className="font-mono">{start} al {end} ({days > 0 ? days : 1} {days === 1 ? 'día' : 'días'})</span></p>
                );
              })()}
              {quotation.referencia && <p>Ref: {quotation.referencia}</p>}
              <p className="pt-0.5">
                <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider border border-slate-400 bg-slate-50 font-mono">
                  Condición: {isContractContado(quotation) ? 'CONTADO' : 'CRÉDITO'}
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Datos del Cliente y Asesor */}
        <div className="grid grid-cols-2 gap-4 border-b border-slate-300 pb-3">
          <div className="space-y-0.5">
            <h3 className="text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1">PREPARADO PARA / CLIENTE</h3>
            <p className="text-xs font-black text-slate-900 uppercase">{quotation.cliente?.nombre || 'Consumidor Final'}</p>
            {quotation.cliente?.rfc && <p className="text-[10px] text-slate-600 font-mono">RUC / Cédula: {quotation.cliente.rfc}</p>}
            {quotation.atencion && <p className="text-[10px] text-slate-600">Atención: <span className="font-bold">{quotation.atencion}</span></p>}
            {quotation.proyecto && <p className="text-[10px] text-slate-600">Proyecto: <span className="font-bold">{quotation.proyecto}</span></p>}
            {quotation.telefono && <p className="text-[10px] text-slate-600 font-mono">Teléfono: {quotation.telefono}</p>}
          </div>
          <div className="space-y-0.5">
            <h3 className="text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1">ASESOR COMERCIAL ENCARGADO</h3>
            <p className="text-xs font-black text-slate-900">{quotation.asesor?.nombre || 'DEPARTAMENTO DE VENTAS'} {quotation.asesor?.apellido || ''}</p>
            <p className="text-[10px] text-slate-600 font-medium">{quotation.asesor?.email || docCompany.email || ''}</p>
            <p className="text-[10px] text-slate-500">{docCompany.nombre}</p>
          </div>
        </div>

        {/* Promoción / Combo Especial */}
        {quotation.promocionNombre && (
          <div className="mb-2 px-3 py-1.5 rounded border border-slate-900 bg-slate-100 flex items-center justify-between text-[10px]">
            <span className="font-black text-slate-900">🌟 PROMOCIÓN / COMBO APLICADO: {quotation.promocionNombre.toUpperCase()}</span>
            <span className="font-bold text-slate-700">TARIFA ESPECIAL DE PAQUETE</span>
          </div>
        )}

        {/* Tabla de Productos Monocromática */}
        <div>
          <table className="w-full text-left text-[10px] mb-3 border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100 text-slate-900 font-black uppercase border-b border-slate-300 text-[8.5px]">
                <th className="py-1.5 px-2 w-12 text-center border-r border-slate-300">CANT.</th>
                <th className="py-1.5 px-2 border-r border-slate-300">DESCRIPCIÓN DEL EQUIPO / SERVICIO</th>
                <th className="py-1.5 px-2 w-24 text-center border-r border-slate-300">DURACIÓN</th>
                <th className="py-1.5 px-2 w-24 text-right border-r border-slate-300">TARIFA (C$)</th>
                <th className="py-1.5 px-2 w-20 text-right border-r border-slate-300">DESC.</th>
                <th className="py-1.5 px-2 w-28 text-right text-slate-900 font-black">SUBTOTAL (C$)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(quotation.items || []).map((item, index) => {
                const esPorHora = item.tipoCobro === 'POR_HORA' || item.tipoTarifa === 'HORA' || item.descripcion?.toUpperCase().includes('[POR HORA]');

                return (
                  <tr key={index} className="text-slate-800">
                    <td className="py-1.5 px-2 text-center font-mono font-bold border-r border-slate-300">{item.cantidad}</td>
                    <td className="py-1.5 px-2 font-bold uppercase border-r border-slate-300 leading-snug">
                      <div>
                        {item.equipo
                          ? formatEquipmentFullName(item.equipo, {
                              fallback: item.descripcion,
                              includeCode: true,
                            })
                          : item.descripcion}
                      </div>
                      {(item.equipo?.categoria?.nombre || (item.equipo as any)?.categoriaNombre) && (
                        <div className="text-[8px] text-slate-500 font-normal lowercase first-letter:uppercase">
                          Grupo: {item.equipo?.categoria?.nombre || (item.equipo as any)?.categoriaNombre}
                        </div>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-center font-mono font-bold text-[9.5px] border-r border-slate-300">
                      {formatDuracion(item.dias)} {esPorHora ? (toNum(item.dias) === 1 ? 'Hora' : 'Horas') : (toNum(item.dias) === 1 ? 'Día' : 'Días')}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono border-r border-slate-300">
                      <div>{formatCurrency(item.precioUnitario)} / {esPorHora ? 'hr' : 'día'}</div>
                      {item.nivelPrecio && item.nivelPrecio !== 'PRECIO_A' && (
                        <div className="text-[8px] text-slate-500 font-sans font-bold">
                          {item.nivelPrecio === 'PRECIO_B' ? '(Precio B)' : '(Precio C)'}
                        </div>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-500 border-r border-slate-300">{item.descuento > 0 ? `-${formatCurrency(item.descuento)}` : '-'}</td>
                    <td className="py-1.5 px-2 text-right font-mono font-black text-slate-900">{formatCurrency(item.subtotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Totales Monocromáticos */}
          <div className="flex justify-end">
            <div className="w-64 space-y-1 border border-slate-300 rounded-sm p-2 font-mono text-[9.5px]">
              <div className="flex justify-between text-slate-700 font-bold">
                <span>SUBTOTAL BRUTO:</span>
                <span>{formatCurrency(subtotalBruto)}</span>
              </div>
              {totalDescuentoItems > 0 && (
                <div className="flex justify-between text-slate-700 font-bold">
                  <span>DESC. POR PRODUCTO:</span>
                  <span>-{formatCurrency(totalDescuentoItems)}</span>
                </div>
              )}
              {descuentoGlobal > 0 && (
                <div className="flex justify-between text-slate-700 font-bold">
                  <span>DESCUENTO GLOBAL:</span>
                  <span>-{formatCurrency(descuentoGlobal)}</span>
                </div>
              )}
              {(totalDescuentoItems > 0 || descuentoGlobal > 0) && (
                <div className="flex justify-between text-slate-900 font-bold border-t border-slate-200 pt-0.5">
                  <span>SUBTOTAL NETO:</span>
                  <span>{formatCurrency(subtotalNeto)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-700 font-bold">
                <span>
                  {(quotation.aplicaIva ?? (Number(quotation.iva || 0) > 0 || Number(quotation.subtotal || 0) === 0))
                    ? 'IVA (15%):'
                    : 'IVA (Sin IVA):'}
                </span>
                <span>{formatCurrency(quotation.iva)}</span>
              </div>
              <div className="print-total-row flex justify-between text-xs text-white font-black bg-slate-900 p-1.5 rounded-sm mt-0.5 print:bg-slate-200 print:text-black print:border-t-2 print:border-slate-900">
                <span>TOTAL GENERAL:</span>
                <span>{formatCurrency(quotation.total)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Condiciones */}
        {quotation.condiciones && (
          <div className="mt-4 p-2.5 bg-slate-50 border border-slate-300 rounded-sm">
            <h3 className="text-[8.5px] font-black text-slate-700 uppercase tracking-wider mb-0.5">
              CONDICIONES Y NOTAS COMERCIALES
            </h3>
            <p className="text-[9.5px] text-slate-700 whitespace-pre-wrap leading-relaxed font-medium">
              {quotation.condiciones}
            </p>
          </div>
        )}

        {docCompany.notaPieDocumento && (
          <div className="mt-2 px-2.5 py-1.5 border-t border-slate-200 text-[9px] text-slate-600 whitespace-pre-wrap">
            {docCompany.notaPieDocumento}
          </div>
        )}

        </div>

        {/* Firmas Protegidas contra Saltos de Página */}
        <div className="signature-section avoid-break mt-auto pt-24 pb-2 grid grid-cols-2 gap-8 px-6">
          <div className="text-center">
            <div className="border-t-2 border-slate-400 pt-1.5 text-[9.5px] font-bold text-slate-700 uppercase tracking-wider">
              FIRMA ACEPTACIÓN CLIENTE
            </div>
            <p className="text-[8.5px] text-slate-500 mt-0.5">Nombre, Firma y Sello de Conforme</p>
          </div>
          <div className="text-center">
            <div className="border-t-2 border-slate-400 pt-1.5 text-[9.5px] font-bold text-slate-700 uppercase tracking-wider">
              FIRMA ASESOR COMERCIAL
            </div>
            <p className="text-[8.5px] text-slate-500 mt-0.5">Por {quotation.empresa?.nombre || 'BM Construcciones'}</p>
          </div>
        </div>

        </div>

      </div>
      
    </div>
  );
};
