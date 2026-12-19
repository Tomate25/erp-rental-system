import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupedProduct, InventorySummary } from '../types/grouped-inventory.types';
import { GroupedInventoryView } from './GroupedInventoryView';
import { EditProductPricingModal } from './EditProductPricingModal';

const mocks = vi.hoisted(() => ({
  currentUser: {} as Record<string, unknown>,
}));

vi.mock('../../../shared/utils/auth-storage', () => ({
  getStoredUser: () => mocks.currentUser,
}));

const summary: InventorySummary = {
  totalUnidades: 3,
  porcentajeOcupacion: 66.7,
  unidadesDisponibles: 1,
  unidadesAlquiladas: 2,
  unidadesReservadas: 0,
  unidadesEnReparacion: 0,
  unidadesBaja: 0,
};

const product: GroupedProduct = {
  productoId: 'prod-01',
  nombre: 'Compactadora Masalta',
  familia: 'Compactación',
  marca: 'Masalta',
  tarifa: 'DIA',
  tipoControl: 'SERIALIZADO',
  total: 3,
  porEstado: { DISPONIBLE: 1, ALQUILADO: 2, RESERVADO: 0, EN_REPARACION: 0, BAJA: 0 },
  porcentajeRentado: 66.7,
  porcentajeOcupacion: 66.7,
  precioDiaA: 120,
};

const renderView = () =>
  renderToStaticMarkup(
    <GroupedInventoryView
      mockData={{
        products: [product],
        summary,
        unitsMap: {},
      }}
    />,
  );

describe('GroupedInventoryView — permisos de escritura', () => {
  beforeEach(() => {
    mocks.currentUser = {};
  });

  it('muestra Nuevo Producto y Carga Masiva para ADMIN', () => {
    mocks.currentUser = { roles: ['ADMIN'] };
    const html = renderView();
    expect(html).toContain('Nuevo Producto');
    expect(html).toContain('Carga Masiva');
    expect(html).toContain('Precios A/B/C');
    expect(html).not.toContain('Consulta Operativa');
  });

  it('muestra acciones de escritura a un no-ADMIN con inventory: ESCRITURA personalizado', () => {
    mocks.currentUser = {
      roles: ['COMERCIAL'],
      permisosModulosPersonalizados: true,
      permisosModulos: { inventory: 'ESCRITURA' },
    };
    const html = renderView();
    expect(html).toContain('Nuevo Producto');
    expect(html).toContain('Carga Masiva');
    expect(html).toContain('Precios A/B/C');
    expect(html).toContain('Unidad');
    expect(html).not.toContain('Consulta Operativa');
  });

  it('mantiene Consulta Operativa para inventory: LECTURA y roles heredados', () => {
    mocks.currentUser = {
      roles: ['OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: { inventory: 'LECTURA' },
    };
    const lecturaHtml = renderView();
    expect(lecturaHtml).toContain('Consulta Operativa');
    expect(lecturaHtml).not.toContain('Nuevo Producto');
    expect(lecturaHtml).not.toContain('Carga Masiva');
    expect(lecturaHtml).not.toContain('Precios A/B/C');

    mocks.currentUser = {
      roles: ['MANTENIMIENTO'],
      permisosModulosPersonalizados: false,
    };
    const inheritedHtml = renderView();
    expect(inheritedHtml).toContain('Consulta Operativa');
    expect(inheritedHtml).not.toContain('Nuevo Producto');
    expect(inheritedHtml).not.toContain('Carga Masiva');
  });
});

describe('EditProductPricingModal — permiso de escritura', () => {
  it('habilita Guardar Precios para escritura personalizada y lo bloquea en solo lectura', () => {
    mocks.currentUser = {
      roles: ['OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: { inventory: 'ESCRITURA' },
    };
    const writeHtml = renderToStaticMarkup(
      <EditProductPricingModal
        product={product}
        isOpen
        onClose={() => undefined}
        onUpdated={() => undefined}
      />,
    );
    expect(writeHtml).toContain('Guardar Precios A, B y C');
    expect(writeHtml).not.toContain('Sin permiso de escritura');

    mocks.currentUser = {
      roles: ['OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: { inventory: 'LECTURA' },
    };
    const readHtml = renderToStaticMarkup(
      <EditProductPricingModal
        product={product}
        isOpen
        onClose={() => undefined}
        onUpdated={() => undefined}
      />,
    );
    expect(readHtml).toContain('Sin permiso de escritura');
    expect(readHtml).toContain('Requiere permiso de escritura en Inventario para guardar cambios.');
  });
});
