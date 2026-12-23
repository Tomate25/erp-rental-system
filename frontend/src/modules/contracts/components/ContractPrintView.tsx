import React from 'react';
import type { Contract } from '../../operations/services/operations.api';
import { Printer, ArrowLeft } from 'lucide-react';
import { formatDuracion } from '../../../shared/utils/numbers';
import { duracionDeLinea, lineasSinDuracionValida } from '../utils/duracion-linea';
import { parseHistoricalContractMeta, formatHistoricalSummaryText } from '../utils/historicalContractMeta';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { useCompanyProfile } from '../../../shared/hooks/useCompanyProfile';
import { resolveDocumentCompany } from '../../../shared/services/company.api';

interface ContractPrintViewProps {
  contract: Contract;
  onBack: () => void;
}

export const ContractPrintView: React.FC<ContractPrintViewProps> = ({ contract, onBack }) => {
  const companyProfile = useCompanyProfile();
  const docCompany = resolveDocumentCompany(
    companyProfile,
    ((contract as any)?.sucursal?.empresa || (contract as any)?.empresa) as any,
  );
  const logoSrc = (docCompany as any)?.logoUrl || '/bm-logo.png';
  const handlePrint = () => {
    window.print();
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Sin fecha';
    const d = new Date(dateStr);
    return d.toLocaleDateString('es-NI', { year: 'numeric', month: '2-digit', day: '2-digit' });
  };

  const formatCurrency = (amount: number) => {
    const val = isNaN(Number(amount)) ? 0 : Number(amount);
    return `C$ ${val.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const historicalMeta = parseHistoricalContractMeta(contract.condiciones);
  const isHistoricalWithoutItems = Boolean(
    historicalMeta && (!contract.items || contract.items.length === 0),
  );

  // Cálculo de totales para el formato impreso
  // Si alguna linea no tiene una duracion valida (vacia, 0 o no numerica) NO se calcula con 1: se avisa en pantalla
  // y en el documento, y los importes dependientes se muestran como '—'.
  const lineasInvalidas = isHistoricalWithoutItems ? [] : lineasSinDuracionValida(contract.items);
  const totalesCalculables = isHistoricalWithoutItems ? true : lineasInvalidas.length === 0;
  const subtotal = isHistoricalWithoutItems
    ? 0
    : contract.items?.reduce((sum, item) => sum + (item.precioRenta * item.cantidad * duracionDeLinea(item)), 0) || 0;
  const aplicaIvaContrato = (contract.cotizacion as any)?.aplicaIva !== false;
  const iva = isHistoricalWithoutItems || !aplicaIvaContrato ? 0 : subtotal * 0.15;
  const totalGeneral = isHistoricalWithoutItems
    ? (historicalMeta?.total ?? 0)
    : subtotal + iva;
  const importe = (valor: number) => (totalesCalculables ? formatCurrency(valor) : '—');

  return (
    <div className="bg-[#F1F5F9] min-h-screen py-8 px-4 print:bg-white print:p-0 print:m-0 animate-fadeIn font-sans w-full">
      <style>{`
        @media print {
          @page {
            size: letter portrait;
            margin: 9mm;
          }
          html, body, #root, #root > div, main {
            background: white !important;
            background-color: white !important;
            box-shadow: none !important;
            text-shadow: none !important;
            font-size: 12.5px !important;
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
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            background: white !important;
            background-color: white !important;
          }
          .contract-watermark {
            position: fixed !important;
            inset: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            pointer-events: none !important;
            z-index: 0 !important;
            background: transparent !important;
          }
          .contract-watermark img {
            width: 115mm !important;
            max-width: 65% !important;
            opacity: 0.08 !important;
            object-fit: contain !important;
          }
          .contract-print-content {
            position: relative !important;
            z-index: 1 !important;
            background: transparent !important;
          }
          .contract-print-content > div,
          .contract-print-content table,
          .contract-print-content tr,
          .contract-print-content td {
            background-color: transparent !important;
          }
          .print-section-bar,
          .contract-print-content thead tr {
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
          .print-badge-dark {
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            border: 1px solid #000000 !important;
          }
        }
      `}</style>

      {/* Botones de Acción (Se ocultan al imprimir) */}
      <div className="max-w-[215mm] mx-auto mb-6 flex items-center justify-between print:hidden bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <button
          onClick={onBack}
          className="btn-precision-outline text-xs flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> Volver al Listado
        </button>

        <button
          onClick={handlePrint}
          className="btn-precision-primary bg-slate-900 text-white hover:bg-black text-xs flex items-center gap-2"
        >
          <Printer className="w-4 h-4" /> Imprimir Documento Oficial
        </button>
      </div>

      {/* HOJA DE PAPEL FÍSICA PROPORCIONADA (ESTILO VISOR PDF / CARTA) */}
      <div className="max-w-[215mm] mx-auto bg-white border border-slate-300 shadow-sm p-6 print-container print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-full rounded-sm relative overflow-hidden print:overflow-visible">
        {/* Marca de agua centrada */}
        <div
          className="contract-watermark pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
          aria-hidden="true"
        >
          <img
            src={logoSrc}
            alt=""
            className="w-[340px] max-w-[65%] opacity-[0.07] object-contain"
          />
        </div>

        <div className="contract-print-content relative z-10 space-y-3.5">
        
        {/* Encabezado Principal con Logo Oficial */}
        <div className="flex justify-between items-start gap-4 border-b-2 border-[#1D2B4E] print:border-slate-900 pb-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={logoSrc}
              alt={docCompany.nombre}
              className="h-12 sm:h-14 print:h-[14mm] w-auto object-contain shrink-0 select-none"
            />
            <div className="space-y-0.5 min-w-0">
              <h1 className="text-xl font-black tracking-tight text-slate-900 uppercase leading-tight">{docCompany.nombre}</h1>
              {docCompany.direccion && (
                <p className="text-xs text-slate-600 font-medium leading-snug">{docCompany.direccion}</p>
              )}
              <p className="text-[11px] text-slate-500 font-medium">
                {[
                  docCompany.telefono ? `Tel.: ${docCompany.telefono}` : '',
                  docCompany.rfc ? `RUC: ${docCompany.rfc}` : '',
                  docCompany.email ? `Correo: ${docCompany.email}` : '',
                ]
                  .filter(Boolean)
                  .join(' | ')}
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="print-badge-dark inline-block px-2.5 py-1 bg-slate-900 text-white text-[11px] font-black uppercase tracking-wider rounded-sm mb-0.5 print:bg-white print:text-black print:border print:border-slate-900">
              CONTRATO DE ARRENDAMIENTO
            </span>
            <div className="text-base font-mono font-black text-slate-900">
              No. <span className="text-red-600">{contract.codigo || 'CTR-2026-0001'}</span>
            </div>
            <div className="text-xs text-slate-600 font-bold mt-0.5">
              Emisión: <span className="font-mono">{formatDate(contract.fechaInicio)}</span>
            </div>
          </div>
        </div>

        {/* Ficha del Arrendatario */}
        <div className="border border-slate-300 rounded-sm text-xs divide-y divide-slate-300">
          <div className="grid grid-cols-3 divide-x divide-slate-300 bg-slate-50/50">
            <div className="p-2 col-span-2 space-y-0.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">ARRENDATARIO / RAZÓN SOCIAL</span>
              <span className="font-black text-sm text-slate-900 block uppercase tracking-tight">{contract.cliente?.nombre || contract.cliente?.razonSocial || 'Consumidor Final'}</span>
            </div>
            <div className="p-2 col-span-1 space-y-0.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">RUC / CÉDULA DE IDENTIDAD</span>
              <span className="font-mono font-black text-slate-900 block">{(contract.cliente as any)?.rfc || (contract.cliente as any)?.ruc || '201-310789-0001B'}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-300">
            <div className="p-2 col-span-2 space-y-0.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">DIRECCIÓN / UBICACIÓN DEL PROYECTO</span>
              <span className="font-medium text-slate-800 block leading-tight">
                {historicalMeta?.ubicacion || (contract.cliente as any)?.direccion || 'MANAGUA, NICARAGUA'}
              </span>
            </div>
            <div className="p-2 col-span-1 space-y-0.5 bg-slate-50/30">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">CONTACTO DIRECTO</span>
              <span className="font-bold text-slate-900 block">{(contract.cliente as any)?.personaContacto || contract.cliente?.nombre}</span>
              <span className="font-mono text-slate-600 block text-xs">{contract.cliente?.telefono || 'No Registrado'}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-300 bg-slate-50/50 text-xs">
            <div className="p-2">
              <span className="text-[10px] font-black uppercase text-slate-500 block">FECHA DE SALIDA</span>
              <span className="font-mono font-bold text-slate-900">{formatDate(contract.fechaInicio)}</span>
            </div>
            <div className="p-2">
              <span className="text-[10px] font-black uppercase text-slate-500 block">FECHA VENCIMIENTO ESTIMADA</span>
              <span className="font-mono font-bold text-slate-900">{formatDate(contract.fechaFin)}</span>
            </div>
            <div className="p-2">
              <span className="text-[10px] font-black uppercase text-slate-500 block">ASESOR COMERCIAL</span>
              <span className="font-bold text-slate-900">
                {historicalMeta?.vendedor ||
                  ((contract.cotizacion as any)?.asesor
                    ? `${(contract.cotizacion as any).asesor.nombre} ${(contract.cotizacion as any).asesor.apellido}`.trim()
                    : 'DEPARTAMENTO DE VENTAS')}
              </span>
            </div>
          </div>
        </div>

        {/* Declaración Legal Breve */}
        <div className="border border-slate-300 p-2.5 text-[11.5px] leading-relaxed text-slate-700 text-justify bg-slate-50/40 rounded-sm space-y-0.5">
          <p>
            El Arrendatario declara recibir a satisfacción los equipos detallados a continuación y acepta los términos de uso y devolución. Ninguna promesa verbal no incluida en este documento posee validez legal.
          </p>
          <p className="font-bold text-slate-900">
            El Arrendatario asume responsabilidad total por la custodia, operación y pagos derivados del servicio contratado.
          </p>
        </div>

        {/* Descripción de Entrega de Equipos */}
        <div className="space-y-1">
          {!totalesCalculables && (
            <div role="alert" className="border-2 border-red-600 bg-red-50 p-2 text-xs text-red-800 rounded-sm">
              <p className="font-black uppercase">Aviso: no se puede calcular el total de este contrato</p>
              <p className="mt-1 font-medium">
                {lineasInvalidas.length === 1 ? 'La línea' : 'Las líneas'} {lineasInvalidas.join(', ')} no {lineasInvalidas.length === 1 ? 'tiene' : 'tienen'} una duración (días u horas) válida: está vacía, en cero o no es un número. Corrija la duración en el contrato antes de imprimir este documento.
              </p>
            </div>
          )}
          <div className="print-section-bar text-center font-black text-xs uppercase tracking-wider py-1.5 bg-slate-100 border border-slate-300 text-slate-900">
            DESCRIPCIÓN DE ENTREGA — EQUIPOS Y ACCESORIOS REGISTRADOS
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-[10.5px] font-black uppercase text-slate-700">
                <th className="border-r border-slate-300 p-2 text-center w-16">ARTÍCULO</th>
                <th className="border-r border-slate-300 p-2 text-left">DESCRIPCIÓN DE MAQUINARIA / EQUIPO</th>
                <th className="border-r border-slate-300 p-2 text-left w-28">SERIE</th>
                <th className="border-r border-slate-300 p-2 text-center w-24">DURACIÓN</th>
                <th className="border-r border-slate-300 p-2 text-right w-16">CANT.</th>
                <th className="border-r border-slate-300 p-2 text-right w-28">TARIFA (C$)</th>
                <th className="p-2 text-right w-28 font-black text-slate-900">TOTAL (C$)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-800 font-medium">
              {contract.items && contract.items.length > 0 ? (
                contract.items.map((item, idx) => {
                  const duracionVal = duracionDeLinea(item);
                  const duracionValida = Number.isFinite(duracionVal);
                  const lineTotal = item.precioRenta * item.cantidad * duracionVal;
                  const esPorHora = (item as any).tipoTarifa === 'HORA' || (item as any).tipoCobro === 'POR_HORA' || (item.equipo?.modelo || '').toUpperCase().includes('[POR HORA]');

                  return (
                    <tr key={item.id || idx} className="h-7">
                      <td className="border-r border-slate-300 p-2 text-center font-mono font-bold">{item.equipo?.codigo || `06-0${idx + 3}`}</td>
                      <td className="border-r border-slate-300 p-2 font-bold uppercase leading-snug">
                        {formatEquipmentFullName(item.equipo, {
                          fallback: (item as any).descripcion || 'EQUIPO DE CONSTRUCCIÓN Y ARRENDAMIENTO',
                        })}
                      </td>
                      <td className="border-r border-slate-300 p-2 font-mono text-[11px]">{item.equipo?.numeroSerie || 'ESTÁNDAR'}</td>
                      <td className="border-r border-slate-300 p-2 text-center font-mono font-bold text-xs">
                        {duracionValida
                          ? `${formatDuracion(duracionVal)} ${esPorHora ? (duracionVal === 1 ? 'Hora' : 'Horas') : (duracionVal === 1 ? 'Día' : 'Días')}`
                          : <span className="text-red-700 font-black">Sin duración válida</span>}
                      </td>
                      <td className="border-r border-slate-300 p-2 text-right font-mono font-bold">{item.cantidad.toFixed(2)}</td>
                      <td className="border-r border-slate-300 p-2 text-right font-mono">
                        {formatCurrency(item.precioRenta)} / {esPorHora ? 'hr' : 'día'}
                      </td>
                      <td className="p-2 text-right font-mono font-black text-slate-900">{duracionValida ? formatCurrency(lineTotal) : '—'}</td>
                    </tr>
                  );
                })
              ) : isHistoricalWithoutItems && historicalMeta ? (
                <tr className="h-8">
                  <td className="border-r border-slate-300 p-2 text-center font-mono font-bold">
                    ACTA-{historicalMeta.acta}
                  </td>
                  <td className="border-r border-slate-300 p-2 font-bold uppercase leading-snug" colSpan={2}>
                    REGISTRO HISTÓRICO DE ARRENDAMIENTO ({historicalMeta.tipo}) —{' '}
                    {historicalMeta.proyecto || 'Sin desglose individual de equipos en archivo histórico'}
                    {historicalMeta.ubicacion ? ` · Ubicación: ${historicalMeta.ubicacion}` : ''}
                    {historicalMeta.facturaProlongo ? ` · Prórroga: ${historicalMeta.facturaProlongo}` : ''}
                  </td>
                  <td className="border-r border-slate-300 p-2 text-center font-bold">
                    {historicalMeta.condicionPago || '—'}
                  </td>
                  <td className="border-r border-slate-300 p-2 text-right font-mono font-bold">—</td>
                  <td className="border-r border-slate-300 p-2 text-right font-mono">—</td>
                  <td className="p-2 text-right font-mono font-black text-slate-900">
                    {formatCurrency(historicalMeta.total ?? 0)}
                  </td>
                </tr>
              ) : (
                <tr className="h-8">
                  <td className="border-r border-slate-300 p-2 text-center text-slate-500 italic" colSpan={7}>
                    Sin equipos registrados en este contrato.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Observaciones y Resumen Financiero */}
        <div className="grid grid-cols-3 gap-3 pt-0.5">
          <div className="col-span-2 border border-slate-300 p-2.5 text-[11.5px] space-y-1 rounded-sm">
            <span className="font-black block uppercase text-[10px] text-slate-500 tracking-wider">OBSERVACIONES / CONDICIONES DE ENTREGA:</span>
            <p className="text-[11.5px] text-slate-700 font-medium italic leading-relaxed">
              {historicalMeta
                ? formatHistoricalSummaryText(historicalMeta)
                : contract.condiciones || 'El equipo se entrega inspeccionado, limpio y en óptimo estado de operación. Se requiere devolución bajo las mismas condiciones.'}
            </p>
          </div>

          <div className="col-span-1 border border-slate-300 rounded-sm text-xs divide-y divide-slate-200 font-mono">
            <div className="p-2 flex justify-between">
              <span className="font-bold text-slate-600">SUB TOTAL:</span>
              <span className="font-black text-slate-900">{isHistoricalWithoutItems ? '—' : importe(subtotal)}</span>
            </div>
            <div className="p-2 flex justify-between text-slate-500">
              <span>DESCUENTO:</span>
              <span>{isHistoricalWithoutItems ? '—' : 'C$ 0.00'}</span>
            </div>
            <div className="p-2 flex justify-between">
              <span className="font-bold text-slate-600">{aplicaIvaContrato ? 'IVA (15%):' : 'IVA (Sin IVA):'}</span>
              <span className="font-bold text-slate-900">{isHistoricalWithoutItems ? '—' : importe(iva)}</span>
            </div>
            <div className="print-total-row p-2 flex justify-between bg-slate-900 text-white text-sm font-black print:bg-slate-200 print:text-black print:border-t-2 print:border-slate-900">
              <span>TOTAL GENERAL:</span>
              <span>{importe(totalGeneral)}</span>
            </div>
          </div>
        </div>

        {/* Firmas de Conformidad */}
        <div className="signature-section avoid-break grid grid-cols-2 gap-12 pt-10 text-center text-xs mt-6">
          <div className="space-y-0.5">
            <div className="border-b-2 border-slate-400 w-3/4 mx-auto pb-4 font-mono text-slate-400">
              
            </div>
            <span className="font-black block uppercase text-xs text-slate-900">ENTREGADO POR</span>
            <span className="text-[10.5px] text-slate-500 block">BM Construcciones</span>
          </div>

          <div className="space-y-0.5">
            <div className="border-b-2 border-slate-400 w-3/4 mx-auto pb-4 font-mono text-slate-400">
              
            </div>
            <span className="font-black block uppercase text-xs text-slate-900">RECIBIDO CONFORME (ARRENDATARIO)</span>
            <span className="text-[10.5px] text-slate-500 block">NOMBRE, FIRMA Y SELLO DE RECIBIDO</span>
          </div>
        </div>

        </div>

      </div>

    </div>
  );
};
