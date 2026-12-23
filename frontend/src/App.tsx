import { Spinner } from './shared/components/Spinner';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { LoginPage } from './modules/auth/pages/LoginPage';
import { getCurrentUser } from './modules/auth/services/auth.api';
import api from './shared/services/api';
import {
  clearAuthSession,
  getAuthToken,
  getStoredUser,
  isSessionIdleExpired,
  touchActivity,
  updateStoredUser,
} from './shared/utils/auth-storage';
import { SystemStatusPage, type SystemErrorCode } from './shared/components/SystemStatusPage';
import { ErrorBoundary } from './shared/components/ErrorBoundary';
import { readModuleFromUrl, syncModuleToUrl } from './shared/utils/module-navigation';
import { lazyWithRetry } from './shared/utils/lazy-with-retry';
import {
  normalizeUserRoles,
  resolveUserModuleAccess,
  type ModuleAccessLevel,
} from './shared/constants/modules';
import { ModuleAccessProvider } from './shared/context/ModuleAccessContext';
import { ReadOnlyModuleGuard } from './shared/components/ReadOnlyModuleGuard';
import { clearCachedCompanyProfile } from './shared/services/company.api';
import { ModuleLauncher, type LauncherFolderId } from './shared/components/ModuleLauncher';
import { PwaInstallButton } from './shared/components/PwaInstallButton';

// Code Splitting por módulos con carga diferida (lazy loading con auto-recuperación ante despliegues)
const ClientsPage = lazyWithRetry(() => import('./modules/clients/pages/ClientsPage').then((m) => ({ default: m.ClientsPage })));
const SecurityPage = lazyWithRetry(() => import('./modules/security/pages/SecurityPage').then((m) => ({ default: m.SecurityPage })));
const InventoryPage = lazyWithRetry(() => import('./modules/inventory/pages/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const OperationsPage = lazyWithRetry(() => import('./modules/operations/pages/OperationsPage').then((m) => ({ default: m.OperationsPage })));
const ContractsPage = lazyWithRetry(() => import('./modules/contracts/pages/ContractsPage').then((m) => ({ default: m.ContractsPage })));
const QuotationsPage = lazyWithRetry(() => import('./modules/quotations/pages/QuotationsPage').then((m) => ({ default: m.QuotationsPage })));
const AvailabilityPage = lazyWithRetry(() => import('./modules/availability/pages/AvailabilityPage').then((m) => ({ default: m.AvailabilityPage })));
const BillingDashboard = lazyWithRetry(() => import('./modules/billing/pages/BillingDashboard').then((m) => ({ default: m.BillingDashboard })));
const MaintenanceDashboard = lazyWithRetry(() => import('./modules/maintenance/pages/MaintenanceDashboard').then((m) => ({ default: m.MaintenanceDashboard })));
const AccountingDashboard = lazyWithRetry(() => import('./modules/accounting/pages/AccountingDashboard').then((m) => ({ default: m.AccountingDashboard })));
const PublicQuotationRequest = lazyWithRetry(() => import('./modules/quotations/pages/PublicQuotationRequest').then((m) => ({ default: m.PublicQuotationRequest })));
const PublicQuotationView = lazyWithRetry(() => import('./modules/quotations/pages/PublicQuotationView').then((m) => ({ default: m.PublicQuotationView })));
const ForceChangePasswordPage = lazyWithRetry(() => import('./modules/security/pages/ForceChangePasswordPage').then((m) => ({ default: m.ForceChangePasswordPage })));
const CommissionsPage = lazyWithRetry(() => import('./modules/commissions/pages/CommissionsPage').then((m) => ({ default: m.CommissionsPage })));
const PayrollPage = lazyWithRetry(() => import('./modules/payroll/pages/PayrollPage').then((m) => ({ default: m.PayrollPage })));
const SalesDashboardPage = lazyWithRetry(() => import('./modules/sales/pages/SalesDashboardPage').then((m) => ({ default: m.SalesDashboardPage })));
const AuditLogPage = lazyWithRetry(() => import('./modules/auditoria/pages/AuditLogPage').then((m) => ({ default: m.AuditLogPage })));
const CxcDashboard = lazyWithRetry(() => import('./modules/cxc/pages/CxcDashboard').then((m) => ({ default: m.CxcDashboard })));
const NumberingSeriesPage = lazyWithRetry(() => import('./modules/numbering/pages/NumberingSeriesPage').then((m) => ({ default: m.NumberingSeriesPage })));
const ProvidersPage = lazyWithRetry(() => import('./modules/providers/pages/ProvidersPage').then((m) => ({ default: m.ProvidersPage })));
const PurchasesPage = lazyWithRetry(() => import('./modules/purchases/pages/PurchasesPage').then((m) => ({ default: m.PurchasesPage })));
const InsumosPage = lazyWithRetry(() => import('./modules/insumos/pages/InsumosPage').then((m) => ({ default: m.InsumosPage })));
const PromotionsPage = lazyWithRetry(() => import('./modules/promotions/pages/PromotionsPage').then((m) => ({ default: m.PromotionsPage })));
const ReportsCenterPage = lazyWithRetry(() => import('./modules/reports/pages/ReportsCenterPage').then((m) => ({ default: m.ReportsCenterPage })));

const ModuleLoadingFallback = () => (
  <div className="flex flex-col items-center justify-center p-16 text-[#747780] animate-fadeIn">
    <Spinner className="mb-4" />
    <span className="text-xs font-semibold text-[#5A5D66]">Cargando módulo del sistema...</span>
  </div>
);
import {
  Wrench,
  Users,
  FileText,
  Shield,
  Layers,
  Calendar,
  LogOut,
  User,
  MapPin,
  Truck,
  Grid,
  ArrowLeft,
  Activity,
  Receipt,
  Calculator,
  Award,
  Trophy,
  Banknote,
  CreditCard,
  Hash,
  Building2,
  Package,
  Sparkles,
  ShoppingBag,
  AlertTriangle,
  X,
  BarChart3,
} from 'lucide-react';

function App() {
  const [user, setUser] = useState<any>(() => (getAuthToken() ? getStoredUser() : null));
  const [isValidatingSession, setIsValidatingSession] = useState<boolean>(() => Boolean(getAuthToken()));
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [currentModule, setCurrentModuleState] = useState<string | null>(() => readModuleFromUrl());
  const currentModuleRef = useRef<string | null>(currentModule);
  currentModuleRef.current = currentModule;
  const lastTouchRef = useRef<number>(0);

  const setCurrentModule = useCallback((nextModule: string | null, options?: { replace?: boolean }) => {
    if (currentModuleRef.current !== nextModule) {
      syncModuleToUrl(nextModule, currentModuleRef.current, options?.replace);
    }
    currentModuleRef.current = nextModule;
    setCurrentModuleState(nextModule);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const nextMod = readModuleFromUrl();
      currentModuleRef.current = nextMod;
      setCurrentModuleState(nextMod);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleLogout = useCallback(async (notice?: unknown) => {
    try {
      await api.post('/auth/logout');
    } catch (e) {
      console.error('Error al cerrar sesión en el servidor:', e);
    } finally {
      clearAuthSession();
      clearCachedCompanyProfile();
      delete api.defaults.headers.common.Authorization;
      setUser(null);
      setCurrentModule(null, { replace: true });
      if (typeof notice === 'string') {
        setSessionNotice(notice);
      }
    }
  }, [setCurrentModule]);

  useEffect(() => {
    let isMounted = true;

    const verifyStartupSession = async () => {
      const token = getAuthToken();
      if (!token) {
        clearAuthSession();
        if (isMounted) {
          setUser(null);
          setIsValidatingSession(false);
        }
        return;
      }

      if (isSessionIdleExpired()) {
        api.post('/auth/logout').catch(() => undefined);
        clearAuthSession();
        delete api.defaults.headers.common.Authorization;
        if (isMounted) {
          setSessionNotice('Tu sesión se cerró por inactividad. Inicia sesión nuevamente.');
          setUser(null);
          setIsValidatingSession(false);
        }
        return;
      }

      try {
        const verifiedUser = await getCurrentUser();
        if (!isMounted) return;
        updateStoredUser(verifiedUser);
        touchActivity();
        setUser(verifiedUser);
      } catch {
        clearAuthSession();
        delete api.defaults.headers.common.Authorization;
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsValidatingSession(false);
        }
      }
    };

    verifyStartupSession();

    const handleAuthExpired = () => {
      if (!isMounted) return;
      clearAuthSession();
      setSessionNotice('Tu sesión expiró. Inicia sesión nuevamente.');
      setUser(null);
      setCurrentModule(null, { replace: true });
    };

    window.addEventListener('bismark:auth-expired', handleAuthExpired);
    const handlePermissionDenied = (event: Event) => {
      if (!isMounted) return;
      const customEvent = event as CustomEvent<{ message?: string }>;
      setPermissionNotice(
        customEvent.detail?.message ||
          'No tienes permiso para realizar esta acción en este módulo.',
      );
    };
    window.addEventListener('bismark:permission-denied', handlePermissionDenied);
    return () => {
      isMounted = false;
      window.removeEventListener('bismark:auth-expired', handleAuthExpired);
      window.removeEventListener('bismark:permission-denied', handlePermissionDenied);
    };
  }, [setCurrentModule]);

  useEffect(() => {
    if (!permissionNotice) return;
    const timer = window.setTimeout(() => setPermissionNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [permissionNotice]);

  useEffect(() => {
    if (!user) return;

    if (window.location.pathname === '/login') {
      window.history.replaceState({}, '', '/');
    }

    const checkIdleExpiration = () => {
      if (isSessionIdleExpired()) {
        void handleLogout('Tu sesión se cerró automáticamente por inactividad.');
      }
    };

    const handleUserActivity = () => {
      if (isSessionIdleExpired()) {
        checkIdleExpiration();
        return;
      }
      const now = Date.now();
      if (now - lastTouchRef.current >= 15000) {
        lastTouchRef.current = now;
        touchActivity(now);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkIdleExpiration();
      }
    };

    const handleStorageChange = (event: StorageEvent) => {
      if ((event.key === 'token' || event.key === null) && !getAuthToken()) {
        clearAuthSession();
        setUser(null);
        setCurrentModule(null, { replace: true });
      }
    };

    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'] as const;
    for (const evt of activityEvents) {
      window.addEventListener(evt, handleUserActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('storage', handleStorageChange);
    const intervalId = window.setInterval(checkIdleExpiration, 30000);

    return () => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, handleUserActivity);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleStorageChange);
      window.clearInterval(intervalId);
    };
  }, [user, handleLogout, setCurrentModule]);

  // Soporte para vista previa / demo interactivo de estados y errores (404, 500, 503, offline)
  const searchParams = new URLSearchParams(window.location.search);
  const errorParam = searchParams.get('error') as SystemErrorCode | null;
  const isErrorDemo =
    window.location.pathname === '/error-demo' ||
    window.location.pathname === '/status' ||
    window.location.pathname === '/404' ||
    searchParams.has('demo-error');

  if (isErrorDemo || errorParam) {
    return (
      <SystemStatusPage
        code={errorParam || '404'}
        onGoHome={() => {
          window.location.href = '/';
        }}
      />
    );
  }

  // Rutas públicas
  const publicCotMatch = window.location.pathname.match(/^\/(?:cotizacion|quote)\/([a-zA-Z0-9_-]+)/);
  if (publicCotMatch) {
    return (
      <Suspense fallback={<ModuleLoadingFallback />}>
        <PublicQuotationView token={publicCotMatch[1]} />
      </Suspense>
    );
  }

  if (window.location.pathname === '/request-quote') {
    return (
      <Suspense fallback={<ModuleLoadingFallback />}>
        <PublicQuotationRequest />
      </Suspense>
    );
  }

  // Si la ruta en el navegador no es raíz '/', '/login' ni una ruta pública conocida, mostrar 404
  const currentPath = window.location.pathname;
  if (currentPath !== '/' && currentPath !== '' && currentPath !== '/login') {
    return (
      <SystemStatusPage
        code="404"
        onGoHome={() => {
          window.location.href = '/';
        }}
      />
    );
  }

  if (isValidatingSession) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F9] text-[#5A5D66]">
        <Spinner className="mb-3" />
        <span className="text-xs font-semibold">Verificando sesión activa...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        sessionMessage={sessionNotice}
        onLoginSuccess={(loggedUser) => {
          setSessionNotice(null);
          setUser(loggedUser);
          if (window.location.pathname === '/login') {
            window.history.replaceState({}, '', '/');
          }
        }}
      />
    );
  }

  // Intercepta cambio de contraseña obligatorio si es temporal
  if (user.requiereCambioPassword) {
    return (
      <Suspense fallback={<ModuleLoadingFallback />}>
        <ForceChangePasswordPage
          onSuccess={() => {
            const updatedUser = { ...user, requiereCambioPassword: false };
            updateStoredUser(updatedUser);
            setUser(updatedUser);
          }}
        />
      </Suspense>
    );
  }

  // Módulos organizados del Sistema ERP (Paleta Oficial BM Construcciones + Carpetas):
  // Control de Acceso Basado en Roles (RBAC): Cada módulo restringe su visibilidad a los roles autorizados.
  const apps: Array<{
    id: string;
    nombre: string;
    descripcion: string;
    icono: React.ComponentType<{ className?: string }>;
    badgeColor: string;
    cardHover: string;
    folder: LauncherFolderId;
    allowedRoles: string[];
  }> = [
    {
      id: 'clients',
      nombre: 'Clientes',
      descripcion: 'Directorio de empresas, contactos y registro de arrendatarios',
      icono: Users,
      badgeColor: 'bg-[#263968] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'comercial',
      allowedRoles: ['ADMIN', 'GERENTE', 'COMERCIAL', 'VENDEDOR', 'FACTURACION', 'OPERACIONES', 'CONTABILIDAD'],
    },
    {
      id: 'inventory',
      nombre: 'Inventario y Maquinaria',
      descripcion: 'Control de maquinaria pesada, tarifas por hora/día, series y horómetros',
      icono: Layers,
      badgeColor: 'bg-[#1D2B4E] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'inventario',
      allowedRoles: ['ADMIN', 'GERENTE', 'COMERCIAL', 'VENDEDOR', 'OPERACIONES', 'MANTENIMIENTO', 'BODEGA', 'LOGISTICA', 'SUPERVISOR', 'AUDITOR', 'FACTURACION', 'CONTABILIDAD'],
    },
    {
      id: 'providers',
      nombre: 'Proveedores',
      descripcion: 'Catálogo de proveedores de maquinaria externa, insumos y talleres',
      icono: Building2,
      badgeColor: 'bg-[#33466E] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'inventario',
      allowedRoles: ['ADMIN', 'GERENTE', 'INVENTARIO', 'MANTENIMIENTO', 'OPERACIONES', 'COMERCIAL', 'CONTABILIDAD'],
    },
    {
      id: 'purchases',
      nombre: 'Compras y Maquinaria Externa',
      descripcion: 'Órdenes de compra de insumos para bodega y períodos de renta de maquinaria de proveedores',
      icono: ShoppingBag,
      badgeColor: 'bg-[#263968] text-[#FDC62B]',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'inventario',
      allowedRoles: ['ADMIN', 'GERENTE', 'CONTABILIDAD', 'OPERACIONES', 'MANTENIMIENTO', 'BODEGA', 'INVENTARIO', 'COMERCIAL'],
    },
    {
      id: 'insumos',
      nombre: 'Bodega de Insumos',
      descripcion: 'Existencias de lubricantes, filtros, consumibles y repuestos de taller',
      icono: Package,
      badgeColor: 'bg-[#4A5568] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'inventario',
      allowedRoles: ['ADMIN', 'GERENTE', 'INVENTARIO', 'MANTENIMIENTO', 'OPERACIONES', 'BODEGA', 'CONTABILIDAD'],
    },
    {
      id: 'promociones',
      nombre: 'Promociones y Combos',
      descripcion: 'Paquetes de maquinaria y tarifas promocionales para ofrecer en cotizaciones',
      icono: Sparkles,
      badgeColor: 'bg-[#D99B00] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'comercial',
      allowedRoles: ['ADMIN', 'GERENTE', 'COMERCIAL', 'OPERACIONES', 'FACTURACION'],
    },
    {
      id: 'availability',
      nombre: 'Disponibilidad y Reservas',
      descripcion: 'Calendario de ocupación y reservas de equipos en tiempo real',
      icono: Calendar,
      badgeColor: 'bg-[#2C3E66] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'operaciones',
      allowedRoles: ['ADMIN', 'GERENTE', 'COMERCIAL', 'VENDEDOR', 'OPERACIONES', 'MANTENIMIENTO', 'BODEGA', 'LOGISTICA', 'SUPERVISOR'],
    },
    {
      id: 'quotations',
      nombre: 'Cotizaciones',
      descripcion: 'Presupuestos de renta comercial y autorizaciones de precio',
      icono: FileText,
      badgeColor: 'bg-[#FDC62B] text-[#1D2B4E]',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'comercial',
      allowedRoles: ['ADMIN', 'GERENTE', 'COMERCIAL', 'VENDEDOR'],
    },
    {
      id: 'contracts',
      nombre: 'Contratos',
      descripcion: 'Formalización de contrato de arrendamiento y plan de cortes',
      icono: FileText,
      badgeColor: 'bg-[#1D2B4E] text-[#FDC62B]',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'comercial',
      allowedRoles: ['ADMIN', 'GERENTE', 'COMERCIAL', 'VENDEDOR', 'FACTURACION', 'OPERACIONES'],
    },
    {
      id: 'operations',
      nombre: 'Operaciones (Despacho / Retorno)',
      descripcion: 'Despacho de equipos, inspección de salida, retornos y lecturas de horómetros',
      icono: Truck,
      badgeColor: 'bg-[#FDC62B] text-[#1D2B4E]',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'operaciones',
      allowedRoles: ['ADMIN', 'GERENTE', 'OPERACIONES', 'MANTENIMIENTO', 'LOGISTICA', 'BODEGA', 'SUPERVISOR'],
    },
    {
      id: 'billing',
      nombre: 'Facturación y Caja',
      descripcion: 'Emisión de facturas por cortes de contrato o cotizaciones y cobros',
      icono: Receipt,
      badgeColor: 'bg-[#1D2B4E] text-[#FDC62B]',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'finanzas',
      allowedRoles: ['ADMIN', 'GERENTE', 'FACTURACION', 'CONTABILIDAD'],
    },
    {
      id: 'cxc',
      nombre: 'Cuentas por Cobrar (CxC)',
      descripcion: 'Gestión de cartera, antigüedad de saldos, estado de cuenta, recibos con retenciones y acuerdos de pago',
      icono: CreditCard,
      badgeColor: 'bg-[#263968] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'finanzas',
      allowedRoles: ['ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION', 'COMERCIAL', 'VENDEDOR'],
    },
    {
      id: 'accounting',
      nombre: 'Contabilidad & Finanzas',
      descripcion: 'Balance General, Estado de Resultados, Cuentas por Cobrar y Pagar',
      icono: Calculator,
      badgeColor: 'bg-[#14203C] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'finanzas',
      allowedRoles: ['ADMIN', 'GERENTE', 'CONTABILIDAD'],
    },
    {
      id: 'maintenance',
      nombre: 'Taller y Mantenimiento',
      descripcion: 'Servicios preventivos, correctivos y registro de averías/repuestos',
      icono: Wrench,
      badgeColor: 'bg-[#525B68] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'operaciones',
      allowedRoles: ['ADMIN', 'GERENTE', 'MANTENIMIENTO', 'OPERACIONES', 'BODEGA'],
    },
    {
      id: 'audit',
      nombre: 'Bitácora de Auditoría',
      descripcion: 'Trazabilidad de actividades, cambios de datos e inicios de sesión',
      icono: Activity,
      badgeColor: 'bg-[#5A6270] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'administracion',
      allowedRoles: ['ADMIN', 'GERENTE', 'AUDITOR', 'CONTABILIDAD'],
    },
    {
      id: 'security',
      nombre: 'Seguridad y Roles',
      descripcion: 'Gestión de usuarios, permisos y credenciales de acceso',
      icono: Shield,
      badgeColor: 'bg-[#141F3A] text-[#FDC62B]',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'administracion',
      allowedRoles: ['ADMIN'],
    },
    {
      id: 'commissions',
      nombre: 'Comisiones de Ventas',
      descripcion: 'Configuración de escalas de comisión comercial y simulador de liquidación',
      icono: Award,
      badgeColor: 'bg-[#B7791F] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'administracion',
      allowedRoles: ['ADMIN', 'GERENTE', 'CONTABILIDAD', 'RRHH'],
    },
    {
      id: 'sales',
      nombre: 'Supervisión y Ranking de Ventas',
      descripcion: 'Ranking de asesores comerciales, cotizaciones consolidadas y métricas de efectividad',
      icono: Trophy,
      badgeColor: 'bg-[#1D2B4E] text-[#FDC62B]',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'comercial',
      allowedRoles: ['ADMIN', 'GERENTE'],
    },
    {
      id: 'payroll',
      nombre: 'Nómina & Recursos Humanos',
      descripcion: 'Planilla quincenal de Nicaragua, cotizaciones INSS, retenciones IR Art. 23, horas extra y colillas de pago',
      icono: Banknote,
      badgeColor: 'bg-[#3B4B6B] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'administracion',
      allowedRoles: ['ADMIN', 'GERENTE', 'CONTABILIDAD', 'RRHH'],
    },
    {
      id: 'numbering',
      nombre: 'Series y Folios (Numeración)',
      descripcion: 'Configuración oficial de correlativos, rangos, series fiscales y folios de documentos',
      icono: Hash,
      badgeColor: 'bg-[#263968] text-white',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'administracion',
      allowedRoles: ['ADMIN', 'GERENTE', 'CONTABILIDAD'],
    },
    {
      id: 'reports',
      nombre: 'Centro de Reportes y Anulaciones',
      descripcion: 'Informes de todos los módulos con Excel dinámico y centro de anulación de documentos con impacto en inventario y contabilidad',
      icono: BarChart3,
      badgeColor: 'bg-[#334155] text-[#FDC62B]',
      cardHover: 'hover:border-[#1D2B4E]/45',
      folder: 'finanzas',
      allowedRoles: ['ADMIN', 'GERENTE', 'CONTABILIDAD', 'AUDITOR', 'FACTURACION', 'OPERACIONES', 'COMERCIAL', 'RRHH'],
    }
  ];

  const ROLE_LABELS_ES: Record<string, string> = {
    ADMIN: 'ADMINISTRADOR',
    GERENTE: 'GERENCIA GENERAL',
    COMERCIAL: 'ASESOR COMERCIAL',
    VENDEDOR: 'VENDEDOR',
    RRHH: 'RECURSOS HUMANOS',
    FACTURACION: 'FACTURACIÓN Y CAJA',
    OPERACIONES: 'OPERACIONES Y TRANSPORTE',
    CONTABILIDAD: 'CONTABILIDAD',
    MANTENIMIENTO: 'MANTENIMIENTO Y TALLER',
    BODEGA: 'BODEGA Y ALMACÉN',
    LOGISTICA: 'LOGÍSTICA Y FLETES',
    SUPERVISOR: 'SUPERVISIÓN DE CAMPO',
    AUDITOR: 'AUDITORÍA Y CONTROL',
  };

  const formatRoleBadge = (role: string) => ROLE_LABELS_ES[role.toUpperCase()] || role;

  // Normalizar los roles del usuario activo a un array en mayúsculas
  const userRoles: string[] = normalizeUserRoles(user?.roles);

  const isAdmin = userRoles.includes('ADMIN');
  const hasCustomModulePermissions = Boolean(user?.permisosModulosPersonalizados) && !isAdmin;

  const getModuleAccessLevel = (moduleId: string): ModuleAccessLevel =>
    resolveUserModuleAccess(user, moduleId);

  // Filtrar exclusivamente los módulos autorizados para el usuario (personalizado por módulo o por rol)
  const visibleApps = apps.filter((app) => getModuleAccessLevel(app.id) !== 'SIN_ACCESO');

  // Validar si el usuario tiene permiso para el módulo actualmente seleccionado
  const currentApp = apps.find((a) => a.id === currentModule);
  const currentModuleLevel: ModuleAccessLevel = currentModule
    ? getModuleAccessLevel(currentModule)
    : 'ESCRITURA';
  const isCurrentModuleReadOnly = currentModuleLevel === 'LECTURA';
  const isAuthorizedForCurrentModule =
    !currentModule || currentModuleLevel !== 'SIN_ACCESO';

  // Raiz con overflow-x-clip (no overflow-hidden): overflow-hidden crea un contenedor de scroll que no se desplaza y
  // el `sticky top-0` del <header> del modulo nunca se quedaba fijo. El `sticky` ya existia desde antes; lo que
  // cambio es este overflow. clip recorta el desborde horizontal igual, sin tocar el scroll vertical. Al imprimir
  // no influye: las vistas de impresion ocultan <header> con su propio @media print.
  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D2B4E] flex flex-col font-sans relative overflow-x-clip">
      <a
        href="#contenido-principal"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-white focus:text-[#1D2B4E] focus:text-sm focus:font-bold focus:shadow-lg"
      >
        Saltar al contenido
      </a>
      
      {/* --- RENDER DEL MÓDULO ACTIVO --- */}
      {currentModule ? (
        <div className="flex-1 flex flex-col min-w-0 z-10 bg-[#F4F6F9] animate-fadeIn">
          
          {/* Header del Módulo Precision - Identidad BM Construcciones */}
          <header className="h-16 border-b border-[#E5E8EE] border-t-[3px] border-t-[#FDC62B] bg-white px-4 sm:px-8 flex items-center justify-between shrink-0 sticky top-0 shadow-sm z-20 print:hidden">
            <div className="flex items-center gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => setCurrentModule(null)}
                className="p-2 rounded-xl bg-[#F4F6F9] border border-[#E5E8EE] hover:bg-[#1D2B4E] hover:text-white hover:border-[#1D2B4E] text-[#1D2B4E] transition-all flex items-center gap-2 group font-semibold text-xs cursor-pointer shadow-xs"
                title="Regresar al panel de módulos"
                aria-label="Regresar al panel de módulos"
              >
                <Grid aria-hidden="true" className="w-4 h-4 text-[#D99B00] group-hover:text-[#FDC62B] transition-transform group-hover:rotate-90" />
                <span className="font-bold hidden sm:inline">Mis Módulos</span>
              </button>

              <div className="h-6 w-[1px] bg-[#E5E8EE]" />

              <img
                src="/bm-logo.png"
                alt="BM Construcciones"
                className="h-7 w-auto object-contain hidden md:block select-none"
              />

              <div className="flex items-center gap-2">
                <h1 className="font-black text-sm text-[#1D2B4E] tracking-tight truncate max-w-[45vw] sm:max-w-none">{currentApp?.nombre || currentModule}</h1>
              </div>
              <div className="hidden lg:flex items-center gap-1.5 text-[#6E6E6E] text-xs">
                <MapPin className="w-3.5 h-3.5 text-[#D99B00]" />
                <span className="font-semibold text-[#1D2B4E]/80">Managua, Nicaragua</span>
              </div>
            </div>
            
            {/* Perfil del usuario / Cerrar sesión (EXACTAMENTE IGUAL AL LAUNCHER) */}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center font-bold shrink-0 shadow-xs">
                  <User className="w-4 h-4" />
                </div>
                <div className="text-left hidden sm:block">
                  <p className="text-xs font-extrabold text-[#1D2B4E]">{user.nombre} {user.apellido}</p>
                  <span className="text-[10px] font-extrabold text-[#B7791F] tracking-wider block uppercase leading-none mt-0.5">
                    {userRoles.map(formatRoleBadge).join(' • ')}
                  </span>
                </div>
              </div>
              <div className="h-5 w-[1px] bg-[#E5E8EE]" />
              <button
                type="button"
                onClick={handleLogout}
                className="p-2 rounded-xl text-[#6E6E6E] hover:text-red-700 hover:bg-red-50 transition-all cursor-pointer"
                title="Cerrar Sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Contenedor Principal del Módulo con Validación de Acceso */}
          <main id="contenido-principal" tabIndex={-1} className="flex-1 p-4 sm:p-8 print:p-0 focus:outline-none">
            {!isAuthorizedForCurrentModule ? (
              <div className="bg-white border border-[#E5E8EE] rounded-3xl p-10 text-center max-w-xl mx-auto mt-16 shadow-xs space-y-4 animate-fadeIn">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
                  <Shield className="w-7 h-7" />
                </div>
                <h2 className="text-xl font-black text-[#1B1D22]">Acceso No Autorizado</h2>
                <p className="text-xs text-[#747780] max-w-md mx-auto leading-relaxed">
                  Tu perfil actual (<strong>{userRoles.join(', ')}</strong>) no cuenta con los permisos necesarios para gestionar el módulo de <strong>{currentApp?.nombre || currentModule}</strong>.
                </p>
                <button
                  onClick={() => setCurrentModule(null)}
                  className="btn-precision-primary text-xs py-2 px-5 mx-auto cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Volver a mis módulos disponibles
                </button>
              </div>
            ) : (
              <>
              {false && (
                <div
                  data-current={currentModule}
                  data-open={(stepId: string) => {
                    if (isAdmin) return true;
                    const stepApp = apps.find((app) => app.id === stepId);
                    return Boolean(stepApp?.allowedRoles.some((role) => userRoles.includes(role)));
                  }}
                  data-set={setCurrentModule}
                />
              )}
              <ErrorBoundary onReset={() => setCurrentModule(null)}>
                <ModuleAccessProvider moduleId={currentModule} level={currentModuleLevel}>
                  <ReadOnlyModuleGuard
                    readOnly={isCurrentModuleReadOnly}
                    moduleName={currentApp?.nombre || currentModule}
                  >
                <Suspense fallback={<ModuleLoadingFallback />}>
                  {currentModule === 'clients' ? (
                    <ClientsPage />
                  ) : currentModule === 'security' ? (
                    <SecurityPage />
                  ) : currentModule === 'quotations' ? (
                    <QuotationsPage />
                  ) : currentModule === 'billing' ? (
                    <BillingDashboard
                      canEditRepair={!isCurrentModuleReadOnly && (hasCustomModulePermissions || isAdmin || userRoles.includes('GERENTE'))}
                      canInvoiceDamage={!isCurrentModuleReadOnly && (hasCustomModulePermissions || isAdmin || userRoles.includes('GERENTE') || userRoles.includes('FACTURACION'))}
                    />
                  ) : currentModule === 'cxc' ? (
                    <CxcDashboard />
                  ) : currentModule === 'maintenance' ? (
                    <MaintenanceDashboard />
                  ) : currentModule === 'accounting' ? (
                    <AccountingDashboard />
                  ) : currentModule === 'availability' ? (
                    <AvailabilityPage />
                  ) : currentModule === 'inventory' ? (
                    <InventoryPage />
                  ) : currentModule === 'contracts' ? (
                    <ContractsPage />
                  ) : currentModule === 'operations' ? (
                    <OperationsPage />
                  ) : currentModule === 'commissions' ? (
                    <CommissionsPage />
                  ) : currentModule === 'payroll' ? (
                    <PayrollPage />
                  ) : currentModule === 'sales' ? (
                    <SalesDashboardPage />
                  ) : currentModule === 'audit' ? (
                    <AuditLogPage />
                  ) : currentModule === 'numbering' ? (
                    <NumberingSeriesPage canManage={!isCurrentModuleReadOnly && (hasCustomModulePermissions || isAdmin || userRoles.includes('GERENTE') || userRoles.includes('CONTABILIDAD'))} />
                  ) : currentModule === 'providers' ? (
                    <ProvidersPage />
                  ) : currentModule === 'purchases' ? (
                    <PurchasesPage />
                  ) : currentModule === 'insumos' ? (
                    <InsumosPage />
                  ) : currentModule === 'promociones' ? (
                    <PromotionsPage />
                  ) : currentModule === 'reports' ? (
                    <ReportsCenterPage />
                  ) : (
                    <div className="bg-white border border-[#E5E8EE] rounded-3xl p-12 text-center max-w-2xl mx-auto mt-16 shadow-md shadow-slate-200/50">
                      <div className="p-4 rounded-2xl bg-[#E8F0FE] inline-flex items-center justify-center text-[#1A73E8] mb-6 border border-[#1A73E8]/10">
                        <Grid className="w-10 h-10" />
                      </div>
                      <h2 className="text-xl font-black text-[#1B1D22] tracking-tight mb-2">
                        Módulo de {currentApp?.nombre || currentModule}
                      </h2>
                      <p className="text-xs text-[#747780] max-w-md mx-auto leading-relaxed mb-6">
                        Este módulo se encuentra en proceso de implementación y estará disponible próximamente en el sistema.
                      </p>
                      <button
                        onClick={() => setCurrentModule(null)}
                        className="btn-precision-primary cursor-pointer mx-auto"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Volver al Panel Principal
                      </button>
                    </div>
                  )}
                </Suspense>
                  </ReadOnlyModuleGuard>
                </ModuleAccessProvider>
              </ErrorBoundary>
              </>
            )}
          </main>
        </div>
      ) : (
        // --- APP LAUNCHER CENTRAL FILTRADO POR ROLES ---
        <div className="flex-1 flex flex-col min-w-0 z-10 animate-fadeIn">
          
          {/* Header del Launcher con Logo Oficial BM Construcciones */}
          <header className="h-16 border-b border-[#DCE2EC] border-t-[3px] border-t-[#FDC62B] bg-white px-4 sm:px-8 flex items-center justify-between shrink-0 shadow-xs print:hidden">
            <div className="flex items-center gap-3.5">
              <img
                src="/bm-logo.png"
                alt="BM Construcciones Nicaragua"
                className="h-10 w-auto object-contain select-none"
              />
              <div className="hidden sm:block h-6 w-[1px] bg-[#DCE2EC]" />
              <div className="hidden sm:block">
                <span className="text-xs font-extrabold tracking-wide text-[#1D2B4E] block">Portal ERP</span>
                <span className="text-[10px] text-[#6E6E6E] font-medium tracking-wide block leading-none mt-0.5">
                  Renta de Maquinaria y Construcción
                </span>
              </div>
            </div>

            {/* Perfil del usuario / Cerrar sesión */}
            <div className="flex items-center gap-3 sm:gap-4">
              <PwaInstallButton variant="header" />
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center font-bold shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="text-left hidden sm:block">
                  <p className="text-xs font-bold text-[#1D2B4E]">{user.nombre} {user.apellido}</p>
                  <span className="text-[10px] font-bold text-[#9A6F00] tracking-wider block uppercase leading-none mt-0.5">
                    {userRoles.map(formatRoleBadge).join(' • ')}
                  </span>
                </div>
              </div>
              <div className="h-5 w-[1px] bg-[#DCE2EC]" />
              <button
                type="button"
                onClick={handleLogout}
                className="p-2 rounded-xl text-[#6E6E6E] hover:text-red-700 hover:bg-red-50 transition-all cursor-pointer"
                title="Cerrar Sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Escritorio de Accesos Principales + Cajón de Carpetas */}
          <ModuleLauncher
            userId={user?.id || user?.email}
            userName={user.nombre}
            roleBadgeText={userRoles.map(formatRoleBadge).join(' • ')}
            visibleApps={visibleApps}
            onSelectModule={(id) => setCurrentModule(id)}
          />
        </div>
      )}

      {/* Aviso flotante cuando una acción es bloqueada por Solo Lectura o permisos */}
      {permissionNotice && (
        <div
          role="alert"
          className="fixed bottom-5 right-5 z-50 max-w-md bg-white border border-amber-300 shadow-xl rounded-2xl p-4 flex items-start gap-3 animate-fadeIn print:hidden"
        >
          <div className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-black text-slate-900">Acción restringida</p>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{permissionNotice}</p>
          </div>
          <button
            type="button"
            onClick={() => setPermissionNotice(null)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
