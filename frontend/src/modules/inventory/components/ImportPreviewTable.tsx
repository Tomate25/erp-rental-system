import React, { useState, useMemo } from 'react';
import type { ValidatedImportRow, ImportSummary } from '../types/import-inventory.types';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
  Search,
  Layers,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { downloadErrorReportExcel } from '../services/import-inventory.service';

interface ImportPreviewTableProps {
  rows: ValidatedImportRow[];
  summary: ImportSummary;
  onRowUpdate: (updatedRow: ValidatedImportRow) => void;
  onCommit: () => Promise<void>;
  onReset: () => void;
  isCommitting?: boolean;
}

const inlineInputCls =
  'w-full px-2 py-1 rounded-md border border-transparent hover:border-[#DCE2EC] focus:border-[#1D2B4E] focus:bg-white focus:ring-2 focus:ring-[#FDC62B]/35 bg-transparent text-xs text-[#1D2B4E] focus:outline-none transition-colors';

const cardInputCls =
  'w-full px-2.5 py-1.5 rounded-lg border border-[#DCE2EC] bg-white text-xs text-[#1D2B4E] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors';

export const ImportPreviewTable: React.FC<ImportPreviewTableProps> = ({
  rows,
  summary,
  onRowUpdate,
  onCommit,
  onReset,
  isCommitting = false,
}) => {
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'ERROR' | 'WARNING' | 'VALID'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (filterStatus === 'ERROR' && r.status !== 'ERROR') return false;
      if (filterStatus === 'WARNING' && r.status !== 'WARNING') return false;
      if (filterStatus === 'VALID' && r.status !== 'VALID_NEW' && r.status !== 'VALID_EXISTING') {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          r.codigo.toLowerCase().includes(q) ||
          r.descripcion.toLowerCase().includes(q) ||
          r.serie.toLowerCase().includes(q) ||
          r.marca.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, filterStatus, searchQuery]);

  const handleCellBlur = (
    row: ValidatedImportRow,
    field: keyof ValidatedImportRow,
    newValue: string
  ) => {
    let val: any = newValue;
    if (field === 'cantidad') {
      val = parseInt(newValue, 10) || 1;
    }
    if (row[field] === val) return;
    onRowUpdate({ ...row, [field]: val });
  };

  const errorRows = useMemo(() => rows.filter((r) => r.status === 'ERROR'), [rows]);
  const validTotal = summary.validNewCount + summary.validExistingCount;

  const renderStatusBadge = (r: ValidatedImportRow) => {
    if (r.status === 'ERROR') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">
          <XCircle className="w-3 h-3 text-red-600" />
          <span>Error</span>
        </span>
      );
    }
    if (r.status === 'WARNING') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          <AlertTriangle className="w-3 h-3 text-amber-600" />
          <span>Duplicado</span>
        </span>
      );
    }
    if (r.status === 'VALID_EXISTING') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
          <Layers className="w-3 h-3 text-[#1D2B4E]" />
          <span>Agrupa</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
        <span>Nuevo</span>
      </span>
    );
  };

  const renderDiagnostic = (r: ValidatedImportRow) => {
    if (r.status === 'ERROR') {
      return <p className="text-[11px] text-red-700 font-medium">{r.errors.join('; ')}</p>;
    }
    if (r.status === 'WARNING') {
      return (
        <div className="space-y-1">
          <select
            value={r.userDecision || 'MERGE'}
            onChange={(e) =>
              onRowUpdate({
                ...r,
                userDecision: e.target.value as 'MERGE' | 'CREATE_NEW',
              })
            }
            className="w-full text-[11px] px-2 py-1 rounded-lg border border-amber-200 bg-white font-medium text-amber-800 focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E]"
          >
            <option value="MERGE">
              Unir al grupo: {r.matchedProductName || 'Existente'}
            </option>
            <option value="CREATE_NEW">Crear como grupo nuevo</option>
          </select>
          <span className="text-[10px] text-amber-700 block tabular-nums">
            {Math.round((r.similarity || 0) * 100)}% de similitud léxica
          </span>
        </div>
      );
    }
    if (r.status === 'VALID_EXISTING') {
      return (
        <span className="text-[11px] text-[#1D2B4E] font-medium">
          Se incorpora al grupo: <strong>{r.matchedProductName}</strong>
        </span>
      );
    }
    return (
      <span className="text-[11px] text-emerald-700 font-medium">
        Crea ficha de producto independiente
      </span>
    );
  };

  return (
    <div className="space-y-4 text-xs font-sans">
      {/* RESUMEN COMPACTO DE FILAS VÁLIDAS / DUPLICADAS / CON ERROR */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="px-3.5 py-2.5 bg-white border border-emerald-200 rounded-xl flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 block truncate">
              Válidas Nuevas
            </span>
            <p className="text-lg font-bold text-[#1D2B4E] tabular-nums leading-tight">
              {summary.validNewCount.toLocaleString('es-NI')}
              <span className="text-[11px] font-normal text-[#686B76] ml-1">filas</span>
            </p>
          </div>
        </div>

        <div className="px-3.5 py-2.5 bg-white border border-[#DCE2EC] rounded-xl flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
              Se Agrupan
            </span>
            <p className="text-lg font-bold text-[#1D2B4E] tabular-nums leading-tight">
              {summary.validExistingCount.toLocaleString('es-NI')}
              <span className="text-[11px] font-normal text-[#686B76] ml-1">filas</span>
            </p>
          </div>
        </div>

        <div className="px-3.5 py-2.5 bg-white border border-amber-200 rounded-xl flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 block truncate">
              Duplicados / Aviso
            </span>
            <p className="text-lg font-bold text-amber-700 tabular-nums leading-tight">
              {summary.warningCount.toLocaleString('es-NI')}
              <span className="text-[11px] font-normal text-[#686B76] ml-1">revisar</span>
            </p>
          </div>
        </div>

        <div className="px-3.5 py-2.5 bg-white border border-red-200 rounded-xl flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-200 text-red-700 flex items-center justify-center shrink-0">
            <XCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-red-700 block truncate">
              Con Error
            </span>
            <p className="text-lg font-bold text-red-700 tabular-nums leading-tight">
              {summary.errorCount.toLocaleString('es-NI')}
              <span className="text-[11px] font-normal text-[#686B76] ml-1">corregir</span>
            </p>
          </div>
        </div>
      </div>

      {/* BARRA DE FILTROS, BUSCADOR Y DESCARGA DE ERRORES */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 bg-white p-3 rounded-xl border border-[#DCE2EC]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterStatus('ALL')}
            className={`px-3 py-1.5 rounded-lg font-semibold text-xs tabular-nums transition-colors ${
              filterStatus === 'ALL'
                ? 'bg-[#1D2B4E] text-white'
                : 'bg-[#F8FAFC] text-[#4A5568] hover:bg-[#EEF2F8] border border-[#DCE2EC]'
            }`}
          >
            Todas ({summary.totalRows})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('VALID')}
            className={`px-3 py-1.5 rounded-lg font-semibold text-xs tabular-nums transition-colors ${
              filterStatus === 'VALID'
                ? 'bg-emerald-700 text-white'
                : 'bg-white text-emerald-700 hover:bg-emerald-50 border border-[#DCE2EC]'
            }`}
          >
            Válidas ({validTotal})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('WARNING')}
            className={`px-3 py-1.5 rounded-lg font-semibold text-xs tabular-nums transition-colors ${
              filterStatus === 'WARNING'
                ? 'bg-amber-600 text-white'
                : 'bg-white text-amber-700 hover:bg-amber-50 border border-[#DCE2EC]'
            }`}
          >
            Duplicados ({summary.warningCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('ERROR')}
            className={`px-3 py-1.5 rounded-lg font-semibold text-xs tabular-nums transition-colors ${
              filterStatus === 'ERROR'
                ? 'bg-red-700 text-white'
                : 'bg-white text-red-700 hover:bg-red-50 border border-[#DCE2EC]'
            }`}
          >
            Errores ({summary.errorCount})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar código, descripción o serie..."
              className="w-full text-sm sm:text-xs pl-8 pr-3 py-1.5 rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] focus:bg-white text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35 focus:border-[#1D2B4E] transition-colors"
            />
          </div>

          {summary.errorCount > 0 && (
            <button
              type="button"
              onClick={() => downloadErrorReportExcel(errorRows)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg font-semibold text-xs transition-colors shrink-0"
              title="Descargar archivo Excel únicamente con las filas que tienen error para corregirlas"
            >
              <Download className="w-3.5 h-3.5 text-red-600" />
              <span>Descargar Errores</span>
            </button>
          )}
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#DCE2EC] p-8 text-center text-[#686B76] text-xs">
          No se encontraron filas con los filtros actuales.
        </div>
      ) : (
        <>
          {/* TABLA ESCRITORIO CON EDICIÓN EN LÍNEA */}
          <div className="hidden md:block bg-white rounded-xl border border-[#DCE2EC] shadow-2xs overflow-hidden">
            <div className="max-h-[45vh] overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E5E8EE] z-10 text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                  <tr>
                    <th scope="col" className="py-2.5 px-3 w-10 text-center">#</th>
                    <th scope="col" className="py-2.5 px-3 w-28">Estado</th>
                    <th scope="col" className="py-2.5 px-3">Código</th>
                    <th scope="col" className="py-2.5 px-3 min-w-[200px]">Descripción</th>
                    <th scope="col" className="py-2.5 px-2 w-16 text-center">Cant.</th>
                    <th scope="col" className="py-2.5 px-3 w-28">Tarifa</th>
                    <th scope="col" className="py-2.5 px-3">Tipo</th>
                    <th scope="col" className="py-2.5 px-3">Marca / Modelo</th>
                    <th scope="col" className="py-2.5 px-3">Serie</th>
                    <th scope="col" className="py-2.5 px-3 min-w-[180px]">Decisión / Diagnóstico</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE] text-xs">
                  {filteredRows.map((r) => {
                    const rowBg =
                      r.status === 'ERROR'
                        ? 'bg-red-50/40 hover:bg-red-50/70'
                        : r.status === 'WARNING'
                        ? 'bg-amber-50/35 hover:bg-amber-50/60'
                        : r.status === 'VALID_EXISTING'
                        ? 'bg-[#EEF2F8]/35 hover:bg-[#EEF2F8]/60'
                        : 'hover:bg-[#F8FAFC]';

                    return (
                      <tr key={r.id} className={`transition-colors ${rowBg}`}>
                        <td className="py-2 px-3 text-center font-mono text-[11px] text-[#686B76] tabular-nums">
                          {r.rowNumber}
                        </td>
                        <td className="py-2 px-3">{renderStatusBadge(r)}</td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            defaultValue={r.codigo}
                            onBlur={(e) => handleCellBlur(r, 'codigo', e.target.value)}
                            className={`${inlineInputCls} w-24 font-mono font-semibold tabular-nums`}
                            aria-label={`Código fila ${r.rowNumber}`}
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            defaultValue={r.descripcion}
                            onBlur={(e) => handleCellBlur(r, 'descripcion', e.target.value)}
                            className={`${inlineInputCls} font-medium`}
                            aria-label={`Descripción fila ${r.rowNumber}`}
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            defaultValue={r.cantidad}
                            onBlur={(e) => handleCellBlur(r, 'cantidad', e.target.value)}
                            className={`${inlineInputCls} w-14 text-center font-mono font-semibold tabular-nums`}
                            aria-label={`Cantidad fila ${r.rowNumber}`}
                          />
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={r.tarifa}
                            onChange={(e) =>
                              onRowUpdate({
                                ...r,
                                tarifa: e.target.value as 'POR HORA' | 'POR DIA',
                              })
                            }
                            className="px-1.5 py-1 rounded-md border border-transparent hover:border-[#DCE2EC] bg-transparent text-[11px] font-semibold text-[#1D2B4E] focus:outline-none focus:border-[#1D2B4E] cursor-pointer"
                            aria-label={`Tarifa fila ${r.rowNumber}`}
                          >
                            <option value="POR DIA">POR DIA</option>
                            <option value="POR HORA">POR HORA</option>
                          </select>
                        </td>
                        <td className="py-2 px-3 text-[#4A5568]">{r.tipo}</td>
                        <td className="py-2 px-3 text-[#4A5568]">
                          {r.marca} {r.modelo ? `· ${r.modelo}` : ''}
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            defaultValue={r.serie}
                            onBlur={(e) => handleCellBlur(r, 'serie', e.target.value)}
                            className={`${inlineInputCls} w-28 font-mono tabular-nums`}
                            aria-label={`Serie fila ${r.rowNumber}`}
                          />
                        </td>
                        <td className="py-2 px-3">{renderDiagnostic(r)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* TARJETAS MÓVIL CON EDICIÓN EN LÍNEA */}
          <div className="md:hidden space-y-2.5 max-h-[50vh] overflow-y-auto">
            {filteredRows.map((r) => {
              const cardBorder =
                r.status === 'ERROR'
                  ? 'border-red-200 bg-red-50/20'
                  : r.status === 'WARNING'
                  ? 'border-amber-200 bg-amber-50/20'
                  : 'border-[#DCE2EC] bg-white';

              return (
                <div
                  key={r.id}
                  className={`rounded-xl border p-3.5 space-y-3 shadow-2xs ${cardBorder}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-[#686B76] tabular-nums">
                        #{r.rowNumber}
                      </span>
                      {renderStatusBadge(r)}
                    </div>
                    <span className="text-[11px] text-[#686B76] truncate">
                      {r.tipo} · {r.marca}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-0.5">
                        Descripción
                      </label>
                      <input
                        type="text"
                        defaultValue={r.descripcion}
                        onBlur={(e) => handleCellBlur(r, 'descripcion', e.target.value)}
                        className={`${cardInputCls} font-medium`}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-0.5">
                          Código
                        </label>
                        <input
                          type="text"
                          defaultValue={r.codigo}
                          onBlur={(e) => handleCellBlur(r, 'codigo', e.target.value)}
                          className={`${cardInputCls} font-mono font-semibold tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-0.5">
                          Serie
                        </label>
                        <input
                          type="text"
                          defaultValue={r.serie}
                          onBlur={(e) => handleCellBlur(r, 'serie', e.target.value)}
                          className={`${cardInputCls} font-mono tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-0.5">
                          Cantidad
                        </label>
                        <input
                          type="number"
                          defaultValue={r.cantidad}
                          onBlur={(e) => handleCellBlur(r, 'cantidad', e.target.value)}
                          className={`${cardInputCls} font-mono font-semibold tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#686B76] mb-0.5">
                          Tarifa
                        </label>
                        <select
                          value={r.tarifa}
                          onChange={(e) =>
                            onRowUpdate({
                              ...r,
                              tarifa: e.target.value as 'POR HORA' | 'POR DIA',
                            })
                          }
                          className={`${cardInputCls} font-semibold`}
                        >
                          <option value="POR DIA">POR DIA</option>
                          <option value="POR HORA">POR HORA</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#E5E8EE]">{renderDiagnostic(r)}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* BARRA DE ACCIÓN Y CONFIRMACIÓN TRANSACCIONAL */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-[#E5E8EE]">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            disabled={isCommitting}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] border border-[#DCE2EC] rounded-lg font-semibold text-xs transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Subir otro archivo</span>
          </button>
          {summary.errorCount > 0 && (
            <span className="text-[11px] text-red-700 font-semibold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Corrige las filas con error para habilitar la importación.</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onCommit}
          disabled={!summary.canCommit || isCommitting}
          className="px-5 py-2.5 bg-[#1D2B4E] hover:bg-[#14203C] disabled:opacity-50 text-white font-semibold text-xs rounded-lg transition-colors inline-flex items-center justify-center gap-2 tabular-nums"
        >
          {isCommitting ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>Importando en transacción segura...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4 text-[#FDC62B]" />
              <span>Confirmar e Importar ({summary.totalRows.toLocaleString('es-NI')} filas)</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
