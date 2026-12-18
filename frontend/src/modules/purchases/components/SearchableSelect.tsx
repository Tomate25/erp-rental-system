import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import { matchesAllTerms } from '../utils/catalog-search';

export interface SearchableSelectOption {
  value: string;
  label: string;
  hint?: string;
  detail?: string;
  /** Texto adicional que entra en el filtro y no se muestra. */
  searchText?: string;
}

interface SearchableSelectProps {
  value: string;
  options: SearchableSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder: string;
  className?: string;
  disabled?: boolean;
  /** Opción que permanece visible aunque el texto no coincida, p. ej. proveedor manual. */
  pinnedOption?: SearchableSelectOption;
  emptyLabel?: string;
}

function optionHaystack(option: SearchableSelectOption): string {
  return [option.label, option.hint, option.detail, option.searchText].filter(Boolean).join(' ');
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder,
  className = '',
  disabled = false,
  pinnedOption,
  emptyLabel = 'Sin resultados',
}) => {
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(
    () => options.filter((option) => matchesAllTerms(optionHaystack(option), query)),
    [options, query],
  );

  const showPinned =
    Boolean(pinnedOption) &&
    (query.trim() === '' ||
      matchesAllTerms(optionHaystack(pinnedOption as SearchableSelectOption), query) ||
      filtered.length === 0);

  const list = useMemo(() => {
    if (!pinnedOption || !showPinned || filtered.some((row) => row.value === pinnedOption.value)) {
      return filtered;
    }
    return [pinnedOption, ...filtered];
  }, [filtered, pinnedOption, showPinned]);

  const selected =
    options.find((option) => option.value === value) ||
    (pinnedOption && pinnedOption.value === value ? pinnedOption : undefined);

  const close = () => {
    setOpen(false);
    setQuery('');
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  };

  const commit = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery('');
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  };

  useEffect(() => {
    if (!open) return;
    const current = list.findIndex((option) => option.value === value);
    setActiveIndex(current >= 0 ? current : 0);
  }, [open, query, list, value]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => searchRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery('');
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [open]);

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, Math.max(list.length - 1, 0)));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const option = list[activeIndex];
      if (option) commit(option.value);
    }
  };

  const dialog =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-[#1D2B4E]/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              data-catalog-search="true"
              className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#DCE2EC] bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E5E8EE] bg-[#F8FAFC] px-5 py-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D2B4E] text-[#FDC62B]">
                    <Search className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 id={titleId} className="text-sm font-bold leading-tight text-[#1D2B4E] sm:text-base">
                      {ariaLabel}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-[#686B76]">{placeholder}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={close}
                  aria-label={`Cerrar ${ariaLabel}`}
                  className="cursor-pointer rounded-lg p-1.5 text-[#686B76] transition-colors hover:bg-[#EEF2F8] hover:text-[#1D2B4E]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="shrink-0 border-b border-[#E5E8EE] bg-white px-5 py-3.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#686B76]" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={onSearchKeyDown}
                    placeholder={placeholder}
                    aria-label="Texto de búsqueda"
                    autoComplete="off"
                    className="w-full rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] py-2.5 pl-10 pr-9 text-sm font-medium text-[#1D2B4E] placeholder:text-[#686B76] focus:border-[#1D2B4E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FDC62B]/35"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[#686B76] hover:text-[#1D2B4E]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <p className="mt-2 text-right text-[11px] font-medium tabular-nums text-[#686B76]">
                  {filtered.length} de {options.length}
                </p>
              </div>

              <div className="min-h-[220px] flex-1 space-y-2 overflow-y-auto bg-[#F4F6F9]/60 p-4">
                {list.length === 0 ? (
                  <div className="rounded-xl border border-[#DCE2EC] bg-white px-4 py-10 text-center">
                    <p className="text-sm font-semibold text-[#1D2B4E]">{emptyLabel}</p>
                  </div>
                ) : (
                  list.map((option, index) => {
                    const isSelected = option.value === value;
                    const isActive = index === activeIndex;
                    return (
                      <button
                        key={`${option.value || 'vacio'}-${index}`}
                        type="button"
                        data-catalog-option="true"
                        aria-selected={isSelected}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => commit(option.value)}
                        className={`flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-all ${
                          isSelected
                            ? 'border-[#1D2B4E] bg-[#EEF2F8] shadow-xs'
                            : isActive
                              ? 'border-[#1D2B4E]/40 bg-white'
                              : 'border-[#DCE2EC] bg-white hover:border-[#1D2B4E]/50'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-[#1D2B4E] sm:text-sm">
                            {option.label}
                          </span>
                          {option.hint && (
                            <span className="mt-0.5 block truncate text-[11px] text-[#686B76]">
                              {option.hint}
                            </span>
                          )}
                          {option.detail && (
                            <span className="mt-0.5 block truncate text-[11px] text-[#686B76]">
                              {option.detail}
                            </span>
                          )}
                        </span>
                        <span
                          className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                            isSelected ? 'bg-[#1D2B4E] text-[#FDC62B]' : 'bg-[#F4F6F9] text-[#1D2B4E]'
                          }`}
                        >
                          {isSelected ? 'Seleccionado' : 'Elegir'}
                        </span>
                        {isSelected && <Check className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#E5E8EE] bg-[#F8FAFC] px-5 py-3 text-xs text-[#686B76]">
                <span>Elige un resultado · Esc para cerrar</span>
                <button
                  type="button"
                  onClick={close}
                  className="cursor-pointer rounded-lg border border-[#DCE2EC] bg-white px-3.5 py-1.5 font-semibold text-[#1D2B4E] hover:bg-[#EEF2F8]"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#686B76]" />
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={placeholder}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setQuery('');
          setOpen(true);
        }}
        className={`${className} cursor-pointer truncate text-left`}
      >
        {selected?.label || placeholder}
      </button>
      {dialog}
    </div>
  );
};
