import React, { useState } from 'react';
import type { Contract } from '../services/operations.api';
import { createDespacho } from '../services/operations.api';
import { ArrowLeft, Check, AlertCircle, ShieldCheck, Gauge, FileText, Calendar, Clock, User, Building } from 'lucide-react';
import { QuantityStepper } from '../../../shared/components/QuantityStepper';
import { StickyActionBar } from '../../../shared/components/StickyActionBar';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import { SectionCard } from '../../../shared/components/SectionCard';
import { formatEquipmentFullName } from '../../../shared/utils/equipment-description';
import {
  CUSTOM_FUEL_VALUE,
  FUEL_PRESETS,
  FUEL_UNIT_META,
  isPresetFuelValue,
  resolveFuelConfig,
} from '../utils/fuelMeasurement';

interface DespachoFormProps {
  contract: Contract;
  onBack: () => void;
  onSuccess: (result: { despacho: any; actaData: any }) => void;
}

export const DespachoForm: React.FC<DespachoFormProps> = ({ contract, onBack, onSuccess }) => {
  // 1. Datos de Emisión del Acta Oficial y Logística
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  let hours = now.getHours();
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const isPm = hours >= 12;
  hours = hours % 12 || 12;
  const defaultHora = `${hours.toString().padStart(2, '0')}:${minutes}`;
  const defaultAmpm: 'AM' | 'PM' = isPm ? 'PM' : 'AM';

  const defaultClient = contract.cliente?.nombre || '';
  const defaultCedula = contract.cliente?.rfc || contract.cliente?.cedula || '';

  const [fechaEntrega, setFechaEntrega] = useState(today);
  const [horaEntrega, setHoraEntrega] = useState(defaultHora);
  const [ampmEntrega, setAmpmEntrega] = useState<'AM' | 'PM'>(defaultAmpm);
  const [entregadoPor, setEntregadoPor] = useState('BM Construcciones / Almacén');
  const [recibidoPor, setRecibidoPor] = useState(defaultClient);
  const [cedula, setCedula] = useState(defaultCedula);
  const [vehiculoEnvio, setVehiculoEnvio] = useState('');
  const [operadorNombre, setOperadorNombre] = useState('');
  // Por defecto: salida en tránsito (el cobro inicia al confirmar entrega en obra)
  const [entregadoEnObra, setEntregadoEnObra] = useState(false);
  const [observacionesActa, setObservacionesActa] = useState(
    'Equipo entregado en perfecto estado de funcionamiento y limpieza.'
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 2. Estado de ítems a despachar con tipo de medición de inventario
  // Calcular saldo pendiente por equipo para prevenir sobredespachos
  const despachosPrevios = contract.despachos || [];

  const [itemForms, setItemForms] = useState(() => {
    return (contract.items || [])
      .map((item) => {
        const explicitTipoControl = item.tipoControl || item.equipo?.tipoControl;
        const hasAssignedSerial = Boolean(item.equipo?.numeroSerie && item.equipo.numeroSerie.trim() !== '');
        const isQuantity = explicitTipoControl === 'POR_CANTIDAD' || (!hasAssignedSerial && (item.cantidad || 1) > 1);
        const resolvedTipoControl: 'SERIALIZADO' | 'POR_CANTIDAD' = isQuantity
          ? 'POR_CANTIDAD'
          : (explicitTipoControl || (hasAssignedSerial ? 'SERIALIZADO' : 'POR_CANTIDAD'));

        const fuelCfg = resolveFuelConfig(item.equipo as any);
        const tieneMotor = fuelCfg.tieneMotor;
        const tipoMedicion = fuelCfg.unidad;
        const tieneHorometro = fuelCfg.tieneHorometro;

        const cantidadTotal = Number(item.cantidad) || 1;
        const cantidadYaDespachada = despachosPrevios.reduce((acc: number, d: any) => {
          const matches = (d.items || []).filter((di: any) => 
            di.equipoId === item.equipoId || (di.equipo?.id && di.equipo.id === item.equipoId)
          );
          return acc + matches.reduce((iAcc: number, di: any) => iAcc + (Number(di.cantidad) || 1), 0);
        }, 0);

        const cantidadPendiente = Math.max(0, cantidadTotal - cantidadYaDespachada);

        return {
          equipoId: item.equipoId,
          nombreEquipo: formatEquipmentFullName(item.equipo, {
            fallback: (item as any)?.descripcion || 'Equipo',
            includeCode: true,
          }),
          descripcionEquipo: item.equipo?.descripcion || '',
          tipoControl: resolvedTipoControl,
          tieneMotor,
          tieneHorometro,
          requiereCombustible: fuelCfg.requiereCombustible,
          numeroSerie: item.equipo?.numeroSerie || '',
          cantidadTotal,
          cantidadYaDespachada,
          cantidad: cantidadPendiente,
          horometroInicial: tieneHorometro
            ? ((item.equipo?.horometro || item.horometroInicial || 0) > 0
                ? String(item.equipo?.horometro || item.horometroInicial)
                : '')
            : 0,
          tipoMedicionCombustible: tipoMedicion,
          estadoSalida: 'BUENO',
          checklistOk: true,
          combustible: fuelCfg.requiereCombustible ? '' : 'N/A',
          combustiblePersonalizado: false,
          aceiteOk: true,
          llantasOk: true,
          hidraulicoOk: true,
          motorOk: true,
          fugasDetectadas: false,
          observaciones: ''
        };
      })
      .filter((it) => it.cantidad > 0);
  });

  const handleItemChange = (index: number, field: string, value: any) => {
    const updated = [...itemForms];
    (updated[index] as any)[field] = value;
    setItemForms(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    // Validación estricta solo para equipos con motor que requieren lectura de combustible
    for (const it of itemForms) {
      if (it.requiereCombustible && it.tipoMedicionCombustible) {
        if (!it.combustible || !it.combustible.trim() || it.combustible === 'N/A') {
          setError(`Debe registrar la lectura real de combustible (${it.tipoMedicionCombustible}) para el equipo: ${it.nombreEquipo}`);
          setIsSubmitting(false);
          return;
        }
      }
      if (it.tieneHorometro && String(it.horometroInicial ?? '').trim() !== '') {
        const horoVal = Number(it.horometroInicial);
        if (!Number.isFinite(horoVal) || horoVal < 0) {
          setError(`El horómetro de salida para ${it.nombreEquipo} debe ser un número válido mayor o igual a 0.`);
          setIsSubmitting(false);
          return;
        }
      }
      const cant = Number(it.cantidad);
      const maxPermitida = it.cantidadTotal - it.cantidadYaDespachada;
      if (isNaN(cant) || cant < 1) {
        setError(`La cantidad a despachar para ${it.nombreEquipo} debe ser un número entero mayor a cero.`);
        setIsSubmitting(false);
        return;
      }
      if (cant > maxPermitida) {
        setError(`La cantidad a despachar para ${it.nombreEquipo} (${cant}) supera el saldo pendiente (${maxPermitida} u.).`);
        setIsSubmitting(false);
        return;
      }
    }

    try {
      const fechaFormateada = fechaEntrega 
        ? new Date(`${fechaEntrega}T12:00:00`).toLocaleDateString('es-NI') 
        : new Date().toLocaleDateString('es-NI');

      // Preparar los datos definitivos del acta configurada directamente en la Salida
      const actaData = {
        fecha: fechaFormateada,
        hora: horaEntrega,
        ampm: ampmEntrega,
        entregadoPor,
        recibidoPor,
        cedula,
        contratoNo: contract.codigo,
        fechaInicioPactada: contract.fechaInicio,
        fechaFinPactada: contract.fechaFinPactada || contract.fechaFin,
        observaciones: observacionesActa,
        items: itemForms.map((it, idx) => ({
          itemNum: `0${idx + 1}`,
          cant: Number(it.cantidad) || 1,
          descripcion: `${it.nombreEquipo}${it.numeroSerie ? ` (Serie: ${it.numeroSerie})` : ''}`,
          horas: it.tieneHorometro && String(it.horometroInicial ?? '').trim() !== ''
            ? String(it.horometroInicial)
            : 'N/A',
          combustible: it.combustible || 'N/A'
        }))
      };

      const res = await createDespacho({
        contratoId: contract.id,
        operadorNombre: operadorNombre.trim() || entregadoPor,
        vehiculoEnvio,
        entregadoEnObra,
        comentarios: observacionesActa.trim() || undefined,
        actaEntregaData: actaData,
        items: itemForms.map((item) => ({
          equipoId: item.equipoId,
          numeroSerie: item.numeroSerie.trim() || undefined,
          cantidad: Number(item.cantidad),
          horometroInicial:
            item.tieneHorometro && String(item.horometroInicial ?? '').trim() !== ''
              ? Number(item.horometroInicial)
              : undefined,
          estadoSalida: item.estadoSalida,
          checklistOk: item.checklistOk,
          observaciones: item.observaciones,
          inspeccionSalida: ((item.tieneMotor && item.tieneHorometro) || item.requiereCombustible) ? {
            combustible: item.combustible,
            aceiteOk: item.aceiteOk,
            llantasOk: item.llantasOk,
            hidraulicoOk: item.hidraulicoOk,
            motorOk: item.motorOk,
            fugasDetectadas: item.fugasDetectadas,
            observaciones: item.observaciones
          } : undefined
        }))
      });

      onSuccess({ despacho: res, actaData });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al generar la orden de despacho');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (itemForms.length === 0) {
    return (
      <div className="max-w-2xl mx-auto my-12 bg-white border border-precision-neutral-border rounded-3xl p-8 text-center space-y-4 shadow-sm animate-fadeIn">
        <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
          <Check className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-black text-precision-neutral-dark">
          Contrato Totalmente Despachado
        </h3>
        <p className="text-xs text-precision-neutral max-w-md mx-auto">
          Todos los equipos del contrato <strong>{contract.codigo}</strong> ya han sido despachados y entregados físicamente. No hay unidades pendientes de salida.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="btn-precision-primary text-xs py-2 px-6 cursor-pointer"
          >
            Volver a Operaciones
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn font-sans w-full max-w-7xl mx-auto pb-24">
      
      {/* Encabezado Principal Completo de Pantalla */}
      <div className="sticky top-14 z-20 flex items-center justify-between bg-precision-canvas/95 p-4 rounded-2xl backdrop-blur-xs">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="btn-precision-outline text-xs flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Volver
          </button>
          
          <div>
            <span className="text-xs font-black text-precision-primary uppercase tracking-wider block font-mono">
              CONTRATO N°: {contract.codigo}
            </span>
            <h2 className="text-xl font-black text-precision-neutral-dark tracking-tight">
              Despacho · {contract.codigo}
            </h2>
            <p className="text-xs text-precision-neutral font-medium">
              Cliente: <span className="font-bold text-precision-neutral-dark">{contract.cliente?.nombre}</span>
            </p>
          </div>
        </div>

      </div>

      {/* Formulario Principal de Pantalla Completa */}
      <form onSubmit={handleSubmit} className="space-y-6">
        
        {error && (
          <div className="p-4 bg-precision-tertiary-light border border-precision-tertiary/30 text-precision-tertiary text-xs font-bold rounded-2xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* 1. SECCIÓN: DATOS DE EMISIÓN DEL ACTA OFICIAL Y LOGÍSTICA */}
        <SectionCard title="Datos de entrega" icon={FileText}>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-precision-neutral-light p-5 rounded-2xl border border-precision-neutral-border">
            
            {/* Fecha y Hora de Entrega */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-extrabold text-precision-neutral uppercase tracking-wider block mb-1">
                  Fecha de Entrega *
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={fechaEntrega}
                    onChange={(e) => setFechaEntrega(e.target.value)}
                    className="precision-input text-xs font-bold font-mono pl-8"
                    required
                  />
                  <Calendar className="w-3.5 h-3.5 text-precision-neutral absolute left-2.5 top-2.5" />
                </div>
              </div>

              <div>
                <label className="text-xs font-extrabold text-precision-neutral uppercase tracking-wider block mb-1">
                  Hora de Entrega *
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={horaEntrega}
                      onChange={(e) => setHoraEntrega(e.target.value)}
                      placeholder="08:00"
                      className="precision-input text-xs font-bold font-mono pl-8"
                      required
                    />
                    <Clock className="w-3.5 h-3.5 text-precision-neutral absolute left-2.5 top-2.5" />
                  </div>
                  <div className="inline-flex rounded-lg p-0.5 bg-precision-neutral-border text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => setAmpmEntrega('AM')}
                      className={`px-2 py-1 rounded font-black transition-all ${
                        ampmEntrega === 'AM' ? 'bg-white text-precision-neutral-dark shadow-xs' : 'text-precision-neutral'
                      }`}
                    >
                      AM
                    </button>
                    <button
                      type="button"
                      onClick={() => setAmpmEntrega('PM')}
                      className={`px-2 py-1 rounded font-black transition-all ${
                        ampmEntrega === 'PM' ? 'bg-white text-precision-neutral-dark shadow-xs' : 'text-precision-neutral'
                      }`}
                    >
                      PM
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Modalidad de inicio de cobro: En tránsito vs Retiro inmediato */}
            <div className="md:col-span-2 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-2">
              <span className="text-xs font-extrabold text-[#1D2B4E] uppercase tracking-wider block">
                ¿Cuándo inicia el cobro de renta?
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setEntregadoEnObra(false)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    !entregadoEnObra
                      ? 'bg-[#FFFDF5] border-[#FDC62B] ring-1 ring-[#FDC62B]'
                      : 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/35'
                  }`}
                >
                  <p className="text-xs font-extrabold text-[#1D2B4E]">
                    Salida en tránsito a obra (Recomendado)
                  </p>
                  <p className="text-[11px] text-[#6E6E6E] mt-0.5">
                    La maquinaria sale del patio; el reloj de cobro inicia al confirmar entrega física en la obra.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setEntregadoEnObra(true)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    entregadoEnObra
                      ? 'bg-[#EEF2F8] border-[#1D2B4E] ring-1 ring-[#1D2B4E]'
                      : 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/35'
                  }`}
                >
                  <p className="text-xs font-extrabold text-[#1D2B4E]">
                    Entregado ya / Retiro directo en patio
                  </p>
                  <p className="text-[11px] text-[#6E6E6E] mt-0.5">
                    El cliente recibe el equipo en este instante y el cobro inicia inmediatamente.
                  </p>
                </button>
              </div>
            </div>

            {/* Entregado Por */}
            <div>
              <label className="text-xs font-extrabold text-precision-neutral uppercase tracking-wider block mb-1">
                Entregado Por (Firma Almacén / Empresa) *
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={entregadoPor}
                  onChange={(e) => setEntregadoPor(e.target.value)}
                  placeholder="BM Construcciones / Almacén"
                  className="precision-input text-xs font-bold uppercase pl-8"
                  required
                />
                <Building className="w-3.5 h-3.5 text-precision-neutral absolute left-2.5 top-2.5" />
              </div>
            </div>

            {/* Recibido Por */}
            <div>
              <label className="text-xs font-extrabold text-precision-neutral uppercase tracking-wider block mb-1">
                Recibido Por (Nombre del Cliente o Receptor en Obra) *
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={recibidoPor}
                  onChange={(e) => setRecibidoPor(e.target.value)}
                  placeholder="Nombre de la persona o empresa receptora"
                  className="precision-input text-xs font-bold uppercase pl-8"
                  required
                />
                <User className="w-3.5 h-3.5 text-precision-neutral absolute left-2.5 top-2.5" />
              </div>
            </div>

            {/* Cédula / RUC */}
            <div>
              <label className="text-xs font-extrabold text-precision-neutral uppercase tracking-wider block mb-1">
                Cédula de Identidad / RUC del Receptor
              </label>
              <input
                type="text"
                value={cedula}
                onChange={(e) => setCedula(e.target.value)}
                placeholder="RUC o Cédula oficial"
                className="precision-input text-xs font-mono font-bold"
              />
            </div>

            {/* Vehículo de Envío */}
            <div>
              <label className="text-xs font-extrabold text-precision-neutral uppercase tracking-wider block mb-1">
                Vehículo de Envío / Placa
              </label>
              <input
                type="text"
                value={vehiculoEnvio}
                onChange={(e) => setVehiculoEnvio(e.target.value)}
                placeholder="Ej. Camión Freightliner M2 (Placa M 245-891) o Retiro en Patio"
                className="precision-input text-xs font-medium"
              />
            </div>

            {/* Conductor / Operador Responsable */}
            <div>
              <label className="text-xs font-extrabold text-precision-neutral uppercase tracking-wider block mb-1">
                Conductor / Operador de Entrega
              </label>
              <input
                type="text"
                value={operadorNombre}
                onChange={(e) => setOperadorNombre(e.target.value)}
                placeholder="Ej. Juan Pérez (Logística)"
                className="precision-input text-xs font-medium"
              />
            </div>

            {/* Observaciones Generales del Acta */}
            <div className="md:col-span-2">
              <label className="text-xs font-extrabold text-precision-neutral uppercase tracking-wider block mb-1">
                Observaciones Generales del Acta de Entrega
              </label>
              <textarea
                rows={2}
                value={observacionesActa}
                onChange={(e) => setObservacionesActa(e.target.value)}
                placeholder="Observaciones de recepción y condiciones de entrega física..."
                className="precision-input text-xs font-medium resize-none"
              />
            </div>

          </div>
        </SectionCard>

        {/* 2. SECCIÓN: EQUIPOS A DESPACHAR, HORÓMETROS E INDICADORES DE COMBUSTIBLE */}
        <SectionCard title="Equipos contratados" icon={ShieldCheck}>

          <div className="space-y-4">
            {itemForms.map((item, idx) => (
              <div key={idx} className="bg-white border border-precision-neutral-border rounded-2xl p-5 shadow-xs space-y-4">
                
                {/* Banner de Item con Selector Dinámico de Cantidad */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-precision-neutral-border pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className={`px-2.5 py-0.5 rounded-md text-xs font-black uppercase tracking-wider ${
                      item.tipoControl === 'SERIALIZADO' ? 'bg-precision-primary-light text-precision-primary' : 'bg-precision-secondary-light text-precision-secondary'
                    }`}>
                      {item.tipoControl === 'SERIALIZADO' ? 'Serializado' : 'Por cantidad'}
                    </span>
                    <h4 className="font-extrabold text-precision-neutral-dark text-sm uppercase">{item.nombreEquipo}</h4>
                  </div>

                  {/* Selector Inteligente de Unidades a Despachar */}
                  <div className="flex items-center gap-2">
                    {item.tipoControl === 'SERIALIZADO' && item.cantidadTotal === 1 ? <StatusBadge tone="neutral">1 unidad</StatusBadge> :
                      <div className="w-52"><QuantityStepper label="Unidades a despachar" value={item.cantidad} min={1} max={item.cantidadTotal - item.cantidadYaDespachada} hint={`de ${item.cantidadTotal - item.cantidadYaDespachada} pendientes`} tone="primary" onChange={value => handleItemChange(idx, 'cantidad', value)} /></div>}
                  </div>
                </div>

                <div className="space-y-4">
                  {/* Fila de Serial, Horómetro e Indicador de Combustible */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-precision-neutral-light p-4 rounded-2xl border border-precision-neutral-border">
                    
                    {/* Número de Serie */}
                    <div>
                      <label className="text-xs font-extrabold text-precision-neutral uppercase block mb-1">
                        Número de Serie {item.tipoControl === 'SERIALIZADO' && item.numeroSerie ? '*' : '(Opcional / S/N)'}
                      </label>
                      <input
                        type="text"
                        value={item.numeroSerie}
                        onChange={(e) => handleItemChange(idx, 'numeroSerie', e.target.value)}
                        placeholder={item.tipoControl === 'SERIALIZADO' ? 'Ej. SD320/45064H00489540' : 'S/N (Sin Serie / Volumen)'}
                        className="precision-input text-xs font-mono font-bold"
                        required={item.tipoControl === 'SERIALIZADO' && Boolean(item.numeroSerie)}
                      />
                      <span className="text-xs text-precision-neutral font-bold block mt-1">
                        {item.numeroSerie ? 'Número de serie de inventario o chasis.' : 'Equipo sin serie estricta en inventario.'}
                      </span>
                    </div>

                    {/* Horómetro Inicial */}
                    {item.tieneHorometro ? (
                      <div>
                        <label className="text-xs font-extrabold text-precision-neutral uppercase block mb-1">
                          Horómetro de Salida (Horas) <span className="font-normal text-precision-neutral/80">(Opcional)</span>
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={item.horometroInicial}
                            onChange={(e) => handleItemChange(idx, 'horometroInicial', e.target.value)}
                            onFocus={(e) => {
                              if (e.target.value === '0') handleItemChange(idx, 'horometroInicial', '');
                              e.target.select();
                            }}
                            onClick={(e) => {
                              if ((e.target as HTMLInputElement).value === '0') handleItemChange(idx, 'horometroInicial', '');
                              (e.target as HTMLInputElement).select();
                            }}
                            onWheel={(e) => (e.target as HTMLElement).blur()}
                            className="precision-input text-xs font-mono font-black pl-8 text-precision-neutral-dark"
                            placeholder="Opcional (ej. 120.5)"
                          />
                          <Gauge className="w-4 h-4 text-precision-primary absolute left-2.5 top-2.5" />
                        </div>
                        <span className="text-xs text-precision-neutral font-bold block mt-1">
                          Lectura digital del horómetro en horas de uso (puede dejarse vacío).
                        </span>
                      </div>
                    ) : (
                      <div>
                        <label className="text-xs font-extrabold text-precision-neutral uppercase block mb-1">
                          Horómetro de Salida
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            value="N/A (Equipo sin horómetro / sin motor)"
                            disabled
                            className="precision-input text-xs font-bold bg-precision-canvas text-precision-neutral cursor-not-allowed pl-8"
                          />
                          <Gauge className="w-4 h-4 text-precision-neutral absolute left-2.5 top-2.5" />
                        </div>
                        <span className="text-xs text-precision-neutral font-medium block mt-1">
                          Equipo estático, eléctrico o manual.
                        </span>
                      </div>
                    )}

                    {/* Nivel de Combustible según Tipo de Medición */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-extrabold text-precision-neutral uppercase">
                          Lectura de Combustible {item.requiereCombustible && item.tipoMedicionCombustible ? '*' : ''}
                        </label>
                        <span className={`text-xs font-black px-1.5 py-0.5 rounded ${
                          item.tipoMedicionCombustible === 'BARRAS'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : item.tipoMedicionCombustible === 'PULGADAS'
                            ? 'bg-blue-100 text-blue-900 border border-blue-300'
                            : item.tipoMedicionCombustible === 'PORCENTAJE'
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : 'bg-slate-100 text-slate-700 border border-slate-300'
                        }`}>
                          {item.requiereCombustible && item.tipoMedicionCombustible
                            ? FUEL_UNIT_META[item.tipoMedicionCombustible].badge
                            : 'Sin motor (N/A)'}
                        </span>
                      </div>

                      {item.requiereCombustible && item.tipoMedicionCombustible ? (
                        <div className="space-y-1.5">
                          <select
                            value={
                              item.combustiblePersonalizado ||
                              (item.combustible && !isPresetFuelValue(item.tipoMedicionCombustible, item.combustible))
                                ? CUSTOM_FUEL_VALUE
                                : item.combustible
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === CUSTOM_FUEL_VALUE) {
                                const updated = [...itemForms];
                                updated[idx] = {
                                  ...updated[idx],
                                  combustiblePersonalizado: true,
                                  combustible: isPresetFuelValue(item.tipoMedicionCombustible, updated[idx].combustible)
                                    ? ''
                                    : updated[idx].combustible,
                                };
                                setItemForms(updated);
                              } else {
                                const updated = [...itemForms];
                                updated[idx] = {
                                  ...updated[idx],
                                  combustiblePersonalizado: false,
                                  combustible: val,
                                };
                                setItemForms(updated);
                              }
                            }}
                            className="precision-input text-xs font-mono font-black cursor-pointer bg-white text-precision-tertiary"
                            required
                          >
                            <option value="">-- Seleccionar lectura de panel/tanque --</option>
                            {FUEL_PRESETS[item.tipoMedicionCombustible].map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                            <option value={CUSTOM_FUEL_VALUE}>Otra lectura (escribir manual)...</option>
                          </select>
                          {(item.combustiblePersonalizado ||
                            (item.combustible && !isPresetFuelValue(item.tipoMedicionCombustible, item.combustible))) && (
                            <input
                              type="text"
                              value={item.combustible}
                              onChange={(e) => handleItemChange(idx, 'combustible', e.target.value)}
                              placeholder={FUEL_UNIT_META[item.tipoMedicionCombustible].placeholder}
                              className="precision-input text-xs font-mono font-bold bg-white text-precision-neutral-dark"
                              required
                            />
                          )}
                        </div>
                      ) : (
                        <input
                          type="text"
                          readOnly
                          value="N/A (No Aplica - Sin motor / Eléctrico / Manual)"
                          className="precision-input text-xs font-bold bg-precision-neutral-light text-precision-neutral cursor-not-allowed"
                        />
                      )}
                      
                      <span className="text-xs text-precision-neutral font-bold block mt-1">
                        {item.requiereCombustible && item.tipoMedicionCombustible
                          ? FUEL_UNIT_META[item.tipoMedicionCombustible].helper
                          : 'Equipo sin motor de combustión. No requiere combustible.'}
                      </span>
                    </div>

                  </div>

                  {/* Checklist Técnico de Entregabilidad o Inspección Física */}
                  {item.tieneMotor && item.tieneHorometro ? (
                    <div className="bg-precision-neutral-light p-4 rounded-2xl border border-precision-neutral-border space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-precision-primary uppercase tracking-wider block">
                          Inspección Técnica de Entregabilidad de Motor
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-precision-neutral uppercase">Condición:</span>
                          <select
                            value={item.estadoSalida}
                            onChange={(e) => handleItemChange(idx, 'estadoSalida', e.target.value)}
                            className="precision-input text-xs font-bold py-1 bg-white"
                          >
                            <option value="BUENO">BUENO (100% Operativo)</option>
                            <option value="REGULAR">REGULAR (Detalles de Pintura)</option>
                          </select>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-bold text-precision-secondary pt-1">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={item.aceiteOk}
                            onChange={(e) => handleItemChange(idx, 'aceiteOk', e.target.checked)}
                            className="rounded text-precision-primary w-4 h-4 cursor-pointer"
                          />
                          <span>Aceite Motor OK</span>
                        </label>

                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={item.llantasOk}
                            onChange={(e) => handleItemChange(idx, 'llantasOk', e.target.checked)}
                            className="rounded text-precision-primary w-4 h-4 cursor-pointer"
                          />
                          <span>Llantas / Orugas OK</span>
                        </label>

                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={item.hidraulicoOk}
                            onChange={(e) => handleItemChange(idx, 'hidraulicoOk', e.target.checked)}
                            className="rounded text-precision-primary w-4 h-4 cursor-pointer"
                          />
                          <span>Sist. Hidráulico OK</span>
                        </label>

                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!item.fugasDetectadas}
                            onChange={(e) => handleItemChange(idx, 'fugasDetectadas', !e.target.checked)}
                            className="rounded text-precision-primary w-4 h-4 cursor-pointer"
                          />
                          <span>Sin Fugas de Fluido</span>
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-precision-neutral-light p-3.5 rounded-2xl border border-precision-neutral-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-bold text-precision-secondary">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
                          <Check className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-black text-precision-neutral-dark block">
                            Inspección física y estructural
                          </span>
                          <span className="text-xs text-precision-neutral font-medium">
                            Equipo limpio, completo y 100% operativo (sin motor ni fluidos).
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-precision-neutral uppercase">Condición:</span>
                        <select
                          value={item.estadoSalida}
                          onChange={(e) => handleItemChange(idx, 'estadoSalida', e.target.value)}
                          className="precision-input text-xs font-bold py-1 bg-white"
                        >
                          <option value="BUENO">BUENO (100% Operativo)</option>
                          <option value="REGULAR">REGULAR (Detalles de Pintura)</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

              </div>
            ))}
          </div>
        </SectionCard>

        <StickyActionBar status={`${itemForms.reduce((sum, item) => sum + (Number(item.cantidad) || 0), 0)} unidades a despachar`} tone="primary" primaryTone="primary" error={error}
          secondary={{ label: 'Cancelar', onClick: onBack, disabled: isSubmitting }}
          primary={{ label: isSubmitting ? 'Generando salida…' : 'Despachar e imprimir acta', type: 'submit', onClick: () => {}, disabled: isSubmitting }} />

      </form>
    </div>
  );
};
