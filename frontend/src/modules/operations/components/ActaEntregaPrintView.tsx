import React, { useState } from 'react';
import { PrintToolbar } from '../../../shared/components/PrintToolbar';
import { rentalCalendarDay } from '../../contracts/utils/cutPricing';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { useCompanyProfile } from '../../../shared/hooks/useCompanyProfile';
import { resolveDocumentCompany } from '../../../shared/services/company.api';

interface ActaEntregaPrintViewProps {
  despacho?: any;
  contrato?: any;
  actaData?: {
    fecha: string;
    hora: string;
    ampm: 'AM' | 'PM';
    entregadoPor: string;
    recibidoPor: string;
    cedula: string;
    contratoNo: string;
    fechaInicioPactada?: string;
    fechaFinPactada?: string;
    observaciones: string;
    items: Array<{
      itemNum: string | number;
      cant: string | number;
      descripcion: string;
      horas: string;
      combustible: string;
    }>;
  };
  onBack: () => void;
}

export const ActaEntregaPrintView: React.FC<ActaEntregaPrintViewProps> = ({ despacho, contrato, actaData, onBack }) => {
  const companyProfile = useCompanyProfile();
  const docCompany = resolveDocumentCompany(companyProfile);
  const [zoom, setZoom] = useState<100 | 125>(100);
  const handlePrint = () => {
    window.print();
  };

  // 1. Deserializar metadata guardada de forma permanente en actaEntregaData o comentarios
  let parsedMeta: any = null;
  try {
    if (despacho?.actaEntregaData) {
      parsedMeta = typeof despacho.actaEntregaData === 'string' ? JSON.parse(despacho.actaEntregaData) : despacho.actaEntregaData;
    } else if (despacho?.comentarios && typeof despacho.comentarios === 'string' && despacho.comentarios.startsWith('{')) {
      parsedMeta = JSON.parse(despacho.comentarios);
    }
  } catch {
    parsedMeta = null;
  }

  // 2. Datos auto-rellenados del sistema
  const defaultClient = despacho?.contrato?.cliente?.nombre || despacho?.contrato?.cliente?.razonSocial || contrato?.cliente?.nombre || contrato?.cliente?.razonSocial || '';
  const defaultRfc = despacho?.contrato?.cliente?.rfc || despacho?.contrato?.cliente?.cedula || (contrato?.cliente as any)?.cedula || contrato?.cliente?.rfc || 'N/A';
  const defaultContratoCode = despacho?.contrato?.codigo || contrato?.codigo || 'N/A';
  const defaultSerialNo =
    parsedMeta?.serialNo ||
    parsedMeta?.folio ||
    despacho?.codigo ||
    (despacho?.id ? despacho.id.slice(0, 8).toUpperCase() : '000001');
  
  const rawItems = despacho?.items || contrato?.items || [];
  const initialItems = rawItems.length > 0 ? rawItems.map((it: any, idx: number) => {
    const fuelReading = it.inspeccionesSalida?.[0]?.combustible || it.combustible || (
      it.equipo?.tipoMedicionCombustible && it.equipo?.tipoMedicionCombustible !== 'NO_APLICA' ? '100%' : 'N/A'
    );
    const horo = it.horometroInicial !== undefined && it.horometroInicial !== null
      ? it.horometroInicial
      : (it.horometroSalida !== undefined && it.horometroSalida !== null
        ? it.horometroSalida
        : (it.equipo?.horometro ?? 0));
    return {
      itemNum: `0${idx + 1}`,
      cant: it.cantidad || 1,
      descripcion: formatEquipmentFullName(
        it.equipo || { modelo: it.modelo, descripcion: it.descripcion, numeroSerie: it.numeroSerie },
        { fallback: 'EQUIPO DE CONSTRUCCIÓN', includeCode: true, includeSerial: true },
      ),
      horas: isNaN(Number(horo)) ? '0.00' : Number(horo).toFixed(2),
      combustible: fuelReading || 'N/A'
    };
  }) : [
    { itemNum: '01', cant: '1', descripcion: 'EQUIPO DE CONSTRUCCIÓN', horas: '0.00', combustible: 'N/A' }
  ];

  const getInitialTimeState = () => {
    const rawDate = despacho?.fechaDespacho || despacho?.createdAt;
    const d = rawDate ? new Date(rawDate) : new Date();
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const isPm = hours >= 12;
    hours = hours % 12;
    hours = hours ? hours : 12;
    const hoursStr = hours.toString().padStart(2, '0');
    return {
      formattedHora: `${hoursStr}:${minutes}`,
      detectedAmpm: (isPm ? 'PM' : 'AM') as 'AM' | 'PM'
    };
  };

  const formatNicaraguaDate = (val?: string | null): string => {
    if (!val) return '';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(val)) return val;
    try {
      const d = new Date(val);
      if (isNaN(d.getTime())) return val;
      return new Intl.DateTimeFormat('es-NI', {
        timeZone: 'America/Managua',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(d);
    } catch {
      return val;
    }
  };

  const initialTime = getInitialTimeState();

  // 3. Valores definitivos preparados en Salida o recuperados del despacho persistido
  const rawFecha = (
    actaData?.fecha ||
    parsedMeta?.fecha ||
    parsedMeta?.fechaEntrega ||
    despacho?.fechaDespacho ||
    despacho?.createdAt ||
    new Date().toISOString()
  );
  const fecha = formatNicaraguaDate(rawFecha);
  const hora = actaData?.hora || parsedMeta?.hora || parsedMeta?.horaEntrega || initialTime.formattedHora;
  const ampm = (actaData?.ampm || parsedMeta?.ampm || parsedMeta?.ampmEntrega || initialTime.detectedAmpm) as 'AM' | 'PM';
  const entregadoPor = actaData?.entregadoPor || parsedMeta?.entregadoPor || despacho?.operadorNombre || despacho?.despachadoPor || 'BM Construcciones / Almacén';
  const recibidoPor = actaData?.recibidoPor || parsedMeta?.recibidoPor || defaultClient;
  const cedula = actaData?.cedula || parsedMeta?.cedula || defaultRfc;
  const contratoNo = actaData?.contratoNo || parsedMeta?.contratoNo || defaultContratoCode;
  const items = actaData?.items || parsedMeta?.items || initialItems;
  const observaciones = (
    actaData?.observaciones ||
    parsedMeta?.observaciones ||
    (despacho?.comentarios && !despacho.comentarios.startsWith('{') ? despacho.comentarios : null) ||
    'Equipo entregado en perfecto estado de funcionamiento y limpieza.'
  );
  const plannedStart = actaData?.fechaInicioPactada || parsedMeta?.fechaInicioPactada || contrato?.fechaInicio || despacho?.contrato?.fechaInicio;
  const plannedEnd = actaData?.fechaFinPactada || parsedMeta?.fechaFinPactada || contrato?.fechaFinPactada || contrato?.fechaFin || despacho?.contrato?.fechaFinPactada || despacho?.contrato?.fechaFin;
  const plannedDays = plannedStart && plannedEnd
    ? Math.max(0, Math.round((rentalCalendarDay(plannedEnd) - rentalCalendarDay(plannedStart)) / 86400000))
    : 0;
  const plannedDate = (value?: string) => value
    ? new Intl.DateTimeFormat('es-NI', {
        timeZone: 'America/Managua', day: '2-digit', month: '2-digit', year: 'numeric',
      }).format(new Date(value))
    : '';

  return (
    <div className="bg-[#F1F5F9] min-h-screen py-8 px-4 print:bg-white print:p-0 print:m-0 animate-fadeIn font-sans w-full">
      <style>{`
        @media print {
          @page {
            size: letter portrait;
            margin: 8mm 10mm;
          }
          html, body, #root, #root > div, main, div {
            background: white !important;
            background-color: white !important;
            box-shadow: none !important;
            text-shadow: none !important;
            font-size: 9px !important;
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
          input, textarea, select {
            border: none !important;
            background: transparent !important;
            outline: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            appearance: none !important;
            -webkit-appearance: none !important;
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
            zoom: 1 !important;
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
          }
        }
      `}</style>

      <PrintToolbar onBack={onBack} onPrint={handlePrint} zoom={zoom} onZoomChange={setZoom} />

      {/* FORMATO FÍSICO OFICIAL BM CONSTRUCCIONES */}
      <div style={{ zoom: zoom / 100 }} className="max-w-[216mm] mx-auto bg-white border border-slate-400 p-6 shadow-sm print-container print:text-[13px] print:text-[9px] print:border-none print:shadow-none print:p-0 print:m-0 text-slate-900 space-y-2.5 rounded-sm">
        
        {/* Encabezado Principal BM CONSTRUCCIONES */}
        <div className="text-center space-y-0.5 border-b border-slate-800 pb-2">
          <h1 className="text-lg font-black italic tracking-wide text-slate-900 font-serif uppercase">{docCompany.nombre}</h1>
          {docCompany.eslogan && (
            <p className="text-[13px] print:text-[8.5px] font-extrabold tracking-tight uppercase text-slate-800">
              {docCompany.eslogan}
            </p>
          )}
          {docCompany.representanteLegal && (
            <p className="text-[13px] print:text-[9.5px] font-bold text-slate-900">
              {docCompany.representanteLegal}
            </p>
          )}
          <p className="text-[13px] print:text-[8.5px] font-medium text-slate-700">
            * Revolvedoras * Vibradores * Compactadoras * Generadores de Energía
          </p>
          {(docCompany.telefono || docCompany.email) && (
            <p className="text-[13px] print:text-[8.5px] font-medium text-slate-700">
              {[
                docCompany.telefono ? `Tel.: ${docCompany.telefono}` : '',
                docCompany.email ? `Correo: ${docCompany.email}` : '',
              ]
                .filter(Boolean)
                .join(' • ')}
            </p>
          )}
          {(docCompany.direccion || docCompany.licenciaMti) && (
            <p className="text-[13px] print:text-[8px] font-medium text-slate-600 pt-0.5">
              {[
                docCompany.direccion ? `Dirección: ${docCompany.direccion}` : '',
                docCompany.licenciaMti || '',
              ]
                .filter(Boolean)
                .join(' • ')}
            </p>
          )}
        </div>

        {/* Título de Documento y Folio Secuencial */}
        <div className="flex justify-between items-center pt-0.5 border-b-2 border-slate-900 pb-1.5">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
            {parsedMeta?.titulo || (parsedMeta?.tipoActa === 'SUSTITUCION' ? 'ACTA OFICIAL DE SUSTITUCIÓN DE EQUIPO' : 'ACTA DE ENTREGA')}
          </h2>
          <div className="text-xs font-mono font-semibold text-precision-neutral-dark">
            N° <span className="text-precision-neutral-dark">{defaultSerialNo}</span>
          </div>
        </div>

        {/* Campos del Acta con Líneas y Formato Oficial */}
        <div className="text-[13px] print:text-[9.5px] space-y-1.5 font-medium text-slate-800">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1 shrink-0">
              <span className="font-bold">Fecha:</span>
              <span className="font-mono font-bold border-b border-slate-400 px-2 py-0 w-28 inline-block">
                {fecha}
              </span>
            </div>
            
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-bold">Hora:</span>
              <span className="font-mono font-bold border-b border-slate-400 px-2 py-0 w-20 inline-block text-center">
                {hora}
              </span>
              <div className="flex items-center gap-2 text-[13px] print:text-[9.5px] font-bold ml-2">
                <label className="flex items-center gap-1">
                  <span>AM</span>
                  <input
                    type="checkbox"
                    checked={ampm === 'AM'}
                    readOnly
                    disabled
                    className="w-3 h-3 accent-slate-900"
                  />
                </label>
                <label className="flex items-center gap-1">
                  <span>PM</span>
                  <input
                    type="checkbox"
                    checked={ampm === 'PM'}
                    readOnly
                    disabled
                    className="w-3 h-3 accent-slate-900"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-bold shrink-0">Entregado por:</span>
            <span className="font-bold text-slate-900 border-b border-slate-400 w-full uppercase px-1 py-0 block">
              {entregadoPor}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-bold shrink-0">Recibido por:</span>
            <span className="font-bold text-slate-900 border-b border-slate-400 w-full uppercase px-1 py-0 block">
              {recibidoPor}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 w-1/2">
              <span className="font-bold shrink-0">Cédula de Identidad No:</span>
              <span className="font-mono font-bold text-slate-900 border-b border-slate-400 w-full px-1 py-0 block">
                {cedula}
              </span>
            </div>
            <div className="flex items-center gap-2 w-1/2 justify-end">
              <span className="font-bold shrink-0">Contrato No:</span>
              <span className="font-mono font-bold text-slate-900 border-b border-slate-400 w-full px-1 py-0 text-right block">
                {contratoNo}
              </span>
            </div>
          </div>
        </div>

        {/* Período pactado que sirve como referencia inmutable al retorno */}
        <div className="grid grid-cols-3 gap-2 border border-slate-400 bg-slate-50 p-1.5 text-[13px] print:text-[9px] avoid-break">
          <div><span className="font-bold uppercase block">Inicio previsto</span><span className="font-mono">{plannedDate(plannedStart)}</span></div>
          <div><span className="font-bold uppercase block">Retorno previsto</span><span className="font-mono">{plannedDate(plannedEnd)}</span></div>
          <div><span className="font-bold uppercase block">Tiempo contratado</span><span className="font-mono">{plannedDays} día(s)</span></div>
        </div>

        {/* Rejilla de Tabla Exacta Oficial */}
        <div className="pt-1">
          <table className="w-full border-collapse border border-slate-800 text-[13px] print:text-[9px]">
            <thead>
              <tr className="bg-slate-800 text-white font-black text-[13px] print:text-[8.5px] print:bg-slate-100 print:text-black uppercase">
                <th className="border border-slate-800 p-1 text-center w-10">ÍTEM</th>
                <th className="border border-slate-800 p-1 text-center w-12">CANT</th>
                <th className="border border-slate-800 p-1 text-left">DESCRIPCIÓN</th>
                <th className="border border-slate-800 p-1 text-center w-20">HORAS</th>
                <th className="border border-slate-800 p-1 text-center w-24">COMBUSTIBLE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-900">
              {items.map((row: any, idx: number) => (
                <tr key={idx} className="h-6">
                  <td className="border border-slate-800 p-1 text-center font-mono font-bold">
                    {row.itemNum || `0${idx + 1}`}
                  </td>
                  <td className="border border-slate-800 p-1 text-center font-mono font-bold">
                    {row.cant}
                  </td>
                  <td className="border border-slate-800 p-1 font-bold uppercase leading-tight">
                    {row.descripcion}
                  </td>
                  <td className="border border-slate-800 p-1 text-center font-mono font-bold">
                    {row.horas}
                  </td>
                  <td className="border border-slate-800 p-1 text-center font-bold uppercase font-mono text-[13px] print:text-[8.5px]">
                    {row.combustible}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-[7.5px] font-mono text-slate-500 text-right pt-0.5">
            10 B 50J Q (2)R.A. N° 12,301 - 12,800 06/2026
          </div>
        </div>

        {/* Sección de Observaciones Oficial */}
        <div className="space-y-1 pt-1 text-[13px] print:text-[9.5px]">
          <span className="font-bold text-slate-900 uppercase">OBSERVACIONES:</span>
          <div className="w-full border-b border-slate-400 text-[13px] print:text-[9px] italic font-medium p-0.5 min-h-[2rem] leading-snug">
            {observaciones}
          </div>
        </div>

        {/* Firmas Oficiales de Entrega */}
        <div className="signature-section avoid-break grid grid-cols-2 gap-12 pt-6 text-center text-[13px] print:text-[9.5px] mt-4">
          <div className="space-y-0.5">
            <div className="border-b border-slate-800 w-3/4 mx-auto pb-3 font-mono font-bold text-slate-400">
              
            </div>
            <span className="font-bold block uppercase text-[13px] print:text-[9.5px] text-slate-900">Entregado por</span>
          </div>

          <div className="space-y-0.5">
            <div className="border-b border-slate-800 w-3/4 mx-auto pb-3 font-mono font-bold text-slate-400">
              
            </div>
            <span className="font-bold block uppercase text-[13px] print:text-[9.5px] text-slate-900">Recibido por</span>
          </div>
        </div>

      </div>
    </div>
  );
};
