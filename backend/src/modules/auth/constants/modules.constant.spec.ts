import { resolveModuleFromRoutePath } from './modules.constant';

describe('resolveModuleFromRoutePath — inventario', () => {
  it.each([
    '/api/v1/inventory',
    '/api/v1/inventory/products',
    '/api/v1/inventory/pricing',
    '/api/v1/inventory/categories',
    '/api/v1/inventory/subcategories',
    '/api/v1/inventory/brands',
    'inventory/11111111-1111-1111-1111-111111111111',
  ])('mapea %s al módulo inventory', (path) => {
    expect(resolveModuleFromRoutePath(path)).toBe('inventory');
  });
});
