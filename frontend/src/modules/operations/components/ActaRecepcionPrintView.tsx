import React, { useState } from 'react';
import { PrintToolbar } from '../../../shared/components/PrintToolbar';
import { calculateReturnTiming, returnClassificationLabel } from '../utils/returnTiming';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import { useCompanyProfile } from '../../../shared/hooks/useCompanyProfile';
import { resolveDocumentCompany } from '../../../shared/services/company.api';

interface Props {
  retorno?: any;
  contrato?: any;
  onBack: () => void;
}

const showDate = (value?: string) =>
  value ? new Intl.DateTimeFormat('es-NI', { timeZone: 'America/Managua', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value)) : '';

const showTime = (value?: string) =>
  value ? new Intl.DateTimeFormat('es-NI', { timeZone: 'America/Managua', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(value)) : '';

const money = (value: unknown) =>
  `C$ ${Number(value || 0).toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const settlementMoney = (settlement: any, field: string) => {
  if (settlement && settlement[field] !== undefined && settlement[field] !== null) {
    return money(settlement[field]);
  }
  return 'Pendiente de cálculo oficial';
};

const condition = (value?: string) => ({ BUENO: 'Buen estado', DESGASTE_NORMAL: 'Desgaste normal', DANADO: 'Dañado' }[value || ''] || '—');
const functionState = (value?: string) => ({ FUNCIONA: 'Funciona', NO_FUNCIONA: 'No funciona', NO_VERIFICADO: 'No verificado' }[value || ''] || '—');

const destinationLabel = (item: any) => {
  if (item.destinoEquipo === 'EN_OBRA_PENDIENTE' || ((item.cantidadRetornada === 0 || item.cantidadRetornada === '0') && !item.cantidadPerdida)) {
    return 'En Obra (Pend.)';
  }
  const requiresMaintenance = item.daniosDetectados ||
    (item.inspeccionesDanio || []).length > 0 ||
    item.inspeccionEstado?.estadoFisico === 'DANADO' ||
    item.inspeccionEstado?.funcionamiento === 'NO_FUNCIONA' ||
    Number(item.cantidadDañada || 0) > 0;
  const dest = item.cantidadPerdida ? 'FUERA_DE_SERVICIO' : requiresMaintenance ? 'MANTENIMIENTO' : 'DISPONIBLE';
  switch (dest) {
    case 'DISPONIBLE': return 'Disponible';
    case 'MANTENIMIENTO': return 'Taller / Mant.';
    case 'FUERA_DE_SERVICIO': return 'Baja / Pérdida';
    default: return dest;
  }
};

export const ActaRecepcionPrintView: React.FC<Props> = ({ retorno, contrato, onBack }) => {
  const companyProfile = useCompanyProfile();
  const docCompany = resolveDocumentCompany(companyProfile);
  const actualContract = retorno?.contrato || contrato;

  let actaMeta: any = {};
  try {
    if (typeof retorno?.actaRetornoData === 'string') {
      actaMeta = JSON.parse(retorno.actaRetornoData);
    } else if (retorno?.actaRetornoData) {
      actaMeta = retorno.actaRetornoData;
    }
  } catch {
    actaMeta = {};
  }

  let rawItems: any[] = [];
  if (retorno?.items && retorno.items.length > 0) {
    rawItems = retorno.items;
  } else if (actaMeta?.items && actaMeta.items.length > 0) {
    rawItems = actaMeta.items;
  } else if (actualContract?.items && actualContract.items.length > 0) {
    rawItems = actualContract.items.map((ci: any) => ({
      id: ci.id,
      equipoId: ci.equipoId,
      cantidadRetornada: ci.cantidad || 1,
      cantidadDespachada: ci.cantidad || 1,
      equipo: ci.equipo,
      nombreEquipo: formatEquipmentFullName(ci.equipo, { fallback: 'Equipo menor', includeCode: true }),
      numeroSerie: ci.equipo?.numeroSerie || '',
      horometroInicial: ci.horometroInicial ?? ci.equipo?.horometro ?? 0,
      horometroFinal: ci.equipo?.horometro ?? ci.horometroInicial ?? 0,
      horasCalculadas: 0,
      combustibleRetorno: 'Lleno',
      destinoEquipo: 'DISPONIBLE'
    }));
  }

  // Retorno parcial: filtrar solo las unidades efectivamente recibidas o reportadas como pérdida
  const receivedItems = rawItems.filter((item: any) =>
    (Number(item.cantidadRetornada) || 0) > 0 || (Number(item.cantidadPerdida) || 0) > 0 || (Number(item.cantidad) || 0) > 0
  );
  const items: any[] = receivedItems.length > 0 ? receivedItems : rawItems;

  const reference = retorno?.codigo || (retorno?.id ? retorno.id.slice(0, 8).toUpperCase() : '') || 'REC-0001';
  const receiptDate = retorno?.fechaDevolucion || retorno?.createdAt || new Date().toISOString();
  const fallback = actualContract ? calculateReturnTiming(actualContract, receiptDate) : null;
  const settlement = retorno?.liquidacionRetorno || retorno?.liquidacionCierre || retorno?.liquidacion;
  const daysContracted = settlement?.diasPactados ?? fallback?.contractedDays ?? 0;
  const daysCharged = settlement?.diasCobrados ?? fallback?.effectiveDays ?? 0;
  const daysEarly = settlement?.diasAnticipados ?? (fallback?.classification === 'ANTICIPADO' ? fallback.differenceDays : 0);
  const isEarly = Boolean(retorno?.esRetornoAnticipado ?? daysEarly > 0);
  const observations = items.flatMap((item) => [item.inspeccionEstado?.observaciones, item.descripcionDanios].filter(Boolean)).join(' · ');

  const [zoom, setZoom] = useState<100 | 125>(100);
  return (
    <div className="min-h-screen bg-slate-100 p-5 print:bg-white print:p-0 text-slate-900">
      <style>{`@media print {
        @page { size: letter portrait; margin: 8mm 10mm; }
        .reception-controls { display: none !important; }
        .reception-sheet, .reception-annex { zoom: 1 !important; }
        .reception-sheet { box-shadow: none !important; border: 0 !important; padding: 0 !important; page-break-inside: avoid !important; break-inside: avoid !important; }
        .signature-block { page-break-inside: avoid !important; break-inside: avoid !important; }
        .reception-annex { page-break-before: always !important; break-before: page !important; }
      }`}</style>

      <PrintToolbar onBack={onBack} onPrint={() => window.print()} zoom={zoom} onZoomChange={setZoom} printDisabled={!retorno} />

      {!retorno && (
        <p className="reception-controls max-w-6xl mx-auto p-4 bg-amber-50 rounded-xl text-sm mb-4">
          Guarda el retorno antes de imprimir el acta oficial definitiva.
        </p>
      )}

      {/* Hoja Principal: Acta de Retorno y Recepción */}
      <article style={{ zoom: zoom / 100 }} className="reception-sheet max-w-[216mm] mx-auto bg-white shadow-lg border border-slate-300 p-6 text-[13px] print:text-[9.5px]">
        <header className="text-center leading-tight mb-3">
          <h1 className="font-serif italic text-lg font-black tracking-wide uppercase">{docCompany.nombre}</h1>
          {docCompany.eslogan && (
            <p className="text-[13px] print:text-[8.5px] font-extrabold uppercase text-slate-800">{docCompany.eslogan}</p>
          )}
          {docCompany.representanteLegal && (
            <p className="text-[13px] print:text-[9px] font-bold text-slate-900">{docCompany.representanteLegal}</p>
          )}
          {(docCompany.telefono || docCompany.email) && (
            <p className="text-[13px] print:text-[8px] text-slate-600">
              {[
                docCompany.telefono ? `Tel.: ${docCompany.telefono}` : '',
                docCompany.email ? `Correo: ${docCompany.email}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {(docCompany.direccion || docCompany.licenciaMti) && (
            <p className="text-[13px] print:text-[8px] text-slate-600">
              {[
                docCompany.direccion ? `Dirección: ${docCompany.direccion}` : '',
                docCompany.licenciaMti || '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </header>

        <div className="flex justify-between items-end mb-3 border-b-2 border-black pb-1.5">
          <span className={`px-1.5 py-0.5 border font-black text-[13px] print:text-[9px] ${isEarly ? 'border-emerald-700 text-emerald-800 bg-emerald-50' : 'border-slate-500'}`}>
            {isEarly ? `RETORNO ANTICIPADO · ${daysEarly} DÍA(S) ANTES` : fallback ? returnClassificationLabel(fallback).toUpperCase() : 'RETORNO CONTRATUAL'}
          </span>
          <h2 className="font-black text-sm tracking-wider">ACTA DE RETORNO Y RECEPCIÓN FÍSICA</h2>
          <span className="font-bold text-xs font-mono">N.º {reference}</span>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-1 mb-3 text-[13px] print:text-[9px]">
          <div><b>Recepción física:</b> {showDate(receiptDate)} {showTime(receiptDate) ? `· ${showTime(receiptDate)}` : ''}</div>
          <div><b>Contrato N.º:</b> {actualContract?.codigo || 'N/A'}</div>
          <div><b>Cliente / Razón Social:</b> {actualContract?.cliente?.nombre || actualContract?.cliente?.razonSocial || 'N/A'}</div>
          <div><b>Cédula / RUC Arrendatario:</b> {actualContract?.cliente?.rfc || actualContract?.cliente?.cedula || 'N/A'}</div>
          <div><b>Entregado por:</b> {retorno?.entregadoPor || actaMeta?.entregadoPor || actualContract?.cliente?.nombre || ''}</div>
          <div><b>Recibido por (Almacén BM):</b> {retorno?.recibidoPor || actaMeta?.recibidoPor || 'Almacén BM Construcciones'}</div>
          <div><b>Cédula quien entrega:</b> {retorno?.cedulaEntregante || actaMeta?.cedulaEntregante || actualContract?.cliente?.cedula || actualContract?.cliente?.rfc || 'N/A'}</div>
          <div><b>Motivo del retorno:</b> {actaMeta?.motivoRetorno || (isEarly ? 'Finalización anticipada de trabajos' : 'Vencimiento natural de contrato')}</div>
        </div>

        {/* Comparativa de Vigencia y Días Contratados / Usados / Anticipados */}
        <div className="grid grid-cols-6 border border-black mb-3 text-center text-[13px] print:text-[8.5px]">
          <div className="p-1 border-r border-black">
            <b className="block uppercase text-[7.5px] text-slate-600">Inicio pactado</b>
            <span>{showDate(settlement?.fechaInicioCobro || actualContract?.fechaInicio)}</span>
          </div>
          <div className="p-1 border-r border-black">
            <b className="block uppercase text-[7.5px] text-slate-600">Retorno previsto</b>
            <span>{showDate(settlement?.fechaFinPactada || actualContract?.fechaFinPactada || actualContract?.fechaFin)}</span>
          </div>
          <div className="p-1 border-r border-black">
            <b className="block uppercase text-[7.5px] text-slate-600">Retorno real</b>
            <span>{showDate(receiptDate)}</span>
          </div>
          <div className="p-1 border-r border-black">
            <b className="block uppercase text-[7.5px] text-slate-600">Días pactados</b>
            <b>{daysContracted} día(s)</b>
          </div>
          <div className="p-1 border-r border-black">
            <b className="block uppercase text-[7.5px] text-slate-600">Días cobrados</b>
            <b>{daysCharged} día(s)</b>
          </div>
          <div className="p-1">
            <b className="block uppercase text-[7.5px] text-slate-600">Días anticipados</b>
            <b className={daysEarly > 0 ? 'text-emerald-700' : ''}>{daysEarly > 0 ? `${daysEarly} día(s)` : '0 (A fecha)'}</b>
          </div>
        </div>

        {/* Rejilla de Equipos Retornados con Horómetros, Combustible y Destino */}
        <table className="w-full border-collapse border border-black text-[13px] print:text-[9px]">
          <thead className="bg-slate-800 text-white print:bg-white print:text-black">
            <tr>
              <th className="border border-black p-1 w-10 text-center text-[13px] print:text-[8.5px]">ÍTEM</th>
              <th className="border border-black p-1 w-12 text-center text-[13px] print:text-[8.5px]">CANT.</th>
              <th className="border border-black p-1 text-left text-[13px] print:text-[8.5px]">DESCRIPCIÓN Y SERIE</th>
              <th className="border border-black p-1 w-20 text-center text-[13px] print:text-[8.5px]">HORÓMETRO INICIAL</th>
              <th className="border border-black p-1 w-20 text-center text-[13px] print:text-[8.5px]">HORÓMETRO FINAL</th>
              <th className="border border-black p-1 w-16 text-center text-[13px] print:text-[8.5px]">USO (HRS)</th>
              <th className="border border-black p-1 w-20 text-center text-[13px] print:text-[8.5px]">COMBUSTIBLE</th>
              <th className="border border-black p-1 w-24 text-center text-[13px] print:text-[8.5px]">DESTINO EQUIPO</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => {
              const contractItem = actualContract?.items?.find((candidate: any) => candidate.equipoId === item.equipoId);
              const initial = item.horometroInicial ?? contractItem?.horometroInicial ?? item.equipo?.horometro ?? Math.max(0, Number(item.horometroFinal || 0) - Number(item.horasCalculadas || item.horasTrabajadas || 0));
              const finalH = item.horometroFinal ?? item.equipo?.horometro ?? initial;
              const usage = item.horasTrabajadas ?? item.horasCalculadas ?? (finalH !== undefined && finalH !== '' && initial !== undefined ? Math.max(0, Number(finalH) - Number(initial)) : 'N/A');
              return (
                <tr key={item.id || index}>
                  <td className="border border-black p-1 text-center font-mono">{index + 1}</td>
                  <td className="border border-black p-1 text-center font-mono">{item.cantidadRetornada ?? item.cantidad ?? 1}</td>
                  <td className="border border-black p-1">
                    <span className="font-bold leading-tight block">
                      {formatEquipmentFullName(item.equipo, {
                        fallback: item.nombreEquipo || item.descripcion || 'Equipo menor',
                        includeCode: true,
                      })}
                    </span>
                    {(item.numeroSerie || item.equipo?.numeroSerie) ? <span className="block text-[13px] print:text-[8.5px] text-slate-600">S/N: {item.numeroSerie || item.equipo?.numeroSerie}</span> : ''}
                    {(item.cantidadDespachada > 1 || (contractItem?.cantidad && contractItem.cantidad > 1)) && (
                      <div className="text-[13px] print:text-[8px] text-slate-600 font-mono mt-0.5 space-y-0.5">
                        <div>
                          <span>Despachadas: <b>{item.cantidadDespachada || contractItem?.cantidad}</b></span>
                          {' · '}
                          <span className="text-emerald-900 font-black">1. Nos traen: <b>{item.cantidadRetornada ?? 1}</b> ({item.cantidadBuenEstado ?? (Number(item.cantidadRetornada) - Number(item.cantidadDañada || 0))} sanas)</span>
                          {Number(item.cantidadDañada) > 0 && (
                            <span className="text-amber-900 font-black"> · 3. A taller: <b>{item.cantidadDañada}</b></span>
                          )}
                          {Number(item.cantidadPendienteObra || item.cantidadPendiente) > 0 && (
                            <span className="text-blue-900 font-black"> · 2. En obra: <b>{item.cantidadPendienteObra || item.cantidadPendiente}</b></span>
                          )}
                          {Number(item.cantidadPerdida) > 0 && (
                            <span className="text-red-700 font-bold"> · Pérdidas: {item.cantidadPerdida}</span>
                          )}
                        </div>
                        {(item.motivoAveria || item.descripcionDanios) && (
                          <div className="text-[7.5px] text-amber-900 italic font-sans">
                            Avería reportada para taller: {item.motivoAveria || item.descripcionDanios}
                          </div>
                        )}
                      </div>
                    )}
                    {(item.cantidadDespachada <= 1 && (!contractItem?.cantidad || contractItem.cantidad <= 1)) && (
                      <div className="text-[13px] print:text-[8px] font-mono mt-0.5 space-y-0.5">
                        {Number(item.cantidadRetornada || 0) === 0 && !item.cantidadPerdida ? (
                          <span className="text-blue-900 font-black">
                            ⏳ 2. En obra (No regresó en este flete · Queda alquilado)
                          </span>
                        ) : Number(item.cantidadDañada || 0) > 0 || item.destinoEquipo === 'MANTENIMIENTO' ? (
                          <span className="text-amber-900 font-black">
                            🛠️ 3. A mantenimiento (Recibido con avería · Pasa a taller)
                          </span>
                        ) : (
                          <span className="text-emerald-900 font-black">
                            ✅ 1. Nos traen (Recibido operativo · Pasa a disponible)
                          </span>
                        )}
                        {(item.motivoAveria || item.descripcionDanios) && (
                          <div className="text-[7.5px] text-amber-900 italic font-sans">
                            Avería reportada para taller: {item.motivoAveria || item.descripcionDanios}
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="border border-black p-1 text-center font-mono">{initial !== undefined ? `${Number(initial).toFixed(1)} hrs` : 'N/A'}</td>
                  <td className="border border-black p-1 text-center font-mono">{item.horometroFinal !== undefined && item.horometroFinal !== '' ? `${Number(item.horometroFinal).toFixed(1)} hrs` : 'N/A'}</td>
                  <td className="border border-black p-1 text-center font-mono font-bold">{typeof usage === 'number' ? `+${usage.toFixed(1)} hrs` : usage}</td>
                  <td className="border border-black p-1 text-center font-mono text-[13px] print:text-[8.5px]">{item.combustibleRetorno || 'N/A'}</td>
                  <td className="border border-black p-1 text-center font-bold text-[13px] print:text-[8.5px]">{destinationLabel(item)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Observaciones */}
        <div className="border-b border-black min-h-8 py-1 mt-2 text-[13px] print:text-[9px]">
          <b>OBSERVACIONES:</b> {observations || 'Sin daños evidentes al momento de la entrega física. Equipos recibidos sujetos a revisión técnica en almacén.'}
        </div>

        {/* Constancia operativa de recepción */}
        <div className="mt-2 p-1.5 border border-black text-[13px] print:text-[8px] text-slate-700 leading-tight">
          <b>Constancia de recepción:</b> La firma de esta acta acredita la fecha y hora de entrega material del equipo a BM CONSTRUCCIONES. La liquidación económica, los daños, cualquier saldo y los documentos fiscales se determinan por separado conforme al contrato, la inspección técnica y la aprobación administrativa correspondiente.
        </div>

        {/* Bloque de Firmas Autorizadas */}
        <div className="signature-block grid grid-cols-2 gap-12 mt-6 text-center text-[13px] print:text-[9px]">
          <div>
            <div className="border-t border-black pt-1.5 font-bold uppercase">Entregado por (Cliente / Delegado)</div>
            <div className="text-slate-700">{retorno?.entregadoPor || actualContract?.cliente?.nombre || 'Nombre de quien entrega'}</div>
            {retorno?.cedulaEntregante && <div className="text-[13px] print:text-[8.5px] text-slate-500">Cédula: {retorno.cedulaEntregante}</div>}
          </div>
          <div>
            <div className="border-t border-black pt-1.5 font-bold uppercase">Recibido por (BM Construcciones)</div>
            <div className="text-slate-700">{retorno?.recibidoPor || 'Responsable de Almacén'}</div>
            <div className="text-[13px] print:text-[8.5px] text-slate-500">Control de Equipos y Maquinaria</div>
          </div>
        </div>
      </article>

      {/* Hoja Anexa: Inspección Técnica y Liquidación Económica Preliminar */}
      {items.length > 0 && (
        <article style={{ zoom: zoom / 100 }} className="reception-annex max-w-[216mm] mx-auto bg-white border border-slate-300 shadow-lg p-5 mt-4 print:mt-0 text-[13px] print:text-[9px]">
          <header className="border-b-2 border-black pb-2 mb-3">
            <h2 className="font-black text-xs uppercase tracking-wide">Anexo Técnico de Inspección y Liquidación Preliminar</h2>
            <p className="text-[13px] print:text-[8.5px] text-slate-600">Acta de Retorno N.º {reference} · Contrato {actualContract?.codigo || ''} · Cliente: {actualContract?.cliente?.nombre || ''}</p>
          </header>

          {/* Checklist de Inspección por Equipo */}
          <section className="space-y-3">
            <h3 className="text-[13px] print:text-[9.5px] font-black uppercase text-slate-800 tracking-wider">1. Inspección Técnica y Estado Físico</h3>
            {items.map((item, index) => {
              const damages = item.inspeccionesDanio || item.danios || [];
              return (
                <div key={item.id || index} className="border border-slate-300 rounded-lg p-2.5 break-inside-avoid bg-slate-50/50">
                  <div className="flex justify-between items-center border-b border-slate-200 pb-1.5 mb-1.5">
                    <h4 className="font-bold text-[13px] print:text-[9.5px] uppercase">{index + 1}. {formatEquipmentFullName(item.equipo, { fallback: item.nombreEquipo || 'Equipo', includeCode: true })} {item.numeroSerie ? `· S/N: ${item.numeroSerie}` : ''}</h4>
                    <span className="text-[13px] print:text-[9px] font-mono px-2 py-0.5 rounded bg-slate-200 font-bold">Destino: {destinationLabel(item)}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-[13px] print:text-[9px]">
                    <div><span className="text-slate-500 block text-[13px] print:text-[8px] uppercase font-bold">Funcionamiento</span><b>{functionState(item.inspeccionEstado?.funcionamiento)}</b></div>
                    <div><span className="text-slate-500 block text-[13px] print:text-[8px] uppercase font-bold">Estado físico</span><b>{condition(item.inspeccionEstado?.estadoFisico)}</b></div>
                    <div><span className="text-slate-500 block text-[13px] print:text-[8px] uppercase font-bold">Accesorios</span><b>{item.inspeccionEstado?.accesoriosCompletos ? 'Completos' : item.inspeccionEstado?.accesoriosCompletos === false ? 'Faltantes' : '—'}</b></div>
                    <div><span className="text-slate-500 block text-[13px] print:text-[8px] uppercase font-bold">Combustible</span><b>{item.combustibleRetorno || 'N/A'}</b></div>
                  </div>
                  {item.inspeccionEstado?.observaciones && (
                    <p className="mt-1.5 text-[13px] print:text-[9px] text-slate-700 bg-white p-1.5 border rounded"><b>Observaciones:</b> {item.inspeccionEstado.observaciones}</p>
                  )}
                  {damages.length > 0 && (
                    <div className="mt-1.5 space-y-1">
                      <b className="text-[13px] print:text-[9.5px] text-amber-800 block">Detalle de Averías o Daños Reportados:</b>
                      {damages.map((damage: any, dIdx: number) => (
                        <div key={damage.id || dIdx} className="text-[13px] print:text-[9px] bg-amber-50 border border-amber-200 rounded p-1 flex justify-between">
                          <span><b>{damage.componente}:</b> {damage.tipoDano} ({damage.severidad || 'MEDIA'})</span>
                          <span className="font-bold">{damage.cobrable ? 'Atribuido al cliente' : 'Mantenimiento interno BM'} {damage.costoEstimado ? `· Est. ${money(damage.costoEstimado)}` : ''}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {/* Liquidación oficial del servidor */}
          <section className="border-t-2 border-black pt-3 mt-4 break-inside-avoid">
            <h3 className="font-black text-[13px] print:text-[9.5px] uppercase mb-2 text-slate-800 tracking-wider">2. Liquidación contractual · Requiere aprobación manual</h3>
            <div className="grid grid-cols-4 border border-black text-center text-[13px] print:text-[9px]">
              <div className="p-2 border-r border-black">
                <span className="block text-[13px] print:text-[8px] text-slate-600 uppercase font-bold">Monto pactado total</span>
                <b className="text-xs">{settlementMoney(settlement, 'montoPactado')}</b>
              </div>
              <div className="p-2 border-r border-black">
                <span className="block text-[13px] print:text-[8px] text-slate-600 uppercase font-bold">Monto devengado real</span>
                <b className="text-xs">{settlementMoney(settlement, 'montoDevengado')}</b>
              </div>
              <div className="p-2 border-r border-black">
                <span className="block text-[13px] print:text-[8px] text-slate-600 uppercase font-bold">Monto facturado</span>
                <b className="text-xs">{settlementMoney(settlement, 'montoFacturado')}</b>
              </div>
              <div className="p-2">
                <span className="block text-[13px] print:text-[8px] text-slate-600 uppercase font-bold">Saldo a favor cliente</span>
                <b className="text-xs text-emerald-800">{settlementMoney(settlement, 'creditoCliente')}</b>
              </div>
            </div>

            <div className="mt-2 p-2 bg-slate-50 border rounded-lg text-[13px] print:text-[9px] space-y-1 text-slate-700">
              <p><b>Política contractual aprobada:</b> Cobro por tiempo efectivo a tarifa pactada ({fallback?.dailyRate ? money(fallback.dailyRate) : 'N/D'} / día). El día en que se efectúa la recepción física no genera cobro de renta diaria; el cobro cesa formalmente a la fecha y hora de entrega material.</p>
              <p><b>Documento fiscal:</b> La nota de crédito se tramita de forma independiente y no decide por sí misma entre reembolso o saldo a favor del cliente.</p>
              <p className="font-bold text-slate-900 pt-0.5">
                Estado administrativo: <span className="uppercase text-emerald-700">{settlement?.estado || (isEarly ? 'PENDIENTE DE CÁLCULO OFICIAL' : 'SIN LIQUIDACIÓN ANTICIPADA')}</span>
              </p>
            </div>
          </section>

          {/* Firmas de Conformidad del Anexo */}
          <div className="grid grid-cols-2 gap-12 mt-6 text-center text-[13px] print:text-[9px] break-inside-avoid">
            <div className="border-t border-black pt-1.5 font-bold uppercase">Conformidad del Cliente / Delegado</div>
            <div className="border-t border-black pt-1.5 font-bold uppercase">Vo.Bo. Administración / Operaciones BM</div>
          </div>
        </article>
      )}
    </div>
  );
};
