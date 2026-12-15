import React, { useState } from 'react';
import {
  exportQuickBooks,
  type QuickBooksExportRes,
} from '../services/accounting.api';
import {
  Download,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react';

export const QuickBooksExportTab: React.FC = () => {
  const [formato, setFormato] = useState<'IIF' | 'CSV'>('IIF');
  const [exportData, setExportData] = useState<QuickBooksExportRes | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSelectFormato = (next: 'IIF' | 'CSV') => {
    if (next === formato) return;
    setFormato(next);
    // Limpiar previsualización previa para evitar descargar un archivo de otro formato por error
    setExportData(null);
    setCopied(false);
    setError(null);
  };

  const handleGenerate = async () => {
    setIsLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await exportQuickBooks(formato);
      setExportData(res);
    } catch (err: any) {
      console.error(err);
      setError('Error al generar la exportación contable para QuickBooks.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownload = () => {
    if (!exportData) return;
    const blob = new Blob([exportData.content], { type: exportData.mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportData.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    if (!exportData) return;
    try {
      await navigator.clipboard.writeText(exportData.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(
        'No se pudo copiar automáticamente al portapapeles. Usa el botón Descargar Archivo.',
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Encabezado y Selector de Formato */}
      <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
        <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1D2B4E] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#1D2B4E]" />
              <span>Exportación y Puente Contable a QuickBooks</span>
            </h3>
            <p className="text-xs text-[#686B76] mt-0.5 leading-relaxed">
              Genera los asientos de diario de facturación, recaudación y costos para importarlos en QuickBooks mientras se completa la transición al nuevo ERP.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isLoading}
            className="btn-precision-primary py-2 px-4 text-xs shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#FDC62B] ${
                isLoading ? 'animate-spin' : ''
              }`}
            />
            <span>
              {exportData ? 'Regenerar Asientos' : 'Generar Exportación'}
            </span>
          </button>
        </div>

        {/* Selector de Formato */}
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleSelectFormato('IIF')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
              formato === 'IIF'
                ? 'border-[#1D2B4E] bg-[#EEF2F8] ring-2 ring-[#FDC62B]/40 shadow-2xs'
                : 'border-[#DCE2EC] bg-[#F8FAFC] hover:border-[#1D2B4E]/40 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1D2B4E]">
                QuickBooks Desktop (.IIF)
              </span>
              {formato === 'IIF' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1D2B4E] text-[#FDC62B]">
                  <CheckCircle2 className="w-3 h-3" /> Seleccionado
                </span>
              )}
            </div>
            <p className="text-xs text-[#686B76] mt-1.5 leading-relaxed">
              Formato nativo de texto tabulado (Intuit Interchange Format). Importar en QB Desktop vía{' '}
              <em className="text-[#1D2B4E]">
                File &gt; Utilities &gt; Import &gt; IIF Files
              </em>
              .
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectFormato('CSV')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
              formato === 'CSV'
                ? 'border-[#1D2B4E] bg-[#EEF2F8] ring-2 ring-[#FDC62B]/40 shadow-2xs'
                : 'border-[#DCE2EC] bg-[#F8FAFC] hover:border-[#1D2B4E]/40 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1D2B4E]">
                QuickBooks Online (.CSV)
              </span>
              {formato === 'CSV' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1D2B4E] text-[#FDC62B]">
                  <CheckCircle2 className="w-3 h-3" /> Seleccionado
                </span>
              )}
            </div>
            <p className="text-xs text-[#686B76] mt-1.5 leading-relaxed">
              Formato delimitado por comas estándar. Importar en QB Online vía{' '}
              <em className="text-[#1D2B4E]">
                Settings &gt; Import Data &gt; Journal Entries
              </em>
              .
            </p>
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Resultados de Exportación */}
      {exportData && (
        <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block">
                Archivo Generado ({exportData.mimeType})
              </span>
              <span className="font-mono font-bold text-sm text-[#1D2B4E]">
                {exportData.filename}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="btn-precision-outline py-2 px-3 text-xs cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copied ? 'Copiado' : 'Copiar Contenido'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar Archivo</span>
              </button>
            </div>
          </div>

          {/* Previsualización del Archivo */}
          <div className="p-5">
            <pre className="p-4 bg-[#1D2B4E] text-[#F8FAFC] rounded-xl font-mono text-[11px] overflow-x-auto max-h-96 leading-relaxed border border-[#14203C]">
              {exportData.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
