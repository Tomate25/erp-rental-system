import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  badge?: string;
  onClose: () => void;
  /** Clase de ancho máximo en desktop, ej. `sm:max-w-lg` */
  widthClass?: string;
  zClass?: string;
  children: React.ReactNode;
}

/** Contenedor de modal BM: bottom-sheet en móvil, Escape/backdrop para cerrar, cabecera Navy con borde Gold. */
export const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  icon,
  badge,
  onClose,
  widthClass = 'sm:max-w-lg',
  zClass = 'z-50',
  children,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 ${zClass} flex items-end sm:items-center justify-center bg-[#1D2B4E]/50 backdrop-blur-xs sm:p-6`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`relative w-full ${widthClass} bg-white rounded-t-2xl sm:rounded-2xl shadow-xl border border-[#DCE2EC] overflow-hidden flex flex-col max-h-[92vh]`}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-[#1D2B4E] border-b-2 border-[#FDC62B] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-[#FDC62B] text-[#1D2B4E] rounded-lg shrink-0">{icon}</div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-white truncate">{title}</h2>
                {badge && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-[#FDC62B] uppercase tracking-wider">
                    {badge}
                  </span>
                )}
              </div>
              {subtitle && <p className="text-[11px] text-white/70 truncate">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const inputCls =
  'w-full px-3 py-2 text-xs bg-white border border-[#DCE2EC] rounded-lg text-[#1D2B4E] placeholder:text-[#9AA0AE] focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#FDC62B] focus:outline-hidden';
export const labelCls = 'text-[11px] font-semibold uppercase tracking-wider text-[#686B76]';
export const btnOutlineCls =
  'px-4 py-2 text-xs font-semibold text-[#1D2B4E] bg-white border border-[#DCE2EC] rounded-lg hover:bg-[#F8FAFC] transition-colors cursor-pointer disabled:opacity-50';
export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#1D2B4E] rounded-lg hover:bg-[#14203C] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
