import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  AlertCircle,
  Upload,
  Save,
  RotateCcw,
  Search,
  Plus,
  Database,
  FileSpreadsheet,
  X,
} from 'lucide-react';
import {
  getSaldosIniciales,
  guardarSaldosIniciales,
  importarExcelContable,
  restaurarSaldosOficialesBm,
  type CuentaCatalogoInputPayload,
  type SaldoInicialItem,
} from '../services/accounting.api';

interface ExcelPreviewData {
  fileName: string;
  fechaCorte: string;
  catalogo: CuentaCatalogoInputPayload[];
  saldos: Array<{
    codigo: string;
    nombre: string;
    deudor: number;
    acreedor: number;
  }>;
  totalDeudor: number;
  totalAcreedor: number;
  reemplazarCatalogo: boolean;
}

const formatCurrency = (amount: number) => {
  const val = Number.isNaN(Number(amount)) ? 0 : Number(amount);
  return `C$ ${val.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

const normalizeText = (v: unknown) =>
  String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ');

const normalizeHeaderKey = (v: unknown) =>
  normalizeText(v)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const toNumber = (v: unknown): number => {
  if (typeof v === 'number') return round2(v);
  if (typeof v === 'string') {
    const clean = v.replace(/[C$,\s]/g, '');
    const parsed = Number(clean);
    return Number.isNaN(parsed) ? 0 : round2(parsed);
  }
  return 0;
};

export const SaldosInicialesTab: React.FC<{
  onSaldosActualizados?: () => void;
}> = ({ onSaldosActualizados }) => {
  const [items, setItems] = useState<SaldoInicialItem[]>([]);
  const [fechaCorte, setFechaCorte] = useState<string>('2026-10-31');
  const [totalCuentasCatalogo, setTotalCuentasCatalogo] = useState<number>(163);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [showRestoreModal, setShowRestoreModal] = useState<boolean>(false);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filtroMayor, setFiltroMayor] = useState<string>('');
  const [soloConSaldo, setSoloConSaldo] = useState<boolean>(true);

  const [excelPreview, setExcelPreview] = useState<ExcelPreviewData | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [newCuenta, setNewCuenta] = useState<{
    codigo: string;
    nombre: string;
    mayorCodigo: string;
    mayorNombre: string;
    naturaleza: 'Deudora' | 'Acreedora';
    estado: string;
    renglon: string;
    deudor: string;
    acreedor: string;
  }>({
    codigo: '',
    nombre: '',
    mayorCodigo: '',
    mayorNombre: '',
    naturaleza: 'Deudora',
    estado: 'BG',
    renglon: '',
    deudor: '0',
    acreedor: '0',
  });

  const applyServerData = (
    res: Awaited<ReturnType<typeof getSaldosIniciales>>,
  ) => {
    setItems(res.items || []);
    if (res.fechaCorte) setFechaCorte(res.fechaCorte.slice(0, 10));
    setTotalCuentasCatalogo(res.totalCuentasCatalogo || 163);
    setHasUnsavedChanges(false);
  };

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getSaldosIniciales();
      applyServerData(res);
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'No se pudieron cargar los datos y saldos iniciales.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!showRestoreModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        setShowRestoreModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showRestoreModal, isSaving]);

  const totales = useMemo(() => {
    let totalDeudor = 0;
    let totalAcreedor = 0;
    let cuentasConSaldo = 0;
    for (const item of items) {
      totalDeudor = round2(totalDeudor + (Number(item.deudor) || 0));
      totalAcreedor = round2(totalAcreedor + (Number(item.acreedor) || 0));
      if ((Number(item.deudor) || 0) > 0 || (Number(item.acreedor) || 0) > 0) {
        cuentasConSaldo += 1;
      }
    }
    const diferencia = round2(totalDeudor - totalAcreedor);
    return {
      totalDeudor,
      totalAcreedor,
      diferencia,
      cuadrado: Math.abs(diferencia) < 0.05,
      cuentasConSaldo,
    };
  }, [items]);

  const mayoresList = useMemo(() => {
    const map = new Map<string, string>();
    items.forEach((it) => {
      if (it.mayorCodigo && !map.has(it.mayorCodigo)) {
        map.set(it.mayorCodigo, it.mayorNombre || `Mayor ${it.mayorCodigo}`);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      if (soloConSaldo && item.deudor === 0 && item.acreedor === 0) {
        return false;
      }
      if (filtroMayor && item.mayorCodigo !== filtroMayor) {
        return false;
      }
      if (q) {
        const match =
          item.codigo.toLowerCase().includes(q) ||
          item.nombre.toLowerCase().includes(q) ||
          item.mayorCodigo.toLowerCase().includes(q) ||
          item.mayorNombre.toLowerCase().includes(q) ||
          item.renglon.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [items, soloConSaldo, filtroMayor, searchTerm]);

  const handleAmountChange = (
    codigo: string,
    field: 'deudor' | 'acreedor',
    rawValue: string,
  ) => {
    const num = Math.max(0, toNumber(rawValue));
    setItems((prev) =>
      prev.map((it) => {
        if (it.codigo !== codigo) return it;
        return {
          ...it,
          deudor: field === 'deudor' ? num : num > 0 ? 0 : it.deudor,
          acreedor: field === 'acreedor' ? num : num > 0 ? 0 : it.acreedor,
        };
      }),
    );
    setHasUnsavedChanges(true);
    setSuccessMsg(null);
  };

  const handleNotasChange = (codigo: string, notas: string) => {
    setItems((prev) =>
      prev.map((it) => (it.codigo === codigo ? { ...it, notas } : it)),
    );
    setHasUnsavedChanges(true);
  };

  const handleSaveManual = async () => {
    if (!fechaCorte) {
      setError('Selecciona una fecha de corte válida antes de guardar.');
      return;
    }
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await guardarSaldosIniciales({
        fechaCorte,
        items: items.map((it) => ({
          codigo: it.codigo,
          nombre: it.nombre,
          deudor: round2(it.deudor),
          acreedor: round2(it.acreedor),
          notas: it.notas || undefined,
        })),
      });
      applyServerData(res);
      setSuccessMsg(
        `Datos iniciales guardados correctamente (${res.cuentasConSaldo} cuentas con saldo al ${res.fechaCorte}).`,
      );
      onSaldosActualizados?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'Error al guardar los datos y saldos iniciales.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmRestaurarOficial = async () => {
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await restaurarSaldosOficialesBm();
      applyServerData(res);
      setShowRestoreModal(false);
      setSuccessMsg(
        'Catálogo oficial BM y saldos iniciales al 31/10/2026 restaurados correctamente.',
      );
      onSaldosActualizados?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'Error al restaurar los datos oficiales BM.',
      );
      setShowRestoreModal(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExcelFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setSuccessMsg(null);

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });

      const catSheetName =
        wb.SheetNames.find((n) => normalizeHeaderKey(n).includes('catalog')) ||
        wb.SheetNames[0];
      const saldosSheetName = wb.SheetNames.find((n) =>
        normalizeHeaderKey(n).includes('saldo'),
      );

      const catRows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[catSheetName], {
        header: 1,
        defval: '',
      });

      // Detectar fila de encabezados en hoja Catálogo soportando acentos (Código / Codigo)
      let catHeaderIdx = catRows.findIndex((row) =>
        row.some((cell) => normalizeHeaderKey(cell) === 'codigo'),
      );
      if (catHeaderIdx < 0) catHeaderIdx = 0;

      const catHeaders = (catRows[catHeaderIdx] || []).map((h) =>
        normalizeHeaderKey(h),
      );
      const colIdx = (aliases: string[]) =>
        catHeaders.findIndex((h) => aliases.some((a) => h.includes(a)));

      const cCodigo = colIdx(['codigo']);
      const cNombre = colIdx(['nombre de la cuenta', 'nombre']);
      const cMayorNombre = colIdx(['nombre del mayor', 'mayor nombre']);
      const cMayor = catHeaders.findIndex(
        (h, idx) => h.includes('mayor') && idx !== cMayorNombre,
      );
      const cNat = colIdx(['nat']);
      const cEstado = colIdx(['estado']);
      const cRenglon = colIdx(['renglon']);

      const parsedCatalogo: CuentaCatalogoInputPayload[] = [];
      for (let i = catHeaderIdx + 1; i < catRows.length; i++) {
        const row = catRows[i];
        const codigo = normalizeText(row[cCodigo >= 0 ? cCodigo : 0]);
        const nombre = normalizeText(
          row[cNombre >= 0 ? cNombre : 1],
        ).toUpperCase();
        if (!codigo || !nombre || !/^\d{4,}$/.test(codigo)) continue;

        const natRaw = normalizeText(row[cNat >= 0 ? cNat : 4]).toUpperCase();
        const naturaleza: 'Deudora' | 'Acreedora' = natRaw.startsWith('A')
          ? 'Acreedora'
          : 'Deudora';

        parsedCatalogo.push({
          codigo,
          nombre,
          mayorCodigo:
            normalizeText(row[cMayor >= 0 ? cMayor : 2]) || codigo.slice(0, 4),
          mayorNombre: normalizeText(
            row[cMayorNombre >= 0 ? cMayorNombre : 3],
          ).toUpperCase(),
          naturaleza,
          estado:
            normalizeText(row[cEstado >= 0 ? cEstado : 5]).toUpperCase() ||
            undefined,
          renglon:
            normalizeText(row[cRenglon >= 0 ? cRenglon : 6]).toUpperCase() ||
            undefined,
        });
      }

      const parsedSaldos: Array<{
        codigo: string;
        nombre: string;
        deudor: number;
        acreedor: number;
      }> = [];
      let totalDeudor = 0;
      let totalAcreedor = 0;

      if (saldosSheetName) {
        const salRows = XLSX.utils.sheet_to_json<any[]>(
          wb.Sheets[saldosSheetName],
          { header: 1, defval: '' },
        );
        let salHeaderIdx = salRows.findIndex((row) =>
          row.some((cell) => normalizeHeaderKey(cell) === 'codigo'),
        );
        if (salHeaderIdx < 0) salHeaderIdx = 0;

        const salHeaders = (salRows[salHeaderIdx] || []).map((h) =>
          normalizeHeaderKey(h),
        );
        const sIdx = (aliases: string[]) =>
          salHeaders.findIndex((h) => aliases.some((a) => h.includes(a)));

        const sCodigo = sIdx(['codigo']);
        const sNombre = sIdx(['nombre']);
        const sDeudor = sIdx(['deudor', 'debe']);
        const sAcreedor = sIdx(['acreedor', 'haber']);

        const saldosByCode = new Map<
          string,
          { codigo: string; nombre: string; neto: number }
        >();
        for (let i = salHeaderIdx + 1; i < salRows.length; i++) {
          const row = salRows[i];
          const codigo = normalizeText(row[sCodigo >= 0 ? sCodigo : 0]);
          const nombre = normalizeText(
            row[sNombre >= 0 ? sNombre : 1],
          ).toUpperCase();
          if (!codigo || !/^\d{4,}$/.test(codigo)) continue;

          const deudor = Math.max(0, toNumber(row[sDeudor >= 0 ? sDeudor : 2]));
          const acreedor = Math.max(
            0,
            toNumber(row[sAcreedor >= 0 ? sAcreedor : 3]),
          );
          const netoRow = round2(deudor - acreedor);

          const existing = saldosByCode.get(codigo);
          if (existing) {
            existing.neto = round2(existing.neto + netoRow);
          } else {
            saldosByCode.set(codigo, { codigo, nombre, neto: netoRow });
          }
        }

        // Netear filas duplicadas por cuenta para evitar deudor > 0 y acreedor > 0 simultáneos
        for (const entry of saldosByCode.values()) {
          const deudor = entry.neto > 0 ? round2(entry.neto) : 0;
          const acreedor = entry.neto < 0 ? round2(Math.abs(entry.neto)) : 0;
          totalDeudor = round2(totalDeudor + deudor);
          totalAcreedor = round2(totalAcreedor + acreedor);
          parsedSaldos.push({
            codigo: entry.codigo,
            nombre: entry.nombre,
            deudor,
            acreedor,
          });
        }
      }

      if (parsedCatalogo.length === 0 && parsedSaldos.length === 0) {
        setError(
          'No se detectaron cuentas ni saldos válidos en el archivo Excel seleccionado.',
        );
        return;
      }

      setExcelPreview({
        fileName: file.name,
        fechaCorte,
        catalogo: parsedCatalogo,
        saldos: parsedSaldos,
        totalDeudor,
        totalAcreedor,
        reemplazarCatalogo: parsedCatalogo.length > 0,
      });
    } catch (err) {
      console.error(err);
      setError(
        'No se pudo leer el archivo Excel (.xlsx). Verifica el formato.',
      );
    }
  };

  const handleConfirmImportExcel = async () => {
    if (!excelPreview) return;
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await importarExcelContable({
        fechaCorte: fechaCorte || excelPreview.fechaCorte,
        reemplazarCatalogo: excelPreview.reemplazarCatalogo,
        catalogo:
          excelPreview.catalogo.length > 0 ? excelPreview.catalogo : undefined,
        saldos: excelPreview.saldos,
      });
      applyServerData(res);
      setExcelPreview(null);
      setSuccessMsg(
        `Excel importado exitosamente: ${res.totalCuentasDetalle} cuentas de detalle (${res.totalCuentasCatalogo} nodos jerárquicos) y ${res.cuentasConSaldo} saldos iniciales guardados.`,
      );
      onSaldosActualizados?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'Error al importar el catálogo y los saldos desde Excel.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddCuentaYSaldo = async (e: React.FormEvent) => {
    e.preventDefault();
    const codigoLimpio = newCuenta.codigo.trim();
    const nombreLimpio = newCuenta.nombre.trim();
    if (!codigoLimpio || !nombreLimpio) {
      setError('El código y nombre de la nueva cuenta son requeridos.');
      return;
    }
    if (!/^\d{4,}$/.test(codigoLimpio)) {
      setError('El código de la cuenta debe contener al menos 4 dígitos numéricos.');
      return;
    }

    const deudor = Math.max(0, toNumber(newCuenta.deudor));
    const acreedor = Math.max(0, toNumber(newCuenta.acreedor));
    if (deudor > 0 && acreedor > 0) {
      setError(
        'Ingresa el saldo inicial únicamente en Deudor o en Acreedor (no ambos positivos).',
      );
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const nextSaldos = [
        ...items
          .filter((it) => it.codigo !== codigoLimpio)
          .map((it) => ({
            codigo: it.codigo,
            nombre: it.nombre,
            deudor: round2(it.deudor),
            acreedor: round2(it.acreedor),
            notas: it.notas || undefined,
          })),
        {
          codigo: codigoLimpio,
          nombre: nombreLimpio,
          deudor,
          acreedor,
          notas: 'Cuenta agregada manualmente',
        },
      ];

      const res = await importarExcelContable({
        fechaCorte,
        reemplazarCatalogo: false,
        catalogo: [
          {
            codigo: codigoLimpio,
            nombre: nombreLimpio,
            mayorCodigo:
              newCuenta.mayorCodigo.trim() || codigoLimpio.slice(0, 4),
            mayorNombre: newCuenta.mayorNombre.trim() || undefined,
            naturaleza: newCuenta.naturaleza,
            estado: newCuenta.estado.trim() || 'BG',
            renglon: newCuenta.renglon.trim() || undefined,
          },
        ],
        saldos: nextSaldos,
      });

      applyServerData(res);
      setShowAddForm(false);
      setNewCuenta({
        codigo: '',
        nombre: '',
        mayorCodigo: '',
        mayorNombre: '',
        naturaleza: 'Deudora',
        estado: 'BG',
        renglon: '',
        deudor: '0',
        acreedor: '0',
      });
      setSuccessMsg('Nueva cuenta y saldo inicial registrados correctamente.');
      onSaldosActualizados?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'Error al registrar la nueva cuenta contable.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Encabezado y Acciones */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl px-5 py-4 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#1D2B4E]" />
            <span>Ingreso e Importación de Datos Iniciales BM</span>
          </h3>
          <p className="text-xs text-[#686B76] mt-0.5">
            Administra los saldos iniciales de apertura por cuenta contable o importa el archivo Excel oficial (.xlsx).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 bg-[#F8FAFC] border border-[#DCE2EC] px-3 py-1.5 rounded-xl text-xs">
            <span className="text-[#686B76] font-semibold">Fecha de Corte:</span>
            <input
              type="date"
              value={fechaCorte}
              onChange={(e) => {
                setFechaCorte(e.target.value);
                setHasUnsavedChanges(true);
              }}
              className="bg-transparent font-mono font-semibold text-[#1D2B4E] focus:outline-none"
            />
          </label>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleExcelFileSelect}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isSaving}
            title="Seleccionar archivo Excel con catálogo y saldos de apertura"
            className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#1D2B4E]" />
            <span>Importar Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRestoreModal(true)}
            disabled={isSaving}
            title="Cargar el catálogo oficial BM y saldos iniciales al 31/10/2026"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Cargar Oficial BM</span>
          </button>

          <button
            type="button"
            onClick={handleSaveManual}
            disabled={isSaving || isLoading}
            title="Guardar saldos iniciales en base de datos"
            className="btn-precision-primary py-2 px-4 text-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#FDC62B]" />
            <span>{isSaving ? 'Guardando...' : 'Guardar Datos Iniciales'}</span>
          </button>
        </div>
      </div>

      {/* Alertas */}
      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 rounded-lg hover:bg-red-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-xl flex items-center justify-between gap-2">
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

      {hasUnsavedChanges && (
        <div className="px-4 py-2.5 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium rounded-xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-600" />
            <span>
              Tienes cambios pendientes de guardar en los saldos iniciales.
            </span>
          </div>
          <button
            type="button"
            onClick={handleSaveManual}
            disabled={isSaving}
            className="px-3 py-1 rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Guardar ahora
          </button>
        </div>
      )}

      {/* Vista previa de Excel a importar */}
      {excelPreview && (
        <div className="bg-[#EEF2F8] border border-[#DCE2EC] rounded-xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#1D2B4E] flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4 text-[#FDC62B]" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-[#1D2B4E]">
                  Vista Previa: {excelPreview.fileName}
                </h4>
                <p className="text-xs text-[#4A5568] tabular-nums">
                  {excelPreview.catalogo.length} cuentas de detalle detectadas ·{' '}
                  {excelPreview.saldos.length} saldos iniciales neteados · Corte:{' '}
                  {fechaCorte}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setExcelPreview(null)}
                className="btn-precision-outline py-1.5 px-3 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmImportExcel}
                disabled={isSaving}
                className="btn-precision-primary py-1.5 px-4 text-xs cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#FDC62B]" />
                <span>
                  {isSaving
                    ? 'Importando...'
                    : 'Confirmar e Importar a Base de Datos'}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-white px-3.5 py-2.5 rounded-xl border border-[#DCE2EC]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                Suma Deudor Excel
              </span>
              <span className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                {formatCurrency(excelPreview.totalDeudor)}
              </span>
            </div>
            <div className="bg-white px-3.5 py-2.5 rounded-xl border border-[#DCE2EC]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                Suma Acreedor Excel
              </span>
              <span className="text-sm font-bold text-[#1D2B4E] tabular-nums">
                {formatCurrency(excelPreview.totalAcreedor)}
              </span>
            </div>
            <div className="bg-white px-3.5 py-2.5 rounded-xl border border-[#DCE2EC] flex items-center">
              <label className="flex items-center gap-2 font-semibold text-[#1D2B4E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={excelPreview.reemplazarCatalogo}
                  onChange={(e) =>
                    setExcelPreview({
                      ...excelPreview,
                      reemplazarCatalogo: e.target.checked,
                    })
                  }
                  disabled={excelPreview.catalogo.length === 0}
                  className="rounded border-[#DCE2EC] accent-[#1D2B4E]"
                />
                <span>Reemplazar catálogo anterior completo</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* KPIs Compactos de Saldos Iniciales */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Total Saldo Inicial Deudor
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {formatCurrency(totales.totalDeudor)}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Activos y cuentas deudoras
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Total Saldo Inicial Acreedor
          </span>
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums block mt-0.5">
            {formatCurrency(totales.totalAcreedor)}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Pasivos, capital e ingresos
          </span>
        </div>

        <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
            Diferencia de Cuadre Inicial
          </span>
          <span
            className={`text-lg sm:text-xl font-bold tracking-tight tabular-nums block mt-0.5 ${
              totales.cuadrado ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatCurrency(Math.abs(totales.diferencia))}
          </span>
          <span className="text-[11px] text-[#686B76]">
            Tolerancia contable: C$ 0.05
          </span>
        </div>

        <div
          className={`px-4 py-3 rounded-xl border shadow-2xs flex items-center gap-3 ${
            totales.cuadrado
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-amber-200 bg-amber-50/70'
          }`}
        >
          {totales.cuadrado ? (
            <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-7 h-7 text-amber-600 shrink-0" />
          )}
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
              Cuentas Cargadas ({totales.cuentasConSaldo} / {items.length})
            </span>
            <span
              className={`text-xs font-bold block truncate ${
                totales.cuadrado ? 'text-emerald-800' : 'text-amber-800'
              }`}
            >
              {totales.cuadrado
                ? `Cuadre Inicial OK · ${totalCuentasCatalogo} nodos`
                : 'Desbalance en Datos Iniciales'}
            </span>
          </div>
        </div>
      </div>

      {/* Barra de Filtros y Alta de Cuenta Manual */}
      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar cuenta por código (ej. 110101), nombre o mayor..."
              className="precision-input pl-9 pr-8 py-2 text-xs"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                title="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filtroMayor}
              onChange={(e) => setFiltroMayor(e.target.value)}
              className="precision-input w-auto py-2 px-3 text-xs font-semibold"
            >
              <option value="">Todos los Mayores ({mayoresList.length})</option>
              {mayoresList.map(([cod, nom]) => (
                <option key={cod} value={cod}>
                  {cod} - {nom}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-2 text-xs font-semibold text-[#1D2B4E] cursor-pointer px-2.5 py-2 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
              <input
                type="checkbox"
                checked={soloConSaldo}
                onChange={(e) => setSoloConSaldo(e.target.checked)}
                className="rounded border-[#DCE2EC] accent-[#1D2B4E]"
              />
              <span>Solo con saldo</span>
            </label>

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#1D2B4E]" />
              <span>Nueva Cuenta Inicial</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddCuentaYSaldo}
            className="p-4 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
          >
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Código Cuenta *
              </label>
              <input
                type="text"
                required
                placeholder="ej. 110209"
                value={newCuenta.codigo}
                onChange={(e) =>
                  setNewCuenta({ ...newCuenta, codigo: e.target.value })
                }
                className="precision-input py-1.5 px-3 text-xs bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Nombre de la Cuenta *
              </label>
              <input
                type="text"
                required
                placeholder="Nombre contable"
                value={newCuenta.nombre}
                onChange={(e) =>
                  setNewCuenta({ ...newCuenta, nombre: e.target.value })
                }
                className="precision-input py-1.5 px-3 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Naturaleza *
              </label>
              <select
                value={newCuenta.naturaleza}
                onChange={(e) =>
                  setNewCuenta({
                    ...newCuenta,
                    naturaleza: e.target.value as 'Deudora' | 'Acreedora',
                  })
                }
                className="precision-input py-1.5 px-3 text-xs bg-white font-semibold"
              >
                <option value="Deudora">Deudora (D)</option>
                <option value="Acreedora">Acreedora (A)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Mayor (4 dígitos)
              </label>
              <input
                type="text"
                placeholder="ej. 1102"
                value={newCuenta.mayorCodigo}
                onChange={(e) =>
                  setNewCuenta({ ...newCuenta, mayorCodigo: e.target.value })
                }
                className="precision-input py-1.5 px-3 text-xs bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Nombre del Mayor
              </label>
              <input
                type="text"
                placeholder="ej. Bancos"
                value={newCuenta.mayorNombre}
                onChange={(e) =>
                  setNewCuenta({ ...newCuenta, mayorNombre: e.target.value })
                }
                className="precision-input py-1.5 px-3 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Saldo Inicial Deudor (C$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={newCuenta.deudor}
                onChange={(e) =>
                  setNewCuenta({ ...newCuenta, deudor: e.target.value })
                }
                className="precision-input py-1.5 px-3 text-xs bg-white font-mono text-right tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1">
                Saldo Inicial Acreedor (C$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={newCuenta.acreedor}
                onChange={(e) =>
                  setNewCuenta({ ...newCuenta, acreedor: e.target.value })
                }
                className="precision-input py-1.5 px-3 text-xs bg-white font-mono text-right tabular-nums"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={isSaving}
                className="btn-precision-primary py-1.5 px-4 text-xs cursor-pointer"
              >
                Agregar y Guardar
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="btn-precision-outline py-1.5 px-3 text-xs cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Tabla Editable de Saldos Iniciales */}
      {isLoading ? (
        <div className="bg-white border border-[#DCE2EC] rounded-xl p-12 text-center shadow-2xs">
          <div className="w-8 h-8 border-[3px] border-[#1D2B4E] border-t-[#FDC62B] rounded-full animate-spin mx-auto mb-2" />
          <p className="text-xs font-medium text-[#686B76]">
            Cargando datos iniciales del catálogo BM...
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#DCE2EC] rounded-xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2 text-xs text-[#686B76]">
            <span className="font-medium">
              Mostrando{' '}
              <strong className="text-[#1D2B4E] tabular-nums">
                {filteredItems.length}
              </strong>{' '}
              de{' '}
              <strong className="text-[#1D2B4E] tabular-nums">
                {items.length}
              </strong>{' '}
              cuentas de detalle
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#1D2B4E]">
              Corte contable: {fechaCorte}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE] text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  <th className="py-2.5 px-4 w-28">Código</th>
                  <th className="py-2.5 px-4">Nombre de la Cuenta</th>
                  <th className="py-2.5 px-4 w-48">Mayor / Renglón</th>
                  <th className="py-2.5 px-4 text-center w-20">Nat.</th>
                  <th className="py-2.5 px-4 text-right w-40">
                    Saldo Deudor (C$)
                  </th>
                  <th className="py-2.5 px-4 text-right w-40">
                    Saldo Acreedor (C$)
                  </th>
                  <th className="py-2.5 px-4 w-48">Notas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE]">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 px-4 text-center text-xs font-medium text-[#686B76]"
                    >
                      No se encontraron cuentas con saldo o criterios seleccionados.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((it) => (
                    <tr
                      key={it.codigo}
                      className="hover:bg-[#F8FAFC] transition-colors"
                    >
                      <td className="py-2 px-4 font-mono text-[11px] font-semibold text-[#1D2B4E]">
                        {it.codigo}
                      </td>
                      <td className="py-2 px-4 font-semibold text-[#1D2B4E]">
                        {it.nombre}
                      </td>
                      <td className="py-2 px-4 text-[11px] text-[#686B76]">
                        <span className="font-mono font-semibold text-[#1D2B4E]">
                          {it.mayorCodigo}
                        </span>{' '}
                        {it.mayorNombre}
                        {it.renglon ? (
                          <span className="block text-[10px] text-[#686B76]">
                            {it.estado} · {it.renglon}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 px-4 text-center">
                        <span
                          className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            it.naturaleza === 'Deudora'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                          }`}
                        >
                          {it.naturaleza === 'Deudora' ? 'D' : 'A'}
                        </span>
                      </td>
                      <td className="py-2 px-4">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={it.deudor}
                          onChange={(e) =>
                            handleAmountChange(
                              it.codigo,
                              'deudor',
                              e.target.value,
                            )
                          }
                          className="precision-input py-1 px-2.5 text-right font-mono text-xs font-semibold tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-4">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={it.acreedor}
                          onChange={(e) =>
                            handleAmountChange(
                              it.codigo,
                              'acreedor',
                              e.target.value,
                            )
                          }
                          className="precision-input py-1 px-2.5 text-right font-mono text-xs font-semibold tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-4">
                        <input
                          type="text"
                          value={it.notas}
                          placeholder="Observación opcional..."
                          onChange={(e) =>
                            handleNotasChange(it.codigo, e.target.value)
                          }
                          className="precision-input py-1 px-2.5 text-xs"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredItems.length > 0 && (
                <tfoot>
                  <tr className="bg-[#1D2B4E] text-white font-semibold">
                    <td
                      colSpan={4}
                      className="py-3 px-4 text-right uppercase tracking-wider text-[11px]"
                    >
                      Sumas Totales Iniciales ({items.length} cuentas):
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-bold text-emerald-300 tabular-nums whitespace-nowrap">
                      {formatCurrency(totales.totalDeudor)}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-bold text-[#FDC62B] tabular-nums whitespace-nowrap">
                      {formatCurrency(totales.totalAcreedor)}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums">
                      {totales.cuadrado
                        ? 'CUADRADO (C$ 0.00)'
                        : `DIF: ${formatCurrency(Math.abs(totales.diferencia))}`}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Modal BM de Confirmación para Restaurar Catálogo y Saldos Oficiales */}
      {showRestoreModal && (
        <div
          className="fixed inset-0 z-50 bg-[#1D2B4E]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-bm-modal-title"
          onClick={() => {
            if (!isSaving) setShowRestoreModal(false);
          }}
        >
          <div
            className="bg-white border border-[#DCE2EC] rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
                  <RotateCcw className="w-4 h-4 text-amber-700" />
                </div>
                <h3
                  id="restore-bm-modal-title"
                  className="text-sm font-semibold text-[#1D2B4E]"
                >
                  Restaurar Catálogo y Saldos Oficiales BM
                </h3>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setShowRestoreModal(false)}
                title="Cerrar ventana"
                className="p-1.5 rounded-lg text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-[#4A5568]">
              <p className="leading-relaxed">
                Esta acción restaurará el catálogo oficial de{' '}
                <strong className="text-[#1D2B4E]">119 cuentas detalle</strong>{' '}
                (163 nodos) y los saldos iniciales oficiales de{' '}
                <strong className="text-[#1D2B4E]">BM Construcciones S.A.</strong>{' '}
                al corte <span className="font-mono font-semibold text-[#1D2B4E]">31/10/2026</span>.
              </p>
              <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                Los cambios manuales no guardados en esta tabla serán reemplazados por los saldos oficiales de apertura.
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setShowRestoreModal(false)}
                className="btn-precision-outline py-2 px-3.5 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmRestaurarOficial}
                className="btn-precision-primary py-2 px-4 text-xs cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#FDC62B]" />
                <span>
                  {isSaving ? 'Restaurando...' : 'Confirmar Restauración'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
