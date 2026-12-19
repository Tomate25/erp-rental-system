/** @vitest-environment jsdom */
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryPage } from './InventoryPage';

const mocks = vi.hoisted(() => ({
  currentUser: {} as Record<string, unknown>,
  getEquipments: vi.fn(),
  getCategories: vi.fn(),
  getBrands: vi.fn(),
}));

vi.mock('../../../shared/utils/auth-storage', () => ({
  getStoredUser: () => mocks.currentUser,
}));

vi.mock('../services/inventory.api', () => ({
  getEquipments: mocks.getEquipments,
  getCategories: mocks.getCategories,
  createCategory: vi.fn(),
  deleteCategory: vi.fn(),
  getBrands: mocks.getBrands,
  createBrand: vi.fn(),
  deleteBrand: vi.fn(),
}));

vi.mock('../components/GroupedInventoryView', () => ({
  GroupedInventoryView: () => <div>Vista agrupada</div>,
}));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function renderPage() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<InventoryPage />);
  });
}

async function openTab(label: string) {
  const button = Array.from(container?.querySelectorAll('button') || []).find((el) =>
    (el.textContent || '').includes(label),
  );
  if (!button) throw new Error(`No está la pestaña ${label}`);
  await act(async () => {
    button.click();
  });
}

describe('InventoryPage — catálogos según permiso de escritura', () => {
  beforeEach(() => {
    mocks.getEquipments.mockResolvedValue([]);
    mocks.getCategories.mockResolvedValue([{ id: 'cat-1', nombre: 'Compactación' }]);
    mocks.getBrands.mockResolvedValue([{ id: 'br-1', nombre: 'Masalta' }]);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
  });

  it('permite crear y eliminar categorías/marcas con inventory: ESCRITURA personalizado', async () => {
    mocks.currentUser = {
      roles: ['MANTENIMIENTO'],
      permisosModulosPersonalizados: true,
      permisosModulos: { inventory: 'ESCRITURA' },
    };
    await renderPage();
    await openTab('Categorías');

    expect(container?.textContent).toContain('Nueva Categoría');
    expect(container?.textContent).toContain('Registrar Categoría');
    expect(container?.querySelector('[aria-label="Eliminar categoría Compactación"]')).not.toBeNull();
    expect(container?.textContent).toContain('Registrar Equipo');

    await openTab('Marcas');
    expect(container?.textContent).toContain('Nueva Marca');
    expect(container?.querySelector('[aria-label="Eliminar marca Masalta"]')).not.toBeNull();
  });

  it('mantiene modo consulta en catálogos para LECTURA y roles heredados', async () => {
    mocks.currentUser = {
      roles: ['OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: { inventory: 'LECTURA' },
    };
    await renderPage();
    await openTab('Categorías');

    expect(container?.textContent).toContain('Modo Consulta');
    expect(container?.textContent).not.toContain('Nueva Categoría');
    expect(container?.querySelector('[aria-label="Eliminar categoría Compactación"]')).toBeNull();
    expect(container?.textContent).not.toContain('Registrar Equipo');

    await openTab('Marcas');
    expect(container?.textContent).toContain('Modo Consulta');
    expect(container?.textContent).not.toContain('Nueva Marca');
    expect(container?.querySelector('[aria-label="Eliminar marca Masalta"]')).toBeNull();
  });

  it('mantiene acceso total de catálogo para ADMIN', async () => {
    mocks.currentUser = { roles: ['ADMIN'] };
    await renderPage();
    await openTab('Categorías');
    expect(container?.textContent).toContain('Nueva Categoría');
    expect(container?.querySelector('[aria-label="Eliminar categoría Compactación"]')).not.toBeNull();
  });
});
