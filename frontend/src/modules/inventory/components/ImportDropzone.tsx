import React, { useState, useRef } from 'react';
import { UploadCloud, FileSpreadsheet, Download, AlertCircle } from 'lucide-react';
import { downloadInventoryTemplate } from '../services/import-inventory.service';

interface ImportDropzoneProps {
  onFileLoaded: (file: File) => void;
  isLoading?: boolean;
}

export const ImportDropzone: React.FC<ImportDropzoneProps> = ({
  onFileLoaded,
  isLoading = false,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const validateAndProcessFile = (file: File) => {
    setFileError(null);
    const validExtensions = ['.xlsx', '.xls', '.csv'];
    const hasValidExt = validExtensions.some((ext) => file.name.toLowerCase().endsWith(ext));

    if (!hasValidExt) {
      setFileError('Solo se admiten archivos de hoja de cálculo (.xlsx, .xls, .csv).');
      return;
    }

    const maxBytes = 5 * 1024 * 1024; // 5 MB
    if (file.size > maxBytes) {
      setFileError('El archivo excede el tamaño máximo permitido de 5 MB.');
      return;
    }

    onFileLoaded(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndProcessFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndProcessFile(e.target.files[0]);
    }
  };

  return (
    <div className="space-y-4">
      {/* Plantilla */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 bg-[#F8FAFC] rounded-xl border border-[#DCE2EC]">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileSpreadsheet className="w-5 h-5 text-[#1D2B4E] shrink-0" />
          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-[#1D2B4E]">Plantilla Oficial de Excel</h4>
            <p className="text-[11px] text-[#686B76]">
              Usa el formato estructurado con columnas normalizadas y listas de tarifa válidas.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={downloadInventoryTemplate}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] font-semibold text-xs rounded-lg border border-[#DCE2EC] transition-colors shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Descargar Plantilla Excel</span>
        </button>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-6 sm:p-8 text-center cursor-pointer transition-colors ${
          isDragOver
            ? 'border-[#FDC62B] bg-[#FEF0C7]/40'
            : 'border-[#DCE2EC] bg-[#F8FAFC] hover:bg-[#F4F6F9] hover:border-[#1D2B4E]/40'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleFileChange}
          className="hidden"
          disabled={isLoading}
        />

        <div className="max-w-sm mx-auto space-y-3">
          <div className="w-12 h-12 rounded-xl bg-white border border-[#DCE2EC] text-[#1D2B4E] flex items-center justify-center mx-auto">
            {isLoading ? (
              <div className="w-6 h-6 border-2 border-[#1D2B4E] border-t-transparent rounded-full animate-spin" />
            ) : (
              <UploadCloud className="w-6 h-6" />
            )}
          </div>

          <div>
            <h5 className="text-sm font-semibold text-[#1D2B4E]">
              {isLoading ? 'Analizando archivo...' : 'Arrastra tu archivo aquí o haz clic para examinar'}
            </h5>
            <p className="text-xs text-[#686B76] mt-0.5">
              Archivos .xlsx, .xls o .csv (máx. 5 MB / hasta 5,000 filas)
            </p>
          </div>

          <span className="inline-block text-[11px] font-semibold text-[#1D2B4E] bg-[#FDC62B] px-3 py-1 rounded-full">
            Seleccionar archivo local
          </span>
        </div>
      </div>

      {fileError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{fileError}</span>
        </div>
      )}
    </div>
  );
};
