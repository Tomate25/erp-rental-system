import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Plus,
  Search,
  Tag,
  Calendar,
  Layers,
  Edit2,
  Trash2,
  AlertCircle,
  Clock,
  CheckCircle2,
  Copy,
  TrendingDown,
  X,
} from 'lucide-react';
import type {
  Promocion,
  PromocionItem,
  CreatePromocionPayload,
} from '../types/promotion.types';
import {
  getPromotions,
  createPromotion,
  updatePromotion,
  deletePromotion,
} from '../services/promotions.api';
import { PromotionModal } from '../components/PromotionModal';

type VigenciaStatus = 'VIGENTE' | 'PROGRAMADA' | 'VENCIDA';

const formatCordobas = (value: number | string | null | undefined): string => {
  const num = Number(value) || 0;
  return `C$ ${num.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const parseDateOnly = (dateStr?: string | null): Date | null => {
  if (!dateStr) return null;
  const isoPart = String(dateStr).split('T')[0];
  const parts = isoPart.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

const getVigenciaStatus = (
  fechaInicio?: string | null,
  fechaFin?: string | null,
): VigenciaStatus => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = parseDateOnly(fechaInicio);
  const end = parseDateOnly(fechaFin);

  if (end && end < today) return 'VENCIDA';
  if (start && start > today) return 'PROGRAMADA';
  return 'VIGENTE';
};

const formatDateShort = (dateStr?: string | null): string => {
  const d = parseDateOnly(dateStr);
  if (!d) return '';
  return d.toLocaleDateString('es-NI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const getItemCatalogRate = (
  item: PromocionItem,
  tipoCobro: 'POR_DIA' | 'POR_HORA',
): number => {
  if (tipoCobro === 'POR_HORA') {
    const horaEq = Number(item.equipo?.precioRentaHora) || 0;
    if (horaEq > 0) return horaEq;
    const diaBase =
      Number(item.equipo?.precioRentaDia) ||
      Number(item.producto?.precioRentaDia) ||
      0;
    if (diaBase > 0) return diaBase / 8;
    return Number(item.precioUnitarioSugerido) || 0;
  }

  return (
    Number(item.equipo?.precioRentaDia) ||
    Number(item.producto?.precioRentaDia) ||
    Number(item.precioUnitarioSugerido) ||
    0
  );
};

const getPromoCatalogTotal = (promo: Promocion): number => {
  return (promo.items || []).reduce((acc, it) => {
    const tarifa = getItemCatalogRate(it, promo.tipoCobro || 'POR_DIA');
    return acc + tarifa * (Number(it.cantidad) || 1);
  }, 0);
};

export const PromotionsPage: React.FC = () => {
  const [promotions, setPromotions] = useState<Promocion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterActivo, setFilterActivo] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPromo, setSelectedPromo] = useState<Promocion | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const fetchPromotions = async () => {
    setIsLoading(true);
    try {
      const data = await getPromotions();
      setPromotions(data);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Error al cargar promociones');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPromotions();
  }, []);

  const handleOpenCreate = () => {
    setSelectedPromo(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (promo: Promocion) => {
    setSelectedPromo(promo);
    setIsModalOpen(true);
  };

  const handleDuplicate = (promo: Promocion) => {
    const duplicateData: Promocion = {
      ...promo,
      id: '',
      codigo: `${promo.codigo}-COPIA`,
      nombre: `${promo.nombre} (Copia)`,
    };
    setSelectedPromo(duplicateData);
    setIsModalOpen(true);
  };

  const handleToggleActivo = async (promo: Promocion) => {
    setTogglingId(promo.id);
    setFeedback(null);
    try {
      const nextActivo = !promo.activo;
      await updatePromotion(promo.id, { activo: nextActivo });
      await fetchPromotions();
      setFeedback({
        type: 'success',
        message: `Promoción "${promo.nombre}" ${nextActivo ? 'activada' : 'pausada'} correctamente.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err.response?.data?.message ||
          err.message ||
          'No se pudo cambiar el estado de la promoción.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleSave = async (payload: CreatePromocionPayload) => {
    const isEditing = Boolean(selectedPromo && selectedPromo.id);
    if (isEditing && selectedPromo) {
      await updatePromotion(selectedPromo.id, payload);
    } else {
      await createPromotion(payload);
    }
    await fetchPromotions();
    setFeedback({
      type: 'success',
      message: isEditing
        ? `Promoción "${payload.nombre}" actualizada correctamente.`
        : `Promoción "${payload.nombre}" creada correctamente.`,
    });
  };

  const handleConfirmDelete = async (promo: Promocion) => {
    setDeletingId(promo.id);
    setFeedback(null);
    try {
      await deletePromotion(promo.id);
      setConfirmDeleteId(null);
      await fetchPromotions();
      setFeedback({
        type: 'success',
        message: `Promoción "${promo.nombre}" eliminada o desactivada del catálogo.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err.response?.data?.message ||
          err.message ||
          'Error al eliminar la promoción.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  // Filtrado completo por código, nombre, descripción y equipos/productos incluidos
  const filteredPromotions = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return promotions.filter((p) => {
      if (filterActivo === 'ACTIVE' && !p.activo) return false;
      if (filterActivo === 'INACTIVE' && p.activo) return false;

      if (term) {
        const matchCode = p.codigo?.toLowerCase().includes(term);
        const matchName = p.nombre?.toLowerCase().includes(term);
        const matchDesc = p.descripcion?.toLowerCase().includes(term);
        const matchItem = p.items?.some(
          (i) =>
            i.producto?.nombre?.toLowerCase().includes(term) ||
            i.producto?.codigo?.toLowerCase().includes(term) ||
            i.equipo?.descripcion?.toLowerCase().includes(term) ||
            i.equipo?.codigo?.toLowerCase().includes(term) ||
            i.equipo?.modelo?.toLowerCase().includes(term) ||
            i.notas?.toLowerCase().includes(term),
        );
        return Boolean(matchCode || matchName || matchDesc || matchItem);
      }
      return true;
    });
  }, [promotions, filterActivo, searchTerm]);

  // Métricas compactas KPI
  const metrics = useMemo(() => {
    const total = promotions.length;
    const activasCount = promotions.filter((p) => p.activo).length;
    const inactivasCount = total - activasCount;
    const activasVigentes = promotions.filter(
      (p) => p.activo && getVigenciaStatus(p.fechaInicio, p.fechaFin) === 'VIGENTE',
    ).length;

    const equiposAsignados = promotions.reduce(
      (sum, p) => sum + (p.items?.reduce((s, i) => s + (Number(i.cantidad) || 1), 0) || 0),
      0,
    );

    const activeDiscounts = promotions
      .filter((p) => p.activo)
      .map((p) => {
        const catalogTotal = getPromoCatalogTotal(p);
        const comboPrice = Number(p.precioCombo) || 0;
        if (catalogTotal <= 0) return null;
        const saving = Math.max(0, catalogTotal - comboPrice);
        return (saving / catalogTotal) * 100;
      })
      .filter((pct): pct is number => pct !== null);

    const ahorroPromedio =
      activeDiscounts.length > 0
        ? Math.round(
            activeDiscounts.reduce((sum, pct) => sum + pct, 0) / activeDiscounts.length,
          )
        : 0;

    return {
      total,
      activasCount,
      inactivasCount,
      activasVigentes,
      equiposAsignados,
      ahorroPromedio,
    };
  }, [promotions]);

  return (
    <div className="w-full space-y-4 pb-8">
      {/* Header Corporativo Compacto */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg font-bold text-[#1D2B4E] tracking-tight flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1D2B4E] text-[#FDC62B] shrink-0">
                <Sparkles className="w-4 h-4" />
              </span>
              Promociones y Combos de Maquinaria
            </h1>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
              Ofertas y Cotizaciones
            </span>
          </div>
          <p className="text-xs text-[#686B76] mt-1">
            Paquetes de maquinaria con tarifa preferencial aplicables directamente al emitir cotizaciones.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          type="button"
          className="btn-precision-primary !py-2 !px-4 !text-xs w-fit cursor-pointer"
        >
          <Plus className="w-4 h-4 text-[#FDC62B]" />
          <span>Nueva Promoción / Combo</span>
        </button>
      </header>

      {/* Franja de 4 KPIs Compactos */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Resumen de promociones">
        <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
              Total Combos
            </span>
            <Tag className="w-4 h-4 text-[#1D2B4E]/70 shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-1.5">
            {metrics.total}
          </div>
          <p className="text-[11px] text-[#686B76] mt-0.5 truncate">
            Registrados en catálogo
          </p>
        </div>

        <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
              Activos y Vigentes
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-1.5">
            {metrics.activasVigentes}
          </div>
          <p className="text-[11px] text-[#686B76] mt-0.5 truncate">
            Disponibles para cotizar hoy
          </p>
        </div>

        <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
              Equipos Asignados
            </span>
            <Layers className="w-4 h-4 text-[#4A5568] shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums mt-1.5">
            {metrics.equiposAsignados}
          </div>
          <p className="text-[11px] text-[#686B76] mt-0.5 truncate">
            Unidades incluidas en combos
          </p>
        </div>

        <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
              Ahorro Promedio
            </span>
            <TrendingDown className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-emerald-700 tabular-nums mt-1.5">
            {metrics.ahorroPromedio}%
          </div>
          <p className="text-[11px] text-[#686B76] mt-0.5 truncate">
            Descuento real vs. catálogo
          </p>
        </div>
      </section>

      {/* Banner de Feedback Inline */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs font-medium rounded-xl border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 transition-colors cursor-pointer"
            title="Cerrar notificación"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Alerta de Error de Carga */}
      {error && (
        <div className="flex items-center gap-2.5 px-4 py-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Barra de Búsqueda y Filtros */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center shadow-2xs">
        <div className="relative w-full md:max-w-md">
          <Search className="w-4 h-4 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Buscar por código, combo, equipo o modelo..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-8 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
              title="Limpiar búsqueda"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between md:justify-end gap-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
            Estado:
          </span>
          <div className="inline-flex rounded-xl border border-[#DCE2EC] p-0.5 bg-[#F4F6F9] text-xs">
            <button
              type="button"
              onClick={() => setFilterActivo('ACTIVE')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer tabular-nums ${
                filterActivo === 'ACTIVE'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
            >
              Activas ({metrics.activasCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterActivo('ALL')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer tabular-nums ${
                filterActivo === 'ALL'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
            >
              Todas ({metrics.total})
            </button>
            <button
              type="button"
              onClick={() => setFilterActivo('INACTIVE')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer tabular-nums ${
                filterActivo === 'INACTIVE'
                  ? 'bg-[#1D2B4E] text-white shadow-2xs'
                  : 'text-[#686B76] hover:text-[#1D2B4E]'
              }`}
            >
              Pausadas ({metrics.inactivasCount})
            </button>
          </div>
        </div>
      </div>

      {/* Tabla de Promociones de Alta Densidad */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl overflow-hidden shadow-2xs">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-[#686B76]">
            Cargando promociones y combos de maquinaria...
          </div>
        ) : filteredPromotions.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-10 h-10 mx-auto mb-3 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#1D2B4E]" />
            </div>
            <h3 className="text-sm font-semibold text-[#1D2B4E]">
              No se encontraron promociones
            </h3>
            <p className="text-xs text-[#686B76] mt-1 max-w-sm mx-auto">
              {searchTerm
                ? 'No hay promociones que coincidan con el término buscado.'
                : 'Aún no hay combos configurados para este filtro. Crea uno para ofrecer tarifas preferenciales al cotizar.'}
            </p>
            {!searchTerm && (
              <button
                onClick={handleOpenCreate}
                type="button"
                className="mt-4 btn-precision-primary !py-2 !px-3.5 !text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#FDC62B]" />
                <span>Crear Primera Promoción</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#686B76] border-b border-[#E5E8EE]">
                  <th className="py-2.5 px-4">Código / Combo</th>
                  <th className="py-2.5 px-4">Máquinas Incluidas</th>
                  <th className="py-2.5 px-4 text-right">Tarifa Combo</th>
                  <th className="py-2.5 px-4">Vigencia / Condiciones</th>
                  <th className="py-2.5 px-4 text-center">Estado</th>
                  <th className="py-2.5 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE] text-xs text-[#1D2B4E]">
                {filteredPromotions.map((promo) => {
                  const hasItems = promo.items && promo.items.length > 0;
                  const precioComboNum = Number(promo.precioCombo) || 0;
                  const precioCatalogoIndividual = getPromoCatalogTotal(promo);
                  const ahorro = Math.max(0, precioCatalogoIndividual - precioComboNum);
                  const porcentajeAhorro =
                    precioCatalogoIndividual > 0 && ahorro > 0
                      ? Math.round((ahorro / precioCatalogoIndividual) * 100)
                      : 0;
                  const vigencia = getVigenciaStatus(promo.fechaInicio, promo.fechaFin);
                  const isConfirmingDelete = confirmDeleteId === promo.id;
                  const isDeleting = deletingId === promo.id;
                  const isToggling = togglingId === promo.id;

                  return (
                    <tr
                      key={promo.id}
                      className={`hover:bg-[#F8FAFC] transition-colors ${
                        !promo.activo ? 'bg-[#F8FAFC]/60 text-[#686B76]' : ''
                      }`}
                    >
                      {/* Código y Nombre */}
                      <td className="py-3 px-4 align-top min-w-[210px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                            {promo.codigo}
                          </span>
                        </div>
                        <div className="font-semibold text-xs text-[#1D2B4E] mt-1.5 leading-snug">
                          {promo.nombre}
                        </div>
                        {promo.descripcion && (
                          <div className="text-[11px] text-[#686B76] mt-0.5 line-clamp-1">
                            {promo.descripcion}
                          </div>
                        )}
                      </td>

                      {/* Equipos Incluidos */}
                      <td className="py-3 px-4 align-top min-w-[220px]">
                        {hasItems ? (
                          <div className="flex flex-wrap gap-1.5">
                            {promo.items.map((item, idx) => (
                              <div
                                key={item.id || idx}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#E5E8EE] text-[11px] text-[#1D2B4E]"
                              >
                                {item.equipo?.codigo && (
                                  <span className="font-mono text-[10px] font-semibold text-[#686B76]">
                                    {item.equipo.codigo}
                                  </span>
                                )}
                                <span className="font-medium truncate max-w-[180px]">
                                  {item.equipo?.descripcion ||
                                    item.equipo?.modelo ||
                                    item.producto?.nombre ||
                                    item.notas ||
                                    'Equipo asignado'}
                                </span>
                                <span className="font-semibold text-[#1D2B4E] bg-[#EEF2F8] border border-[#DCE2EC] px-1.5 rounded text-[10px] tabular-nums">
                                  x{item.cantidad}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#686B76] italic">
                            Sin máquinas asignadas
                          </span>
                        )}
                      </td>

                      {/* Tarifa Catálogo vs Tarifa Combo y Ahorro */}
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        {precioCatalogoIndividual > 0 && (
                          <div className="text-[11px] text-[#686B76] line-through tabular-nums">
                            {formatCordobas(precioCatalogoIndividual)}
                          </div>
                        )}
                        <div className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                          {formatCordobas(precioComboNum)}
                          <span className="text-[11px] font-normal text-[#686B76] ml-1">
                            /{promo.tipoCobro === 'POR_HORA' ? 'hora' : 'día'}
                          </span>
                        </div>
                        {ahorro > 0 && (
                          <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-[10px] tabular-nums">
                            <TrendingDown className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>
                              -{porcentajeAhorro}% ({formatCordobas(ahorro)})
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Vigencia y Condiciones */}
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-xs text-[#1D2B4E]">
                          <Calendar className="w-3.5 h-3.5 text-[#686B76] shrink-0" />
                          <span className="tabular-nums">
                            {promo.fechaInicio ? formatDateShort(promo.fechaInicio) : 'Siempre'}
                            {' – '}
                            {promo.fechaFin ? formatDateShort(promo.fechaFin) : 'Indefinida'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              vigencia === 'VIGENTE'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : vigencia === 'PROGRAMADA'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                vigencia === 'VIGENTE'
                                  ? 'bg-emerald-600'
                                  : vigencia === 'PROGRAMADA'
                                  ? 'bg-amber-500'
                                  : 'bg-red-600'
                              }`}
                            />
                            {vigencia === 'VIGENTE'
                              ? 'Vigente'
                              : vigencia === 'PROGRAMADA'
                              ? 'Programada'
                              : 'Vencida'}
                          </span>

                          {promo.diasMinimos > 1 ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#686B76] tabular-nums">
                              <Clock className="w-3 h-3 text-[#686B76]" />
                              Mín. {promo.diasMinimos} días
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#686B76]">Sin mínimo</span>
                          )}
                        </div>
                      </td>

                      {/* Estado Activa / Pausada */}
                      <td className="py-3 px-4 align-top text-center">
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => handleToggleActivo(promo)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                            promo.activo
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-[#F4F6F9] text-[#686B76] border-[#DCE2EC] hover:bg-[#EEF2F8] hover:text-[#1D2B4E]'
                          }`}
                          title="Clic para activar o pausar esta promoción"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              promo.activo ? 'bg-emerald-600' : 'bg-[#686B76]'
                            }`}
                          />
                          {isToggling
                            ? 'Guardando...'
                            : promo.activo
                            ? 'Activa'
                            : 'Pausada'}
                        </button>
                      </td>

                      {/* Acciones con Confirmación Inline */}
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                            <span className="text-[11px] font-semibold text-red-700 mr-0.5">
                              ¿Eliminar?
                            </span>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleConfirmDelete(promo)}
                              className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isDeleting ? 'Eliminando...' : 'Confirmar'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-0.5 text-[11px] font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] hover:bg-[#F4F6F9] rounded-md transition-colors cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleDuplicate(promo)}
                              className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer"
                              title="Duplicar combo"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(promo)}
                              className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer"
                              title="Editar promoción"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(promo.id)}
                              className="p-1.5 text-[#686B76] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="Eliminar o desactivar promoción"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Formulario de Alta y Edición */}
      <PromotionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSave}
        promotionToEdit={selectedPromo}
      />
    </div>
  );
};
