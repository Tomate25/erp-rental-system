import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  ERP_MODULE_AREAS,
  ERP_MODULES_CATALOG,
  getDefaultModulePermissionsForRoles,
  summarizeModulePermissions,
  type ErpModuleId,
  type ModuleAccessLevel,
  type UserModulePermissionsMap,
} from '../../../shared/constants/modules';
import { PermissionLevelBadge } from './securityUi';
import { SECURITY_SEARCH_CLASS } from './securityUiTokens';

interface ModulePermissionsMatrixProps {
  personalized: boolean;
  onPersonalizedChange: (next: boolean) => void;
  value: UserModulePermissionsMap;
  onChange: (next: UserModulePermissionsMap) => void;
  selectedRoleNames: string[];
  disabled?: boolean;
  expanded?: boolean;
}

export const ModulePermissionsMatrix: React.FC<ModulePermissionsMatrixProps> = ({
  personalized,
  onPersonalizedChange,
  value,
  onChange,
  selectedRoleNames,
  disabled = false,
  expanded = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');

  const isAdmin = useMemo(
    () => selectedRoleNames.some((r) => r.toUpperCase() === 'ADMIN'),
    [selectedRoleNames],
  );

  const roleDefaults = useMemo(
    () => getDefaultModulePermissionsForRoles(selectedRoleNames),
    [selectedRoleNames],
  );

  const effectiveMap = isAdmin
    ? (Object.fromEntries(
        ERP_MODULES_CATALOG.map((m) => [m.id, 'ESCRITURA' as const]),
      ) as UserModulePermissionsMap)
    : personalized
      ? value
      : roleDefaults;

  const summary = useMemo(
    () => summarizeModulePermissions(effectiveMap),
    [effectiveMap],
  );

  const filteredModulesByArea = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return ERP_MODULE_AREAS.map((area) => ({
      area,
      modules: ERP_MODULES_CATALOG.filter((m) => {
        if (m.area !== area) return false;
        if (!q) return true;
        return (
          m.nombre.toLowerCase().includes(q) ||
          m.descripcion.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q)
        );
      }),
    })).filter((group) => group.modules.length > 0);
  }, [searchTerm]);

  const setModuleLevel = (moduleId: ErpModuleId, nextLevel: ModuleAccessLevel) => {
    if (disabled || isAdmin) return;
    const base: UserModulePermissionsMap = personalized ? { ...value } : { ...roleDefaults };
    if (nextLevel === 'SIN_ACCESO') {
      delete base[moduleId];
    } else {
      base[moduleId] = nextLevel;
    }
    if (!personalized) {
      onPersonalizedChange(true);
    }
    onChange(base);
  };

  const applyAll = (level: ModuleAccessLevel) => {
    if (disabled || isAdmin) return;
    onPersonalizedChange(true);
    if (level === 'SIN_ACCESO') {
      onChange({});
      return;
    }
    const next: UserModulePermissionsMap = {};
    for (const m of ERP_MODULES_CATALOG) {
      next[m.id] = level;
    }
    onChange(next);
  };

  const applyRoleSuggestions = () => {
    if (disabled || isAdmin) return;
    onPersonalizedChange(true);
    onChange({ ...roleDefaults });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-[#1D2B4E]">
            Acceso por módulo ({ERP_MODULES_CATALOG.length} módulos)
          </h4>
          <p className="text-[11px] text-[#686B76] mt-0.5">
            Define a qué módulos puede ingresar el usuario y el nivel permitido en cada uno.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#686B76] tabular-nums shrink-0">
          <span className="font-semibold text-[#1D2B4E]">{summary.total}</span> de{' '}
          {ERP_MODULES_CATALOG.length} habilitados
          <PermissionLevelBadge level="LECTURA" label={`${summary.lectura} LECTURA`} />
          <PermissionLevelBadge level="ESCRITURA" label={`${summary.escritura} ESCRITURA`} />
        </div>
      </div>

      {isAdmin ? (
        <div className="px-3.5 py-3 rounded-xl bg-[#EEF2F8] border border-[#DCE2EC] text-[#1D2B4E] text-xs leading-relaxed">
          <span className="font-semibold">Perfil Administrador:</span>{' '}
          El rol <span className="font-mono text-[11px]">ADMIN</span> mantiene acceso completo (lectura y escritura) a los {ERP_MODULES_CATALOG.length} módulos. Para restringir módulos puntuales, asigna un rol operativo en lugar de ADMIN.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 py-2 px-2.5 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl">
            <div className="inline-flex bg-[#EEF2F8] p-0.5 rounded-lg border border-[#DCE2EC]">
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onPersonalizedChange(true);
                  if (!personalized && Object.keys(value).length === 0) {
                    onChange({ ...roleDefaults });
                  }
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  personalized
                    ? 'bg-[#1D2B4E] text-white shadow-2xs font-semibold'
                    : 'text-[#4A5568] hover:text-[#1D2B4E]'
                }`}
              >
                Personalizado
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPersonalizedChange(false)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  !personalized
                    ? 'bg-[#1D2B4E] text-white shadow-2xs font-semibold'
                    : 'text-[#4A5568] hover:text-[#1D2B4E]'
                }`}
              >
                Según rol
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              <button
                type="button"
                disabled={disabled}
                onClick={() => applyAll('SIN_ACCESO')}
                className="px-2 py-1 rounded-md text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white border border-transparent hover:border-[#DCE2EC] font-medium transition-colors cursor-pointer"
                title="Quitar acceso a todos los módulos para seleccionar solo los deseados"
              >
                Quitar todos
              </button>
              <span className="text-[#DCE2EC]">|</span>
              <button
                type="button"
                disabled={disabled}
                onClick={applyRoleSuggestions}
                className="px-2 py-1 rounded-md text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white border border-transparent hover:border-[#DCE2EC] font-medium transition-colors cursor-pointer"
              >
                Cargar del rol
              </button>
              <span className="text-[#DCE2EC]">|</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => applyAll('LECTURA')}
                className="px-2 py-1 rounded-md text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white border border-transparent hover:border-[#DCE2EC] font-medium transition-colors cursor-pointer"
              >
                Todos lectura
              </button>
              <span className="text-[#DCE2EC]">|</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => applyAll('ESCRITURA')}
                className="px-2 py-1 rounded-md text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white border border-transparent hover:border-[#DCE2EC] font-medium transition-colors cursor-pointer"
              >
                Todos escritura
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar módulo..."
              className={SECURITY_SEARCH_CLASS}
            />
          </div>

          <div className="border border-[#DCE2EC] rounded-xl overflow-hidden bg-white">
            <div className={`${expanded ? '' : 'max-h-[340px] overflow-y-auto'} divide-y divide-[#E5E8EE]`}>
              {filteredModulesByArea.map((group) => (
                <div key={group.area}>
                  <div className="sticky top-0 z-10 bg-[#F8FAFC] border-b border-[#E5E8EE] px-3.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-[#686B76] flex items-center justify-between">
                    <span>{group.area}</span>
                    <span className="tabular-nums text-[#686B76]">{group.modules.length} mód.</span>
                  </div>
                  <div
                    className={
                      expanded
                        ? 'grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:gap-px xl:bg-[#E5E8EE]'
                        : 'divide-y divide-[#E5E8EE]'
                    }
                  >
                    {group.modules.map((mod) => {
                      const level: ModuleAccessLevel = effectiveMap[mod.id] || 'SIN_ACCESO';

                      return (
                        <div
                          key={mod.id}
                          className="bg-white px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-[#F8FAFC] transition-colors"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  level === 'ESCRITURA'
                                    ? 'bg-[#1D2B4E]'
                                    : level === 'LECTURA'
                                      ? 'bg-[#FDC62B]'
                                      : 'bg-slate-300'
                                }`}
                              />
                              <span className="text-xs font-semibold text-[#1D2B4E] truncate">
                                {mod.nombre}
                              </span>
                              <PermissionLevelBadge
                                level={level}
                                label={
                                  level === 'ESCRITURA'
                                    ? 'ESCRITURA'
                                    : level === 'LECTURA'
                                      ? 'LECTURA'
                                      : 'SIN ACCESO'
                                }
                              />
                            </div>
                            <p className="text-[11px] text-[#686B76] line-clamp-2 pl-3.5 mt-0.5">
                              {mod.descripcion}
                            </p>
                          </div>

                          <div
                            className="inline-grid grid-cols-3 bg-[#EEF2F8] p-0.5 rounded-lg border border-[#DCE2EC] shrink-0 w-full sm:w-[240px]"
                            role="radiogroup"
                            aria-label={`Permiso para ${mod.nombre}`}
                          >
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => setModuleLevel(mod.id, 'SIN_ACCESO')}
                              className={`py-1 px-2 rounded-md text-[11px] transition-colors cursor-pointer ${
                                level === 'SIN_ACCESO'
                                  ? 'bg-white text-[#1D2B4E] font-semibold shadow-2xs border border-[#DCE2EC]'
                                  : 'text-[#686B76] hover:text-[#1D2B4E] font-medium'
                              }`}
                            >
                              Sin acceso
                            </button>

                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => setModuleLevel(mod.id, 'LECTURA')}
                              className={`py-1 px-2 rounded-md text-[11px] transition-colors cursor-pointer ${
                                level === 'LECTURA'
                                  ? 'bg-white text-[#1D2B4E] font-semibold shadow-2xs border border-[#FDC62B]'
                                  : 'text-[#686B76] hover:text-[#1D2B4E] font-medium'
                              }`}
                            >
                              Solo ver
                            </button>

                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => setModuleLevel(mod.id, 'ESCRITURA')}
                              className={`py-1 px-2 rounded-md text-[11px] transition-colors cursor-pointer ${
                                level === 'ESCRITURA'
                                  ? 'bg-[#1D2B4E] text-white font-semibold shadow-2xs'
                                  : 'text-[#686B76] hover:text-[#1D2B4E] font-medium'
                              }`}
                            >
                              Escribir
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {filteredModulesByArea.length === 0 && (
                <div className="text-center py-8 text-xs text-[#686B76]">
                  No se encontraron módulos con "{searchTerm}".
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
