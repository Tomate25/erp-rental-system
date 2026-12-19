import {
  isAdminOnlyUserPasswordChangeRoute,
  resolveModuleFromRoutePath,
} from './modules.constant';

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

describe('cambio de contraseña de otro usuario — exclusivo ADMIN', () => {
  it('identifica PATCH /users/:id/password y no lo mapea al módulo security', () => {
    const path = '/api/v1/users/11111111-1111-1111-1111-111111111111/password';
    expect(isAdminOnlyUserPasswordChangeRoute(path)).toBe(true);
    expect(resolveModuleFromRoutePath(path)).toBeNull();
  });

  it('no confunde el cambio de contraseña propio con el de otro usuario', () => {
    expect(
      isAdminOnlyUserPasswordChangeRoute('/api/v1/users/change-password'),
    ).toBe(false);
    expect(
      resolveModuleFromRoutePath('/api/v1/users/change-password'),
    ).toBeNull();
  });
});
