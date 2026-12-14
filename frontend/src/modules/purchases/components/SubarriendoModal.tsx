import React, { useState, useEffect, useMemo } from 'react';
import { X, Truck, AlertTriangle, Search, PlusCircle, Calendar, Info } from 'lucide-react';
import type { Provider } from '../../providers/types/provider.types';
import type {
  EquipoExternoInventario,
  ModalidadSubarriendoProveedor,
} from '../types/purchases.types';
import { createSubarriendo } from '../services/purchases.api';
import { getCategories, getBrands } from '../../inventory/services/inventory.api';
import { numberingApi } from '../../numbering/services/numbering.api';
import { formatCurrency } from '../../../shared/utils/formatters';

interface SubarriendoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  equipos: EquipoExternoInventario[];
  providers: Provider[];
  initialEquipo?: EquipoExternoInventario | null;
}

export const SubarriendoModal: React.FC<SubarriendoModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  equipos,
  providers,
  initialEquipo,
}) => {
  const [modoEquipo, setModoEquipo] = useState<'EXISTENTE' | 'NUEVO'>('EXISTENTE');
  const [equipoSearch, setEquipoSearch] = useState('');
  const [equipoId, setEquipoId] = useState('');

  // Campos para registrar nueva máquina de proveedor directo al Inventario
  const [nuevoModelo, setNuevoModelo] = useState('');
  const [nuevoCodigo, setNuevoCodigo] = useState('');
  const [nuevoSerie, setNuevoSerie] = useState('');
  const [nuevoCategoriaId, setNuevoCategoriaId] = useState('');
  const [nuevoMarcaId, setNuevoMarcaId] = useState('');
  const [nuevoSucursalId, setNuevoSucursalId] = useState('');
  const [nuevoPrecioRentaDia, setNuevoPrecioRentaDia] = useState('');
  const [categorias, setCategorias] = useState<Array<{ id: string; nombre: string }>>([]);
  const [marcas, setMarcas] = useState<Array<{ id: string; nombre: string }>>([]);
  const [sucursales, setSucursales] = useState<Array<{ id: string; nombre: string }>>([]);

  const [proveedorId, setProveedorId] = useState('');
  const [proveedorNombre, setProveedorNombre] = useState('');
  const [modalidad, setModalidad] = useState<ModalidadSubarriendoProveedor>('POR_DIA');
  const [tarifaProveedor, setTarifaProveedor] = useState('');
  const [cantidadUnidades, setCantidadUnidades] = useState('1');
  const [fechaInicio, setFechaInicio] = useState(() => new Date().toISOString().slice(0, 10));
  const [fechaFinEstimada, setFechaFinEstimada] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [duracionManual, setDuracionManual] = useState('');
  const [referenciaDocumento, setReferenciaDocumento] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.allSettled([getCategories(), getBrands(), numberingApi.getSucursales()]).then(
      ([catRes, marRes, sucRes]) => {
        if (!active) return;
        if (catRes.status === 'fulfilled' && Array.isArray(catRes.value)) {
          setCategorias(catRes.value);
          if (catRes.value[0]) setNuevoCategoriaId((prev) => prev || catRes.value[0].id);
        }
        if (marRes.status === 'fulfilled' && Array.isArray(marRes.value)) {
          setMarcas(marRes.value);
          if (marRes.value[0]) setNuevoMarcaId((prev) => prev || marRes.value[0].id);
        }
        if (sucRes.status === 'fulfilled' && Array.isArray(sucRes.value)) {
          setSucursales(sucRes.value);
          if (sucRes.value[0]) setNuevoSucursalId((prev) => prev || sucRes.value[0].id);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      const targetEq = initialEquipo || equipos[0] || null;
      setModoEquipo(targetEq ? 'EXISTENTE' : 'NUEVO');
      setEquipoSearch('');
      setEquipoId(targetEq?.id || '');

      setNuevoModelo('');
      setNuevoCodigo('');
      setNuevoSerie('');
      setNuevoPrecioRentaDia('');

      const provId = targetEq?.proveedorId || targetEq?.proveedor?.id || providers[0]?.id || '';
      setProveedorId(provId);
      setProveedorNombre(
        targetEq?.proveedor?.nombre ||
          targetEq?.proveedorNombre ||
          providers.find((p) => p.id === provId)?.nombre ||
          '',
      );
      setModalidad('POR_DIA');
      setTarifaProveedor(
        targetEq?.precioProveedor != null ? String(Number(targetEq.precioProveedor)) : '',
      );
      setCantidadUnidades('1');
      const hoy = new Date().toISOString().slice(0, 10);
      const fin = new Date();
      fin.setDate(fin.getDate() + 7);
      setFechaInicio(hoy);
      setFechaFinEstimada(fin.toISOString().slice(0, 10));
      setDuracionManual('');
      setReferenciaDocumento('');
      setObservaciones('');
      setError(null);
    }
  }, [isOpen, initialEquipo, equipos, providers]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  const equiposFiltrados = useMemo(() => {
    const q = equipoSearch.trim().toLowerCase();
    const list = !q
      ? equipos
      : equipos.filter(
          (eq) =>
            eq.modelo.toLowerCase().includes(q) ||
            (eq.codigo && eq.codigo.toLowerCase().includes(q)) ||
            (eq.numeroSerie && eq.numeroSerie.toLowerCase().includes(q)) ||
            (eq.proveedorNombre && eq.proveedorNombre.toLowerCase().includes(q)),
        );
    return {
      deProveedor: list.filter((e) => e.origenEquipo === 'PROVEEDOR' || Boolean(e.proveedorId)),
      deInventario: list.filter((e) => e.origenEquipo !== 'PROVEEDOR' && !e.proveedorId),
    };
  }, [equipos, equipoSearch]);

  const montoEstimadoPreview = useMemo(() => {
    const tarifa = Number(tarifaProveedor) || 0;
    const unidades = Math.max(1, Number(cantidadUnidades) || 1);
    if (modalidad === 'MONTO_FIJO') {
      return Math.round(tarifa * unidades * 100) / 100;
    }
    let dur = Number(duracionManual) || 0;
    if (!dur && fechaInicio && fechaFinEstimada) {
      const d1 = new Date(fechaInicio).getTime();
      const d2 = new Date(fechaFinEstimada).getTime();
      const dias = Math.max(1, Math.ceil(Math.max(0, d2 - d1) / (1000 * 60 * 60 * 24)) + 1);
      if (modalidad === 'POR_MES') dur = Math.max(1, Math.round((dias / 30) * 100) / 100);
      else if (modalidad === 'POR_HORA') dur = dias * 8;
      else dur = dias;
    }
    return Math.round(tarifa * dur * unidades * 100) / 100;
  }, [tarifaProveedor, cantidadUnidades, modalidad, duracionManual, fechaInicio, fechaFinEstimada]);

  if (!isOpen) return null;

  const handleEquipoChange = (id: string) => {
    setEquipoId(id);
    const eq = equipos.find((x) => x.id === id);
    if (eq) {
      if (eq.proveedorId) setProveedorId(eq.proveedorId);
      if (eq.proveedor?.nombre || eq.proveedorNombre) {
        setProveedorNombre(eq.proveedor?.nombre || eq.proveedorNombre || '');
      }
      if (eq.precioProveedor != null) {
        setTarifaProveedor(String(Number(eq.precioProveedor)));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modoEquipo === 'EXISTENTE' && !equipoId) {
      setError('Selecciona el equipo de inventario o cambia a "+ Registrar Máquina Nueva".');
      return;
    }
    if (modoEquipo === 'NUEVO' && !nuevoModelo.trim()) {
      setError('Indica el modelo o descripción de la maquinaria nueva.');
      return;
    }
    if (!proveedorId && !proveedorNombre.trim()) {
      setError('Indica el proveedor que presta o subarrienda la maquinaria.');
      return;
    }
    if (!tarifaProveedor || Number(tarifaProveedor) < 0) {
      setError('Indica la tarifa pactada con el proveedor.');
      return;
    }
    if (fechaFinEstimada < fechaInicio) {
      setError('La fecha fin estimada no puede ser menor a la fecha de inicio.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createSubarriendo({
        ...(modoEquipo === 'EXISTENTE'
          ? { equipoId }
          : {
              nuevoEquipo: {
                modelo: nuevoModelo.trim(),
                codigo: nuevoCodigo.trim() || undefined,
                numeroSerie: nuevoSerie.trim() || undefined,
                categoriaId: nuevoCategoriaId || undefined,
                marcaId: nuevoMarcaId || undefined,
                sucursalId: nuevoSucursalId || undefined,
                precioRentaDia: nuevoPrecioRentaDia ? Number(nuevoPrecioRentaDia) : undefined,
              },
            }),
        proveedorId: proveedorId || undefined,
        proveedorNombre: proveedorNombre.trim() || undefined,
        modalidad,
        tarifaProveedor: Number(tarifaProveedor),
        cantidadUnidades: Number(cantidadUnidades) || 1,
        fechaInicio,
        fechaFinEstimada,
        duracionEstimadaValor: duracionManual ? Number(duracionManual) : undefined,
        referenciaDocumento: referenciaDocumento.trim() || undefined,
        observaciones: observaciones.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Error al registrar el período con proveedor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subarriendo-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header Unificado BM */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="subarriendo-modal-title"
                className="text-sm sm:text-base font-bold text-[#1D2B4E] leading-tight"
              >
                Registrar Período de Maquinaria Externa (Proveedor)
              </h2>
              <p className="text-xs text-[#686B76] mt-0.5 truncate">
                Elige un equipo de Inventario o registra una máquina nueva prestada/subarrendada
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar modal de maquinaria externa"
            className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1 text-xs">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {/* Switch BM Navy de origen del equipo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 bg-[#F4F6F9] rounded-xl border border-[#DCE2EC]">
              <button
                type="button"
                onClick={() => setModoEquipo('EXISTENTE')}
                className={`py-2.5 px-3 rounded-lg font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  modoEquipo === 'EXISTENTE'
                    ? 'bg-[#1D2B4E] text-white shadow-xs'
                    : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-white/70'
                }`}
              >
                <Truck
                  className={`w-4 h-4 ${
                    modoEquipo === 'EXISTENTE' ? 'text-[#FDC62B]' : 'text-[#686B76]'
                  }`}
                />
                <span className="tabular-nums">Elegir del Inventario ({equipos.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setModoEquipo('NUEVO')}
                className={`py-2.5 px-3 rounded-lg font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  modoEquipo === 'NUEVO'
                    ? 'bg-[#1D2B4E] text-white shadow-xs'
                    : 'text-[#686B76] hover:text-[#1D2B4E] hover:bg-white/70'
                }`}
              >
                <PlusCircle
                  className={`w-4 h-4 ${
                    modoEquipo === 'NUEVO' ? 'text-[#FDC62B]' : 'text-[#686B76]'
                  }`}
                />
                <span>+ Registrar Máquina Nueva</span>
              </button>
            </div>

            {/* Sección 1: Selección o Alta de Maquinaria */}
            {modoEquipo === 'EXISTENTE' ? (
              <section className="space-y-3 p-4 bg-[#F8FAFC] rounded-xl border border-[#E5E8EE]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                    Equipo en Inventario <span className="text-red-600">*</span>
                  </label>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#686B76] pointer-events-none" />
                    <input
                      type="text"
                      value={equipoSearch}
                      onChange={(e) => setEquipoSearch(e.target.value)}
                      placeholder="Filtrar código, modelo o serie..."
                      className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-[#DCE2EC] rounded-lg text-[#1D2B4E] placeholder-[#686B76] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35"
                    />
                    {equipoSearch && (
                      <button
                        type="button"
                        onClick={() => setEquipoSearch('')}
                        aria-label="Limpiar búsqueda de equipo"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <select
                  value={equipoId}
                  onChange={(e) => handleEquipoChange(e.target.value)}
                  className="precision-input bg-white font-medium"
                  required
                >
                  {equiposFiltrados.deProveedor.length === 0 &&
                  equiposFiltrados.deInventario.length === 0 ? (
                    <option value="">
                      No hay equipos coincidentes (usa &quot;+ Registrar Máquina Nueva&quot;)
                    </option>
                  ) : (
                    <>
                      {equiposFiltrados.deProveedor.length > 0 && (
                        <optgroup label="Ya clasificados como De Proveedor">
                          {equiposFiltrados.deProveedor.map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.codigo ? `[${eq.codigo}] ` : ''}
                              {eq.modelo} {eq.numeroSerie ? `(S/N: ${eq.numeroSerie})` : ''} —{' '}
                              {eq.proveedor?.nombre || eq.proveedorNombre || 'Proveedor externo'}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {equiposFiltrados.deInventario.length > 0 && (
                        <optgroup label="Equipos del Inventario (se clasificarán como De Proveedor)">
                          {equiposFiltrados.deInventario.map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.codigo ? `[${eq.codigo}] ` : ''}
                              {eq.modelo} {eq.numeroSerie ? `(S/N: ${eq.numeroSerie})` : ''} ·{' '}
                              {eq.estado}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  )}
                </select>

                <div className="flex items-start gap-2 text-[11px] text-[#686B76] bg-white border border-[#E5E8EE] rounded-lg px-3 py-2">
                  <Info className="w-3.5 h-3.5 text-[#1D2B4E] shrink-0 mt-0.5" />
                  <span>
                    Al guardar, el equipo quedará marcado automáticamente como{' '}
                    <strong className="text-[#1D2B4E]">De Proveedor</strong> y{' '}
                    <strong className="text-[#1D2B4E]">Disponible para rentar</strong> en Inventario.
                  </span>
                </div>
              </section>
            ) : (
              <section className="p-4 bg-[#F8FAFC] rounded-xl border border-[#DCE2EC] space-y-3.5">
                <div className="flex items-center justify-between border-b border-[#E5E8EE] pb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Datos de la Maquinaria Nueva (Ingreso a Inventario)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Modelo / Nombre de la Maquinaria <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={nuevoModelo}
                      onChange={(e) => setNuevoModelo(e.target.value)}
                      placeholder="Ej. Excavadora CAT 320D / Vibrocompactadora"
                      className="precision-input bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Código Interno
                    </label>
                    <input
                      type="text"
                      value={nuevoCodigo}
                      onChange={(e) => setNuevoCodigo(e.target.value)}
                      placeholder="Ej. EXT-01"
                      className="precision-input bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Número de Serie
                    </label>
                    <input
                      type="text"
                      value={nuevoSerie}
                      onChange={(e) => setNuevoSerie(e.target.value)}
                      placeholder="Opcional"
                      className="precision-input bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Categoría
                    </label>
                    <select
                      value={nuevoCategoriaId}
                      onChange={(e) => setNuevoCategoriaId(e.target.value)}
                      className="precision-input bg-white"
                    >
                      {categorias.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Marca
                    </label>
                    <select
                      value={nuevoMarcaId}
                      onChange={(e) => setNuevoMarcaId(e.target.value)}
                      className="precision-input bg-white"
                    >
                      {marcas.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Sucursal
                    </label>
                    <select
                      value={nuevoSucursalId}
                      onChange={(e) => setNuevoSucursalId(e.target.value)}
                      className="precision-input bg-white"
                    >
                      {sucursales.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                      Tarifa Renta al Cliente (C$ / día)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#686B76] pointer-events-none">
                        C$
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={nuevoPrecioRentaDia}
                        onChange={(e) => setNuevoPrecioRentaDia(e.target.value)}
                        placeholder="Si se omite usa la tarifa proveedor"
                        className="precision-input bg-white pl-9 tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Sección 2: Condiciones y Vigencia con Proveedor */}
            <section className="p-4 bg-white rounded-xl border border-[#E5E8EE] space-y-3.5">
              <div className="flex items-center gap-2 border-b border-[#E5E8EE] pb-2">
                <Calendar className="w-3.5 h-3.5 text-[#1D2B4E]" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Condiciones Económicas y Período de Vigencia
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Proveedor <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={proveedorId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setProveedorId(id);
                      const found = providers.find((p) => p.id === id);
                      if (found) setProveedorNombre(found.nombre);
                    }}
                    className="precision-input"
                  >
                    <option value="">-- Nombre manual --</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                      </option>
                    ))}
                  </select>
                  {!proveedorId && (
                    <input
                      type="text"
                      placeholder="Nombre del proveedor"
                      value={proveedorNombre}
                      onChange={(e) => setProveedorNombre(e.target.value)}
                      className="mt-2 precision-input"
                    />
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Modalidad de Cobro del Proveedor
                  </label>
                  <select
                    value={modalidad}
                    onChange={(e) =>
                      setModalidad(e.target.value as ModalidadSubarriendoProveedor)
                    }
                    className="precision-input"
                  >
                    <option value="POR_DIA">Por Día</option>
                    <option value="POR_HORA">Por Hora</option>
                    <option value="POR_MES">Por Mes</option>
                    <option value="MONTO_FIJO">Monto Fijo del Período</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Tarifa del Proveedor (C$) <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#686B76] pointer-events-none">
                      C$
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={tarifaProveedor}
                      onChange={(e) => setTarifaProveedor(e.target.value)}
                      placeholder="0.00"
                      className="precision-input pl-9 text-right font-semibold tabular-nums"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Cantidad Unidades
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={cantidadUnidades}
                    onChange={(e) => setCantidadUnidades(e.target.value)}
                    className="precision-input text-right tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Fecha de Inicio <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={fechaInicio}
                    onChange={(e) => setFechaInicio(e.target.value)}
                    className="precision-input tabular-nums"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Fecha Fin / Devolución Estimada <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={fechaFinEstimada}
                    onChange={(e) => setFechaFinEstimada(e.target.value)}
                    className="precision-input tabular-nums"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Duración Estimada (
                    {modalidad === 'POR_HORA'
                      ? 'horas'
                      : modalidad === 'POR_MES'
                        ? 'meses'
                        : 'días / opcional'}
                    )
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.01"
                    value={duracionManual}
                    onChange={(e) => setDuracionManual(e.target.value)}
                    placeholder="Se calcula automático según fechas"
                    className="precision-input tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Contrato / Remisión del Proveedor
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. REM-PROV-401"
                    value={referenciaDocumento}
                    onChange={(e) => setReferenciaDocumento(e.target.value)}
                    className="precision-input font-mono"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5">
                    Observaciones
                  </label>
                  <input
                    type="text"
                    placeholder="Notas sobre condiciones de entrega, combustible, devolución..."
                    value={observaciones}
                    onChange={(e) => setObservaciones(e.target.value)}
                    className="precision-input"
                  />
                </div>
              </div>
            </section>

            {/* Bloque Resumen BM Navy + Gold */}
            <div className="px-4 py-3.5 bg-[#1D2B4E] text-white rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs">
              <div>
                <span className="text-xs font-semibold text-slate-200 block">
                  Costo Estimado del Período al Proveedor:
                </span>
                <span className="text-[11px] text-slate-300">
                  Cálculo proyectado según modalidad, tarifa y fechas seleccionadas
                </span>
              </div>
              <span className="text-lg sm:text-xl font-bold text-[#FDC62B] tabular-nums">
                {formatCurrency(montoEstimadoPreview)}
              </span>
            </div>
          </div>

          {/* Footer Fijo */}
          <div className="px-5 sm:px-6 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn-precision-outline w-full sm:w-auto cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-precision-primary w-full sm:w-auto cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar Período y Habilitar en Inventario'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
