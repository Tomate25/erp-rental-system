import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  FileCheck2,
  Ban,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Sparkles,
  Scale,
  Search,
  X,
} from 'lucide-react';
import catalogoBmJson from '../data/catalogo-cuentas-bm.json';
import {
  anularAsientoManual,
  type AsientoContableItem,
  crearAsientoManual,
  type CuentaCatalogo,
  getCatalogoCuentas,
  listarAsientosContables,
} from '../services/accounting.api';

interface LineaDraft {
  key: string;
  cuentaCodigo: string;
  debe: string;
  haber: string;
  conceptoLinea: string;
  ladoSugerido?: 'DEBE' | 'HABER';
}

interface PlantillaContable {
  id: string;
  titulo: string;
  descripcion: string;
  tipoAsiento:
    | 'INGRESOS'
    | 'EGRESOS'
    | 'DIARIO'
    | 'AJUSTE'
    | 'APERTURA'
    | 'CIERRE';
  concepto: string;
  lineas: Array<{
    cuentaCodigo: string;
    lado: 'DEBE' | 'HABER';
    conceptoLinea: string;
  }>;
}

const PLANTILLAS_OPERATIVAS: PlantillaContable[] = [
  {
    id: 'PAGO_PROVEEDOR',
    titulo: 'Pago a Proveedor (CxP)',
    descripcion:
      'Cancela factura o saldo de proveedor contra banco LA FISE / BANPRO',
    tipoAsiento: 'EGRESOS',
    concepto: 'Abono / Cancelación a proveedor según comprobante de egreso',
    lineas: [
      {
        cuentaCodigo: '210101',
        lado: 'DEBE',
        conceptoLinea: 'Cancelación cuenta por pagar proveedor',
      },
      {
        cuentaCodigo: '110201',
        lado: 'HABER',
        conceptoLinea: 'Transferencia bancaria LA FISE',
      },
    ],
  },
  {
    id: 'GASTO_CAJA_CHICA',
    titulo: 'Gasto Operativo / Caja Chica',
    descripcion:
      'Viáticos, papelería, combustibles o gastos menores pagados de Caja Chica',
    tipoAsiento: 'EGRESOS',
    concepto: 'Reembolso / Gasto operativo pagado por Caja Chica',
    lineas: [
      {
        cuentaCodigo: '610103',
        lado: 'DEBE',
        conceptoLinea: 'Gasto operativo / viáticos',
      },
      {
        cuentaCodigo: '110102',
        lado: 'HABER',
        conceptoLinea: 'Desembolso de Caja Chica',
      },
    ],
  },
  {
    id: 'TRASPASO_BANCOS',
    titulo: 'Traspaso Caja / Bancos',
    descripcion:
      'Depósito de Caja General a Banco o traslado entre cuentas bancarias',
    tipoAsiento: 'INGRESOS',
    concepto: 'Traslado de efectivo de Caja General hacia Banco',
    lineas: [
      {
        cuentaCodigo: '110201',
        lado: 'DEBE',
        conceptoLinea: 'Ingreso a cuenta bancaria destino',
      },
      {
        cuentaCodigo: '110101',
        lado: 'HABER',
        conceptoLinea: 'Salida de Caja General',
      },
    ],
  },
  {
    id: 'PRESTAMO_BANCARIO',
    titulo: 'Abono Préstamo e Intereses',
    descripcion:
      'Amortización de capital préstamo bancario más intereses y comisiones',
    tipoAsiento: 'EGRESOS',
    concepto: 'Pago de cuota de préstamo bancario e intereses del mes',
    lineas: [
      {
        cuentaCodigo: '220101',
        lado: 'DEBE',
        conceptoLinea: 'Abono a capital de préstamo bancario',
      },
      {
        cuentaCodigo: '610203',
        lado: 'DEBE',
        conceptoLinea: 'Intereses bancarios del periodo',
      },
      {
        cuentaCodigo: '110201',
        lado: 'HABER',
        conceptoLinea: 'Débito en cuenta bancaria',
      },
    ],
  },
  {
    id: 'PAGO_IMPUESTOS_INSS',
    titulo: 'Pago Impuestos / INSS / INATEC',
    descripcion:
      'Declaración y pago DGI (IVA / IR), Alcaldía ALMA, INSS o INATEC',
    tipoAsiento: 'EGRESOS',
    concepto: 'Liquidación y pago mensual de impuestos / cargas sociales',
    lineas: [
      {
        cuentaCodigo: '210201',
        lado: 'DEBE',
        conceptoLinea: 'Cancelación IVA / Impuesto por pagar',
      },
      {
        cuentaCodigo: '110201',
        lado: 'HABER',
        conceptoLinea: 'Pago electrónico DGI / Banco',
      },
    ],
  },
  {
    id: 'DEPRECIACION_ACTIVOS',
    titulo: 'Depreciación Mensual Flota',
    descripcion:
      'Reconocimiento mensual de depreciación acumulada de maquinaria o vehículos',
    tipoAsiento: 'AJUSTE',
    concepto: 'Registro de depreciación mensual de maquinaria y equipos',
    lineas: [
      {
        cuentaCodigo: '610112',
        lado: 'DEBE',
        conceptoLinea: 'Gasto por depreciación / flota del periodo',
      },
      {
        cuentaCodigo: '120904',
        lado: 'HABER',
        conceptoLinea: 'Depreciación acumulada de maquinaria',
      },
    ],
  },
  {
    id: 'ASIENTO_LIBRE',
    titulo: 'Asiento Libre / Ajuste',
    descripcion: 'Comprobante personalizado con cualquier cuenta de detalle BM',
    tipoAsiento: 'DIARIO',
    concepto: '',
    lineas: [
      { cuentaCodigo: '110101', lado: 'DEBE', conceptoLinea: '' },
      { cuentaCodigo: '410401', lado: 'HABER', conceptoLinea: '' },
    ],
  },
];

const formatCurrency = (val: number) =>
  `C$ ${Number(val || 0).toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const AsientosContablesTab: React.FC<{
  onAsientoRegistrado?: () => void;
}> = ({ onAsientoRegistrado }) => {
  const fallbackDetalle = useMemo(
    () =>
      (catalogoBmJson as CuentaCatalogo[]).filter(
        (c) => c.aceptaMovimiento === true,
      ),
    [],
  );

  const [cuentasDetalle, setCuentasDetalle] =
    useState<CuentaCatalogo[]>(fallbackDetalle);
  const [asientos, setAsientos] = useState<AsientoContableItem[]>([]);
  const [filtroOrigen, setFiltroOrigen] = useState<string>('TODOS');
  const [filtroTipo, setFiltroTipo] = useState<string>('TODOS');
  const [busquedaHistorial, setBusquedaHistorial] = useState<string>('');
  const [activePlantillaId, setActivePlantillaId] = useState<string | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Modal de anulación (reemplaza window.prompt nativo)
  const [anularModalAsiento, setAnularModalAsiento] =
    useState<AsientoContableItem | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState<string>(
    'Corrección de registro manual',
  );
  const [isAnulando, setIsAnulando] = useState<boolean>(false);

  // Formulario del nuevo asiento
  const [fecha, setFecha] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [tipoAsiento, setTipoAsiento] = useState<
    'INGRESOS' | 'EGRESOS' | 'DIARIO' | 'AJUSTE' | 'APERTURA' | 'CIERRE'
  >('DIARIO');
  const [documentoReferencia, setDocumentoReferencia] = useState<string>('');
  const [concepto, setConcepto] = useState<string>('');
  const [lineas, setLineas] = useState<LineaDraft[]>([
    {
      key: 'l-1',
      cuentaCodigo: '610103',
      debe: '',
      haber: '',
      conceptoLinea: '',
      ladoSugerido: 'DEBE',
    },
    {
      key: 'l-2',
      cuentaCodigo: '110102',
      debe: '',
      haber: '',
      conceptoLinea: '',
      ladoSugerido: 'HABER',
    },
  ]);

  const cargarDatos = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [resAsientos, resCat] = await Promise.all([
        listarAsientosContables({
          origenModulo: filtroOrigen,
          tipoAsiento: filtroTipo,
          limit: 100,
        }),
        getCatalogoCuentas(4),
      ]);
      if (resAsientos?.asientos) setAsientos(resAsientos.asientos);
      if (resCat?.cuentas?.length) {
        setCuentasDetalle(resCat.cuentas.filter((c) => c.aceptaMovimiento));
      }
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.message ||
          'Error al cargar comprobantes contables.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [filtroOrigen, filtroTipo]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  useEffect(() => {
    if (!anularModalAsiento) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isAnulando) {
        setAnularModalAsiento(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anularModalAsiento, isAnulando]);

  const cuentasCodigoSet = useMemo(
    () => new Set(cuentasDetalle.map((c) => c.codigo)),
    [cuentasDetalle],
  );

  const resolveCuentaCodigo = (preferred: string) => {
    if (cuentasCodigoSet.has(preferred)) return preferred;
    return cuentasDetalle[0]?.codigo || preferred;
  };

  const aplicarPlantilla = (tpl: PlantillaContable) => {
    setActivePlantillaId(tpl.id);
    setTipoAsiento(tpl.tipoAsiento);
    setConcepto(tpl.concepto);
    setLineas(
      tpl.lineas.map((l, idx) => ({
        key: `tpl-${tpl.id}-${idx}-${Date.now()}`,
        cuentaCodigo: resolveCuentaCodigo(l.cuentaCodigo),
        debe: '',
        haber: '',
        conceptoLinea: l.conceptoLinea,
        ladoSugerido: l.lado,
      })),
    );
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const agregarLinea = () => {
    setLineas((prev) => [
      ...prev,
      {
        key: `l-${Date.now()}-${prev.length}`,
        cuentaCodigo: cuentasDetalle[0]?.codigo || '110101',
        debe: '',
        haber: '',
        conceptoLinea: '',
      },
    ]);
  };

  const eliminarLinea = (key: string) => {
    if (lineas.length <= 2) return;
    setLineas((prev) => prev.filter((l) => l.key !== key));
  };

  const actualizarLinea = (
    key: string,
    campo: keyof LineaDraft,
    valor: string,
  ) => {
    let sanitized = valor;
    if (campo === 'debe' || campo === 'haber') {
      if (valor !== '' && Number(valor) < 0) {
        sanitized = '0';
      }
    }
    setLineas((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const updated = { ...l, [campo]: sanitized };
        if (campo === 'debe' && Number(sanitized) > 0) updated.haber = '';
        if (campo === 'haber' && Number(sanitized) > 0) updated.debe = '';
        return updated;
      }),
    );
  };

  const totalDebe = useMemo(
    () =>
      Math.round(
        lineas.reduce((acc, l) => acc + Math.max(0, Number(l.debe || 0) || 0), 0) *
          100,
      ) / 100,
    [lineas],
  );
  const totalHaber = useMemo(
    () =>
      Math.round(
        lineas.reduce(
          (acc, l) => acc + Math.max(0, Number(l.haber || 0) || 0),
          0,
        ) * 100,
      ) / 100,
    [lineas],
  );
  const diferencia = Math.round((totalDebe - totalHaber) * 100) / 100;
  const estaCuadrado = totalDebe > 0 && Math.abs(diferencia) <= 0.01;

  const autoCuadrarUltimaLinea = () => {
    if (Math.abs(diferencia) <= 0.01) return;
    const montoFaltante = Math.abs(diferencia).toFixed(2);
    const ladoObjetivo: 'debe' | 'haber' = diferencia > 0 ? 'haber' : 'debe';

    setLineas((prev) => {
      // Buscar una línea vacía preferiblemente alineada al lado sugerido, o la última línea vacía
      let idx = prev.findIndex(
        (l) =>
          !Number(l.debe || 0) &&
          !Number(l.haber || 0) &&
          l.ladoSugerido === (ladoObjetivo === 'debe' ? 'DEBE' : 'HABER'),
      );
      if (idx < 0) {
        idx = prev.findIndex(
          (l) => !Number(l.debe || 0) && !Number(l.haber || 0),
        );
      }
      if (idx < 0) {
        return [
          ...prev,
          {
            key: `bal-${Date.now()}`,
            cuentaCodigo: cuentasDetalle[0]?.codigo || '110101',
            debe: ladoObjetivo === 'debe' ? montoFaltante : '',
            haber: ladoObjetivo === 'haber' ? montoFaltante : '',
            conceptoLinea: '',
          },
        ];
      }
      return prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              debe: ladoObjetivo === 'debe' ? montoFaltante : '',
              haber: ladoObjetivo === 'haber' ? montoFaltante : '',
            }
          : l,
      );
    });
  };

  const handleGuardarAsiento = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!concepto.trim()) {
      setErrorMsg('Debe ingresar el concepto contable del comprobante.');
      return;
    }
    if (!estaCuadrado) {
      setErrorMsg(
        `El comprobante debe cuadrar en partida doble (Debe: ${formatCurrency(totalDebe)}, Haber: ${formatCurrency(totalHaber)}).`,
      );
      return;
    }

    const lineasEnviar = lineas
      .map((l) => ({
        cuentaCodigo: l.cuentaCodigo,
        debe: Math.max(0, Number(l.debe || 0) || 0),
        haber: Math.max(0, Number(l.haber || 0) || 0),
        conceptoLinea: l.conceptoLinea.trim() || concepto.trim(),
      }))
      .filter((l) => l.debe > 0 || l.haber > 0);

    if (lineasEnviar.length < 2) {
      setErrorMsg('Se requieren al menos 2 líneas con monto mayor a 0.');
      return;
    }

    if (lineasEnviar.some((l) => !l.cuentaCodigo)) {
      setErrorMsg('Todas las partidas con monto deben tener una cuenta BM válida.');
      return;
    }

    setIsSaving(true);
    try {
      const creado = await crearAsientoManual({
        fecha,
        tipoAsiento,
        documentoReferencia: documentoReferencia.trim() || undefined,
        concepto: concepto.trim(),
        lineas: lineasEnviar,
      });
      setSuccessMsg(
        `Comprobante ${creado.numeroAsiento} contabilizado y reflejado en Balanza, P&L y Balance General.`,
      );
      setDocumentoReferencia('');
      setConcepto('');
      setActivePlantillaId(null);
      setLineas([
        {
          key: `r1-${Date.now()}`,
          cuentaCodigo: resolveCuentaCodigo('610103'),
          debe: '',
          haber: '',
          conceptoLinea: '',
          ladoSugerido: 'DEBE',
        },
        {
          key: `r2-${Date.now()}`,
          cuentaCodigo: resolveCuentaCodigo('110102'),
          debe: '',
          haber: '',
          conceptoLinea: '',
          ladoSugerido: 'HABER',
        },
      ]);
      await cargarDatos();
      onAsientoRegistrado?.();
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.message || 'Error al guardar asiento contable.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const abrirModalAnular = (asiento: AsientoContableItem) => {
    setAnularModalAsiento(asiento);
    setMotivoAnulacion('Corrección de registro manual');
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const confirmarAnulacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anularModalAsiento) return;
    setIsAnulando(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await anularAsientoManual(
        anularModalAsiento.id,
        motivoAnulacion.trim() || 'Corrección de registro manual',
      );
      const numero = anularModalAsiento.numeroAsiento;
      setAnularModalAsiento(null);
      setSuccessMsg(`Comprobante ${numero} anulado y revertido en libro.`);
      await cargarDatos();
      onAsientoRegistrado?.();
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.message || 'No se pudo anular el comprobante.',
      );
    } finally {
      setIsAnulando(false);
    }
  };

  const asientosFiltrados = useMemo(() => {
    const q = busquedaHistorial.trim().toLowerCase();
    if (!q) return asientos;
    return asientos.filter(
      (a) =>
        a.numeroAsiento.toLowerCase().includes(q) ||
        a.concepto.toLowerCase().includes(q) ||
        (a.documentoReferencia || '').toLowerCase().includes(q) ||
        a.lineas.some(
          (l) =>
            l.cuentaCodigo.toLowerCase().includes(q) ||
            l.cuentaNombre.toLowerCase().includes(q),
        ),
    );
  }, [asientos, busquedaHistorial]);

  return (
    <div className="space-y-4">
      {/* Encabezado, Plantillas y Formulario de Nuevo Comprobante */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
        <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#1D2B4E]" />
              <span>Comprobantes y Asientos Contables BM</span>
            </h3>
            <p className="text-xs text-[#686B76] mt-0.5">
              Registre pagos a proveedores, gastos de caja chica, traspasos bancarios, préstamos, impuestos o depreciaciones en el catálogo BM ({cuentasDetalle.length} cuentas operativas).
            </p>
          </div>
          <button
            type="button"
            onClick={cargarDatos}
            disabled={isLoading}
            title="Recargar historial de comprobantes contables"
            className="btn-precision-outline py-2 px-3 text-xs self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Actualizar</span>
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Selector de Plantillas Rápidas */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
              <Sparkles className="w-3.5 h-3.5 text-[#D99B00]" />
              <span>
                Plantillas Rápidas de Operación (1 clic para prellenar cuentas BM)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {PLANTILLAS_OPERATIVAS.map((tpl) => {
                const isSelected = activePlantillaId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => aplicarPlantilla(tpl)}
                    className={`text-left px-3.5 py-2.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#EEF2F8] border-[#1D2B4E] ring-2 ring-[#FDC62B]/40 shadow-2xs'
                        : 'bg-[#F8FAFC] border-[#DCE2EC] hover:border-[#1D2B4E]/50 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1D2B4E]">
                        {tpl.titulo}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white border border-[#DCE2EC] text-[#4A5568]">
                        {tpl.tipoAsiento}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#686B76] leading-snug mt-1">
                      {tpl.descripcion}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="p-1 rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {successMsg && (
            <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setSuccessMsg(null)}
                className="p-1 rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Formulario de Nuevo Comprobante */}
          <form
            onSubmit={handleGuardarAsiento}
            className="space-y-4 pt-4 border-t border-[#E5E8EE]"
          >
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Fecha Contable
                </label>
                <input
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  required
                  className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Tipo de Póliza
                </label>
                <select
                  value={tipoAsiento}
                  onChange={(e) => setTipoAsiento(e.target.value as any)}
                  className="precision-input py-2 px-3 text-xs font-semibold bg-white"
                >
                  <option value="EGRESOS">EGRESOS (Pagos / Gastos)</option>
                  <option value="INGRESOS">
                    INGRESOS (Depósitos / Traspasos)
                  </option>
                  <option value="DIARIO">DIARIO (Operación General)</option>
                  <option value="AJUSTE">
                    AJUSTE (Depreciación / Reclasificación)
                  </option>
                  <option value="APERTURA">APERTURA</option>
                  <option value="CIERRE">CIERRE</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Doc. Referencia (Opcional)
                </label>
                <input
                  type="text"
                  value={documentoReferencia}
                  onChange={(e) => setDocumentoReferencia(e.target.value)}
                  placeholder="Ej. CK-4501, FAC-PROV-92"
                  className="precision-input py-2 px-3 text-xs bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Concepto / Glosa Contable
                </label>
                <input
                  type="text"
                  value={concepto}
                  onChange={(e) => setConcepto(e.target.value)}
                  placeholder="Descripción clara de la operación..."
                  required
                  className="precision-input py-2 px-3 text-xs bg-white"
                />
              </div>
            </div>

            {/* Tabla de Partidas Debe / Haber */}
            <div className="border border-[#DCE2EC] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                      <th className="py-2.5 px-3 w-[38%]">
                        Cuenta Contable BM (Detalle)
                      </th>
                      <th className="py-2.5 px-3">Concepto de Partida</th>
                      <th className="py-2.5 px-3 w-36 text-right">Debe (C$)</th>
                      <th className="py-2.5 px-3 w-36 text-right">
                        Haber (C$)
                      </th>
                      <th className="py-2.5 px-3 w-14 text-center">Acc.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E8EE]">
                    {lineas.map((linea) => (
                      <tr key={linea.key} className="bg-white hover:bg-[#F8FAFC]">
                        <td className="py-2 px-3">
                          <select
                            value={linea.cuentaCodigo}
                            onChange={(e) =>
                              actualizarLinea(
                                linea.key,
                                'cuentaCodigo',
                                e.target.value,
                              )
                            }
                            className="precision-input py-1.5 px-2.5 font-mono text-[11px] bg-white"
                          >
                            {cuentasDetalle.map((c) => (
                              <option key={c.codigo} value={c.codigo}>
                                {c.codigo} — {c.nombre}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={linea.conceptoLinea}
                            onChange={(e) =>
                              actualizarLinea(
                                linea.key,
                                'conceptoLinea',
                                e.target.value,
                              )
                            }
                            placeholder="Detalle de la línea..."
                            className="precision-input py-1.5 px-2.5 text-xs bg-white"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={linea.debe}
                            onChange={(e) =>
                              actualizarLinea(linea.key, 'debe', e.target.value)
                            }
                            placeholder={
                              linea.ladoSugerido === 'DEBE'
                                ? 'Monto Debe'
                                : '0.00'
                            }
                            className={`precision-input py-1.5 px-2.5 text-right font-mono text-xs font-semibold tabular-nums ${
                              linea.ladoSugerido === 'DEBE' && !linea.debe
                                ? 'border-[#1D2B4E]/40 bg-[#EEF2F8]/40'
                                : 'bg-white'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={linea.haber}
                            onChange={(e) =>
                              actualizarLinea(
                                linea.key,
                                'haber',
                                e.target.value,
                              )
                            }
                            placeholder={
                              linea.ladoSugerido === 'HABER'
                                ? 'Monto Haber'
                                : '0.00'
                            }
                            className={`precision-input py-1.5 px-2.5 text-right font-mono text-xs font-semibold tabular-nums ${
                              linea.ladoSugerido === 'HABER' && !linea.haber
                                ? 'border-[#1D2B4E]/40 bg-[#EEF2F8]/40'
                                : 'bg-white'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => eliminarLinea(linea.key)}
                            disabled={lineas.length <= 2}
                            title="Eliminar partida"
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#F8FAFC] border-t border-[#E5E8EE] text-xs font-bold">
                      <td className="py-2.5 px-3" colSpan={2}>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={agregarLinea}
                            className="btn-precision-outline py-1.5 px-3 text-xs cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-[#1D2B4E]" />
                            <span>Agregar Partida</span>
                          </button>
                          {!estaCuadrado && (totalDebe > 0 || totalHaber > 0) && (
                            <button
                              type="button"
                              onClick={autoCuadrarUltimaLinea}
                              title="Completar automáticamente la diferencia en la contrapartida"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <Scale className="w-3.5 h-3.5" />
                              <span>
                                Cuadrar diferencia ({formatCurrency(Math.abs(diferencia))})
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#1D2B4E] tabular-nums whitespace-nowrap">
                        {formatCurrency(totalDebe)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#1D2B4E] tabular-nums whitespace-nowrap">
                        {formatCurrency(totalHaber)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {estaCuadrado ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-amber-600 mx-auto" />
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs font-semibold tabular-nums">
                {estaCuadrado ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                    Partida doble cuadrada: {formatCurrency(totalDebe)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                    Diferencia por cuadrar:{' '}
                    {formatCurrency(Math.abs(diferencia))}
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={isSaving || !estaCuadrado}
                className="btn-precision-primary py-2.5 px-5 text-xs self-end cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-[#FDC62B]" />
                <span>
                  {isSaving ? 'Contabilizando...' : 'Contabilizar Asiento'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Historial de Comprobantes Contables */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-[#1D2B4E]">
              Registro de Asientos Persistidos (Manuales y Automáticos)
            </h4>
            <p className="text-xs text-[#686B76]">
              Todos los asientos en estado PUBLICADO alimentan la Balanza, Estado de Resultados y Balance General.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busquedaHistorial}
                onChange={(e) => setBusquedaHistorial(e.target.value)}
                placeholder="Buscar asiento, ref, cuenta..."
                className="precision-input pl-8 pr-7 py-1.5 text-xs w-52 bg-white"
              />
              {busquedaHistorial && (
                <button
                  type="button"
                  onClick={() => setBusquedaHistorial('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              value={filtroOrigen}
              onChange={(e) => setFiltroOrigen(e.target.value)}
              className="precision-input w-auto py-1.5 px-3 text-xs font-semibold bg-white"
            >
              <option value="TODOS">Todos los orígenes</option>
              <option value="MANUAL">Asientos Manuales (MANUAL)</option>
              <option value="FACTURACION">Facturación (FACTURACION)</option>
              <option value="CXC">Cuentas por Cobrar (CXC)</option>
              <option value="NOMINA">Nómina y Comisiones (NOMINA)</option>
              <option value="OPERACIONES">Insumos / Bodega (OPERACIONES)</option>
            </select>

            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className="precision-input w-auto py-1.5 px-3 text-xs font-semibold bg-white"
            >
              <option value="TODOS">Todos los tipos</option>
              <option value="INGRESOS">INGRESOS</option>
              <option value="EGRESOS">EGRESOS</option>
              <option value="DIARIO">DIARIO</option>
              <option value="AJUSTE">AJUSTE</option>
              <option value="APERTURA">APERTURA</option>
              <option value="CIERRE">CIERRE</option>
            </select>
          </div>
        </div>

        <div className="p-4">
          {isLoading ? (
            <div className="p-10 text-center">
              <div className="w-7 h-7 border-[3px] border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-2" />
              <p className="text-xs font-medium text-[#686B76]">
                Cargando asientos contables...
              </p>
            </div>
          ) : asientosFiltrados.length === 0 ? (
            <div className="p-8 text-center text-xs font-medium text-[#686B76] bg-[#F8FAFC] rounded-xl border border-[#E5E8EE]">
              No hay comprobantes registrados para el filtro seleccionado.
            </div>
          ) : (
            <div className="space-y-2.5">
              {asientosFiltrados.map((a) => {
                const isOpen = expandedId === a.id;
                const isPublicado = a.estado === 'PUBLICADO';
                return (
                  <div
                    key={a.id}
                    className="border border-[#DCE2EC] rounded-xl overflow-hidden bg-white transition-all hover:border-[#1D2B4E]/40"
                  >
                    <div className="px-4 py-3 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : a.id)}
                        className="flex items-start sm:items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-[#1D2B4E] shrink-0 mt-0.5 sm:mt-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-[#686B76] shrink-0 mt-0.5 sm:mt-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#1D2B4E]">
                              {a.numeroAsiento}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
                              {a.origenModulo}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white text-[#4A5568] border border-[#DCE2EC]">
                              {a.tipoAsiento}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                isPublicado
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isPublicado ? 'bg-emerald-600' : 'bg-red-600'
                                }`}
                              />
                              {a.estado}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-[#1D2B4E] mt-0.5 truncate">
                            {a.concepto}
                          </div>
                          <div className="text-[11px] text-[#686B76]">
                            Fecha:{' '}
                            {new Date(a.fecha).toLocaleDateString('es-NI')}
                            {a.documentoReferencia
                              ? ` · Ref: ${a.documentoReferencia}`
                              : ''}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block">
                            Total
                          </span>
                          <span className="text-xs font-bold text-[#1D2B4E] tabular-nums">
                            {formatCurrency(a.totalDebe)}
                          </span>
                        </div>
                        {a.origenModulo === 'MANUAL' && isPublicado && (
                          <button
                            type="button"
                            onClick={() => abrirModalAnular(a)}
                            title={`Anular y revertir el comprobante ${a.numeroAsiento}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-red-200 hover:border-red-600 text-xs font-semibold transition-all cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Anular</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isOpen && (
                      <div className="border-t border-[#E5E8EE] bg-white overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#686B76] border-b border-[#E5E8EE]">
                              <th className="py-2 px-4 text-left w-28">
                                Código
                              </th>
                              <th className="py-2 px-4 text-left">Cuenta BM</th>
                              <th className="py-2 px-4 text-left">Concepto</th>
                              <th className="py-2 px-4 text-right w-32">Debe</th>
                              <th className="py-2 px-4 text-right w-32">
                                Haber
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5E8EE]">
                            {a.lineas.map((l, idx) => (
                              <tr
                                key={l.id || `${a.id}-${idx}`}
                                className="hover:bg-[#F8FAFC]"
                              >
                                <td className="py-2 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                                  {l.cuentaCodigo}
                                </td>
                                <td className="py-2 px-4 font-semibold text-[#1D2B4E]">
                                  {l.cuentaNombre}
                                </td>
                                <td className="py-2 px-4 text-[#686B76]">
                                  {l.conceptoLinea || '—'}
                                </td>
                                <td className="py-2 px-4 text-right font-mono font-semibold text-[#1B1D22] tabular-nums">
                                  {l.debe > 0 ? formatCurrency(l.debe) : '—'}
                                </td>
                                <td className="py-2 px-4 text-right font-mono font-semibold text-[#1B1D22] tabular-nums">
                                  {l.haber > 0 ? formatCurrency(l.haber) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal BM de Anulación de Asiento Manual */}
      {anularModalAsiento && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="anular-asiento-modal-title"
          onClick={() => {
            if (!isAnulando) setAnularModalAsiento(null);
          }}
        >
          <form
            onSubmit={confirmarAnulacion}
            className="bg-white border border-[#DCE2EC] rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center">
                  <Ban className="w-4 h-4 text-red-700" />
                </div>
                <h3
                  id="anular-asiento-modal-title"
                  className="text-sm font-semibold text-[#1D2B4E]"
                >
                  Anular Comprobante {anularModalAsiento.numeroAsiento}
                </h3>
              </div>
              <button
                type="button"
                disabled={isAnulando}
                onClick={() => setAnularModalAsiento(null)}
                title="Cerrar ventana"
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-[#4A5568] leading-relaxed">
                Se marcará este asiento como <strong className="text-red-700">ANULADO</strong> y se generará automáticamente un asiento de reversión por{' '}
                <strong className="text-[#1D2B4E] tabular-nums">
                  {formatCurrency(anularModalAsiento.totalDebe)}
                </strong>
                .
              </p>

              <div className="bg-[#F8FAFC] border border-[#E5E8EE] rounded-xl p-3 space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                  Concepto original
                </span>
                <span className="font-semibold text-[#1D2B4E] block">
                  {anularModalAsiento.concepto}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                  Motivo de anulación *
                </label>
                <input
                  type="text"
                  required
                  value={motivoAnulacion}
                  onChange={(e) => setMotivoAnulacion(e.target.value)}
                  placeholder="Ej. Corrección de registro manual"
                  className="precision-input py-2 px-3 text-xs bg-white"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isAnulando}
                onClick={() => setAnularModalAsiento(null)}
                className="btn-precision-outline py-2 px-3.5 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isAnulando || !motivoAnulacion.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-2xs transition-all cursor-pointer disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>{isAnulando ? 'Anulando...' : 'Confirmar Anulación'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
