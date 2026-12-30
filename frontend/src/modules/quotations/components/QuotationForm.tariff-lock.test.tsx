/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuotationForm } from './QuotationForm';
import { QuotationPrintView } from './QuotationPrintView';
import { EstadoCotizacionValues, type Cotizacion } from '../types/quotation.types';

const mocks = vi.hoisted(() => ({
  createQuotation: vi.fn(),
  updateQuotation: vi.fn(),
  createNewVersion: vi.fn(),
  getQuotationVersions: vi.fn(),
  acceptQuotationOnBehalf: vi.fn(),
  approveInternalQuotation: vi.fn(),
  cancelQuotation: vi.fn(),
  sendQuotationEmail: vi.fn(),
  confirmExternalAvailability: vi.fn(),
  getEquipmentPeriodAvailability: vi.fn(),
  currentUser: {
    id: 'user-admin',
    nombre: 'Administrador Principal',
    roles: [{ nombre: 'ADMIN' }] as Array<{ nombre: string } | string>,
  } as {
    id: string;
    email?: string;
    nombre: string;
    roles: Array<{ nombre: string } | string>;
  },
}));

vi.mock('../services/quotations.api', () => ({
  createQuotation: mocks.createQuotation,
  updateQuotation: mocks.updateQuotation,
  createNewVersion: mocks.createNewVersion,
  getQuotationVersions: mocks.getQuotationVersions,
  acceptQuotationOnBehalf: mocks.acceptQuotationOnBehalf,
  approveInternalQuotation: mocks.approveInternalQuotation,
  cancelQuotation: mocks.cancelQuotation,
  sendQuotationEmail: mocks.sendQuotationEmail,
  confirmExternalAvailability: mocks.confirmExternalAvailability,
}));

vi.mock('../../availability/services/availability.api', () => ({
  getEquipmentPeriodAvailability: mocks.getEquipmentPeriodAvailability,
}));

vi.mock('../../../shared/utils/auth-storage', () => ({
  getStoredUser: () => mocks.currentUser,
}));

vi.mock('../../../shared/hooks/useCompanyProfile', () => ({
  useCompanyProfile: () => null,
}));

const quotationWithCatalogItem = (
  estado = EstadoCotizacionValues.BORRADOR,
  asesorId = 'user-admin',
): Cotizacion => ({
  id: 'cot-tarifa',
  numeroCotizacion: 'COT-0099',
  version: 1,
  estado,
  clienteId: 'cli-1',
  asesorId,
  cliente: {
    id: 'cli-1',
    empresaId: 'emp-1',
    nombre: 'Constructora Norte S.A.',
    whatsappHabilitado: false,
    createdAt: '2026-12-19T00:00:00.000Z',
    updatedAt: '2026-12-19T00:00:00.000Z',
  },
  proyecto: 'Obra Andamios',
  condiciones: 'Condición de pago: CONTADO.',
  validezDias: 15,
  fechaInicioRenta: '2026-12-19T00:00:00.000Z',
  fechaFinRenta: '2027-01-18T00:00:00.000Z',
  descuento: 0,
  subtotal: 331.5,
  iva: 49.73,
  total: 381.23,
  tokenPublico: 'tok-tarifa',
  fechaEmision: '2026-12-19T12:00:00.000Z',
  fechaVence: '2027-01-03T12:00:00.000Z',
  createdAt: '2026-12-19T12:00:00.000Z',
  updatedAt: '2026-12-19T12:00:00.000Z',
  items: [
    {
      equipoId: 'eq-andamio',
      equipo: {
        id: 'eq-andamio',
        descripcion: 'ANDAMIO INDUSTRIAL - 2MTS X 1.20MTS',
        modelo: 'ANDAMIO INDUSTRIAL',
        precioRentaDia: 11.05,
        precioRentaHora: 1.38,
        cantidadDisponible: 20,
      } as any,
      descripcion: 'ANDAMIO INDUSTRIAL - 2MTS X 1.20MTS',
      tipoCobro: 'POR_DIA',
      cantidad: 1,
      dias: 30,
      precioUnitario: 11.05,
      descuento: 0,
      subtotal: 331.5,
      nivelPrecio: 'PRECIO_B',
    },
  ],
});

const quotationWithManualItem = (): Cotizacion => ({
  ...quotationWithCatalogItem(),
  items: [
    {
      descripcion: 'Traslado especial',
      tipoCobro: 'POR_DIA',
      cantidad: 1,
      dias: 1,
      precioUnitario: 500,
      descuento: 0,
      subtotal: 500,
    },
  ],
});

function tariffInputs(container: ParentNode): HTMLInputElement[] {
  return Array.from(container.querySelectorAll('input[aria-label="Tarifa"]'));
}

describe('QuotationForm — bloqueo de tarifa por rol', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getQuotationVersions.mockResolvedValue([]);
    mocks.getEquipmentPeriodAvailability.mockResolvedValue([]);
    mocks.currentUser = {
      id: 'user-admin',
      nombre: 'Administrador Principal',
      roles: [{ nombre: 'ADMIN' }],
    };
  });

  it('deja editable la tarifa de inventario para ADMIN y sin candado', () => {
    const html = renderToStaticMarkup(
      <QuotationForm
        initialData={quotationWithCatalogItem()}
        onCancel={() => {}}
        onSubmitSuccess={() => {}}
      />,
    );

    expect(html).toContain('ANDAMIO INDUSTRIAL');
    expect(html).toMatch(/aria-label="Tarifa"[^>]*value="11.05"|value="11.05"[^>]*aria-label="Tarifa"/);
    expect(html).not.toMatch(/aria-label="Tarifa"[^>]*readOnly|readOnly=""[^>]*aria-label="Tarifa"/);
    expect(html).toContain('Tarifa de esta cotización. No modifica el precio del inventario.');
  });

  it('mantiene bloqueada la tarifa de inventario para un rol COMERCIAL', () => {
    mocks.currentUser = {
      id: 'user-comercial',
      nombre: 'Asesor Comercial',
      roles: [{ nombre: 'COMERCIAL' }],
    };

    const html = renderToStaticMarkup(
      <QuotationForm
        initialData={quotationWithCatalogItem(EstadoCotizacionValues.BORRADOR, 'user-comercial')}
        onCancel={() => {}}
        onSubmitSuccess={() => {}}
      />,
    );

    expect(html).toMatch(/aria-label="Tarifa"[^>]*readOnly|readOnly=""[^>]*aria-label="Tarifa"/);
    expect(html).toContain('lucide-lock');
    expect(html).toContain('cursor-not-allowed');
  });

  it('mantiene editable el ítem manual para un rol no administrador', () => {
    mocks.currentUser = {
      id: 'user-comercial',
      nombre: 'Asesor Comercial',
      roles: [{ nombre: 'COMERCIAL' }],
    };

    const html = renderToStaticMarkup(
      <QuotationForm
        initialData={{ ...quotationWithManualItem(), asesorId: 'user-comercial' }}
        onCancel={() => {}}
        onSubmitSuccess={() => {}}
      />,
    );

    expect(html).toContain('Traslado especial');
    expect(html).toMatch(/aria-label="Tarifa"[^>]*value="500"|value="500"[^>]*aria-label="Tarifa"/);
    expect(html).not.toMatch(/aria-label="Tarifa"[^>]*readOnly|readOnly=""[^>]*aria-label="Tarifa"/);
  });

  it('permite a ADMIN y a carlos.sanchez@rental.com.ni editar tarifas en EN_REVISION y muestra Guardar cambios', () => {
    mocks.currentUser = {
      id: 'user-carlos',
      email: 'carlos.sanchez@rental.com.ni',
      nombre: 'Carlos Juan Sánchez Ríos',
      roles: [{ nombre: 'ADMIN' }],
    };

    const html = renderToStaticMarkup(
      <QuotationForm
        initialData={quotationWithCatalogItem(EstadoCotizacionValues.EN_REVISION, 'user-yessel')}
        onCancel={() => {}}
        onSubmitSuccess={() => {}}
      />,
    );

    expect(html).not.toMatch(/aria-label="Tarifa"[^>]*readOnly|readOnly=""[^>]*aria-label="Tarifa"/);
    expect(html).toContain('Guardar cambios');
    expect(html).toContain('Autorizar Cotización');
  });

  it('mantiene bloqueada la tarifa en EN_REVISION para un rol COMERCIAL distinto', () => {
    mocks.currentUser = {
      id: 'user-yessel',
      email: 'yessel.cerpas@rental.com.ni',
      nombre: 'Yessel Cerpas',
      roles: [{ nombre: 'COMERCIAL' }],
    };

    const html = renderToStaticMarkup(
      <QuotationForm
        initialData={quotationWithCatalogItem(EstadoCotizacionValues.EN_REVISION, 'user-yessel')}
        onCancel={() => {}}
        onSubmitSuccess={() => {}}
      />,
    );

    expect(html).toMatch(/aria-label="Tarifa"[^>]*readOnly|readOnly=""[^>]*aria-label="Tarifa"/);
    expect(html).not.toContain('Guardar cambios');
  });
});

describe('QuotationForm — ADMIN modifica tarifa y recalcula subtotal', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getQuotationVersions.mockResolvedValue([]);
    mocks.getEquipmentPeriodAvailability.mockResolvedValue([]);
    mocks.currentUser = {
      id: 'user-admin',
      nombre: 'Administrador Principal',
      roles: [{ nombre: 'ADMIN' }],
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('recalcula subtotal y resumen financiero al cambiar la tarifa', async () => {
    await act(async () => {
      root.render(
        <QuotationForm
          initialData={quotationWithCatalogItem()}
          onCancel={() => {}}
          onSubmitSuccess={() => {}}
        />,
      );
    });

    const inputs = tariffInputs(container);
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs[0].readOnly).toBe(false);
    expect(container.textContent).toContain('C$ 331.50');

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      setter?.call(inputs[0], '9.5');
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(tariffInputs(container)[0].value).toBe('9.5');
    expect(container.textContent).toContain('C$ 285.00');
    expect(container.textContent).toContain('Resumen Financiero');
  });
});

describe('QuotationPrintView — respeta la tarifa guardada en la cotización', () => {
  it('imprime la tarifa persistida y el subtotal de esa cotización', () => {
    const html = renderToStaticMarkup(
      <QuotationPrintView
        quotation={{
          ...quotationWithCatalogItem(),
          items: [
            {
              ...quotationWithCatalogItem().items![0],
              precioUnitario: 9.5,
              subtotal: 285,
            },
          ],
          subtotal: 285,
          iva: 42.75,
          total: 327.75,
        }}
        onBack={() => {}}
      />,
    );

    expect(html).toContain('C$ 9.50');
    expect(html).toContain('C$ 285.00');
    expect(html).not.toContain('C$ 11.05');
  });
});
