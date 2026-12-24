import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupedProduct, InventorySummary } from '../types/grouped-inventory.types';
import { GroupedInventoryView } from './GroupedInventoryView';
import { EditProductPricingModal } from './EditProductPricingModal';
import { UnitDetailDrawer } from './UnitDetailDrawer';
import type { UnitDetail } from '../types/grouped-inventory.types';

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

  it('muestra familia y modalidad de renta (Día/Hora) editables al perfil de Jairo (inventory: ESCRITURA)', () => {
    mocks.currentUser = {
      roles: ['COMERCIAL', 'OPERACIONES', 'MANTENIMIENTO'],
      permisosModulosPersonalizados: true,
      permisosModulos: { inventory: 'ESCRITURA' },
    };
    const pricingHtml = renderToStaticMarkup(
      <EditProductPricingModal
        product={{
          ...product,
          categoriaId: 'cat-1',
          modalidadRenta: 'DIA_Y_HORA',
          precioHoraA: 20,
        }}
        categories={[{ id: 'cat-1', nombre: 'Compactación' }, { id: 'cat-2', nombre: 'Generadores' }]}
        isOpen
        onClose={() => undefined}
        onUpdated={() => undefined}
      />,
    );
    expect(pricingHtml).toContain('Familia y Modalidad de Renta');
    expect(pricingHtml).toContain('Precios por Día');
    expect(pricingHtml).toContain('Precios por Hora');
    expect(pricingHtml).toContain('Guardar Precios A, B y C');
    expect(pricingHtml).not.toContain('Sin permiso de escritura');
  });
});

describe('UnitDetailDrawer — edición de familia y tarifas por unidad', () => {
  const unitDetail: UnitDetail = {
    id: 'eq-1',
    codigo: '01-01',
    productoNombre: 'Compactadora Masalta',
    marca: 'Masalta',
    modelo: 'MS-100',
    serie: 'SN-1',
    estado: 'DISPONIBLE',
    tipoControl: 'SERIALIZADO',
    categoriaId: 'cat-1',
    familia: 'Compactación',
    modalidadRenta: 'DIA_Y_HORA',
    precioRentaDia: 500,
    precioRentaHora: 70,
    historialMantenimiento: [],
  };

  it('permite editar familia y tarifas día/hora cuando canEdit y onSaveUnitConfig están activos', () => {
    const html = renderToStaticMarkup(
      <UnitDetailDrawer
        unit={unitDetail}
        categories={[{ id: 'cat-1', nombre: 'Compactación' }, { id: 'cat-2', nombre: 'Generadores' }]}
        isOpen
        canEdit
        onClose={() => undefined}
        onSaveUnitConfig={async () => undefined}
        onEditFullUnit={() => undefined}
      />,
    );
    expect(html).toContain('Familia y Tarifas de esta Unidad (Día / Hora)');
    expect(html).toContain('Guardar Familia y Tarifas');
    expect(html).toContain('Editar ficha completa');
  });

  it('oculta los controles de edición cuando canEdit es false', () => {
    const html = renderToStaticMarkup(
      <UnitDetailDrawer
        unit={unitDetail}
        categories={[{ id: 'cat-1', nombre: 'Compactación' }]}
        isOpen
        canEdit={false}
        onClose={() => undefined}
        onSaveUnitConfig={async () => undefined}
      />,
    );
    expect(html).not.toContain('Guardar Familia y Tarifas');
    expect(html).not.toContain('Editar ficha completa');
  });
});
