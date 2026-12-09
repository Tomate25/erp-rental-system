import React, { useMemo, useState, useEffect } from 'react';
import {
  ChevronRight,
  Folder,
  LayoutGrid,
  Pin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';

export type LauncherFolderId =
  | 'comercial'
  | 'inventario'
  | 'operaciones'
  | 'finanzas'
  | 'administracion';

export interface LauncherAppItem {
  id: string;
  nombre: string;
  descripcion: string;
  icono: React.ComponentType<{ className?: string }>;
  badgeColor: string;
  cardHover: string;
  folder: LauncherFolderId;
}

interface FolderConfig {
  id: LauncherFolderId;
  nombre: string;
  subtitulo: string;
  accentBar: string;
}

const FOLDERS_CONFIG: readonly FolderConfig[] = [
  {
    id: 'comercial',
    nombre: 'Comercial',
    subtitulo: 'Clientes, cotizaciones y ventas',
    accentBar: 'bg-[#FDC62B]',
  },
  {
    id: 'inventario',
    nombre: 'Inventario y Compras',
    subtitulo: 'Flota, bodega y proveedores',
    accentBar: 'bg-[#1D2B4E]',
  },
  {
    id: 'operaciones',
    nombre: 'Operaciones y Taller',
    subtitulo: 'Despachos, reservas y taller',
    accentBar: 'bg-[#5A6270]',
  },
  {
    id: 'finanzas',
    nombre: 'Finanzas y Contabilidad',
    subtitulo: 'Facturación, CxC y reportes',
    accentBar: 'bg-[#263968]',
  },
  {
    id: 'administracion',
    nombre: 'Administración',
    subtitulo: 'Seguridad, RRHH y folios',
    accentBar: 'bg-[#141F3A]',
  },
];

const DEFAULT_PINNED_ORDER = [
  'quotations',
  'contracts',
  'operations',
  'billing',
  'inventory',
  'clients',
  'cxc',
  'reports',
];

interface ModuleLauncherProps {
  userId?: string;
  userName: string;
  roleBadgeText: string;
  visibleApps: LauncherAppItem[];
  onSelectModule: (moduleId: string) => void;
}

function getStorageKey(userId?: string): string {
  return `bismark_pinned_modules_${userId || 'default'}`;
}

export const ModuleLauncher: React.FC<ModuleLauncherProps> = ({
  userId,
  userName,
  roleBadgeText,
  visibleApps,
  onSelectModule,
}) => {
  const [search, setSearch] = useState('');
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [openFolderId, setOpenFolderId] = useState<LauncherFolderId | null>(null);
  const [showAllDrawer, setShowAllDrawer] = useState(false);

  const visibleIdsSet = useMemo(
    () => new Set(visibleApps.map((a) => a.id)),
    [visibleApps],
  );

  const computeDefaultPinned = useMemo(() => {
    const preferred = DEFAULT_PINNED_ORDER.filter((id) => visibleIdsSet.has(id));
    if (visibleApps.length <= 8) {
      return visibleApps.map((a) => a.id);
    }
    if (preferred.length >= 4) {
      return preferred;
    }
    const extra = visibleApps
      .map((a) => a.id)
      .filter((id) => !preferred.includes(id))
      .slice(0, 8 - preferred.length);
    return [...preferred, ...extra];
  }, [visibleApps, visibleIdsSet]);

  const [pinnedIds, setPinnedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return computeDefaultPinned;
    try {
      const raw = window.localStorage.getItem(getStorageKey(userId));
      if (!raw) return computeDefaultPinned;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((id): id is string => typeof id === 'string');
      }
    } catch {
      // ignore storage error
    }
    return computeDefaultPinned;
  });

  const effectivePinnedIds = useMemo(
    () => pinnedIds.filter((id) => visibleIdsSet.has(id)),
    [pinnedIds, visibleIdsSet],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(getStorageKey(userId), JSON.stringify(effectivePinnedIds));
    } catch {
      // ignore
    }
  }, [userId, effectivePinnedIds]);

  useEffect(() => {
    if (!openFolderId && !showAllDrawer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenFolderId(null);
        setShowAllDrawer(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openFolderId, showAllDrawer]);

  const togglePin = (moduleId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setPinnedIds((prev) =>
      prev.includes(moduleId)
        ? prev.filter((id) => id !== moduleId)
        : [...prev, moduleId],
    );
  };

  const handleResetDefaultPins = () => {
    setPinnedIds(computeDefaultPinned);
  };

  const pinnedApps = useMemo(() => {
    const byId = new Map(visibleApps.map((a) => [a.id, a]));
    return effectivePinnedIds
      .map((id) => byId.get(id))
      .filter((a): a is LauncherAppItem => Boolean(a));
  }, [visibleApps, effectivePinnedIds]);

  const foldersWithApps = useMemo(() => {
    return FOLDERS_CONFIG.map((folder) => ({
      ...folder,
      apps: visibleApps.filter((a) => a.folder === folder.id),
    })).filter((f) => f.apps.length > 0);
  }, [visibleApps]);

  const openFolder = useMemo(
    () => foldersWithApps.find((f) => f.id === openFolderId) || null,
    [foldersWithApps, openFolderId],
  );

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return visibleApps.filter(
      (app) =>
        app.nombre.toLowerCase().includes(q) ||
        app.descripcion.toLowerCase().includes(q) ||
        app.id.toLowerCase().includes(q),
    );
  }, [search, visibleApps]);

  const isSearching = search.trim().length > 0;

  if (visibleApps.length === 0) {
    return (
      <main
        id="contenido-principal"
        tabIndex={-1}
        className="flex-1 flex items-center justify-center p-6 focus:outline-none"
      >
        <div className="bg-white border border-[#DCE2EC] rounded-2xl p-10 text-center max-w-md shadow-xs">
          <p className="text-xs text-[#6E6E6E] font-medium">
            No cuentas con módulos asignados para tu cuenta. Contacta al Administrador.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      id="contenido-principal"
      tabIndex={-1}
      className="flex-1 flex flex-col px-4 sm:px-8 py-5 max-w-[1360px] mx-auto w-full gap-5 focus:outline-none"
    >
      {/* BARRA SUPERIOR LIMPIA Y SOBRIA (SIN BANNER PESADO) */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#DCE2EC]">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#1D2B4E]">
              Hola, {userName}
            </h2>
            <span className="h-4 w-[1px] bg-[#CBD5E1] hidden sm:inline-block" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E6E6E]">
              {roleBadgeText}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Buscador limpio sobre superficie blanca */}
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#6E6E6E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar módulo..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-white border border-[#DCE2EC] text-xs text-[#1D2B4E] placeholder:text-[#6E6E6E] focus:outline-none focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6E6E6E] hover:text-[#1D2B4E] cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsCustomizing((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              isCustomizing
                ? 'bg-[#1D2B4E] text-white border-[#1D2B4E]'
                : 'bg-white hover:bg-slate-50 text-[#1D2B4E] border-[#DCE2EC]'
            }`}
            title="Elegir qué módulos aparecen en tu pantalla principal"
          >
            <SlidersHorizontal className={`w-3.5 h-3.5 ${isCustomizing ? 'text-[#FDC62B]' : 'text-[#6E6E6E]'}`} />
            <span>{isCustomizing ? 'Terminar' : 'Personalizar'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAllDrawer(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-[#1D2B4E] border border-[#DCE2EC] transition-colors cursor-pointer"
            title="Ver todos los módulos disponibles"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#1D2B4E]" />
            <span>Todos ({visibleApps.length})</span>
          </button>
        </div>
      </section>

      {/* CONTENIDO: BÚSQUEDA O ESCRITORIO COMPACTO (ACCESOS PRINCIPALES + CARPETAS) */}
      {isSearching ? (
        <section className="flex-1 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E6E6E]">
              Resultados ({searchResults.length})
            </h3>
            <button
              type="button"
              onClick={() => setSearch('')}
              className="text-xs font-semibold text-[#1D2B4E] hover:underline cursor-pointer"
            >
              Volver al inicio
            </button>
          </div>

          {searchResults.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {searchResults.map((app) => {
                const IconComponent = app.icono;
                const isPinned = effectivePinnedIds.includes(app.id);
                return (
                  <div
                    key={app.id}
                    onClick={() => onSelectModule(app.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectModule(app.id);
                      }
                    }}
                    className="group flex items-center gap-3 p-3.5 rounded-xl border border-[#DCE2EC] bg-white hover:border-[#1D2B4E]/45 hover:shadow-xs transition-all cursor-pointer"
                  >
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${app.badgeColor}`}>
                      <IconComponent className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-[13px] text-[#1D2B4E] truncate">
                        {app.nombre}
                      </h4>
                      <p className="text-[11px] text-[#6E6E6E] line-clamp-1 mt-0.5">
                        {app.descripcion}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => togglePin(app.id, e)}
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        isPinned
                          ? 'bg-[#FFF8E1] text-[#8A6100] border-[#FDC62B]'
                          : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-[#1D2B4E]'
                      }`}
                      title={isPinned ? 'Quitar del principal' : 'Fijar en el principal'}
                    >
                      <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-[#DCE2EC] rounded-xl p-10 text-center">
              <p className="text-xs text-[#6E6E6E] font-medium">
                No se encontraron módulos para &ldquo;{search}&rdquo;.
              </p>
            </div>
          )}
        </section>
      ) : (
        <div className="flex-1 flex flex-col gap-6">
          {/* 1. ACCESOS PRINCIPALES FIJADOS POR EL USUARIO */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-1 h-4 rounded-sm bg-[#FDC62B]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D2B4E]">
                  Accesos principales
                </h3>
                <span className="text-xs text-[#6E6E6E]">({pinnedApps.length})</span>
              </div>

              {isCustomizing && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#6E6E6E] hidden sm:inline">
                    Marca o quita los módulos que deseas tener a la mano
                  </span>
                  <button
                    type="button"
                    onClick={handleResetDefaultPins}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D2B4E] hover:bg-slate-100 px-2.5 py-1 rounded-lg bg-white border border-[#DCE2EC] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restablecer</span>
                  </button>
                </div>
              )}
            </div>

            {pinnedApps.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {pinnedApps.map((app) => {
                  const IconComponent = app.icono;
                  return (
                    <div
                      key={app.id}
                      onClick={() => !isCustomizing && onSelectModule(app.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (!isCustomizing && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          onSelectModule(app.id);
                        }
                      }}
                      className={`group flex items-center gap-3 p-3.5 rounded-xl border bg-white transition-all duration-150 ${
                        isCustomizing
                          ? 'border-[#FDC62B] bg-[#FFFDF7] cursor-default'
                          : 'border-[#DCE2EC] hover:border-[#1D2B4E]/45 hover:shadow-sm cursor-pointer'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${app.badgeColor}`}
                      >
                        <IconComponent className="w-4 h-4" />
                      </div>

                      <div className="min-w-0 flex-1 text-left">
                        <div className="flex items-center justify-between gap-1">
                          <h4 className="font-bold text-[#1D2B4E] text-[13px] truncate">
                            {app.nombre}
                          </h4>
                          {!isCustomizing && (
                            <ChevronRight className="w-3.5 h-3.5 text-[#9D9B9C] group-hover:text-[#1D2B4E] transition-colors shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-[#6E6E6E] line-clamp-1 mt-0.5">
                          {app.descripcion}
                        </p>
                      </div>

                      {isCustomizing && (
                        <button
                          type="button"
                          onClick={(e) => togglePin(app.id, e)}
                          className="p-1.5 rounded-lg bg-white hover:bg-red-50 text-[#6E6E6E] hover:text-red-700 border border-[#DCE2EC] hover:border-red-200 cursor-pointer shrink-0 transition-colors"
                          title="Quitar de accesos principales"
                          aria-label={`Quitar ${app.nombre}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {isCustomizing && (
                  <button
                    type="button"
                    onClick={() => setShowAllDrawer(true)}
                    className="flex items-center justify-center gap-2 p-3.5 rounded-xl border border-dashed border-[#94A3B8] bg-white/70 hover:bg-white hover:border-[#1D2B4E] text-xs font-semibold text-[#1D2B4E] transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#D99B00]" />
                    <span>Agregar módulo al principal</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-white border border-dashed border-[#CBD5E1] rounded-xl p-6 text-center space-y-2">
                <p className="text-xs font-semibold text-[#1D2B4E]">
                  No tienes accesos fijados en el inicio.
                </p>
                <p className="text-[11px] text-[#6E6E6E]">
                  Abre una carpeta abajo o haz clic en &ldquo;Todos&rdquo; para fijar tus módulos frecuentes.
                </p>
              </div>
            )}
          </section>

          {/* 2. CAJÓN DE APLICACIONES POR CARPETAS */}
          <section className="space-y-3 pt-4 border-t border-[#DCE2EC]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Folder className="w-4 h-4 text-[#1D2B4E]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D2B4E]">
                  Carpetas de aplicaciones
                </h3>
              </div>
              <span className="text-[11px] text-[#6E6E6E] hidden sm:inline">
                Abre una carpeta para explorar sus módulos o fijarlos arriba
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
              {foldersWithApps.map((folder) => {
                const previewApps = folder.apps.slice(0, 4);
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => setOpenFolderId(folder.id)}
                    className="group relative flex flex-col p-4 rounded-xl border border-[#DCE2EC] bg-white hover:border-[#1D2B4E]/45 hover:shadow-sm transition-all text-left cursor-pointer overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className={`absolute top-0 inset-x-0 h-[3px] ${folder.accentBar}`}
                    />

                    {/* Vista previa 2x2 tipo carpeta de aplicaciones */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="grid grid-cols-2 gap-1.5 p-2 rounded-lg bg-[#F4F6F9] border border-[#E5E9F0]">
                        {previewApps.map((app) => {
                          const MiniIcon = app.icono;
                          return (
                            <div
                              key={app.id}
                              className={`w-6 h-6 rounded-md flex items-center justify-center ${app.badgeColor}`}
                            >
                              <MiniIcon className="w-3.5 h-3.5" />
                            </div>
                          );
                        })}
                        {Array.from({ length: Math.max(0, 4 - previewApps.length) }).map((_, idx) => (
                          <div
                            key={`empty-${idx}`}
                            className="w-6 h-6 rounded-md bg-slate-200/50"
                          />
                        ))}
                      </div>

                      <span className="text-[11px] font-bold text-[#6E6E6E] group-hover:text-[#1D2B4E] transition-colors">
                        {folder.apps.length}
                      </span>
                    </div>

                    <h4 className="font-bold text-[13px] text-[#1D2B4E] truncate">
                      {folder.nombre}
                    </h4>
                    <p className="text-[11px] text-[#6E6E6E] mt-0.5 line-clamp-1">
                      {folder.subtitulo}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* MODAL DE CARPETA ABIERTA */}
      {openFolder && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/45 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setOpenFolderId(null)}
        >
          <div
            className="bg-white border border-[#DCE2EC] rounded-2xl shadow-xl max-w-2xl w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white/10 text-[#FDC62B] flex items-center justify-center shrink-0">
                  <Folder className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold tracking-tight truncate">{openFolder.nombre}</h3>
                  <p className="text-[11px] text-slate-300 truncate">
                    {openFolder.subtitulo} · {openFolder.apps.length} módulos
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenFolderId(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar carpeta"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[68vh] overflow-y-auto bg-[#F8FAFC]">
              {openFolder.apps.map((app) => {
                const IconComponent = app.icono;
                const isPinned = effectivePinnedIds.includes(app.id);
                return (
                  <div
                    key={app.id}
                    onClick={() => {
                      setOpenFolderId(null);
                      onSelectModule(app.id);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpenFolderId(null);
                        onSelectModule(app.id);
                      }
                    }}
                    className="group flex items-start gap-3 p-3.5 rounded-xl border border-[#DCE2EC] bg-white hover:border-[#1D2B4E]/50 hover:shadow-xs transition-all cursor-pointer"
                  >
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${app.badgeColor}`}>
                      <IconComponent className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-xs text-[#1D2B4E] group-hover:underline">
                        {app.nombre}
                      </h4>
                      <p className="text-[11px] text-[#6E6E6E] mt-0.5 leading-snug line-clamp-2">
                        {app.descripcion}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => togglePin(app.id, e)}
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        isPinned
                          ? 'bg-[#FFF8E1] text-[#8A6100] border-[#FDC62B]'
                          : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-[#1D2B4E]'
                      }`}
                      title={
                        isPinned
                          ? 'Quitar de la pantalla principal'
                          : 'Fijar en la pantalla principal'
                      }
                    >
                      <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-white border-t border-[#DCE2EC] flex items-center justify-between text-[11px] text-[#6E6E6E]">
              <span>Usa el pin para elegir qué módulos aparecen en la pantalla principal.</span>
              <button
                type="button"
                onClick={() => setOpenFolderId(null)}
                className="px-3.5 py-1.5 rounded-lg bg-[#1D2B4E] hover:bg-[#14203C] text-white font-semibold text-xs cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CATÁLOGO COMPLETO DE APLICACIONES */}
      {showAllDrawer && (
        <div
          className="fixed inset-0 z-50 bg-[#0F182E]/45 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowAllDrawer(false)}
        >
          <div
            className="bg-white border border-[#DCE2EC] rounded-2xl shadow-xl max-w-4xl w-full max-h-[84vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1D2B4E] text-white border-b-2 border-[#FDC62B] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/10 text-[#FDC62B] flex items-center justify-center">
                  <LayoutGrid className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-tight">
                    Todos los módulos ({visibleApps.length})
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Fija con el pin los módulos que quieres tener en tu pantalla principal.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAllDrawer(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar catálogo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 bg-[#F8FAFC]">
              {foldersWithApps.map((folder) => (
                <div key={folder.id} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-1.5 h-3.5 rounded-sm ${folder.accentBar}`} />
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#1D2B4E]">
                      {folder.nombre}
                    </h4>
                    <span className="text-[11px] text-[#6E6E6E]">({folder.apps.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {folder.apps.map((app) => {
                      const IconComponent = app.icono;
                      const isPinned = effectivePinnedIds.includes(app.id);
                      return (
                        <div
                          key={app.id}
                          onClick={() => {
                            setShowAllDrawer(false);
                            onSelectModule(app.id);
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setShowAllDrawer(false);
                              onSelectModule(app.id);
                            }
                          }}
                          className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[#DCE2EC] bg-white hover:border-[#1D2B4E]/45 transition-colors cursor-pointer"
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${app.badgeColor}`}>
                            <IconComponent className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-[#1D2B4E] truncate flex-1">
                            {app.nombre}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => togglePin(app.id, e)}
                            className={`p-1.5 rounded-lg border cursor-pointer shrink-0 transition-colors ${
                              isPinned
                                ? 'bg-[#FFF8E1] text-[#8A6100] border-[#FDC62B]'
                                : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-[#1D2B4E]'
                            }`}
                            title={
                              isPinned
                                ? 'Quitar de la pantalla principal'
                                : 'Fijar en la pantalla principal'
                            }
                          >
                            <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
