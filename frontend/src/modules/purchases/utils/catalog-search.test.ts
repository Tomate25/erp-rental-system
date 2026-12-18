import { describe, expect, it } from 'vitest';
import type { Insumo } from '../../insumos/types/insumo.types';
import type { Provider } from '../../providers/types/provider.types';
import {
  insumoSearchHaystack,
  matchesAllTerms,
  providerSearchHaystack,
} from './catalog-search';

const proveedores: Provider[] = [
  {
    id: 'prov-agr',
    empresaId: 'emp-1',
    nombre: 'Comercial Industrial Agrícola',
    razonSocial: 'Comercial Industrial Agrícola S.A.',
    identificacion: 'J03100001428',
    telefono: '2255-1000',
    contacto: 'María López',
    tipo: 'INSUMOS_Y_REPUESTOS',
    activo: true,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  {
    id: 'prov-maq',
    empresaId: 'emp-1',
    nombre: 'Maquinter',
    razonSocial: 'Maquinarias del Norte',
    identificacion: 'J08100009999',
    email: 'ventas@maquinter.com',
    tipo: 'MAQUINARIA_EXTERNA',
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
    descripcion: 'Referencia Bosch 2608. Parte 1/4 pulgada',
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
    proveedor: { id: 'prov-agr', nombre: 'Comercial Industrial Agrícola' },
    activo: true,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
];

function foundProviders(query: string) {
  return proveedores
    .filter((provider) => matchesAllTerms(providerSearchHaystack(provider), query))
    .map((provider) => provider.id);
}

function foundInsumos(query: string) {
  return insumos
    .filter((insumo) => matchesAllTerms(insumoSearchHaystack(insumo), query))
    .map((insumo) => insumo.id);
}

describe('búsqueda de catálogo en la compra de insumos', () => {
  it('encuentra proveedor por nombre, razón social, identificación, contacto o teléfono', () => {
    expect(foundProviders('agrícola')).toEqual(['prov-agr']);
    expect(foundProviders('AGRICOLA')).toEqual(['prov-agr']);
    expect(foundProviders('J03100001428')).toEqual(['prov-agr']);
    expect(foundProviders('maría lópez')).toEqual(['prov-agr']);
    expect(foundProviders('2255')).toEqual(['prov-agr']);
    expect(foundProviders('maquinter.com')).toEqual(['prov-maq']);
    expect(foundProviders('maquinaria externa')).toEqual(['prov-maq']);
  });

  it('exige que coincidan todas las palabras y no mezcla proveedores', () => {
    expect(foundProviders('comercial norte')).toEqual([]);
    expect(foundProviders('industrial agrícola')).toEqual(['prov-agr']);
    expect(foundProviders('')).toEqual(['prov-agr', 'prov-maq']);
  });

  it('encuentra el insumo por código, referencia en la descripción, nombre y categoría', () => {
    expect(foundInsumos('FER-01')).toEqual(['ins-broca']);
    expect(foundInsumos('fer 01')).toEqual(['ins-broca']);
    expect(foundInsumos('Bosch 2608')).toEqual(['ins-broca']);
    expect(foundInsumos('referencia')).toEqual(['ins-broca']);
    expect(foundInsumos('broca madera')).toEqual(['ins-broca']);
    expect(foundInsumos('ferreteria')).toEqual(['ins-broca']);
    expect(foundInsumos('LUB-15')).toEqual(['ins-aceite']);
    expect(foundInsumos('hidraulico')).toEqual(['ins-aceite']);
    expect(foundInsumos('lubricantes')).toEqual(['ins-aceite']);
    expect(foundInsumos('galon')).toEqual(['ins-aceite']);
    expect(foundInsumos('comercial industrial')).toEqual(['ins-aceite']);
  });
});
