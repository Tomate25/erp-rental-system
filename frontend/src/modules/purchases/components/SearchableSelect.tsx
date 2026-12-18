import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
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

function placeList(anchor: HTMLElement, list: HTMLElement) {
  const rect = anchor.getBoundingClientRect();
  const margin = 8;
  const width = Math.min(Math.max(rect.width, 300), window.innerWidth - margin * 2);
  let left = rect.left;
  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - margin - width);
  }
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
  const maxHeight = Math.max(120, Math.min(280, openUp ? spaceAbove : spaceBelow));
  list.style.width = `${width}px`;
  list.style.left = `${left}px`;
  list.style.maxHeight = `${maxHeight}px`;
  if (openUp) {
    list.style.top = 'auto';
    list.style.bottom = `${window.innerHeight - rect.top + 4}px`;
  } else {
    list.style.bottom = 'auto';
    list.style.top = `${rect.bottom + 4}px`;
  }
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
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!open) return;
    const current = list.findIndex((option) => option.value === value);
    setActiveIndex(current >= 0 ? current : 0);
  }, [open, query, list, value]);

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = inputRef.current;
    const menu = listRef.current;
    if (!anchor || !menu) return;
    const update = () => placeList(anchor, menu);
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, list.length, query]);

  useEffect(() => {
    if (!open) return;
    const option = document.getElementById(`${listId}-opt-${activeIndex}`);
    if (option && typeof option.scrollIntoView === 'function') {
      option.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex, listId, list.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
      setQuery('');
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery('');
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onEscape, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onEscape, true);
    };
  }, [open]);

  const commit = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery('');
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setQuery('');
        setOpen(true);
        return;
      }
      setActiveIndex((index) => Math.min(index + 1, Math.max(list.length - 1, 0)));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return;
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!open) {
        setQuery('');
        setOpen(true);
        return;
      }
      const option = list[activeIndex];
      if (option) commit(option.value);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery('');
    }
  };

  const menu =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            className="fixed z-[80] overflow-y-auto rounded-xl border border-[#DCE2EC] bg-white shadow-2xl"
            onMouseDown={(event) => event.preventDefault()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#E5E8EE] bg-[#F8FAFC] px-3 py-1.5 text-[11px] font-semibold text-[#686B76]">
              <span>Escribe para filtrar</span>
              <span className="tabular-nums">
                {filtered.length} de {options.length}
              </span>
            </div>
            {list.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-[#686B76]">{emptyLabel}</p>
            ) : (
              list.map((option, index) => {
                const isSelected = option.value === value;
                const isActive = index === activeIndex;
                return (
                  <button
                    key={`${option.value || 'vacio'}-${index}`}
                    id={`${listId}-opt-${index}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => commit(option.value)}
                    className={`flex w-full items-start justify-between gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                      isActive ? 'bg-[#EEF2F8]' : 'bg-white hover:bg-[#F8FAFC]'
                    } ${option.value === pinnedOption?.value ? 'border-b border-[#E5E8EE]' : ''}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-[#1D2B4E]">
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
                    {isSelected && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1D2B4E]" />}
                  </button>
                );
              })
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={rootRef} className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#686B76]" />
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && list[activeIndex] ? `${listId}-opt-${activeIndex}` : undefined}
        disabled={disabled}
        autoComplete="off"
        placeholder={placeholder}
        value={open ? query : selected?.label || ''}
        onChange={(event) => {
          const next = event.target.value;
          if (!open) {
            const previous = selected?.label || '';
            const typed = previous && next.startsWith(previous) ? next.slice(previous.length) : next;
            setQuery(typed);
            setOpen(true);
            return;
          }
          setQuery(next);
        }}
        onFocus={(event) => {
          if (disabled) return;
          setQuery('');
          setOpen(true);
          event.currentTarget.select();
        }}
        onKeyDown={onKeyDown}
        className={className}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label={`${open ? 'Cerrar' : 'Abrir'} ${ariaLabel}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (disabled) return;
          if (open) {
            setOpen(false);
            setQuery('');
            return;
          }
          setQuery('');
          setOpen(true);
          inputRef.current?.focus();
        }}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#686B76] hover:bg-[#EEF2F8] hover:text-[#1D2B4E] cursor-pointer disabled:cursor-not-allowed"
      >
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {menu}
    </div>
  );
};
