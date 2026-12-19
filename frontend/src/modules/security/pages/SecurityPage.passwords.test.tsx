/** @vitest-environment jsdom */
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SecurityPage } from './SecurityPage';

const mocks = vi.hoisted(() => ({
  currentUser: {} as Record<string, unknown>,
  getRoles: vi.fn(),
  getPermissions: vi.fn(),
  getUsers: vi.fn(),
}));

vi.mock('../../../shared/utils/auth-storage', () => ({
  getStoredUser: () => mocks.currentUser,
}));

vi.mock('../services/security.api', () => ({
  getRoles: mocks.getRoles,
  getPermissions: mocks.getPermissions,
  getUsers: mocks.getUsers,
  updateRolePermissions: vi.fn(),
  assignUserToRole: vi.fn(),
  removeUserFromRole: vi.fn(),
  createUser: vi.fn(),
  toggleUserStatus: vi.fn(),
  createRole: vi.fn(),
  deleteRole: vi.fn(),
  unlockUser: vi.fn(),
  updateUserModulePermissions: vi.fn(),
  syncVendedores: vi.fn(),
  adminChangeUserPassword: vi.fn(),
}));

vi.mock('../../../shared/components/CompanyDocumentProfilePanel', () => ({
  CompanyDocumentProfilePanel: () => <div>Datos de documentos</div>,
}));

const sampleUser = {
  id: '11111111-1111-1111-1111-111111111111',
  empresaId: 'empresa-a',
  email: 'ana@empresa.com',
  nombre: 'Ana',
  apellido: 'Ruiz',
  activo: true,
  bloqueado: false,
  intentosFallidos: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  roles: [{ id: 'rol-op', nombre: 'OPERACIONES' }],
};

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function renderPage() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<SecurityPage />);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

describe('SecurityPage — apartado Cambiar Contraseñas', () => {
  beforeEach(() => {
    mocks.getRoles.mockResolvedValue([
      {
        id: 'rol-admin',
        nombre: 'ADMIN',
        permisos: [],
        usuarioCount: 1,
      },
    ]);
    mocks.getPermissions.mockResolvedValue([]);
    mocks.getUsers.mockResolvedValue([sampleUser]);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
  });

  it('muestra la pestaña y la acción de cambiar contraseña solo para ADMIN', async () => {
    mocks.currentUser = { roles: ['ADMIN'] };
    await renderPage();

    const html = container?.textContent || '';
    expect(html).toContain('Cambiar Contraseñas');
    expect(html).toContain('Cambiar contraseña');
  });

  it('oculta el apartado de cambio de contraseñas a un usuario no-ADMIN', async () => {
    mocks.currentUser = {
      roles: ['GERENTE'],
      permisosModulosPersonalizados: true,
      permisosModulos: { security: 'ESCRITURA' },
    };
    await renderPage();

    const html = container?.textContent || '';
    expect(html).not.toContain('Cambiar Contraseñas');
    expect(html).not.toContain('Cambiar contraseña');
  });
});
