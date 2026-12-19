import React, { useMemo, useState } from 'react';
import { KeyRound, Search } from 'lucide-react';
import type { UserDetail } from '../types/security.types';
import { AdminChangePasswordModal } from './AdminChangePasswordModal';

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
      <div className="bg-white px-4 py-3.5 rounded-xl border border-slate-200">
        <h3 className="text-xs font-semibold text-slate-900">Cambiar Contraseñas</h3>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Busca un usuario y asigna una nueva contraseña. Esta acción está reservada al
          administrador del sistema.
        </p>
      </div>

      <div className="bg-white px-4 py-3 rounded-xl border border-slate-200">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar usuario por nombre, correo o rol..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-slate-400"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px] font-semibold">
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Correo</th>
                <th className="py-3 px-4">Rol</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                    No se encontraron usuarios con ese criterio.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((userItem) => (
                  <tr key={userItem.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {userItem.nombre} {userItem.apellido}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {userItem.email}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {userItem.roles.map((rol) => (
                          <span
                            key={rol.id}
                            className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700"
                          >
                            {rol.nombre}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span className="text-[11px] text-slate-600">
                        {userItem.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedUser(userItem)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 text-[11px] font-semibold rounded-lg border border-slate-300 transition-colors cursor-pointer"
                        title={`Cambiar contraseña de ${userItem.nombre} ${userItem.apellido}`}
                      >
                        <KeyRound className="w-3.5 h-3.5 text-slate-500" />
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
