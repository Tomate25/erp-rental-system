/** @vitest-environment jsdom */
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminChangePasswordModal } from './AdminChangePasswordModal';

const mocks = vi.hoisted(() => ({
  adminChangeUserPassword: vi.fn(),
}));

vi.mock('../services/security.api', () => ({
  adminChangeUserPassword: mocks.adminChangeUserPassword,
}));

const user = {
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

async function renderModal() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <AdminChangePasswordModal user={user} onClose={() => undefined} onSuccess={() => undefined} />,
    );
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

async function fillAndSubmit(password: string, confirmPassword: string) {
  const passwordInput = container?.querySelector('#admin-new-password') as HTMLInputElement;
  const confirmInput = container?.querySelector('#admin-confirm-password') as HTMLInputElement;
  const form = container?.querySelector('form') as HTMLFormElement;

  await act(async () => {
    setInputValue(passwordInput, password);
    setInputValue(confirmInput, confirmPassword);
  });

  await act(async () => {
    form.requestSubmit();
  });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('AdminChangePasswordModal', () => {
  beforeEach(() => {
    mocks.adminChangeUserPassword.mockReset();
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
  });

  it('muestra y oculta la nueva contraseña', async () => {
    await renderModal();
    const input = container?.querySelector('#admin-new-password') as HTMLInputElement;
    const toggle = container?.querySelector(
      'button[aria-label="Mostrar contraseña"]',
    ) as HTMLButtonElement;

    expect(input.type).toBe('password');
    await act(async () => {
      toggle.click();
    });
    expect(input.type).toBe('text');
  });

  it('rechaza confirmación no coincidente y no llama al API', async () => {
    await renderModal();
    await fillAndSubmit('Abcdef1!', 'Abcdef1?');

    expect(container?.textContent).toContain('Las contraseñas no coinciden');
    expect(mocks.adminChangeUserPassword).not.toHaveBeenCalled();
  });

  it('guarda una contraseña válida', async () => {
    mocks.adminChangeUserPassword.mockResolvedValue({
      success: true,
      message: 'La contraseña del usuario ha sido actualizada con éxito.',
    });
    const onSuccess = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <AdminChangePasswordModal user={user} onClose={() => undefined} onSuccess={onSuccess} />,
      );
    });

    await fillAndSubmit('Abcdef1!', 'Abcdef1!');

    expect(mocks.adminChangeUserPassword).toHaveBeenCalledWith(user.id, {
      newPassword: 'Abcdef1!',
      confirmPassword: 'Abcdef1!',
    });
    expect(onSuccess).toHaveBeenCalled();
  });
});
