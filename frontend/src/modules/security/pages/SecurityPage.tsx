import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { userSchema } from '../validators/user.validator';
import type { UserFormValues } from '../validators/user.validator';
import type { Role, Permission, UserDetail } from '../types/security.types';
import {
  getRoles,
  getPermissions,
  updateRolePermissions,
  assignUserToRole,
  removeUserFromRole,
  getUsers,
  createUser,
  toggleUserStatus,
  createRole,
  deleteRole,
  unlockUser,
  updateUserModulePermissions,
  syncVendedores,
} from '../services/security.api';
import { ModulePermissionsMatrix } from '../components/ModulePermissionsMatrix';
import { AdminChangePasswordsPanel } from '../components/AdminChangePasswordsPanel';
import { AdminChangePasswordModal } from '../components/AdminChangePasswordModal';
import {
  PermissionLevelBadge,
  RoleBadge,
  SecurityKpiCard,
  StatusBadge,
  UserAvatar,
} from '../components/securityUi';
import {
  SECURITY_BTN_GHOST,
  SECURITY_BTN_OUTLINE,
  SECURITY_BTN_PRIMARY,
  SECURITY_INPUT_CLASS,
  SECURITY_MODAL_OVERLAY,
  SECURITY_SEARCH_CLASS,
  SECURITY_SELECT_CLASS,
  SECURITY_TABLE_WRAP,
  SECURITY_TH,
} from '../components/securityUiTokens';
import { CompanyDocumentProfilePanel } from '../../../shared/components/CompanyDocumentProfilePanel';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import {
  ERP_MODULES_CATALOG,
  getDefaultModulePermissionsForRoles,
  mapToModulePermissionItems,
  normalizeUserRoles,
  summarizeModulePermissions,
  type UserModulePermissionsMap,
} from '../../../shared/constants/modules';
import {
  Shield,
  Check,
  AlertTriangle,
  UserPlus,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
  Copy,
  SlidersHorizontal,
  X,
  Search,
  UserCheck,
  UserMinus,
  ShieldCheck,
  Lock,
  KeyRound,
  Users,
  ShieldAlert,
  Building2,
} from 'lucide-react';

const ROLE_SUBTITLES: Record<string, string> = {
  ADMIN: 'Administración total',
  GERENTE: 'Dirección general',
  COMERCIAL: 'Ventas y cotizaciones',
  VENDEDOR: 'Ventas y comisiones',
  RRHH: 'Recursos humanos',
  OPERACIONES: 'Despachos y retornos',
  FACTURACION: 'Caja y facturación',
  CONTABILIDAD: 'Contabilidad y finanzas',
  MANTENIMIENTO: 'Taller y mantenimiento',
  BODEGA: 'Bodega e insumos',
  LOGISTICA: 'Logística y transporte',
  SUPERVISOR: 'Supervisión operativa',
  AUDITOR: 'Auditoría y control',
};

export const SecurityPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'users' | 'passwords' | 'matrix' | 'company'>('users');
  const currentUser = getStoredUser();
  const isAdmin = normalizeUserRoles(currentUser?.roles).includes('ADMIN');
  const [passwordTargetUser, setPasswordTargetUser] = useState<UserDetail | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [usersList, setUsersList] = useState<UserDetail[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitLoading, setIsSubmitLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [unlockedPassword, setUnlockedPassword] = useState<string | null>(null);
  const [unlockedUserEmail, setUnlockedUserEmail] = useState<string>('');

  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [selectedPermIds, setSelectedPermIds] = useState<string[]>([]);
  const [matrixMsg, setMatrixMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [roleError, setRoleError] = useState<string | null>(null);

  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [createPersonalized, setCreatePersonalized] = useState(false);
  const [createModulePerms, setCreateModulePerms] = useState<UserModulePermissionsMap>({});

  const [isEditRolesModalOpen, setIsEditRolesModalOpen] = useState(false);
  const [userToEditRoles, setUserToEditRoles] = useState<UserDetail | null>(null);
  const [editingRoleIds, setEditingRoleIds] = useState<string[]>([]);
  const [editingPersonalized, setEditingPersonalized] = useState(false);
  const [editingModulePerms, setEditingModulePerms] = useState<UserModulePermissionsMap>({});
  const [editRolesError, setEditRolesError] = useState<string | null>(null);

  const [isSyncingVendedores, setIsSyncingVendedores] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('ALL');
  const [roleUserToAssignId, setRoleUserToAssignId] = useState('');
  const [roleAssignMode, setRoleAssignMode] = useState<'AGREGAR' | 'REEMPLAZAR'>('AGREGAR');
  const [isAssigningRoleUser, setIsAssigningRoleUser] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      nombre: '',
      apellido: '',
      email: '',
      password: '',
      roles: [],
    },
  });

  const watchedCreateRoleIds = watch('roles') || [];
  const createSelectedRoleNames = roles
    .filter((r) => watchedCreateRoleIds.includes(r.id))
    .map((r) => r.nombre);
  const editSelectedRoleNames = roles
    .filter((r) => editingRoleIds.includes(r.id))
    .map((r) => r.nombre);

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [rolesData, permsData, usersData] = await Promise.all([
        getRoles(),
        getPermissions(),
        getUsers(),
      ]);

      setRoles(rolesData);
      setPermissions(permsData);
      setUsersList(usersData);

      const adminRole = rolesData.find((r) => r.nombre === 'ADMIN') || rolesData[0] || null;
      if (adminRole) {
        setSelectedRole(adminRole);
        setSelectedPermIds(adminRole.permisos.map((p) => p.id));
        setRoleAssignMode(adminRole.nombre.toUpperCase() === 'ADMIN' ? 'REEMPLAZAR' : 'AGREGAR');
      } else {
        setSelectedRole(null);
        setSelectedPermIds([]);
      }
    } catch {
      setError('No se pudo cargar la configuración de seguridad. Intenta nuevamente.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRoleSelect = (role: Role) => {
    setSelectedRole(role);
    setSelectedPermIds(role.permisos ? role.permisos.map((p) => p.id) : []);
    setMatrixMsg(null);
    setRoleUserToAssignId('');
    setRoleAssignMode(role.nombre.toUpperCase() === 'ADMIN' ? 'REEMPLAZAR' : 'AGREGAR');
  };

  const refreshSecurityState = async (preserveRoleId?: string | null) => {
    const [updatedUsers, updatedRoles] = await Promise.all([getUsers(), getRoles()]);
    setUsersList(updatedUsers);
    setRoles(updatedRoles);
    const targetRoleId = preserveRoleId ?? selectedRole?.id;
    if (targetRoleId) {
      const updatedCurrent = updatedRoles.find((r) => r.id === targetRoleId);
      if (updatedCurrent) {
        setSelectedRole(updatedCurrent);
        setSelectedPermIds(updatedCurrent.permisos.map((p) => p.id));
      }
    }
    return { updatedUsers, updatedRoles };
  };

  const handleAssignUserToSelectedRole = async () => {
    if (!selectedRole || !roleUserToAssignId) return;
    setIsAssigningRoleUser(true);
    setMatrixMsg(null);
    try {
      const res = await assignUserToRole(selectedRole.id, roleUserToAssignId, roleAssignMode);
      setRoleUserToAssignId('');
      await refreshSecurityState(selectedRole.id);
      setMatrixMsg({
        type: 'success',
        text: `${res.message} Si el usuario ya tiene sesión abierta, solo debe recargar la página (F5) para aplicar los cambios.`,
      });
    } catch (err: any) {
      setMatrixMsg({
        type: 'error',
        text: err.response?.data?.message || 'No se pudo asignar el usuario al rol.',
      });
    } finally {
      setIsAssigningRoleUser(false);
    }
  };

  const handleRemoveUserFromSelectedRole = async (usuarioId: string, nombreCompleto: string) => {
    if (!selectedRole) return;
    if (!window.confirm(`¿Quitar el rol "${selectedRole.nombre}" a ${nombreCompleto}?`)) return;
    setIsAssigningRoleUser(true);
    setMatrixMsg(null);
    try {
      const res = await removeUserFromRole(selectedRole.id, usuarioId);
      await refreshSecurityState(selectedRole.id);
      setMatrixMsg({
        type: 'success',
        text: res.message,
      });
    } catch (err: any) {
      setMatrixMsg({
        type: 'error',
        text: err.response?.data?.message || 'No se pudo quitar el rol al usuario.',
      });
    } finally {
      setIsAssigningRoleUser(false);
    }
  };

  const handleQuickGrantAdmin = async (userItem: UserDetail) => {
    const adminRole = roles.find((r) => r.nombre.toUpperCase() === 'ADMIN');
    if (!adminRole) {
      alert('No se encontró el rol ADMIN en el sistema.');
      return;
    }
    if (
      !window.confirm(
        `¿Asignar ADMIN completo (acceso total a los ${ERP_MODULES_CATALOG.length} módulos y aprobación de cotizaciones) a ${userItem.nombre} ${userItem.apellido}?`,
      )
    ) {
      return;
    }
    setIsSubmitLoading(true);
    try {
      const res = await assignUserToRole(adminRole.id, userItem.id, 'REEMPLAZAR');
      await refreshSecurityState();
      setSyncFeedback(
        `${res.message} Si ya tiene sesión iniciada, pídele recargar la página (F5).`,
      );
      setTimeout(() => setSyncFeedback(null), 7000);
    } catch (err: any) {
      alert(err.response?.data?.message || 'No se pudo asignar el rol ADMIN.');
    } finally {
      setIsSubmitLoading(false);
    }
  };

  const handlePermissionToggle = (permId: string) => {
    setMatrixMsg(null);
    if (selectedPermIds.includes(permId)) {
      setSelectedPermIds(selectedPermIds.filter((id) => id !== permId));
    } else {
      setSelectedPermIds([...selectedPermIds, permId]);
    }
  };

  const handleSelectAllPermissions = () => {
    setSelectedPermIds(permissions.map((p) => p.id));
    setMatrixMsg(null);
  };

  const handleDeselectAllPermissions = () => {
    setSelectedPermIds([]);
    setMatrixMsg(null);
  };

  const handleSavePermissions = async () => {
    if (!selectedRole) return;
    setIsSubmitLoading(true);
    setMatrixMsg(null);
    try {
      await updateRolePermissions(selectedRole.id, selectedPermIds);
      setMatrixMsg({
        type: 'success',
        text: `Los permisos del rol "${selectedRole.nombre}" se actualizaron correctamente.`,
      });

      const updatedRoles = await getRoles();
      setRoles(updatedRoles);
      const currentUpdated = updatedRoles.find((r) => r.id === selectedRole.id);
      if (currentUpdated) {
        setSelectedRole(currentUpdated);
        setSelectedPermIds(currentUpdated.permisos.map((p) => p.id));
      }
    } catch (err: any) {
      setMatrixMsg({
        type: 'error',
        text: err.response?.data?.message || 'No se pudieron guardar los permisos del rol.',
      });
    } finally {
      setIsSubmitLoading(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newRoleName.trim() === '') return;
    setIsSubmitLoading(true);
    setRoleError(null);
    try {
      await createRole({ nombre: newRoleName, descripcion: newRoleDesc });
      setNewRoleName('');
      setNewRoleDesc('');
      setIsRoleModalOpen(false);
      const updatedRoles = await getRoles();
      setRoles(updatedRoles);
    } catch (err: any) {
      setRoleError(err.response?.data?.message || 'No se pudo crear el rol.');
    } finally {
      setIsSubmitLoading(false);
    }
  };

  const handleDeleteRole = async (e: React.MouseEvent, roleId: string, roleName: string) => {
    e.stopPropagation();
    if (window.confirm(`¿Deseas eliminar el rol "${roleName}"? Esta acción es irreversible.`)) {
      try {
        await deleteRole(roleId);
        const updatedRoles = await getRoles();
        setRoles(updatedRoles);
        if (selectedRole?.id === roleId) {
          const fallback = updatedRoles.find((r) => r.nombre === 'ADMIN') || updatedRoles[0] || null;
          setSelectedRole(fallback);
          setSelectedPermIds(fallback ? fallback.permisos.map((p) => p.id) : []);
        }
      } catch (err: any) {
        alert(err.response?.data?.message || 'Error al eliminar el rol.');
      }
    }
  };

  const handleToggleStatus = async (userId: string) => {
    try {
      const activeState = await toggleUserStatus(userId);
      setUsersList(usersList.map((u) => (u.id === userId ? { ...u, activo: activeState } : u)));
      const updatedRoles = await getRoles();
      setRoles(updatedRoles);
      if (selectedRole) {
        const currentUpdated = updatedRoles.find((r) => r.id === selectedRole.id);
        if (currentUpdated) setSelectedRole(currentUpdated);
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error al cambiar estado del usuario.');
    }
  };

  const handleUnlockUser = async (userId: string, email: string) => {
    try {
      const data = await unlockUser(userId);
      setUnlockedPassword(data.tempPassword);
      setUnlockedUserEmail(email);
      const updatedUsers = await getUsers();
      setUsersList(updatedUsers);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error al desbloquear al usuario.');
    }
  };

  const onSubmitUser = async (data: UserFormValues) => {
    setIsSubmitLoading(true);
    setModalError(null);
    try {
      await createUser({
        ...data,
        permisosModulosPersonalizados: createPersonalized,
        permisosModulos: createPersonalized
          ? mapToModulePermissionItems(createModulePerms)
          : [],
      });
      setIsUserModalOpen(false);
      setCreatePersonalized(false);
      setCreateModulePerms({});
      reset();

      const [updatedUsers, updatedRoles] = await Promise.all([getUsers(), getRoles()]);
      setUsersList(updatedUsers);
      setRoles(updatedRoles);
      setSyncFeedback('Usuario registrado y permisos por módulo configurados.');
      setTimeout(() => setSyncFeedback(null), 5000);
    } catch (err: any) {
      setModalError(err.response?.data?.message || 'No se pudo registrar el usuario.');
    } finally {
      setIsSubmitLoading(false);
    }
  };

  const handleOpenEditRoles = (userItem: UserDetail) => {
    setUserToEditRoles(userItem);
    setEditingRoleIds(userItem.roles.map((r) => r.id));
    const isCustom = Boolean(userItem.permisosModulosPersonalizados);
    setEditingPersonalized(isCustom);
    setEditingModulePerms(
      isCustom
        ? { ...(userItem.permisosModulos || {}) }
        : getDefaultModulePermissionsForRoles(userItem.roles.map((r) => r.nombre)),
    );
    setEditRolesError(null);
    setIsEditRolesModalOpen(true);
  };

  const handleToggleEditRole = (roleId: string) => {
    setEditRolesError(null);
    if (editingRoleIds.includes(roleId)) {
      setEditingRoleIds(editingRoleIds.filter((id) => id !== roleId));
    } else {
      setEditingRoleIds([...editingRoleIds, roleId]);
    }
  };

  const handleSaveUserRoles = async () => {
    if (!userToEditRoles) return;
    if (editingRoleIds.length === 0) {
      setEditRolesError('El usuario debe conservar al menos un rol asignado.');
      return;
    }
    const isNowAdmin = roles.some(
      (r) => editingRoleIds.includes(r.id) && r.nombre.toUpperCase() === 'ADMIN',
    );
    const effectivePersonalizado = isNowAdmin ? false : editingPersonalized;
    setIsSubmitLoading(true);
    setEditRolesError(null);
    try {
      await updateUserModulePermissions(userToEditRoles.id, {
        personalizado: effectivePersonalizado,
        permisosModulos: effectivePersonalizado
          ? mapToModulePermissionItems(editingModulePerms)
          : [],
        rolIds: editingRoleIds,
      });
      const editedName = `${userToEditRoles.nombre} ${userToEditRoles.apellido}`.trim();
      setIsEditRolesModalOpen(false);
      setUserToEditRoles(null);
      await refreshSecurityState();
      setSyncFeedback(
        isNowAdmin
          ? `ADMIN completo asignado a ${editedName} (acceso total a ${ERP_MODULES_CATALOG.length} módulos). Si tiene sesión abierta, debe recargar (F5).`
          : effectivePersonalizado
            ? `Permisos personalizados por módulo actualizados para ${editedName}. Si tiene sesión abierta, debe recargar (F5).`
            : `Roles de ${editedName} actualizados con acceso predeterminado del rol. Si tiene sesión abierta, debe recargar (F5).`,
      );
      setTimeout(() => setSyncFeedback(null), 7000);
    } catch (err: any) {
      setEditRolesError(err.response?.data?.message || 'Error al actualizar los permisos del usuario.');
    } finally {
      setIsSubmitLoading(false);
    }
  };

  const handleSyncVendedores = async () => {
    setIsSyncingVendedores(true);
    try {
      const res = await syncVendedores();
      setSyncFeedback(
        `Sincronización completada: ${res.totalSincronizados ?? 0} usuarios comerciales verificados en Nómina.`,
      );
      const updatedUsers = await getUsers();
      setUsersList(updatedUsers);
      setTimeout(() => setSyncFeedback(null), 5000);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error al sincronizar vendedores con nómina.');
    } finally {
      setIsSyncingVendedores(false);
    }
  };

  const activeUsersCount = usersList.filter((u) => u.activo).length;
  const blockedUsersCount = usersList.filter((u) => u.bloqueado).length;
  const customAccessCount = usersList.filter(
    (u) =>
      Boolean(u.permisosModulosPersonalizados) &&
      !u.roles.some((r) => r.nombre.toUpperCase() === 'ADMIN'),
  ).length;

  const filteredUsers = usersList.filter((userItem) => {
    const matchesRole =
      userRoleFilter === 'ALL' || userItem.roles.some((r) => r.nombre === userRoleFilter);
    if (!matchesRole) return false;
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    const fullName = `${userItem.nombre} ${userItem.apellido}`.toLowerCase();
    const rolesTxt = userItem.roles.map((r) => r.nombre.toLowerCase()).join(' ');
    return (
      fullName.includes(q) ||
      userItem.email.toLowerCase().includes(q) ||
      rolesTxt.includes(q)
    );
  });

  if (isLoading) {
    return (
      <div className="bg-white border border-[#DCE2EC] rounded-xl p-12 text-center max-w-lg mx-auto mt-8 flex flex-col items-center justify-center shadow-2xs">
        <RefreshCw className="w-6 h-6 text-[#1D2B4E] animate-spin mb-3" />
        <p className="text-xs text-[#4A5568] font-medium">Cargando usuarios y permisos...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-[#DCE2EC] rounded-xl p-10 text-center max-w-md mx-auto mt-8 flex flex-col items-center justify-center shadow-2xs">
        <AlertTriangle className="w-6 h-6 text-red-600 mb-3" />
        <p className="text-xs font-semibold text-[#1D2B4E]">{error}</p>
        <button type="button" onClick={loadData} className={`${SECURITY_BTN_OUTLINE} mt-4`}>
          Reintentar
        </button>
      </div>
    );
  }

  const tabClass = (tab: typeof activeTab) =>
    `shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
      activeTab === tab
        ? 'bg-[#1D2B4E] text-white shadow-2xs'
        : 'text-[#4A5568] hover:text-[#1D2B4E] hover:bg-white/75'
    }`;

  const tabCountClass = (tab: typeof activeTab) =>
    `text-[10px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
      activeTab === tab ? 'bg-white/15 text-white' : 'bg-white text-[#1D2B4E] border border-[#DCE2EC]'
    }`;

  return (
    <div className="space-y-4 w-full font-sans">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[#E5E8EE] pb-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shadow-2xs shrink-0">
            <Shield className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#1D2B4E] tracking-tight leading-snug">
              Seguridad, Usuarios y Roles
            </h2>
            <p className="text-xs text-[#686B76] truncate">
              Control de acceso por usuario y módulo ({ERP_MODULES_CATALOG.length} módulos del ERP).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EEF2F8] rounded-xl border border-[#DCE2EC] overflow-x-auto self-start lg:self-auto">
          <button type="button" onClick={() => setActiveTab('users')} className={tabClass('users')}>
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Usuarios</span>
            <span className={tabCountClass('users')}>{usersList.length}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('passwords')}
              className={tabClass('passwords')}
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cambiar Contraseñas</span>
            </button>
          )}
          <button type="button" onClick={() => setActiveTab('matrix')} className={tabClass('matrix')}>
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Roles del Sistema</span>
            <span className={tabCountClass('matrix')}>{roles.length}</span>
          </button>
          <button type="button" onClick={() => setActiveTab('company')} className={tabClass('company')}>
            <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Datos de Documentos</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SecurityKpiCard
          label="Usuarios"
          value={usersList.length}
          hint={`${activeUsersCount} activos en el directorio`}
          icon={<Users className="w-4 h-4" />}
        />
        <SecurityKpiCard
          label="Roles"
          value={roles.length}
          hint="Perfiles de acceso configurados"
          icon={<Shield className="w-4 h-4" />}
        />
        <SecurityKpiCard
          label="Acceso personalizado"
          value={customAccessCount}
          hint="Usuarios con módulos a medida"
          icon={<SlidersHorizontal className="w-4 h-4" />}
        />
        <SecurityKpiCard
          label="Cuentas bloqueadas"
          value={blockedUsersCount}
          hint={blockedUsersCount === 0 ? 'Sin bloqueos activos' : 'Requieren desbloqueo'}
          icon={<ShieldAlert className="w-4 h-4" />}
        />
      </div>

      {syncFeedback && (
        <div className="px-4 py-2.5 rounded-xl bg-[#1D2B4E] text-white text-xs font-medium flex items-center justify-between gap-2 border-l-4 border-[#FDC62B]">
          <div className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-[#FDC62B] shrink-0" />
            <span>{syncFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncFeedback(null)}
            className="text-white/70 hover:text-white cursor-pointer"
            aria-label="Cerrar mensaje"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="bg-white px-4 py-3.5 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1D2B4E]">Directorio de Usuarios</h3>
              <p className="text-[11px] text-[#686B76] mt-0.5">
                Selecciona cualquier usuario para configurar qué módulos puede ver o editar.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSyncVendedores}
                disabled={isSyncingVendedores}
                className={SECURITY_BTN_OUTLINE}
                title="Sincronizar usuarios comerciales con Nómina"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingVendedores ? 'animate-spin' : ''}`} />
                <span>{isSyncingVendedores ? 'Sincronizando...' : 'Sincronizar Vendedores'}</span>
              </button>
              <button type="button" onClick={() => setIsUserModalOpen(true)} className={SECURITY_BTN_PRIMARY}>
                <Plus className="w-3.5 h-3.5 text-[#FDC62B]" />
                <span>Nuevo Usuario</span>
              </button>
            </div>
          </div>

          <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Buscar usuario por nombre, correo o rol..."
                className={SECURITY_SEARCH_CLASS}
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value)}
                className={`${SECURITY_SELECT_CLASS} w-full sm:w-auto`}
              >
                <option value="ALL">Todos los roles ({usersList.length})</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.nombre}>
                    {r.nombre} ({r.usuarioCount})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={`${SECURITY_TABLE_WRAP} hidden md:block`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE]">
                    <th className={SECURITY_TH}>Usuario</th>
                    <th className={SECURITY_TH}>Correo</th>
                    <th className={SECURITY_TH}>Rol</th>
                    <th className={SECURITY_TH}>Acceso a Módulos</th>
                    <th className={`${SECURITY_TH} text-center`}>Estado</th>
                    <th className={`${SECURITY_TH} text-right`}>Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 px-4 text-center text-[#686B76]">
                        No se encontraron usuarios con ese criterio.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((userItem) => {
                      const isUserAdmin = userItem.roles.some((r) => r.nombre.toUpperCase() === 'ADMIN');
                      const isUserCustom = Boolean(userItem.permisosModulosPersonalizados) && !isUserAdmin;
                      const effectivePerms = isUserCustom
                        ? userItem.permisosModulos || {}
                        : getDefaultModulePermissionsForRoles(userItem.roles.map((r) => r.nombre));
                      const modSummary = summarizeModulePermissions(effectivePerms);
                      const activeModList = ERP_MODULES_CATALOG.filter((m) => Boolean(effectivePerms[m.id]));

                      return (
                        <tr key={userItem.id} className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <UserAvatar nombre={userItem.nombre} apellido={userItem.apellido} />
                              <span className="font-semibold text-[#1D2B4E]">
                                {userItem.nombre} {userItem.apellido}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <div className="font-mono text-[11px] text-[#4A5568]">{userItem.email}</div>
                            <div className="text-[10px] text-[#686B76] mt-0.5">
                              {userItem.sucursal?.nombre || 'Global'}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex flex-wrap gap-1">
                              {userItem.roles.map((rol) => (
                                <RoleBadge key={rol.id} name={rol.nombre} />
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            {isUserAdmin ? (
                              <div className="space-y-1">
                                <PermissionLevelBadge
                                  level="TOTAL"
                                  label={`ACCESO TOTAL (${ERP_MODULES_CATALOG.length}/${ERP_MODULES_CATALOG.length})`}
                                />
                              </div>
                            ) : isUserCustom ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <PermissionLevelBadge
                                    level="PERSONALIZADO"
                                    label={`PERSONALIZADO (${modSummary.total}/${ERP_MODULES_CATALOG.length})`}
                                  />
                                  <PermissionLevelBadge
                                    level="LECTURA"
                                    label={`${modSummary.lectura} LECTURA`}
                                  />
                                  <PermissionLevelBadge
                                    level="ESCRITURA"
                                    label={`${modSummary.escritura} ESCRITURA`}
                                  />
                                </div>
                                {activeModList.length > 0 && (
                                  <p
                                    className="text-[10px] text-[#686B76] max-w-[360px] xl:max-w-[540px] truncate"
                                    title={activeModList
                                      .map(
                                        (m) =>
                                          `${m.nombre} (${effectivePerms[m.id] === 'LECTURA' ? 'Solo ver' : 'Escribir'})`,
                                      )
                                      .join(', ')}
                                  >
                                    {activeModList
                                      .slice(0, 3)
                                      .map(
                                        (m) =>
                                          `${m.nombre} (${effectivePerms[m.id] === 'LECTURA' ? 'Ver' : 'Esc.'})`,
                                      )
                                      .join(', ')}
                                    {activeModList.length > 3 ? ` +${activeModList.length - 3}` : ''}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <PermissionLevelBadge
                                level="ROL"
                                label={`SEGÚN ROL (${modSummary.total}/${ERP_MODULES_CATALOG.length})`}
                              />
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-center whitespace-nowrap">
                            <div className="inline-flex flex-col items-center gap-1">
                              <StatusBadge
                                active={userItem.activo}
                                onClick={() => handleToggleStatus(userItem.id)}
                                title={userItem.activo ? 'Desactivar usuario' : 'Activar usuario'}
                              />
                              {userItem.bloqueado ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-red-200 bg-red-50 text-[11px] font-semibold text-red-700">
                                    <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                                    Bloqueado
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleUnlockUser(userItem.id, userItem.email)}
                                    className={SECURITY_BTN_GHOST}
                                    title="Desbloquear usuario y generar contraseña temporal"
                                  >
                                    <Unlock className="w-3 h-3" />
                                    <span>Desbloquear</span>
                                  </button>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#686B76]">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Normal
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex flex-col items-stretch justify-end gap-1 min-w-[148px]">
                              {!isUserAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickGrantAdmin(userItem)}
                                  disabled={isSubmitLoading}
                                  className="inline-flex items-center gap-1 px-2 py-1.5 bg-[#FEF0C7] hover:bg-[#FDC62B]/40 text-[#1D2B4E] text-[11px] font-semibold rounded-lg border border-[#FDC62B]/70 transition-colors cursor-pointer disabled:opacity-50"
                                  title="Asignar rol ADMIN completo (acceso total a todos los módulos)"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Dar Admin</span>
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setPasswordTargetUser(userItem)}
                                  className={`${SECURITY_BTN_GHOST} whitespace-nowrap`}
                                  title={`Cambiar contraseña de ${userItem.nombre} ${userItem.apellido}`}
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  <span>Cambiar contraseña</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenEditRoles(userItem)}
                                className={`${SECURITY_BTN_GHOST} whitespace-nowrap`}
                                title="Configurar roles y permisos por módulo"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                <span>Roles y Módulos</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="md:hidden space-y-2.5">
            {filteredUsers.length === 0 ? (
              <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-8 text-center text-xs text-[#686B76]">
                No se encontraron usuarios con ese criterio.
              </div>
            ) : (
              filteredUsers.map((userItem) => {
                const isUserAdmin = userItem.roles.some((r) => r.nombre.toUpperCase() === 'ADMIN');
                const isUserCustom = Boolean(userItem.permisosModulosPersonalizados) && !isUserAdmin;
                const effectivePerms = isUserCustom
                  ? userItem.permisosModulos || {}
                  : getDefaultModulePermissionsForRoles(userItem.roles.map((r) => r.nombre));
                const modSummary = summarizeModulePermissions(effectivePerms);
                return (
                  <div key={userItem.id} className="bg-white border border-[#DCE2EC] rounded-xl p-3.5 shadow-2xs space-y-3">
                    <div className="flex items-start gap-2.5">
                      <UserAvatar nombre={userItem.nombre} apellido={userItem.apellido} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#1D2B4E] truncate">
                          {userItem.nombre} {userItem.apellido}
                        </p>
                        <p className="text-[11px] font-mono text-[#4A5568] truncate">{userItem.email}</p>
                        <p className="text-[10px] text-[#686B76]">{userItem.sucursal?.nombre || 'Global'}</p>
                      </div>
                      <StatusBadge
                        active={userItem.activo}
                        onClick={() => handleToggleStatus(userItem.id)}
                        title={userItem.activo ? 'Desactivar usuario' : 'Activar usuario'}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {userItem.roles.map((rol) => (
                        <RoleBadge key={rol.id} name={rol.nombre} />
                      ))}
                      {isUserAdmin ? (
                        <PermissionLevelBadge level="TOTAL" label="ACCESO TOTAL" />
                      ) : isUserCustom ? (
                        <PermissionLevelBadge
                          level="PERSONALIZADO"
                          label={`PERSONALIZADO (${modSummary.total}/${ERP_MODULES_CATALOG.length})`}
                        />
                      ) : (
                        <PermissionLevelBadge
                          level="ROL"
                          label={`SEGÚN ROL (${modSummary.total}/${ERP_MODULES_CATALOG.length})`}
                        />
                      )}
                    </div>
                    {userItem.bloqueado && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-red-200 bg-red-50 text-[11px] font-semibold text-red-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                          Bloqueado
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUnlockUser(userItem.id, userItem.email)}
                          className={SECURITY_BTN_GHOST}
                          title="Desbloquear usuario y generar contraseña temporal"
                        >
                          <Unlock className="w-3 h-3" />
                          <span>Desbloquear</span>
                        </button>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {!isUserAdmin && (
                        <button
                          type="button"
                          onClick={() => handleQuickGrantAdmin(userItem)}
                          disabled={isSubmitLoading}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FEF0C7] hover:bg-[#FDC62B]/40 text-[#1D2B4E] text-[11px] font-semibold rounded-lg border border-[#FDC62B]/70 transition-colors cursor-pointer disabled:opacity-50"
                          title="Asignar rol ADMIN completo (acceso total a todos los módulos)"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Dar Admin</span>
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setPasswordTargetUser(userItem)}
                          className={SECURITY_BTN_GHOST}
                          title={`Cambiar contraseña de ${userItem.nombre} ${userItem.apellido}`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Cambiar contraseña</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenEditRoles(userItem)}
                        className={SECURITY_BTN_GHOST}
                        title="Configurar roles y permisos por módulo"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Roles y Módulos</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === 'passwords' && isAdmin && (
        <AdminChangePasswordsPanel
          users={usersList}
          onPasswordChanged={(message) => {
            setSyncFeedback(message);
            setTimeout(() => setSyncFeedback(null), 7000);
          }}
        />
      )}

      {activeTab === 'company' && <CompanyDocumentProfilePanel />}

      {activeTab === 'matrix' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 w-full">
          <div className="lg:col-span-4 xl:col-span-3 bg-white border border-[#DCE2EC] rounded-xl overflow-hidden flex flex-col shadow-2xs">
            <div className="px-4 py-3 border-b border-[#E5E8EE] flex items-center justify-between bg-[#F8FAFC]">
              <h3 className="text-xs font-semibold text-[#1D2B4E]">Roles</h3>
              <button
                type="button"
                onClick={() => setIsRoleModalOpen(true)}
                className={SECURITY_BTN_GHOST}
              >
                <Plus className="w-3 h-3" />
                <span>Nuevo Rol</span>
              </button>
            </div>

            <div className="divide-y divide-[#E5E8EE] max-h-[calc(100vh-240px)] overflow-y-auto">
              {roles.map((rol) => {
                const isSelected = selectedRole?.id === rol.id;
                const roleMods = getDefaultModulePermissionsForRoles([rol.nombre]);
                const modCount = Object.keys(roleMods).length;

                return (
                  <button
                    key={rol.id}
                    type="button"
                    onClick={() => handleRoleSelect(rol)}
                    className={`w-full px-4 py-3 text-left transition-colors flex items-center justify-between gap-2 group cursor-pointer ${
                      isSelected
                        ? 'bg-[#EEF2F8] border-l-2 border-l-[#FDC62B]'
                        : 'hover:bg-[#F8FAFC] border-l-2 border-l-transparent'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <RoleBadge name={rol.nombre} />
                        <span className="text-[10px] text-[#686B76] tabular-nums">
                          ({rol.usuarioCount})
                        </span>
                      </div>
                      <p className="text-[11px] text-[#686B76] truncate mt-1">
                        {rol.descripcion || ROLE_SUBTITLES[rol.nombre.toUpperCase()] || 'Rol personalizado'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-medium text-[#686B76] tabular-nums">
                        {rol.nombre === 'ADMIN' ? `${ERP_MODULES_CATALOG.length} mód.` : `${modCount} mód.`}
                      </span>
                      {!rol.esSistema && rol.nombre !== 'ADMIN' && (
                        <span
                          onClick={(e) => handleDeleteRole(e, rol.id, rol.nombre)}
                          className="p-1 rounded hover:bg-red-50 text-[#686B76] hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Eliminar rol personalizado"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-8 xl:col-span-9 bg-white border border-[#DCE2EC] rounded-xl p-5 flex flex-col min-w-0 shadow-2xs">
            {selectedRole ? (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E8EE] pb-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-[#1D2B4E]">
                        Rol: {selectedRole.nombre}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          selectedRole.esSistema
                            ? 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]'
                            : 'bg-[#FEF0C7] text-[#1D2B4E] border-[#FDC62B]/70'
                        }`}
                      >
                        {selectedRole.esSistema ? 'Rol base del sistema' : 'Rol personalizado'}
                      </span>
                    </div>
                    <p className="text-xs text-[#686B76] mt-0.5">
                      {selectedRole.descripcion || ROLE_SUBTITLES[selectedRole.nombre.toUpperCase()] || 'Perfil de acceso del ERP'}
                    </p>
                  </div>

                  {!selectedRole.esSistema && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={handleSelectAllPermissions} className={SECURITY_BTN_GHOST}>
                        Marcar todos
                      </button>
                      <button type="button" onClick={handleDeselectAllPermissions} className={SECURITY_BTN_GHOST}>
                        Limpiar
                      </button>
                      <button
                        type="button"
                        onClick={handleSavePermissions}
                        disabled={isSubmitLoading}
                        className={SECURITY_BTN_PRIMARY}
                      >
                        {isSubmitLoading ? (
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Guardar permisos</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {matrixMsg && (
                  <div
                    className={`px-3.5 py-2.5 rounded-lg text-xs border ${
                      matrixMsg.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {matrixMsg.text}
                  </div>
                )}

                {(() => {
                  const assignedUsers = usersList.filter((u) =>
                    u.roles.some((r) => r.id === selectedRole.id),
                  );
                  const availableUsers = usersList.filter(
                    (u) => !u.roles.some((r) => r.id === selectedRole.id),
                  );
                  return (
                    <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#1D2B4E] flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 text-[#1D2B4E]" />
                            <span>
                              Usuarios con el rol {selectedRole.nombre} ({assignedUsers.length})
                            </span>
                          </p>
                          <p className="text-[11px] text-[#686B76] mt-0.5">
                            {selectedRole.nombre === 'ADMIN'
                              ? 'Asigna aquí el rol ADMIN completo a cualquier usuario para otorgarle acceso total y aprobación de cotizaciones.'
                              : 'Agrega o quita personas de este rol, o ajusta sus módulos individuales en 1 clic.'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-white p-2.5 rounded-xl border border-[#DCE2EC]">
                        <select
                          value={roleUserToAssignId}
                          onChange={(e) => setRoleUserToAssignId(e.target.value)}
                          disabled={isAssigningRoleUser || availableUsers.length === 0}
                          className={`${SECURITY_SELECT_CLASS} flex-1`}
                        >
                          <option value="">
                            {availableUsers.length === 0
                              ? 'Todos los usuarios ya tienen este rol'
                              : 'Seleccionar usuario para asignar este rol...'}
                          </option>
                          {availableUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.nombre} {u.apellido} — {u.email} ({u.roles.map((r) => r.nombre).join(', ') || 'Sin rol'})
                            </option>
                          ))}
                        </select>

                        <select
                          value={roleAssignMode}
                          onChange={(e) => setRoleAssignMode(e.target.value as 'AGREGAR' | 'REEMPLAZAR')}
                          disabled={isAssigningRoleUser}
                          className={SECURITY_SELECT_CLASS}
                          title="Elegir si se suma este rol o si reemplaza los roles actuales del usuario"
                        >
                          <option value="REEMPLAZAR">Dejar solo {selectedRole.nombre}</option>
                          <option value="AGREGAR">Agregar a sus roles actuales</option>
                        </select>

                        <button
                          type="button"
                          onClick={handleAssignUserToSelectedRole}
                          disabled={!roleUserToAssignId || isAssigningRoleUser}
                          className={`${SECURITY_BTN_PRIMARY} whitespace-nowrap`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Asignar {selectedRole.nombre}</span>
                        </button>
                      </div>

                      {assignedUsers.length > 0 ? (
                        <div className="border border-[#DCE2EC] rounded-xl grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:gap-px xl:bg-[#E5E8EE] max-h-[300px] overflow-y-auto">
                          {assignedUsers.map((u) => (
                            <div
                              key={u.id}
                              className="bg-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-[#F8FAFC]"
                            >
                              <div className="min-w-0 flex items-start gap-2.5">
                                <UserAvatar nombre={u.nombre} apellido={u.apellido} size="sm" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-[#1D2B4E] truncate">
                                      {u.nombre} {u.apellido}
                                    </span>
                                    {!u.activo && <StatusBadge active={false} />}
                                  </div>
                                  <p className="text-[11px] font-mono text-[#686B76] truncate">
                                    {u.email}
                                    {u.roles.length > 1
                                      ? ` · Roles: ${u.roles.map((r) => r.nombre).join(', ')}`
                                      : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditRoles(u)}
                                  className={SECURITY_BTN_GHOST}
                                  title="Editar roles y accesos por módulo de este usuario"
                                >
                                  <SlidersHorizontal className="w-3 h-3" />
                                  <span>Módulos</span>
                                </button>
                                {u.roles.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveUserFromSelectedRole(
                                        u.id,
                                        `${u.nombre} ${u.apellido}`,
                                      )
                                    }
                                    disabled={isAssigningRoleUser}
                                    className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-red-50 text-red-700 border border-red-200 rounded-md text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                    title={`Quitar rol ${selectedRole.nombre}`}
                                  >
                                    <UserMinus className="w-3 h-3" />
                                    <span>Quitar</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#686B76] px-1">
                          Aún no hay usuarios asignados al rol {selectedRole.nombre}.
                        </p>
                      )}
                    </div>
                  );
                })()}

                {(() => {
                  const defaultRoleMap = getDefaultModulePermissionsForRoles([selectedRole.nombre]);
                  const enabledModules = ERP_MODULES_CATALOG.filter((m) => Boolean(defaultRoleMap[m.id]));
                  return (
                    <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#1D2B4E]">
                            Módulos habilitados por defecto ({enabledModules.length} de {ERP_MODULES_CATALOG.length})
                          </p>
                          <p className="text-[11px] text-[#686B76]">
                            Para personalizar módulos específicos (Sin acceso / Solo ver / Escribir) a una persona, haz clic en &ldquo;Módulos&rdquo; junto al usuario o usa la pestaña Usuarios.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('users')}
                          className={SECURITY_BTN_GHOST}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Ver todos los usuarios</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {enabledModules.length > 0 ? (
                          enabledModules.map((mod) => (
                            <span
                              key={mod.id}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white border border-[#DCE2EC] text-[11px] font-medium text-[#1D2B4E]"
                            >
                              {mod.nombre}
                              <PermissionLevelBadge
                                level={defaultRoleMap[mod.id] === 'LECTURA' ? 'LECTURA' : 'ESCRITURA'}
                              />
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-[#686B76]">
                            Sin módulos predeterminados. Configura sus accesos en la pestaña Usuarios.
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                      Permisos técnicos del rol ({selectedPermIds.length} de {permissions.length})
                    </p>
                    {selectedRole.esSistema && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#686B76]">
                        <Lock className="w-3 h-3" />
                        <span>Perfil base protegido (edita accesos por usuario arriba)</span>
                      </span>
                    )}
                  </div>
                  <div className="border border-[#DCE2EC] rounded-xl grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:gap-px xl:bg-[#E5E8EE] max-h-[420px] overflow-y-auto">
                    {permissions.map((perm) => {
                      const isChecked = selectedPermIds.includes(perm.id);
                      const isReadOnly = Boolean(selectedRole.esSistema);
                      return (
                        <label
                          key={perm.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white ${
                            isReadOnly ? 'bg-[#F8FAFC] cursor-default' : 'hover:bg-[#F8FAFC] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={isReadOnly}
                              onChange={() => !isReadOnly && handlePermissionToggle(perm.id)}
                              className="rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B] disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
                            />
                            <div className="min-w-0">
                              <span className="block font-mono text-xs font-semibold text-[#1D2B4E]">
                                {perm.codigo}
                              </span>
                              {perm.descripcion && (
                                <span className="block text-[11px] text-[#686B76] truncate">
                                  {perm.descripcion}
                                </span>
                              )}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${
                              isChecked
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC]'
                            }`}
                          >
                            {isChecked ? 'Activo' : 'Inactivo'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center p-12 text-xs text-[#686B76]">
                Selecciona un rol de la lista para ver sus detalles.
              </div>
            )}
          </div>
        </div>
      )}

      {isRoleModalOpen && (
        <div className={SECURITY_MODAL_OVERLAY}>
          <div className="bg-white border border-[#DCE2EC] rounded-t-2xl sm:rounded-2xl shadow-xl max-w-sm w-full overflow-hidden">
            <div className="bg-[#1D2B4E] text-white px-5 py-3.5 border-b-2 border-[#FDC62B] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Crear Rol</h3>
                <p className="text-[11px] text-white/75">Define un perfil adicional para tu equipo.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsRoleModalOpen(false);
                  setNewRoleName('');
                  setNewRoleDesc('');
                  setRoleError(null);
                }}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRole} className="p-5 space-y-4">
              {roleError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
                  {roleError}
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#1D2B4E]">Nombre del Rol</label>
                <input
                  type="text"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="Ej. AUXILIAR_BODEGA"
                  className={SECURITY_INPUT_CLASS}
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#1D2B4E]">Descripción (Opcional)</label>
                <input
                  type="text"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Ej. Apoyo operativo en bodega"
                  className={SECURITY_INPUT_CLASS}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
                <button
                  type="button"
                  onClick={() => {
                    setIsRoleModalOpen(false);
                    setNewRoleName('');
                    setNewRoleDesc('');
                    setRoleError(null);
                  }}
                  className={SECURITY_BTN_OUTLINE}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitLoading || newRoleName.trim() === ''}
                  className={SECURITY_BTN_PRIMARY}
                >
                  {isSubmitLoading ? 'Guardando...' : 'Crear Rol'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 lg:p-5 bg-[#1D2B4E]/55 backdrop-blur-[2px]">
          <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-xl w-full h-[94vh] flex flex-col overflow-hidden">
            <div className="bg-[#1D2B4E] text-white px-6 py-4 border-b-2 border-[#FDC62B] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-white/10 text-[#FDC62B] flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Nuevo Usuario</h3>
                  <p className="text-[11px] text-white/75">
                    Registra las credenciales, asigna un rol base y define los módulos permitidos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsUserModalOpen(false);
                  setCreatePersonalized(false);
                  setCreateModulePerms({});
                  reset();
                }}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit(onSubmitUser, (errs) => console.log('Errores de validación:', errs))}
              className="flex-1 flex flex-col min-h-0"
            >
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                {modalError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-[#1D2B4E]">Nombre</label>
                    <input
                      type="text"
                      {...register('nombre')}
                      placeholder="Ej. Juan"
                      className={`${SECURITY_INPUT_CLASS} ${errors.nombre ? 'border-red-400' : ''}`}
                    />
                    {errors.nombre && <p className="text-[11px] text-red-600">{errors.nombre.message}</p>}
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-[#1D2B4E]">Apellido</label>
                    <input
                      type="text"
                      {...register('apellido')}
                      placeholder="Ej. Pérez"
                      className={`${SECURITY_INPUT_CLASS} ${errors.apellido ? 'border-red-400' : ''}`}
                    />
                    {errors.apellido && <p className="text-[11px] text-red-600">{errors.apellido.message}</p>}
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-[#1D2B4E]">Correo Electrónico</label>
                    <input
                      type="email"
                      {...register('email')}
                      placeholder="nombre@bmconstrucciones.com"
                      className={`${SECURITY_INPUT_CLASS} ${errors.email ? 'border-red-400' : ''}`}
                    />
                    {errors.email && <p className="text-[11px] text-red-600">{errors.email.message}</p>}
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-[#1D2B4E]">Contraseña Temporal</label>
                    <input
                      type="password"
                      {...register('password')}
                      placeholder="Mínimo 6 caracteres"
                      className={`${SECURITY_INPUT_CLASS} ${errors.password ? 'border-red-400' : ''}`}
                    />
                    {errors.password && <p className="text-[11px] text-red-600">{errors.password.message}</p>}
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#E5E8EE] pt-4">
                  <div className="flex items-baseline justify-between">
                    <label className="text-xs font-semibold text-[#1D2B4E]">
                      Rol base ({roles.length} disponibles)
                    </label>
                    <span className="text-[11px] text-[#686B76]">Selecciona al menos uno</span>
                  </div>
                  <div className="border border-[#DCE2EC] rounded-xl p-2.5 bg-[#F8FAFC] grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                    {roles.map((rol) => {
                      const isChecked = watchedCreateRoleIds.includes(rol.id);
                      const subtitle =
                        rol.descripcion || ROLE_SUBTITLES[rol.nombre.toUpperCase()] || 'Rol personalizado';
                      return (
                        <label
                          key={rol.id}
                          className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                            isChecked
                              ? 'bg-white border-[#1D2B4E] shadow-2xs ring-1 ring-[#FDC62B]/40'
                              : 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/40'
                          }`}
                        >
                          <input
                            type="checkbox"
                            value={rol.id}
                            {...register('roles')}
                            className="mt-0.5 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B] cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="block text-[11px] font-semibold text-[#1D2B4E] leading-tight truncate">
                              {rol.nombre}
                            </span>
                            <span className="block text-[10px] text-[#686B76] truncate mt-0.5">
                              {subtitle}
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  {errors.roles && <p className="text-[11px] text-red-600">{errors.roles.message}</p>}
                </div>

                <div className="border-t border-[#E5E8EE] pt-4">
                  <ModulePermissionsMatrix
                    personalized={createPersonalized}
                    onPersonalizedChange={setCreatePersonalized}
                    value={createModulePerms}
                    onChange={setCreateModulePerms}
                    selectedRoleNames={createSelectedRoleNames}
                    disabled={isSubmitLoading}
                    expanded
                  />
                </div>
              </div>

              <div className="px-6 py-3.5 border-t border-[#E5E8EE] bg-[#F8FAFC] flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsUserModalOpen(false);
                    setCreatePersonalized(false);
                    setCreateModulePerms({});
                    reset();
                  }}
                  className={SECURITY_BTN_OUTLINE}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={isSubmitLoading} className={SECURITY_BTN_PRIMARY}>
                  {isSubmitLoading ? (
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Registrar Usuario</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {passwordTargetUser && isAdmin && (
        <AdminChangePasswordModal
          user={passwordTargetUser}
          onClose={() => setPasswordTargetUser(null)}
          onSuccess={(message) => {
            setPasswordTargetUser(null);
            setSyncFeedback(message);
            setTimeout(() => setSyncFeedback(null), 7000);
          }}
        />
      )}

      {unlockedPassword && (
        <div className={SECURITY_MODAL_OVERLAY}>
          <div className="bg-white border border-[#DCE2EC] rounded-t-2xl sm:rounded-2xl shadow-xl max-w-sm w-full overflow-hidden">
            <div className="bg-[#1D2B4E] text-white px-5 py-3.5 border-b-2 border-[#FDC62B]">
              <h3 className="text-sm font-bold">Usuario Desbloqueado</h3>
              <p className="text-[11px] text-white/75 mt-0.5">{unlockedUserEmail}</p>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-[#4A5568] leading-relaxed">
                Entrega esta contraseña temporal al colaborador. El sistema solicitará cambiarla en su próximo inicio de sesión.
              </p>

              <div className="bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl px-3.5 py-2.5 flex items-center justify-between font-mono">
                <span className="text-sm font-bold text-[#1D2B4E] tracking-wider">
                  {unlockedPassword}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(unlockedPassword);
                    alert('Contraseña temporal copiada al portapapeles.');
                  }}
                  className="p-1.5 rounded-md border border-[#DCE2EC] bg-white hover:bg-[#EEF2F8] text-[#1D2B4E] cursor-pointer"
                  title="Copiar contraseña"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setUnlockedPassword(null)}
                className={`${SECURITY_BTN_PRIMARY} w-full`}
              >
                Aceptar y Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {isEditRolesModalOpen && userToEditRoles && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 lg:p-5 bg-[#1D2B4E]/55 backdrop-blur-[2px]">
          <div className="bg-white border border-[#DCE2EC] rounded-xl shadow-xl w-full h-[94vh] flex flex-col overflow-hidden">
            <div className="bg-[#1D2B4E] text-white px-6 py-4 border-b-2 border-[#FDC62B] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar nombre={userToEditRoles.nombre} apellido={userToEditRoles.apellido} />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">
                    Permisos de {userToEditRoles.nombre} {userToEditRoles.apellido}
                  </h3>
                  <p className="text-[11px] text-white/75 font-mono mt-0.5 truncate">{userToEditRoles.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsEditRolesModalOpen(false);
                  setUserToEditRoles(null);
                  setEditRolesError(null);
                }}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {editRolesError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{editRolesError}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1D2B4E]">Rol base asignado</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {roles.find((r) => r.nombre.toUpperCase() === 'ADMIN') && (
                      <button
                        type="button"
                        onClick={() => {
                          const adminRol = roles.find((r) => r.nombre.toUpperCase() === 'ADMIN');
                          if (!adminRol) return;
                          setEditingRoleIds([adminRol.id]);
                          setEditingPersonalized(false);
                          setEditRolesError(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FEF0C7] hover:bg-[#FDC62B]/40 text-[#1D2B4E] border border-[#FDC62B]/70 text-[11px] font-semibold cursor-pointer"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>Perfil Admin completo</span>
                      </button>
                    )}
                    {roles.find((r) => r.nombre.toUpperCase() === 'GERENTE') && (
                      <button
                        type="button"
                        onClick={() => {
                          const gerenteRol = roles.find((r) => r.nombre.toUpperCase() === 'GERENTE');
                          if (!gerenteRol) return;
                          setEditingRoleIds([gerenteRol.id]);
                          setEditingPersonalized(false);
                          setEditingModulePerms(getDefaultModulePermissionsForRoles(['GERENTE']));
                          setEditRolesError(null);
                        }}
                        className={SECURITY_BTN_GHOST}
                      >
                        Perfil Gerente
                      </button>
                    )}
                  </div>
                </div>
                <div className="border border-[#DCE2EC] rounded-xl p-2.5 bg-[#F8FAFC] grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                  {roles.map((rol) => {
                    const isChecked = editingRoleIds.includes(rol.id);
                    const subtitle =
                      rol.descripcion || ROLE_SUBTITLES[rol.nombre.toUpperCase()] || 'Rol personalizado';
                    return (
                      <label
                        key={rol.id}
                        className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                          isChecked
                            ? 'bg-white border-[#1D2B4E] shadow-2xs ring-1 ring-[#FDC62B]/40'
                            : 'bg-white border-[#DCE2EC] hover:border-[#1D2B4E]/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleEditRole(rol.id)}
                          className="mt-0.5 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B] cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="block text-[11px] font-semibold text-[#1D2B4E] leading-tight truncate">
                            {rol.nombre}
                          </span>
                          <span className="block text-[10px] text-[#686B76] truncate mt-0.5">
                            {subtitle}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#E5E8EE] pt-4">
                <ModulePermissionsMatrix
                  personalized={editingPersonalized}
                  onPersonalizedChange={setEditingPersonalized}
                  value={editingModulePerms}
                  onChange={setEditingModulePerms}
                  selectedRoleNames={editSelectedRoleNames}
                  disabled={isSubmitLoading}
                  expanded
                />
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#E5E8EE] bg-[#F8FAFC] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsEditRolesModalOpen(false);
                  setUserToEditRoles(null);
                  setEditRolesError(null);
                }}
                className={SECURITY_BTN_OUTLINE}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveUserRoles}
                disabled={isSubmitLoading}
                className={SECURITY_BTN_PRIMARY}
              >
                {isSubmitLoading ? (
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Guardar Permisos</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
