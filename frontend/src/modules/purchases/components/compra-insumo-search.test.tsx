/** @vitest-environment jsdom */
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Insumo } from '../../insumos/types/insumo.types';
import type { Provider } from '../../providers/types/provider.types';
import { CompraInsumoModal } from './CompraInsumoModal';

const providers: Provider[] = [
  {
    id: 'prov-agr',
    empresaId: 'emp-1',
    nombre: 'Comercial Industrial Agrícola',
    razonSocial: 'Comercial Industrial Agrícola S.A.',
    identificacion: 'J03100001428',
    tipo: 'INSUMOS_Y_REPUESTOS',
    condicionPago: 'CONTADO',
    plazoCreditoDias: 0,
    activo: true,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  {
    id: 'prov-maq',
    empresaId: 'emp-1',
    nombre: 'Maquinter',
    identificacion: 'J08100009999',
    tipo: 'MAQUINARIA_EXTERNA',
    condicionPago: 'CREDITO',
    plazoCreditoDias: 45,
    activo: true,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
];

const insumos: Insumo[] = [
  {
    id: 'ins-broca',
    empresaId: 'emp-1',
    codigo: 'FER-01',
    nombre: 'Broca para madera de 1/4"',
    descripcion: 'Referencia Bosch 2608',
    categoria: 'FERRETERIA',
    unidadMedida: 'UNIDAD',
    stockActual: 4,
    stockMinimo: 1,
    costoUnitario: 52.19,
    costoIncluyeIva: true,
    aplicaIva: true,
    activo: true,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  {
    id: 'ins-aceite',
    empresaId: 'emp-1',
    codigo: 'LUB-15',
    nombre: 'Aceite hidráulico 15W40',
    descripcion: 'Galón para sistema hidráulico',
    categoria: 'LUBRICANTES',
    unidadMedida: 'GALON',
    stockActual: 10,
    stockMinimo: 2,
    costoUnitario: 450,
    costoIncluyeIva: true,
    aplicaIva: true,
    activo: true,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
];

let root: Root | null = null;

function setNativeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function renderModal(onClose = vi.fn()) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <CompraInsumoModal
        isOpen
        onClose={onClose}
        onSuccess={() => undefined}
        providers={providers}
        insumos={insumos}
      />,
    );
  });
  return onClose;
}

function catalogDialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-catalog-search]');
}

async function search(label: string, text: string) {
  if (!catalogDialog()) {
    const trigger = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    if (!trigger) throw new Error(`No está el buscador ${label}`);
    await act(async () => {
      trigger.click();
    });
  }
  const input = catalogDialog()?.querySelector<HTMLInputElement>('input[aria-label="Texto de búsqueda"]');
  if (!input) throw new Error(`La ventana de ${label} no tiene buscador`);
  await act(async () => {
    setNativeValue(input, text);
  });
  return input;
}

function optionTexts(): string[] {
  return [...document.querySelectorAll('[data-catalog-option]')].map((node) => node.textContent || '');
}

async function chooseOption(text: string) {
  const option = [...document.querySelectorAll<HTMLButtonElement>('[data-catalog-option]')].find((node) =>
    (node.textContent || '').includes(text),
  );
  if (!option) throw new Error(`No está la opción ${text}. Opciones: ${optionTexts().join(' | ')}`);
  await act(async () => {
    option.click();
  });
}

function triggerText(label: string): string {
  return document.querySelector(`button[aria-label="${label}"]`)?.textContent || '';
}

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.innerHTML = '';
});

describe('buscadores del modal de compra', () => {
  it('filtra proveedores por texto y permite elegir uno o el manual', async () => {
    await renderModal();

    await search('Buscar proveedor', 'J03100001428');
    const proveedoresVisibles = optionTexts();
    expect(proveedoresVisibles.some((text) => text.includes('Comercial Industrial Agrícola'))).toBe(true);
    expect(proveedoresVisibles.some((text) => text.includes('Maquinter'))).toBe(false);

    expect(catalogDialog()?.getAttribute('role')).toBe('dialog');
    await chooseOption('Comercial Industrial Agrícola');
    expect(catalogDialog()).toBeNull();
    expect(triggerText('Buscar proveedor')).toContain('Comercial Industrial Agrícola');

    await search('Buscar proveedor', 'zzzz');
    expect(optionTexts().some((text) => text.includes('Otro / Manual'))).toBe(true);
    await chooseOption('Otro / Manual');
    expect(document.body.textContent).toContain('Nombre del proveedor');
  });

  it('encuentra el insumo por código, por referencia y por nombre, y lo selecciona', async () => {
    await renderModal();
    const linea = 'Buscar insumo o repuesto, línea 1';

    await search(linea, 'FER-01');
    expect(optionTexts().some((text) => text.includes('Broca para madera'))).toBe(true);
    expect(optionTexts().some((text) => text.includes('Aceite hidráulico'))).toBe(false);
    await chooseOption('Broca para madera');
    expect(catalogDialog()).toBeNull();
    expect(triggerText(linea)).toContain('FER-01');

    await search(linea, 'Bosch 2608');
    expect(optionTexts().some((text) => text.includes('Broca para madera'))).toBe(true);
    expect(optionTexts().some((text) => text.includes('Aceite hidráulico'))).toBe(false);

    await search(linea, 'hidraulico');
    expect(optionTexts().some((text) => text.includes('Aceite hidráulico'))).toBe(true);
    expect(optionTexts().some((text) => text.includes('Broca para madera'))).toBe(false);
    await chooseOption('Aceite hidráulico');
    expect(triggerText(linea)).toContain('LUB-15');
  });

  it('Escape y el botón cerrar cierran solo la ventana, no la compra', async () => {
    const onClose = await renderModal();
    await search('Buscar proveedor', 'Maquinter');
    expect(catalogDialog()).not.toBeNull();

    const cerrar = document.querySelector<HTMLButtonElement>(
      '[data-catalog-search] button[aria-label="Cerrar Buscar proveedor"]',
    );
    await act(async () => {
      cerrar?.click();
    });
    expect(catalogDialog()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    await search('Buscar proveedor', 'Maquinter');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(catalogDialog()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Nueva Compra de Insumos y Repuestos');
  });
});
