import React, { useMemo, useState } from 'react';
import { KeyRound, Search } from 'lucide-react';
import type { UserDetail } from '../types/security.types';
import { AdminChangePasswordModal } from './AdminChangePasswordModal';
import { RoleBadge, StatusBadge, UserAvatar } from './securityUi';
import { SECURITY_SEARCH_CLASS, SECURITY_TABLE_WRAP, SECURITY_TH } from './securityUiTokens';

interface AdminChangePasswordsPanelProps {
  users: UserDetail[];
  onPasswordChanged: (message: string) => void;
}

export const AdminChangePasswordsPanel: React.FC<AdminChangePasswordsPanelProps> = ({
  users,
  onPasswordChanged,
}) => {
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserDetail | null>(null);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((userItem) => {
      const fullName = `${userItem.nombre} ${userItem.apellido}`.toLowerCase();
      const rolesTxt = userItem.roles.map((r) => r.nombre.toLowerCase()).join(' ');
      return (
        fullName.includes(q) ||
        userItem.email.toLowerCase().includes(q) ||
        rolesTxt.includes(q)
      );
    });
  }, [search, users]);

  return (
    <div className="space-y-4">
      <div className="bg-white px-4 py-3.5 rounded-xl border border-[#DCE2EC] shadow-2xs">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#1D2B4E]">Cambiar Contraseñas</h3>
            <p className="text-[11px] text-[#686B76] mt-0.5">
              Busca un usuario y asigna una nueva contraseña. Esta acción está reservada al
              administrador del sistema.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white px-4 py-3 rounded-xl border border-[#DCE2EC] shadow-2xs">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#686B76] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar usuario por nombre, correo o rol..."
            className={SECURITY_SEARCH_CLASS}
          />
        </div>
      </div>

      <div className={SECURITY_TABLE_WRAP}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E5E8EE]">
                <th className={SECURITY_TH}>Usuario</th>
                <th className={SECURITY_TH}>Correo</th>
                <th className={SECURITY_TH}>Rol</th>
                <th className={`${SECURITY_TH} text-center`}>Estado</th>
                <th className={`${SECURITY_TH} text-right`}>Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE] text-[#1D2B4E]">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-[#686B76]">
                    No se encontraron usuarios con ese criterio.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((userItem) => (
                  <tr key={userItem.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar nombre={userItem.nombre} apellido={userItem.apellido} size="sm" />
                        <span className="font-semibold text-[#1D2B4E]">
                          {userItem.nombre} {userItem.apellido}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#4A5568] whitespace-nowrap">
                      {userItem.email}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {userItem.roles.map((rol) => (
                          <RoleBadge key={rol.id} name={rol.nombre} />
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-center whitespace-nowrap">
                      <StatusBadge active={userItem.activo} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedUser(userItem)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1D2B4E] hover:bg-[#14203C] text-white text-[11px] font-semibold rounded-lg transition-colors cursor-pointer"
                        title={`Cambiar contraseña de ${userItem.nombre} ${userItem.apellido}`}
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#FDC62B]" />
                        <span>Cambiar contraseña</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedUser && (
        <AdminChangePasswordModal
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
          onSuccess={(message) => {
            setSelectedUser(null);
            onPasswordChanged(message);
          }}
        />
      )}
    </div>
  );
};
