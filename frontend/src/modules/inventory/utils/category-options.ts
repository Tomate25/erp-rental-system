import type { Category } from '../types/inventory.types';

/**
 * Deduplica categorías/familias por nombre (insensible a mayúsculas y espacios).
 * En producción pueden existir registros duplicados donde uno está vacío (0 equipos)
 * y otro concentra los equipos reales; prioriza:
 * 1) `currentCategoryId` (la familia actualmente asignada)
 * 2) `activeCategoryIds` (la familia que ya tiene equipos asignados)
 * 3) El primer registro encontrado.
 */
export function deduplicateCategoriesForSelect(
  categories: readonly Category[],
  activeCategoryIds?: ReadonlySet<string>,
  currentCategoryId?: string | null,
): Category[] {
  const byName = new Map<string, Category[]>();

  for (const cat of categories) {
    if (!cat?.id || !cat?.nombre) continue;
    const key = cat.nombre.trim().toUpperCase();
    if (!byName.has(key)) {
      byName.set(key, []);
    }
    byName.get(key)!.push(cat);
  }

  const result: Category[] = [];
  for (const group of byName.values()) {
    const chosen =
      (currentCategoryId ? group.find((c) => c.id === currentCategoryId) : undefined) ||
      (activeCategoryIds ? group.find((c) => activeCategoryIds.has(c.id)) : undefined) ||
      group[0];
    if (chosen) result.push(chosen);
  }

  result.sort((a, b) =>
    a.nombre.trim().localeCompare(b.nombre.trim(), 'es', { sensitivity: 'base' }),
  );
  return result;
}
