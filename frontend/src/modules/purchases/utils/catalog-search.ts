import type { Insumo } from '../../insumos/types/insumo.types';
import type { Provider, TipoProveedor } from '../../providers/types/provider.types';

const TIPO_PROVEEDOR_LABEL: Record<TipoProveedor, string> = {
  MAQUINARIA_EXTERNA: 'Maquinaria Externa',
  INSUMOS_Y_REPUESTOS: 'Insumos y Repuestos',
  SERVICIOS_TALLER: 'Servicios de Taller',
  GENERAL: 'General',
};

/** Comparación sin acentos ni mayúsculas, para filtrar mientras se escribe. */
export function foldSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Cada palabra del texto escrito tiene que aparecer en algún campo. */
export function matchesAllTerms(haystack: string, query: string): boolean {
  const normalizedQuery = foldSearch(query).trim();
  if (!normalizedQuery) return true;
  const normalizedHaystack = foldSearch(haystack);
  return normalizedQuery
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => normalizedHaystack.includes(term));
}

export function providerTipoLabel(tipo: string): string {
  return TIPO_PROVEEDOR_LABEL[tipo as TipoProveedor] || tipo;
}

export function providerSearchHaystack(provider: Pick<
  Provider,
  'nombre' | 'razonSocial' | 'identificacion' | 'contacto' | 'telefono' | 'email' | 'tipo'
>): string {
  return [
    provider.nombre,
    provider.razonSocial,
    provider.identificacion,
    provider.contacto,
    provider.telefono,
    provider.email,
    provider.tipo,
    providerTipoLabel(provider.tipo),
  ]
    .filter((part) => part && String(part).trim())
    .join(' ');
}

/**
 * El catálogo de insumos no tiene una columna `referencia`.
 * El código, el nombre, la descripción (números de parte y referencias)
 * y la categoría son los identificadores que sí existen.
 */
export function insumoSearchHaystack(insumo: Pick<
  Insumo,
  'codigo' | 'nombre' | 'descripcion' | 'categoria' | 'unidadMedida' | 'proveedor'
>): string {
  return [
    insumo.codigo,
    insumo.nombre,
    insumo.descripcion,
    insumo.categoria,
    insumo.unidadMedida,
    insumo.proveedor?.nombre,
  ]
    .filter((part) => part && String(part).trim())
    .join(' ');
}
