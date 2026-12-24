import { describe, expect, it } from 'vitest';
import type { Category } from '../types/inventory.types';
import { deduplicateCategoriesForSelect } from './category-options';

describe('deduplicateCategoriesForSelect', () => {
  const categories: Category[] = [
    { id: 'empty-comp', nombre: 'COMPACTACION' },
    { id: 'active-comp', nombre: '  compactacion  ' },
    { id: 'empty-gen', nombre: 'GENERADORES' },
    { id: 'active-gen', nombre: 'GENERADORES' },
    { id: 'andamios', nombre: 'ANDAMIOS' },
  ];

  it('deduplica por nombre y prioriza las categorías con equipos activos', () => {
    const activeIds = new Set(['active-comp', 'active-gen']);
    const result = deduplicateCategoriesForSelect(categories, activeIds);

    expect(result.map((c) => c.id)).toEqual(['andamios', 'active-comp', 'active-gen']);
  });

  it('prioriza currentCategoryId sobre activeCategoryIds si el equipo ya pertenece a esa categoría', () => {
    const activeIds = new Set(['active-comp', 'active-gen']);
    const result = deduplicateCategoriesForSelect(categories, activeIds, 'empty-comp');

    expect(result.map((c) => c.id)).toEqual(['andamios', 'empty-comp', 'active-gen']);
  });

  it('conserva la primera ocurrencia cuando no hay activeCategoryIds ni currentCategoryId', () => {
    const result = deduplicateCategoriesForSelect(categories);

    expect(result.map((c) => c.id)).toEqual(['andamios', 'empty-comp', 'empty-gen']);
  });
});
