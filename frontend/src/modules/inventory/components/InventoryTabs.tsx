import React from 'react';

export type InventoryTabType = 'todo' | 'amarilla' | 'equipo';

interface InventoryTabsProps {
  activeTab: InventoryTabType;
  onChange: (tab: InventoryTabType) => void;
  counts?: {
    todo?: number;
    amarilla?: number;
    equipo?: number;
  };
  className?: string;
}

export const InventoryTabs: React.FC<InventoryTabsProps> = ({
  activeTab,
  onChange,
  counts,
  className = '',
}) => {
  const tabs: Array<{ id: InventoryTabType; label: string; count?: number; isGoldAccent?: boolean }> = [
    {
      id: 'todo',
      label: 'Todo el inventario',
      count: counts?.todo,
    },
    {
      id: 'amarilla',
      label: 'Maquinaria amarilla (por hora)',
      count: counts?.amarilla,
      isGoldAccent: true,
    },
    {
      id: 'equipo',
      label: 'Equipo y accesorios (por día)',
      count: counts?.equipo,
    },
  ];

  return (
    <div
      role="tablist"
      aria-label="Filtro por tipo de tarifa de inventario"
      className={`flex items-center gap-1.5 overflow-x-auto sm:flex-wrap p-1 bg-[#EEF2F8] rounded-xl border border-[#DCE2EC] ${className}`}
    >
      {tabs.map((tab) => {
        const isSelected = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`inventory-tab-${tab.id}`}
            aria-selected={isSelected}
            aria-controls="inventory-tab-panel"
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDC62B] focus-visible:ring-offset-1 ${
              isSelected
                ? 'bg-[#1D2B4E] text-white shadow-2xs'
                : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white/75'
            }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums border ${
                  isSelected
                    ? tab.isGoldAccent
                      ? 'bg-[#FDC62B] text-[#1D2B4E] border-[#FDC62B]'
                      : 'bg-white/15 text-white border-white/20'
                    : tab.isGoldAccent
                      ? 'bg-[#FEF0C7] text-[#1D2B4E] border-[#FDC62B]/60'
                      : 'bg-white text-[#1D2B4E] border-[#DCE2EC]'
                }`}
              >
                {tab.count.toLocaleString('es-NI')}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
