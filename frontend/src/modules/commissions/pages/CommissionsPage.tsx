import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Award,
  Plus,
  RotateCcw,
  Percent,
  Calculator,
  Edit2,
  Trash2,
  Check,
  X,
  AlertTriangle,
  Info,
  Coins,
  Banknote,
  TrendingUp,
  Users,
  Sparkles,
  RefreshCw,
  FileText,
  CheckCircle2,
  Calendar,
  ShieldCheck,
  Handshake,
  Search,
  Eye,
  Receipt,
} from 'lucide-react';
import {
  getCommissionRules,
  createCommissionRule,
  updateCommissionRule,
  deleteCommissionRule,
  seedDefaultCommissionRules,
  seedRulesForAllSellers,
  calculateCommission,
  getTeamSettlement,
} from '../services/commissions.api';
import type {
  ReglaComision,
  ResultadoComision,
  TeamSettlementResponse,
  SettlementItem,
} from '../services/commissions.api';
import { getUsers } from '../../security/services/security.api';
import type { UserDetail } from '../../security/types/security.types';
import { formatCurrency } from '../../../shared/utils/formatters';

const buildMonthOptions = (count = 12): Array<{ value: string; label: string }> => {
  const options: Array<{ value: string; label: string }> = [
    { value: 'TODOS', label: 'Histórico completo' },
  ];
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('es-NI', { month: 'long', year: 'numeric' });
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const rawLabel = formatter.format(d);
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    options.push({ value: `${yyyy}-${mm}`, label });
  }
  return options;
};

const getInitials = (name: string): string => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BM';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const extractErrorMessage = (err: unknown, fallback: string): string => {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
};

type ConfirmDialogState = {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'navy' | 'danger';
  onConfirm: () => Promise<void>;
} | null;

export const CommissionsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'settlement' | 'rules' | 'simulator'>('settlement');
  const [selectedMonth, setSelectedMonth] = useState<string>('TODOS');
  const monthOptions = useMemo(() => buildMonthOptions(12), []);

  // Datos
  const [rules, setRules] = useState<ReglaComision[]>([]);
  const [users, setUsers] = useState<UserDetail[]>([]);
  const [settlementData, setSettlementData] = useState<TeamSettlementResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isActionRunning, setIsActionRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filtros de liquidación
  const [sellerSearch, setSellerSearch] = useState('');
  const [onlyWithSales, setOnlyWithSales] = useState(false);

  // Modal Detalle de Liquidación de Vendedor
  const [selectedSeller, setSelectedSeller] = useState<SettlementItem | null>(null);

  // Modal de confirmación BM (reemplaza confirm nativo)
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);

  // Modal Crear / Editar Regla
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<ReglaComision | null>(null);
  const [isSavingRule, setIsSavingRule] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [formData, setFormData] = useState<{
    usuarioId: string;
    desdeMonto: number;
    hastaMonto: string;
    porcentaje: number;
  }>({
    usuarioId: '',
    desdeMonto: 0,
    hastaMonto: '',
    porcentaje: 3,
  });

  // Simulador / Liquidador
  const [simUsuarioId, setSimUsuarioId] = useState('');
  const [simMontoVentas, setSimMontoVentas] = useState<number>(279450);
  const [simResult, setSimResult] = useState<ResultadoComision | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);

  // Filtro de reglas
  const [filterUser, setFilterUser] = useState<string>('ALL');

  const showSuccess = useCallback((msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => {
      setSuccessMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const fetchData = useCallback(async (mes: string) => {
    setError(null);
    try {
      const [rulesRes, usersRes, settlementRes] = await Promise.all([
        getCommissionRules(),
        getUsers(),
        getTeamSettlement(mes),
      ]);
      setRules(rulesRes);
      setUsers(usersRes);
      setSettlementData(settlementRes);

      if (settlementRes?.liquidaciones && settlementRes.liquidaciones.length > 0) {
        const top =
          settlementRes.liquidaciones.find((l) => l.totalVendido > 0) ||
          settlementRes.liquidaciones[0];
        setSimUsuarioId((prev) => prev || top.usuarioId);
        if (top.totalVendido > 0) {
          setSimMontoVentas((prev) => (prev > 0 ? prev : top.totalVendido));
        }
      }
    } catch (err: unknown) {
      setError(extractErrorMessage(err, 'Error al sincronizar los datos de comisiones.'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setIsLoading(true);
    fetchData(selectedMonth);
  }, [selectedMonth, fetchData]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchData(selectedMonth);
  };

  const requestSeedAllSellers = () => {
    setConfirmDialog({
      title: 'Aplicar escala universal al equipo',
      description:
        'Se asegurará la escala estándar (C$ 1 – 800,000: 3% · C$ 800,001 – 1,200,000: 2% · > C$ 1,200,000: 1%) para todos los vendedores activos sin eliminar ventas registradas.',
      confirmLabel: 'Aplicar escala universal',
      tone: 'navy',
      onConfirm: async () => {
        setIsActionRunning(true);
        try {
          await seedRulesForAllSellers();
          showSuccess('Escala universal aplicada correctamente a todos los asesores comerciales.');
          await fetchData(selectedMonth);
        } catch (err: unknown) {
          setError(
            extractErrorMessage(err, 'No se pudo aplicar la escala universal al equipo.'),
          );
        } finally {
          setIsActionRunning(false);
          setConfirmDialog(null);
        }
      },
    });
  };

  const requestSeedDefaults = () => {
    setConfirmDialog({
      title: 'Restaurar escalas predeterminadas',
      description:
        'Se verificarán y asegurarán las escalas predeterminadas globales del sistema para garantizar el cálculo de comisiones.',
      confirmLabel: 'Restaurar escalas',
      tone: 'navy',
      onConfirm: async () => {
        setIsActionRunning(true);
        try {
          await seedDefaultCommissionRules();
          showSuccess('Escalas predeterminadas del sistema verificadas con éxito.');
          await fetchData(selectedMonth);
        } catch (err: unknown) {
          setError(extractErrorMessage(err, 'No se pudieron restaurar las escalas.'));
        } finally {
          setIsActionRunning(false);
          setConfirmDialog(null);
        }
      },
    });
  };

  const handleOpenCreateModal = () => {
    setEditingRule(null);
    setModalError(null);
    setFormData({
      usuarioId: '',
      desdeMonto: 0,
      hastaMonto: '',
      porcentaje: 3,
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (rule: ReglaComision) => {
    setEditingRule(rule);
    setModalError(null);
    setFormData({
      usuarioId: rule.usuarioId || '',
      desdeMonto: rule.desdeMonto,
      hastaMonto: rule.hastaMonto ? String(rule.hastaMonto) : '',
      porcentaje: rule.porcentaje,
    });
    setIsModalOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const desde = Number(formData.desdeMonto);
    const hasta = formData.hastaMonto ? Number(formData.hastaMonto) : null;
    const porcentaje = Number(formData.porcentaje);

    if (hasta !== null && hasta <= desde) {
      setModalError('El monto "Hasta" debe ser mayor al monto "Desde".');
      return;
    }

    setIsSavingRule(true);
    try {
      const payload = {
        usuarioId: formData.usuarioId ? formData.usuarioId : null,
        desdeMonto: desde,
        hastaMonto: hasta,
        porcentaje,
      };

      if (editingRule) {
        await updateCommissionRule(editingRule.id, payload);
        showSuccess('Escala de comisión actualizada correctamente.');
      } else {
        await createCommissionRule(payload);
        showSuccess('Escala de comisión creada correctamente.');
      }

      setIsModalOpen(false);
      await fetchData(selectedMonth);
    } catch (err: unknown) {
      setModalError(extractErrorMessage(err, 'No se pudo guardar la regla de comisión.'));
    } finally {
      setIsSavingRule(false);
    }
  };

  const requestDeleteRule = (rule: ReglaComision) => {
    const ownerLabel = rule.usuario
      ? `${rule.usuario.nombre} ${rule.usuario.apellido}`
      : rule.nombreVendedor || 'Escala Global';
    setConfirmDialog({
      title: 'Eliminar regla de comisión',
      description: `Se eliminará el tramo de ${formatCurrency(rule.desdeMonto)} a ${
        rule.hastaMonto ? formatCurrency(rule.hastaMonto) : 'Sin límite'
      } (${rule.porcentaje}%) perteneciente a ${ownerLabel}.`,
      confirmLabel: 'Eliminar regla',
      tone: 'danger',
      onConfirm: async () => {
        setIsActionRunning(true);
        try {
          await deleteCommissionRule(rule.id);
          showSuccess('Regla de comisión eliminada correctamente.');
          await fetchData(selectedMonth);
        } catch (err: unknown) {
          setError(extractErrorMessage(err, 'No se pudo eliminar la regla de comisión.'));
        } finally {
          setIsActionRunning(false);
          setConfirmDialog(null);
        }
      },
    });
  };

  const runSimulationFor = useCallback(async (usuarioId: string, montoVentas: number) => {
    if (!usuarioId || !Number.isFinite(montoVentas) || montoVentas < 0) return;
    setIsSimulating(true);
    setError(null);
    try {
      const res = await calculateCommission({
        usuarioId,
        montoVentas: Number(montoVentas),
      });
      setSimResult(res);
    } catch (err: unknown) {
      setError(extractErrorMessage(err, 'No se pudo calcular la simulación de comisión.'));
    } finally {
      setIsSimulating(false);
    }
  }, []);

  const handleOpenSimulatorForUser = (userItem: SettlementItem) => {
    const targetAmount = userItem.totalVendido > 0 ? userItem.totalVendido : 500000;
    setSimUsuarioId(userItem.usuarioId);
    setSimMontoVentas(targetAmount);
    setActiveTab('simulator');
    void runSimulationFor(userItem.usuarioId, targetAmount);
  };

  const salesUsers = useMemo(
    () =>
      users.filter((u) =>
        u.roles?.some((r) =>
          ['COMERCIAL', 'VENDEDOR', 'ADMIN', 'GERENTE'].includes(r.nombre),
        ),
      ),
    [users],
  );

  const filteredRules = useMemo(
    () =>
      rules.filter((r) => {
        if (filterUser === 'ALL') return true;
        if (filterUser === 'GLOBAL') return !r.usuarioId;
        return r.usuarioId === filterUser;
      }),
    [rules, filterUser],
  );

  const resumen = settlementData?.resumen;
  const liquidaciones = useMemo(
    () => settlementData?.liquidaciones || [],
    [settlementData],
  );

  const filteredLiquidaciones = useMemo(() => {
    const q = sellerSearch.toLowerCase().trim();
    return liquidaciones.filter((item) => {
      if (onlyWithSales && item.totalVendido <= 0) return false;
      if (!q) return true;
      return (
        item.nombre.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.tramoAplicado.toLowerCase().includes(q)
      );
    });
  }, [liquidaciones, sellerSearch, onlyWithSales]);

  const selectedPeriodLabel =
    monthOptions.find((m) => m.value === selectedMonth)?.label || 'Histórico completo';

  const getRuleOwnerName = (rule: ReglaComision): string => {
    if (rule.usuario) return `${rule.usuario.nombre} ${rule.usuario.apellido}`.trim();
    if (rule.nombreVendedor) return rule.nombreVendedor;
    return 'Universal (Todo el equipo)';
  };

  return (
    <div className="animate-fadeIn max-w-7xl mx-auto w-full pb-16 font-sans space-y-6">
      {/* Hero Corporativo BM */}
      <div className="rounded-3xl bg-[#1D2B4E] text-white p-6 sm:p-7 shadow-sm border border-[#1D2B4E] relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 w-72 h-72 rounded-full bg-[#FDC62B]/10 blur-3xl"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDC62B] text-[#1D2B4E] text-[11px] font-black tracking-wide uppercase">
                <Award className="w-3.5 h-3.5" />
                Comisiones BM
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-white/90 text-[11px] font-semibold border border-white/15">
                <Banknote className="w-3.5 h-3.5 text-[#FDC62B]" />
                Córdobas (C$ NIO)
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-white/90 text-[11px] font-semibold border border-white/15">
                <Calendar className="w-3.5 h-3.5 text-[#FDC62B]" />
                {selectedPeriodLabel}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Gestión y Liquidación de Comisiones
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Cálculo automatizado por escalas vigentes, con desglose auditable por venta y acreditación estricta al vendedor titular del cliente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2">
              <Calendar className="w-4 h-4 text-[#FDC62B] shrink-0" />
              <select
                aria-label="Filtrar comisiones por período"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent text-white text-xs font-bold focus:outline-none cursor-pointer pr-1 [&>option]:text-[#1D2B4E]"
              >
                {monthOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing || isLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Actualizar
            </button>

            <button
              type="button"
              onClick={requestSeedAllSellers}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FDC62B]" />
              Escala Universal
            </button>

            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FDC62B] hover:bg-[#eab31c] text-[#1D2B4E] text-xs font-black transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nueva Regla
            </button>
          </div>
        </div>
      </div>

      {/* Banner de Regla de Propiedad del Cliente */}
      <div className="rounded-2xl bg-[#F8FAFC] border border-[#DCE2EC] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-[#1D2B4E]/10 text-[#1D2B4E] shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="text-xs text-[#334155] leading-relaxed">
            <span className="font-extrabold text-[#1D2B4E]">
              Atribución por titular de cartera:{' '}
            </span>
            las ganancias y comisiones de cada cliente siempre corresponden a su{' '}
            <strong className="text-[#1D2B4E]">vendedor titular asignado</strong>. Si otro vendedor atiende al cliente en ausencia del titular, el apoyo queda registrado en el desglose sin restarle comisión al titular.
          </div>
        </div>

        {(resumen?.totalVentasPorApoyo || 0) > 0 && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold whitespace-nowrap shrink-0">
            <Handshake className="w-3.5 h-3.5" />
            {resumen?.totalVentasPorApoyo}{' '}
            {resumen?.totalVentasPorApoyo === 1 ? 'venta por apoyo' : 'ventas por apoyo'}
          </span>
        )}
      </div>

      {/* Alertas de Notificación */}
      {successMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl flex items-center justify-between gap-2 text-xs font-bold animate-fadeIn">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="p-1 rounded-lg hover:bg-emerald-100 text-emerald-700 cursor-pointer"
            aria-label="Cerrar notificación"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl flex items-center justify-between gap-2 text-xs font-bold animate-fadeIn">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 rounded-lg hover:bg-rose-100 text-rose-700 cursor-pointer"
            aria-label="Cerrar error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 Tarjetas de Métricas Ejecutivas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-[#DCE2EC] rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Ventas Comisionables
            </span>
            <div className="p-2 rounded-xl bg-[#1D2B4E]/10 text-[#1D2B4E]">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-[#1D2B4E] tabular-nums">
            {formatCurrency(resumen?.totalVendidoEquipo || 0)}
          </div>
          <span className="text-[11px] text-[#64748B] font-semibold block mt-1 tabular-nums">
            Facturado real: {formatCurrency(resumen?.totalFacturadoEquipo || 0)}
          </span>
        </div>

        <div className="bg-white border border-emerald-200 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Comisiones a Pagar
            </span>
            <div className="p-2 rounded-xl bg-emerald-600 text-white">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-emerald-700 tabular-nums">
            {formatCurrency(resumen?.totalComisionesEquipo || 0)}
          </div>
          <span className="text-[11px] text-emerald-700/80 font-semibold block mt-1 tabular-nums">
            Tasa efectiva media: {resumen?.tasaEfectivaPromedio || 0}%
          </span>
        </div>

        <div className="bg-white border border-[#DCE2EC] rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Vendedor Líder
            </span>
            <div className="p-2 rounded-xl bg-[#FDC62B]/25 text-[#1D2B4E]">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div
            className="text-sm sm:text-base font-black text-[#1D2B4E] truncate"
            title={resumen?.vendedorLider?.nombre || 'Sin ventas aún'}
          >
            {resumen?.vendedorLider?.nombre || 'Sin ventas aún'}
          </div>
          <span className="text-[11px] text-emerald-700 font-bold block mt-1 tabular-nums">
            Comisión: {formatCurrency(resumen?.vendedorLider?.comision || 0)}
          </span>
        </div>

        <div className="bg-white border border-[#DCE2EC] rounded-2xl p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Equipo Comercial
            </span>
            <div className="p-2 rounded-xl bg-slate-100 text-[#1D2B4E]">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-[#1D2B4E] tabular-nums">
            {resumen?.vendedoresConVentas || 0}{' '}
            <span className="text-sm font-bold text-[#64748B]">
              / {resumen?.totalVendedores || 0}
            </span>
          </div>
          <span className="text-[11px] text-[#64748B] font-semibold block mt-1 tabular-nums">
            {resumen?.totalContratos || 0} contratos formalizados
          </span>
        </div>
      </div>

      {/* Escala Estándar BM */}
      <div className="bg-white rounded-2xl border border-[#DCE2EC] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-black text-[#1D2B4E] uppercase tracking-wider">
            <Info className="w-4 h-4 text-[#1D2B4E] shrink-0" />
            <span>Escala Estándar:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] font-semibold text-[#1D2B4E] tabular-nums">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              C$ 1 – 800k: <strong className="text-emerald-700">3%</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] font-semibold text-[#1D2B4E] tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#1D2B4E]" />
              C$ 801k – 1.2M: <strong className="text-[#1D2B4E]">2%</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] font-semibold text-[#1D2B4E] tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#FDC62B]" />
              &gt; C$ 1.2M: <strong className="text-amber-700">1%</strong>
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={requestSeedAllSellers}
          className="text-xs font-bold text-[#1D2B4E] hover:bg-[#F8FAFC] px-3 py-1.5 rounded-xl border border-[#DCE2EC] transition-colors cursor-pointer whitespace-nowrap w-fit"
        >
          Reaplicar al equipo
        </button>
      </div>

      {/* Pestañas BM */}
      <div className="border-b border-[#DCE2EC] flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('settlement')}
          className={`pb-3 px-3 text-xs font-extrabold tracking-wide uppercase flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'settlement'
              ? 'border-[#1D2B4E] text-[#1D2B4E]'
              : 'border-transparent text-[#64748B] hover:text-[#1D2B4E]'
          }`}
        >
          <Coins className="w-4 h-4" />
          <span>Liquidación ({liquidaciones.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('rules')}
          className={`pb-3 px-3 text-xs font-extrabold tracking-wide uppercase flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'rules'
              ? 'border-[#1D2B4E] text-[#1D2B4E]'
              : 'border-transparent text-[#64748B] hover:text-[#1D2B4E]'
          }`}
        >
          <Percent className="w-4 h-4" />
          <span>Escalas y Reglas ({rules.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('simulator')}
          className={`pb-3 px-3 text-xs font-extrabold tracking-wide uppercase flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'simulator'
              ? 'border-[#1D2B4E] text-[#1D2B4E]'
              : 'border-transparent text-[#64748B] hover:text-[#1D2B4E]'
          }`}
        >
          <Calculator className="w-4 h-4" />
          <span>Simulador</span>
        </button>
      </div>

      {/* Contenido de Pestañas */}
      {isLoading ? (
        <div className="p-14 text-center bg-white rounded-3xl border border-[#DCE2EC]">
          <div className="w-9 h-9 border-3 border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-[#64748B] font-semibold">
            Calculando liquidaciones por vendedor titular...
          </p>
        </div>
      ) : (
        <>
          {/* PESTAÑA 1: LIQUIDACIÓN EN VIVO */}
          {activeTab === 'settlement' && (
            <div className="bg-white border border-[#DCE2EC] rounded-3xl shadow-2xs overflow-hidden">
              <div className="p-5 border-b border-[#DCE2EC] bg-[#F8FAFC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="font-black text-[#1D2B4E] text-sm sm:text-base">
                    Liquidación de Comisiones por Vendedor Titular
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Haz clic en «Desglose» para auditar cada cotización ganada y verificar apoyos en ausencia
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1 sm:flex-none">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={sellerSearch}
                      onChange={(e) => setSellerSearch(e.target.value)}
                      placeholder="Buscar asesor..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-[#DCE2EC] text-xs text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setOnlyWithSales((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      onlyWithSales
                        ? 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E]'
                        : 'bg-white text-[#1D2B4E] border-[#DCE2EC] hover:bg-slate-50'
                    }`}
                  >
                    Solo con comisión ({liquidaciones.filter((l) => l.totalVendido > 0).length})
                  </button>
                </div>
              </div>

              {/* Vista móvil (< md): tarjetas */}
              <div className="md:hidden divide-y divide-[#DCE2EC]">
                {filteredLiquidaciones.map((l, idx) => {
                  const hasSales = l.totalVendido > 0;
                  return (
                    <div key={l.usuarioId} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-full font-black text-xs inline-flex items-center justify-center shrink-0 ${
                              idx === 0 && hasSales
                                ? 'bg-[#FDC62B] text-[#1D2B4E]'
                                : 'bg-slate-100 text-[#1D2B4E]'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-black text-[#1D2B4E] truncate">{l.nombre}</p>
                            <p className="text-[11px] text-[#64748B] truncate">{l.email}</p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                            hasSales
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-[#64748B]'
                          }`}
                        >
                          {hasSales ? `${l.porcentajeAplicado}%` : 'Sin ventas'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                          <span className="text-[10px] font-bold text-[#64748B] block">
                            Base Vendida
                          </span>
                          <span className="font-black text-[#1D2B4E] tabular-nums">
                            {formatCurrency(l.totalVendido)}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                          <span className="text-[10px] font-bold text-emerald-800 block">
                            Comisión Neta
                          </span>
                          <span className="font-black text-emerald-700 tabular-nums">
                            {formatCurrency(l.comisionTotal)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                        <span className="tabular-nums">
                          {l.cotizacionesAprobadas} ganadas · {l.contratosGenerados} contratos
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedSeller(l)}
                            className="px-2.5 py-1 rounded-lg border border-[#DCE2EC] text-[#1D2B4E] font-bold hover:bg-[#F8FAFC] cursor-pointer"
                          >
                            Desglose
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenSimulatorForUser(l)}
                            className="px-2.5 py-1 rounded-lg bg-[#1D2B4E] text-[#FDC62B] font-bold cursor-pointer"
                          >
                            Simular
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {filteredLiquidaciones.length === 0 && (
                  <div className="p-10 text-center text-xs text-[#64748B]">
                    No se encontraron asesores con el filtro aplicado.
                  </div>
                )}
              </div>

              {/* Vista escritorio (>= md): tabla B2B */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE2EC] bg-[#F8FAFC] text-[11px] font-extrabold text-[#64748B] uppercase tracking-wider">
                      <th className="py-3.5 px-4 text-center w-12">#</th>
                      <th className="py-3.5 px-4">Vendedor Titular</th>
                      <th className="py-3.5 px-4 text-center">Ganadas / Contr.</th>
                      <th className="py-3.5 px-4 text-right">Base Vendida</th>
                      <th className="py-3.5 px-4 text-right">Facturado Real</th>
                      <th className="py-3.5 px-4">Tramo y Tasa</th>
                      <th className="py-3.5 px-4 text-right">Comisión Neta</th>
                      <th className="py-3.5 px-4 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE2EC] text-xs">
                    {filteredLiquidaciones.map((l, idx) => {
                      const hasSales = l.totalVendido > 0;
                      const isTop = idx === 0 && hasSales;
                      return (
                        <tr
                          key={l.usuarioId}
                          className={`transition-colors ${
                            isTop ? 'bg-[#FDC62B]/6 hover:bg-[#FDC62B]/12' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <td className="py-3.5 px-4 text-center">
                            {isTop ? (
                              <span className="w-7 h-7 rounded-full bg-[#FDC62B] text-[#1D2B4E] font-black text-xs inline-flex items-center justify-center">
                                1
                              </span>
                            ) : (
                              <span className="font-bold text-[#64748B] tabular-nums">
                                #{idx + 1}
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 ${
                                  isTop
                                    ? 'bg-[#1D2B4E] text-[#FDC62B]'
                                    : 'bg-slate-100 text-[#1D2B4E] border border-[#DCE2EC]'
                                }`}
                              >
                                {getInitials(l.nombre)}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-extrabold text-[#1D2B4E]">{l.nombre}</span>
                                  {l.ventasAtendidasPorApoyo > 0 && (
                                    <span
                                      title="Incluye ventas de sus clientes atendidas por otro compañero en ausencia"
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold"
                                    >
                                      <Handshake className="w-2.5 h-2.5" />
                                      {l.ventasAtendidasPorApoyo} apoyo
                                    </span>
                                  )}
                                  {l.apoyosBrindados > 0 && (
                                    <span
                                      title="Veces que atendió clientes de otros vendedores"
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold"
                                    >
                                      Apoyó {l.apoyosBrindados}x
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-[#64748B]">{l.email}</span>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-center tabular-nums">
                            <div className="font-bold text-[#1D2B4E]">
                              {l.cotizacionesAprobadas}{' '}
                              <span className="text-[#64748B] font-normal">
                                / {l.totalCotizaciones}
                              </span>
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              {l.contratosGenerados} contratos
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-right font-bold text-[#1D2B4E] tabular-nums">
                            {formatCurrency(l.totalVendido)}
                          </td>

                          <td className="py-3.5 px-4 text-right tabular-nums">
                            <div className="font-semibold text-[#334155]">
                              {formatCurrency(l.totalFacturado)}
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              {l.facturasEmitidas}{' '}
                              {l.facturasEmitidas === 1 ? 'factura' : 'facturas'}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-black tabular-nums ${
                                  hasSales
                                    ? 'bg-[#1D2B4E] text-[#FDC62B]'
                                    : 'bg-slate-100 text-[#64748B]'
                                }`}
                              >
                                {l.porcentajeAplicado}%
                              </span>
                              <span className="text-[11px] text-[#64748B] truncate max-w-[190px]">
                                {l.tramoAplicado}
                              </span>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-right tabular-nums">
                            <span
                              className={`text-sm font-black ${
                                hasSales ? 'text-emerald-700' : 'text-[#64748B]'
                              }`}
                            >
                              {formatCurrency(l.comisionTotal)}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedSeller(l)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#DCE2EC] text-[#1D2B4E] hover:bg-[#F8FAFC] hover:border-[#1D2B4E] font-bold text-[11px] transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Desglose
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenSimulatorForUser(l)}
                                title="Abrir en simulador"
                                className="p-1.5 rounded-xl border border-[#DCE2EC] text-[#64748B] hover:text-[#1D2B4E] hover:border-[#1D2B4E] transition-colors cursor-pointer"
                              >
                                <Calculator className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {filteredLiquidaciones.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-[#64748B]">
                          No se encontraron asesores con el criterio seleccionado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PESTAÑA 2: REGLAS Y ESCALAS */}
          {activeTab === 'rules' && (
            <div className="bg-white border border-[#DCE2EC] rounded-3xl shadow-2xs overflow-hidden">
              <div className="p-5 border-b border-[#DCE2EC] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-black text-[#1D2B4E] text-sm sm:text-base">
                    Escalas y Reglas de Comisión Configuradas
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Prioridad de aplicación: regla específica del vendedor &gt; regla universal global
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filtrar reglas por asesor"
                    value={filterUser}
                    onChange={(e) => setFilterUser(e.target.value)}
                    className="bg-white border border-[#DCE2EC] rounded-xl px-3 py-1.5 text-xs font-bold text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] cursor-pointer"
                  >
                    <option value="ALL">Todas las reglas ({rules.length})</option>
                    <option value="GLOBAL">Solo Universales</option>
                    {salesUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nombre} {u.apellido}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={requestSeedDefaults}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DCE2EC] bg-white hover:bg-slate-50 text-xs font-bold text-[#1D2B4E] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Predeterminadas
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenCreateModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1D2B4E] hover:bg-[#15203b] text-[#FDC62B] text-xs font-black cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar Tramo
                  </button>
                </div>
              </div>

              {/* Móvil */}
              <div className="md:hidden divide-y divide-[#DCE2EC]">
                {filteredRules.map((rule) => (
                  <div key={rule.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-black text-[#1D2B4E] truncate">
                        {getRuleOwnerName(rule)}
                      </p>
                      <p className="text-[11px] text-[#64748B] tabular-nums">
                        {formatCurrency(rule.desdeMonto)} —{' '}
                        {rule.hastaMonto ? formatCurrency(rule.hastaMonto) : 'Sin límite'}
                      </p>
                      <span className="inline-block px-2 py-0.5 rounded-md bg-[#1D2B4E] text-[#FDC62B] text-[10px] font-black tabular-nums">
                        {rule.porcentaje}% comisión
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(rule)}
                        className="p-2 rounded-xl border border-[#DCE2EC] text-[#1D2B4E] cursor-pointer"
                        aria-label="Editar regla"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDeleteRule(rule)}
                        className="p-2 rounded-xl border border-rose-200 text-rose-600 cursor-pointer"
                        aria-label="Eliminar regla"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {filteredRules.length === 0 && (
                  <div className="p-10 text-center text-xs text-[#64748B]">
                    No hay reglas registradas para el filtro actual.
                  </div>
                )}
              </div>

              {/* Escritorio */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE2EC] bg-[#F8FAFC] text-[11px] font-extrabold text-[#64748B] uppercase tracking-wider">
                      <th className="py-3.5 px-4">Aplicación / Asesor</th>
                      <th className="py-3.5 px-4 text-right">Desde (C$)</th>
                      <th className="py-3.5 px-4 text-right">Hasta (C$)</th>
                      <th className="py-3.5 px-4 text-center">Comisión</th>
                      <th className="py-3.5 px-4 text-center">Estado</th>
                      <th className="py-3.5 px-4 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE2EC] text-xs">
                    {filteredRules.map((rule) => (
                      <tr key={rule.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                                rule.usuarioId
                                  ? 'bg-[#1D2B4E]/10 text-[#1D2B4E]'
                                  : 'bg-[#FDC62B]/30 text-[#1D2B4E]'
                              }`}
                            >
                              {rule.usuarioId ? 'Individual' : 'Universal'}
                            </span>
                            <span className="font-bold text-[#1D2B4E]">
                              {getRuleOwnerName(rule)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-[#1D2B4E] tabular-nums">
                          {formatCurrency(rule.desdeMonto)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-[#334155] tabular-nums">
                          {rule.hastaMonto ? formatCurrency(rule.hastaMonto) : 'Sin límite'}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[#1D2B4E] text-[#FDC62B] font-black tabular-nums">
                            {rule.porcentaje}%
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              rule.activo
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-[#64748B]'
                            }`}
                          >
                            {rule.activo ? 'Activa' : 'Inactiva'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(rule)}
                              className="p-1.5 rounded-xl border border-[#DCE2EC] text-[#64748B] hover:text-[#1D2B4E] hover:border-[#1D2B4E] transition-colors cursor-pointer"
                              title="Editar regla"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => requestDeleteRule(rule)}
                              className="p-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Eliminar regla"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}

                    {filteredRules.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-[#64748B]">
                          No se encontraron reglas de comisión para el filtro actual.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PESTAÑA 3: SIMULADOR */}
          {activeTab === 'simulator' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="bg-white border border-[#DCE2EC] rounded-3xl p-5 sm:p-6 shadow-2xs space-y-4">
                <div className="flex items-center gap-2.5 border-b border-[#DCE2EC] pb-3.5">
                  <div className="p-2 rounded-xl bg-[#1D2B4E] text-[#FDC62B]">
                    <Calculator className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-black text-[#1D2B4E] text-sm">
                      Parámetros de Simulación
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Calcula comisiones según la escala del asesor
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-[11px] font-extrabold text-[#1D2B4E] uppercase block mb-1.5">
                      Asesor Comercial
                    </label>
                    <select
                      value={simUsuarioId}
                      onChange={(e) => setSimUsuarioId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] text-xs font-bold text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E]"
                    >
                      <option value="">Selecciona un asesor...</option>
                      {salesUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nombre} {u.apellido} ({u.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-extrabold text-[#1D2B4E] uppercase block mb-1.5">
                      Monto de Ventas Acreditadas (C$)
                    </label>
                    <div className="relative">
                      <span className="text-xs font-black text-[#1D2B4E] absolute left-3 top-1/2 -translate-y-1/2 select-none">
                        C$
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="1000"
                        value={simMontoVentas}
                        onChange={(e) => setSimMontoVentas(Number(e.target.value))}
                        placeholder="800000"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] text-xs font-black text-[#1D2B4E] tabular-nums focus:outline-none focus:border-[#1D2B4E]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-[#64748B] font-bold">Montos rápidos:</span>
                    {[250000, 500000, 800000, 1000000, 1200000, 1500000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setSimMontoVentas(amt)}
                        className="px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#DCE2EC] text-[10px] font-bold text-[#1D2B4E] hover:bg-[#1D2B4E] hover:text-[#FDC62B] transition-colors cursor-pointer tabular-nums"
                      >
                        {amt >= 1000000 ? `${(amt / 1000000).toFixed(1)}M` : `${amt / 1000}k`}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => runSimulationFor(simUsuarioId, simMontoVentas)}
                    disabled={isSimulating || !simUsuarioId}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#1D2B4E] hover:bg-[#15203b] text-[#FDC62B] text-xs font-black flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isSimulating ? (
                      <div className="w-4 h-4 border-2 border-[#FDC62B] border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <TrendingUp className="w-4 h-4" />
                        Calcular Liquidación
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-2">
                {simResult ? (
                  <div className="bg-white border border-[#DCE2EC] rounded-3xl p-6 shadow-2xs space-y-5 animate-fadeIn">
                    <div className="flex items-center justify-between border-b border-[#DCE2EC] pb-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-2xl bg-emerald-600 text-white">
                          <CheckCircle2 className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="font-black text-[#1D2B4E] text-sm">
                            Resultado de Liquidación Proyectada
                          </h4>
                          <p className="text-xs text-[#64748B]">
                            Asesor:{' '}
                            <strong className="text-[#1D2B4E]">
                              {users.find((u) => u.id === simUsuarioId)?.nombre}{' '}
                              {users.find((u) => u.id === simUsuarioId)?.apellido}
                            </strong>
                          </p>
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-xl bg-[#1D2B4E] text-[#FDC62B] text-xs font-black tabular-nums">
                        Tasa: {simResult.porcentaje ?? simResult.desglose[0]?.porcentaje ?? 0}%
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="bg-[#F8FAFC] border border-[#DCE2EC] p-4 rounded-2xl">
                        <span className="text-[10px] font-extrabold uppercase text-[#64748B] block">
                          Base Comisionable
                        </span>
                        <div className="text-xl font-black text-[#1D2B4E] mt-1 tabular-nums">
                          {formatCurrency(simMontoVentas)}
                        </div>
                      </div>

                      <div className="bg-[#1D2B4E] p-4 rounded-2xl text-white border border-[#1D2B4E]">
                        <span className="text-[10px] font-extrabold uppercase text-[#FDC62B] block">
                          Comisión Neta Proyectada
                        </span>
                        <div className="text-2xl font-black text-white mt-1 tabular-nums">
                          {formatCurrency(simResult.comisionTotal)}
                        </div>
                      </div>
                    </div>

                    {simResult.desglose.length > 0 && (
                      <div className="rounded-2xl border border-[#DCE2EC] overflow-hidden">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#F8FAFC] border-b border-[#DCE2EC] text-[10px] font-extrabold uppercase text-[#64748B]">
                              <th className="py-2.5 px-3">Tramo</th>
                              <th className="py-2.5 px-3 text-right">Base</th>
                              <th className="py-2.5 px-3 text-center">Tasa</th>
                              <th className="py-2.5 px-3 text-right">Comisión</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#DCE2EC]">
                            {simResult.desglose.map((d, i) => (
                              <tr key={i}>
                                <td className="py-2.5 px-3 font-semibold text-[#1D2B4E] tabular-nums">
                                  {formatCurrency(d.desdeMonto)} —{' '}
                                  {d.hastaMonto ? formatCurrency(d.hastaMonto) : 'Más'}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums text-[#334155]">
                                  {formatCurrency(d.montoBase)}
                                </td>
                                <td className="py-2.5 px-3 text-center font-black text-[#1D2B4E] tabular-nums">
                                  {d.porcentaje}%
                                </td>
                                <td className="py-2.5 px-3 text-right font-black text-emerald-700 tabular-nums">
                                  {formatCurrency(d.montoComision)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-white border border-[#DCE2EC] rounded-3xl p-12 text-center h-full flex flex-col items-center justify-center">
                    <Calculator className="w-10 h-10 text-[#64748B]/40 mb-3" />
                    <h4 className="text-sm font-black text-[#1D2B4E]">Simulador listo</h4>
                    <p className="text-xs text-[#64748B] mt-1 max-w-sm">
                      Selecciona un vendedor y un monto de ventas para proyectar su comisión con la escala vigente.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Detalle Auditable de Liquidación de Asesor */}
      {selectedSeller && (
        <div className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-[#DCE2EC] shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="p-5 border-b border-[#DCE2EC] flex justify-between items-center bg-[#1D2B4E] text-white shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FDC62B] text-[#1D2B4E] flex items-center justify-center font-black text-sm">
                  {getInitials(selectedSeller.nombre)}
                </div>
                <div>
                  <h3 className="font-black text-white text-sm sm:text-base">
                    Desglose de Liquidación · {selectedSeller.nombre}
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    {selectedSeller.email} · Período: {selectedPeriodLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSeller(null)}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg cursor-pointer"
                aria-label="Cerrar desglose"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-[#F8FAFC] rounded-2xl border border-[#DCE2EC]">
                  <span className="text-[10px] font-extrabold uppercase text-[#64748B] block">
                    Base Vendida
                  </span>
                  <div className="text-sm font-black text-[#1D2B4E] mt-0.5 tabular-nums">
                    {formatCurrency(selectedSeller.totalVendido)}
                  </div>
                </div>
                <div className="p-3 bg-[#F8FAFC] rounded-2xl border border-[#DCE2EC]">
                  <span className="text-[10px] font-extrabold uppercase text-[#64748B] block">
                    Facturado Real
                  </span>
                  <div className="text-sm font-black text-[#1D2B4E] mt-0.5 tabular-nums">
                    {formatCurrency(selectedSeller.totalFacturado)}
                  </div>
                </div>
                <div className="p-3 bg-[#F8FAFC] rounded-2xl border border-[#DCE2EC]">
                  <span className="text-[10px] font-extrabold uppercase text-[#64748B] block">
                    Tasa Aplicada
                  </span>
                  <div className="text-sm font-black text-[#1D2B4E] mt-0.5 tabular-nums">
                    {selectedSeller.porcentajeAplicado}%
                  </div>
                </div>
                <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200">
                  <span className="text-[10px] font-extrabold uppercase text-emerald-800 block">
                    Comisión Neta
                  </span>
                  <div className="text-sm font-black text-emerald-700 mt-0.5 tabular-nums">
                    {formatCurrency(selectedSeller.comisionTotal)}
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-[#F8FAFC] rounded-2xl border border-[#DCE2EC] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-extrabold text-[#1D2B4E]">Tramo aplicado: </span>
                  <span className="text-[#64748B]">{selectedSeller.tramoAplicado}</span>
                </div>
                <div className="flex items-center gap-2">
                  {selectedSeller.ventasAtendidasPorApoyo > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                      <Handshake className="w-3 h-3" />
                      {selectedSeller.ventasAtendidasPorApoyo} atendida(s) en ausencia
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1D2B4E]/10 text-[#1D2B4E] text-[10px] font-bold">
                    <Receipt className="w-3 h-3" />
                    {selectedSeller.facturasEmitidas} fac.
                  </span>
                </div>
              </div>

              {/* Listado de ventas acreditadas */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#1D2B4E] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Ventas acreditadas a este titular ({selectedSeller.detalleVentas?.length || 0})
                  </h4>
                </div>

                {selectedSeller.detalleVentas && selectedSeller.detalleVentas.length > 0 ? (
                  <div className="rounded-2xl border border-[#DCE2EC] divide-y divide-[#DCE2EC] overflow-hidden">
                    {selectedSeller.detalleVentas.map((venta) => (
                      <div
                        key={venta.cotizacionId}
                        className="p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-[#1D2B4E]">
                              {venta.numeroCotizacion}
                            </span>
                            <span className="text-[10px] text-[#64748B] tabular-nums">
                              {new Date(venta.fecha).toLocaleDateString('es-NI')}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              {venta.estado.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="font-semibold text-[#334155] truncate">
                            {venta.clienteNombre}
                          </p>
                          {venta.fueApoyo && venta.atendidoPor && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                              <Handshake className="w-3 h-3" />
                              Atendida en ausencia por {venta.atendidoPor} · Comisión acreditada al titular
                            </span>
                          )}
                        </div>

                        <div className="text-left sm:text-right shrink-0 tabular-nums">
                          <div className="font-black text-[#1D2B4E] text-sm">
                            {formatCurrency(venta.total)}
                          </div>
                          <div className="text-[10px] text-emerald-700 font-bold">
                            Comisión:{' '}
                            {formatCurrency(
                              (venta.total * selectedSeller.porcentajeAplicado) / 100,
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center rounded-2xl border border-dashed border-[#DCE2EC] text-xs text-[#64748B]">
                    Este asesor no registra ventas ganadas acreditadas en el período seleccionado.
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-[#DCE2EC] flex justify-end gap-2 bg-[#F8FAFC] shrink-0">
              <button
                type="button"
                onClick={() => {
                  const s = selectedSeller;
                  setSelectedSeller(null);
                  handleOpenSimulatorForUser(s);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DCE2EC] bg-white hover:bg-slate-50 text-xs font-bold text-[#1D2B4E] cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5" />
                Simular con este Asesor
              </button>
              <button
                type="button"
                onClick={() => setSelectedSeller(null)}
                className="px-4 py-2 rounded-xl bg-[#1D2B4E] hover:bg-[#15203b] text-[#FDC62B] text-xs font-black cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Regla */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-[#DCE2EC] shadow-2xl max-w-md w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="p-5 border-b border-[#DCE2EC] flex justify-between items-center bg-[#1D2B4E] text-white shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#FDC62B] text-[#1D2B4E]">
                  <Percent className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-white text-sm sm:text-base">
                    {editingRule ? 'Editar Escala de Comisión' : 'Nueva Escala de Comisión'}
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Define el rango de ventas y el porcentaje
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white rounded-lg cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRule} className="p-5 space-y-4 overflow-y-auto flex-1">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="text-[11px] font-extrabold text-[#1D2B4E] uppercase block mb-1">
                  Asesor Comercial
                </label>
                <select
                  value={formData.usuarioId}
                  onChange={(e) => setFormData({ ...formData, usuarioId: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] text-xs font-bold text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E]"
                >
                  <option value="">Universal (Aplica a todos los vendedores)</option>
                  {salesUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre} {u.apellido} ({u.email})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-[#64748B] mt-1">
                  Deja en «Universal» para aplicar a cualquier asesor sin escala individual.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-extrabold text-[#1D2B4E] uppercase block mb-1">
                    Ventas Desde (C$) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formData.desdeMonto}
                    onChange={(e) =>
                      setFormData({ ...formData, desdeMonto: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] text-xs font-bold text-[#1D2B4E] tabular-nums focus:outline-none focus:border-[#1D2B4E]"
                    required
                  />
                </div>

                <div>
                  <label className="text-[11px] font-extrabold text-[#1D2B4E] uppercase block mb-1">
                    Ventas Hasta (C$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formData.hastaMonto}
                    onChange={(e) => setFormData({ ...formData, hastaMonto: e.target.value })}
                    placeholder="Sin límite"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] text-xs font-bold text-[#1D2B4E] tabular-nums focus:outline-none focus:border-[#1D2B4E]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-extrabold text-[#1D2B4E] uppercase block mb-1">
                  Porcentaje de Comisión (%) *
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={formData.porcentaje}
                    onChange={(e) =>
                      setFormData({ ...formData, porcentaje: Number(e.target.value) })
                    }
                    className="w-full px-3 pr-9 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] text-xs font-black text-[#1D2B4E] tabular-nums focus:outline-none focus:border-[#1D2B4E]"
                    required
                  />
                  <Percent className="w-4 h-4 text-[#64748B] absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="pt-4 border-t border-[#DCE2EC] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#DCE2EC] text-xs font-bold text-[#1D2B4E] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingRule}
                  className="px-5 py-2 rounded-xl bg-[#1D2B4E] hover:bg-[#15203b] text-[#FDC62B] text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {isSavingRule
                    ? 'Guardando...'
                    : editingRule
                      ? 'Guardar Cambios'
                      : 'Crear Escala'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmación BM (sin confirm nativo) */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-[#DCE2EC] shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-[#DCE2EC] flex items-start gap-3">
              <div
                className={`p-2.5 rounded-2xl shrink-0 ${
                  confirmDialog.tone === 'danger'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-[#1D2B4E]/10 text-[#1D2B4E]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-black text-[#1D2B4E] text-sm">{confirmDialog.title}</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  {confirmDialog.description}
                </p>
              </div>
            </div>

            <div className="p-4 bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                disabled={isActionRunning}
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-xl border border-[#DCE2EC] bg-white text-xs font-bold text-[#1D2B4E] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isActionRunning}
                onClick={() => void confirmDialog.onConfirm()}
                className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer disabled:opacity-50 ${
                  confirmDialog.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-[#1D2B4E] hover:bg-[#15203b] text-[#FDC62B]'
                }`}
              >
                {isActionRunning ? 'Procesando...' : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
