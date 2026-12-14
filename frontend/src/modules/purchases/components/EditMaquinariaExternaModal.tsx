import React, { useState, useEffect, useMemo } from 'react';
import { X, Pencil, AlertTriangle, Calendar, Save, Truck } from 'lucide-react';
import type { Provider } from '../../providers/types/provider.types';
import type {
  EquipoExternoInventario,
  ModalidadSubarriendoProveedor,
  SubarriendoProveedor,
} from '../types/purchases.types';
import { updateEquipoExterno } from '../services/purchases.api';
import { getCategories, getBrands } from '../../inventory/services/inventory.api';
import { numberingApi } from '../../numbering/services/numbering.api';
import { formatCurrency } from '../../../shared/utils/formatters';

interface EditMaquinariaExternaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  equipo: EquipoExternoInventario | null;
  subarriendo?: SubarriendoProveedor | null;
  providers: Provider[];
}

export const EditMaquinariaExternaModal: React.FC<EditMaquinariaExternaModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  equipo,
  subarriendo,
  providers,
}) => {
  const [modelo, setModelo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [numeroSerie, setNumeroSerie] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [marcaId, setMarcaId] = useState('');
  const [sucursalId, setSucursalId] = useState('');
  const [precioRentaDia, setPrecioRentaDia] = useState('');
  const [precioRentaHora, setPrecioRentaHora] = useState('');
  const [disponibleParaRenta, setDisponibleParaRenta] = useState(true);

  const [proveedorId, setProveedorId] = useState('');
  const [proveedorNombre, setProveedorNombre] = useState('');
  const [precioProveedor, setPrecioProveedor] = useState('');

  // Campos del período activo (si existe)
  const [modalidad, setModalidad] = useState<ModalidadSubarriendoProveedor>('POR_DIA');
  const [cantidadUnidades, setCantidadUnidades] = useState('1');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFinEstimada, setFechaFinEstimada] = useState('');
  const [duracionManual, setDuracionManual] = useState('');
  const [referenciaDocumento, setReferenciaDocumento] = useState('');
  const [observaciones, setObservaciones] = useState('');

  const [categorias, setCategorias] = useState<Array<{ id: string; nombre: string }>>([]);
  const [marcas, setMarcas] = useState<Array<{ id: string; nombre: string }>>([]);
  const [sucursales, setSucursales] = useState<Array<{ id: string; nombre: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeSub = useMemo(
    () => subarriendo ?? equipo?.subarriendos?.[0] ?? null,
    [subarriendo, equipo],
  );

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.allSettled([getCategories(), getBrands(), numberingApi.getSucursales()]).then(
      ([catRes, marRes, sucRes]) => {
        if (!active) return;
        if (catRes.status === 'fulfilled' && Array.isArray(catRes.value)) {
          setCategorias(catRes.value);
        }
        if (marRes.status === 'fulfilled' && Array.isArray(marRes.value)) {
          setMarcas(marRes.value);
        }
        if (sucRes.status === 'fulfilled' && Array.isArray(sucRes.value)) {
          setSucursales(sucRes.value);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !equipo) return;
    setModelo(equipo.modelo || '');
    setCodigo(equipo.codigo || '');
    setNumeroSerie(equipo.numeroSerie || '');
    setCategoriaId(equipo.categoria?.id || equipo.categoriaId || '');
    setMarcaId(equipo.marca?.id || equipo.marcaId || '');
    setSucursalId(equipo.sucursal?.id || equipo.sucursalId || '');
    setPrecioRentaDia(
      equipo.precioRentaDia != null ? String(Number(equipo.precioRentaDia)) : '',
    );
    setPrecioRentaHora(
      equipo.precioRentaHora != null ? String(Number(equipo.precioRentaHora)) : '',
    );
    setDisponibleParaRenta(equipo.disponibleParaRenta !== false);

    const provId = activeSub?.proveedorId || equipo.proveedorId || equipo.proveedor?.id || '';
    setProveedorId(provId);
    setProveedorNombre(
      activeSub?.proveedorNombre ||
        equipo.proveedor?.nombre ||
        equipo.proveedorNombre ||
        providers.find((p) => p.id === provId)?.nombre ||
        '',
    );
    const tarifa =
      activeSub?.tarifaProveedor != null
        ? Number(activeSub.tarifaProveedor)
        : equipo.precioProveedor != null
          ? Number(equipo.precioProveedor)
          : 0;
    setPrecioProveedor(String(tarifa));

    if (activeSub) {
      setModalidad(activeSub.modalidad || 'POR_DIA');
      setCantidadUnidades(String(activeSub.cantidadUnidades || 1));
      setFechaInicio(
        activeSub.fechaInicio ? new Date(activeSub.fechaInicio).toISOString().slice(0, 10) : '',
      );
      setFechaFinEstimada(
        activeSub.fechaFinEstimada
          ? new Date(activeSub.fechaFinEstimada).toISOString().slice(0, 10)
          : '',
      );
      setDuracionManual('');
      setReferenciaDocumento(activeSub.referenciaDocumento || '');
      setObservaciones(activeSub.observaciones || '');
    } else {
      setModalidad('POR_DIA');
      setCantidadUnidades('1');
      setFechaInicio('');
      setFechaFinEstimada('');
      setDuracionManual('');
      setReferenciaDocumento('');
      setObservaciones('');
    }
    setError(null);
  }, [isOpen, equipo, activeSub, providers]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  const montoEstimadoPreview = useMemo(() => {
    if (!activeSub) return null;
    const tarifa = Number(precioProveedor) || 0;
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
  }, [activeSub, precioProveedor, cantidadUnidades, modalidad, duracionManual, fechaInicio, fechaFinEstimada]);

  if (!isOpen || !equipo) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelo.trim()) {
      setError('El nombre o modelo de la maquinaria es requerido.');
      return;
    }
    if (!proveedorId && !proveedorNombre.trim()) {
      setError('Indica el proveedor de la maquinaria.');
      return;
    }
    if (precioProveedor === '' || Number(precioProveedor) < 0) {
      setError('Indica una tarifa de proveedor válida (mayor o igual a 0).');
      return;
    }
    if (activeSub && fechaInicio && fechaFinEstimada && fechaFinEstimada < fechaInicio) {
      setError('La fecha fin estimada no puede ser anterior a la fecha de inicio.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateEquipoExterno(equipo.id, {
        modelo: modelo.trim(),
        codigo: codigo.trim(),
        numeroSerie: numeroSerie.trim(),
        categoriaId: categoriaId || undefined,
        marcaId: marcaId || undefined,
        sucursalId: sucursalId || undefined,
        proveedorId: proveedorId || undefined,
        proveedorNombre: proveedorNombre.trim() || undefined,
        precioProveedor: Number(precioProveedor),
        precioRentaDia: precioRentaDia !== '' ? Number(precioRentaDia) : undefined,
        precioRentaHora: precioRentaHora !== '' ? Number(precioRentaHora) : undefined,
        disponibleParaRenta,
        ...(activeSub
          ? {
              subarriendoId: activeSub.id,
              modalidad,
              cantidadUnidades: Number(cantidadUnidades) || 1,
              fechaInicio: fechaInicio || undefined,
              fechaFinEstimada: fechaFinEstimada || undefined,
              duracionEstimadaValor: duracionManual ? Number(duracionManual) : undefined,
              referenciaDocumento: referenciaDocumento.trim(),
              observaciones: observaciones.trim(),
            }
          : {}),
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setError(Array.isArray(msg) ? msg.join(' · ') : msg || 'No se pudo actualizar la maquinaria externa.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-maquinaria-externa-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#DCE2EC] flex flex-col max-h-[92vh] overflow-hidden">
        {/* Cabecera BM */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-[#1D2B4E] text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FDC62B]/15 border border-[#FDC62B]/35 text-[#FDC62B] flex items-center justify-center shrink-0">
              <Pencil className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="edit-maquinaria-externa-title" className="text-base font-bold truncate">
                Editar Maquinaria Externa
              </h2>
              <p className="text-xs text-white/75 truncate">
                {equipo.codigo ? `[${equipo.codigo}] ` : ''}
                {equipo.modelo}
                {activeSub ? ` · Período ${activeSub.codigo}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Cerrar"
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Bloque 1: Datos completos de la maquinaria */}
          <div className="bg-[#F8FAFC] border border-[#DCE2EC] rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E5E8EE] pb-2.5">
              <Truck className="w-4 h-4 text-[#1D2B4E]" />
              <h3 className="text-xs font-bold text-[#1D2B4E] uppercase tracking-wider">
                Datos de la Maquinaria en Inventario
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Modelo / Nombre de Maquinaria *
                </label>
                <input
                  type="text"
                  required
                  value={modelo}
                  onChange={(e) => setModelo(e.target.value)}
                  placeholder="Ej. GENERADOR DEPCO 56 KVH"
                  className="precision-input w-full text-xs bg-white font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#1D2B4E] uppercase tracking-wider mb-1">
                  Código Interno
                </label>
                <input
                  type="text"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  placeholder="Ej. 03-44"
                  className="precision-input w-full text-xs bg-white font-mono font-bold border-[#1D2B4E]/35"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Número de Serie
                </label>
                <input
                  type="text"
                  value={numeroSerie}
                  onChange={(e) => setNumeroSerie(e.target.value)}
                  placeholder="Opcional"
                  className="precision-input w-full text-xs bg-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Categoría
                </label>
                <select
                  value={categoriaId}
                  onChange={(e) => setCategoriaId(e.target.value)}
                  className="precision-input w-full text-xs bg-white"
                >
                  <option value="">Seleccionar categoría...</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Marca / Fabricante
                </label>
                <select
                  value={marcaId}
                  onChange={(e) => setMarcaId(e.target.value)}
                  className="precision-input w-full text-xs bg-white"
                >
                  <option value="">Seleccionar marca...</option>
                  {marcas.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Sucursal
                </label>
                <select
                  value={sucursalId}
                  onChange={(e) => setSucursalId(e.target.value)}
                  className="precision-input w-full text-xs bg-white"
                >
                  <option value="">Sucursal actual</option>
                  {sucursales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Precio Renta Cliente / Día (C$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={precioRentaDia}
                  onChange={(e) => setPrecioRentaDia(e.target.value)}
                  placeholder="0.00"
                  className="precision-input w-full text-xs bg-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Precio Renta Cliente / Hora (C$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={precioRentaHora}
                  onChange={(e) => setPrecioRentaHora(e.target.value)}
                  placeholder="Opcional"
                  className="precision-input w-full text-xs bg-white font-mono"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1D2B4E] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={disponibleParaRenta}
                onChange={(e) => setDisponibleParaRenta(e.target.checked)}
                className="w-4 h-4 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
              />
              <span>Disponible para renta en Cotizaciones y Contratos</span>
            </label>
          </div>

          {/* Bloque 2: Proveedor y Período Activo */}
          <div className="bg-[#F8FAFC] border border-[#DCE2EC] rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E8EE] pb-2.5">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1D2B4E]" />
                <h3 className="text-xs font-bold text-[#1D2B4E] uppercase tracking-wider">
                  {activeSub
                    ? `Proveedor y Período Activo (${activeSub.codigo})`
                    : 'Proveedor y Tarifa de Subarriendo'}
                </h3>
              </div>
              {montoEstimadoPreview !== null && (
                <span className="text-xs font-bold font-mono text-[#1D2B4E] bg-white border border-[#DCE2EC] px-2.5 py-1 rounded-lg tabular-nums">
                  Estimado: {formatCurrency(montoEstimadoPreview)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Proveedor *
                </label>
                <select
                  value={proveedorId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setProveedorId(id);
                    const p = providers.find((x) => x.id === id);
                    if (p) setProveedorNombre(p.nombre);
                  }}
                  className="precision-input w-full text-xs bg-white"
                >
                  <option value="">Seleccionar proveedor...</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                  Tarifa Proveedor (C$) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={precioProveedor}
                  onChange={(e) => setPrecioProveedor(e.target.value)}
                  className="precision-input w-full text-xs bg-white font-mono font-bold"
                />
              </div>

              {activeSub && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                      Modalidad de Cobro
                    </label>
                    <select
                      value={modalidad}
                      onChange={(e) => setModalidad(e.target.value as ModalidadSubarriendoProveedor)}
                      className="precision-input w-full text-xs bg-white"
                    >
                      <option value="POR_DIA">Por Día</option>
                      <option value="POR_HORA">Por Hora</option>
                      <option value="POR_MES">Por Mes</option>
                      <option value="MONTO_FIJO">Monto Fijo</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                      Fecha Inicio
                    </label>
                    <input
                      type="date"
                      value={fechaInicio}
                      onChange={(e) => setFechaInicio(e.target.value)}
                      className="precision-input w-full text-xs bg-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                      Fecha Fin Estimada
                    </label>
                    <input
                      type="date"
                      value={fechaFinEstimada}
                      onChange={(e) => setFechaFinEstimada(e.target.value)}
                      className="precision-input w-full text-xs bg-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                      Cantidad Unidades
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={cantidadUnidades}
                      onChange={(e) => setCantidadUnidades(e.target.value)}
                      className="precision-input w-full text-xs bg-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                      Ref. / Documento Proveedor
                    </label>
                    <input
                      type="text"
                      value={referenciaDocumento}
                      onChange={(e) => setReferenciaDocumento(e.target.value)}
                      placeholder="Ej. FAC-00123 / Remisión"
                      className="precision-input w-full text-xs bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                      Duración Manual (opcional)
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={duracionManual}
                      onChange={(e) => setDuracionManual(e.target.value)}
                      placeholder="Auto según fechas"
                      className="precision-input w-full text-xs bg-white font-mono"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider mb-1">
                      Observaciones
                    </label>
                    <input
                      type="text"
                      value={observaciones}
                      onChange={(e) => setObservaciones(e.target.value)}
                      placeholder="Notas adicionales del préstamo o subarriendo..."
                      className="precision-input w-full text-xs bg-white"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Pie de acciones */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-2 border-t border-[#E5E8EE]">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="btn-precision-outline text-xs py-2 px-4 cursor-pointer w-full sm:w-auto"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-precision-primary text-xs py-2 px-5 cursor-pointer w-full sm:w-auto inline-flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4 text-[#FDC62B]" />
              <span>{saving ? 'Guardando cambios...' : 'Guardar Cambios'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
