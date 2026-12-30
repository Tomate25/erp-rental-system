import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { STRICT_ROLES_KEY } from '../decorators/roles.decorator';

describe('RolesGuard (Roles + Permisos Granulares por Módulo)', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  const buildContext = (opts: {
    requiredRoles?: string[];
    strictRoles?: boolean;
    user?: Record<string, unknown>;
    method?: string;
    originalUrl?: string;
  }): ExecutionContext => {
    jest
      .spyOn(reflector, 'getAllAndOverride')
      .mockImplementation((key: unknown) =>
        key === STRICT_ROLES_KEY
          ? (opts.strictRoles ?? false)
          : (opts.requiredRoles ?? ['ADMIN', 'COMERCIAL']),
      );

    const req = {
      user: opts.user,
      method: opts.method ?? 'GET',
      originalUrl: opts.originalUrl ?? '/api/v1/clients',
    };

    return {
      getHandler: () => (() => undefined) as unknown,
      getClass: () => class DummyController {} as unknown,
      switchToHttp: () => ({
        getRequest: () => req,
      }),
    } as unknown as ExecutionContext;
  };

  it('permite acceso irrestricto al rol ADMIN incluso en escrituras', () => {
    const ctx = buildContext({
      requiredRoles: ['GERENTE'],
      user: {
        roles: ['ADMIN'],
        permisosModulosPersonalizados: true,
        permisosModulos: {},
      },
      method: 'DELETE',
      originalUrl: '/api/v1/clients/123',
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('mantiene comportamiento heredado por roles cuando permisosModulosPersonalizados es false', () => {
    const ctxAllowed = buildContext({
      requiredRoles: ['ADMIN', 'COMERCIAL'],
      user: {
        roles: ['VENDEDOR'],
        permisosModulosPersonalizados: false,
        permisosModulos: {},
      },
      method: 'POST',
      originalUrl: '/api/v1/quotations',
    });
    expect(guard.canActivate(ctxAllowed)).toBe(true);

    const ctxDenied = buildContext({
      requiredRoles: ['ADMIN', 'CONTABILIDAD'],
      user: {
        roles: ['OPERACIONES'],
        permisosModulosPersonalizados: false,
        permisosModulos: {},
      },
      method: 'GET',
      originalUrl: '/api/v1/accounting/balance-general',
    });
    expect(() => guard.canActivate(ctxDenied)).toThrow(ForbiddenException);
  });

  it('permite solo ver (GET) en módulo con nivel LECTURA y bloquea escrituras (POST/PATCH/DELETE)', () => {
    const user = {
      roles: ['OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: {
        clients: 'LECTURA',
        quotations: 'ESCRITURA',
      },
    };

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'COMERCIAL'],
          user,
          method: 'GET',
          originalUrl: '/api/v1/clients',
        }),
      ),
    ).toBe(true);

    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(() =>
        guard.canActivate(
          buildContext({
            requiredRoles: ['ADMIN', 'COMERCIAL'],
            user,
            method,
            originalUrl: '/api/v1/clients/123',
          }),
        ),
      ).toThrow(
        new ForbiddenException(
          'Tu cuenta tiene acceso de solo lectura en este módulo. No puedes crear, editar ni eliminar registros.',
        ),
      );
    }
  });

  it('permite lectura y escritura en módulo con nivel ESCRITURA', () => {
    const user = {
      roles: ['OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: {
        clients: 'LECTURA',
        quotations: 'ESCRITURA',
      },
    };

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'COMERCIAL'],
          user,
          method: 'POST',
          originalUrl: '/api/v1/quotations',
        }),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'COMERCIAL'],
          user,
          method: 'PATCH',
          originalUrl: '/api/v1/quotations/abc',
        }),
      ),
    ).toBe(true);
  });

  it('bloquea módulos no asignados tanto en lectura como en escritura', () => {
    const user = {
      roles: ['GERENTE'], // Aunque su rol heredado tendría acceso, el modo personalizado manda
      permisosModulosPersonalizados: true,
      permisosModulos: {
        clients: 'LECTURA',
        quotations: 'ESCRITURA',
      },
    };

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'GERENTE'],
          user,
          method: 'GET',
          originalUrl: '/api/v1/payroll/planillas',
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'GERENTE'],
          user,
          method: 'POST',
          originalUrl: '/api/v1/billing/invoices',
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('permite consultas auxiliares GET necesarias para operar un módulo autorizado, sin permitir escritura ni estados financieros', () => {
    const userBilling = {
      roles: ['FACTURACION'],
      permisosModulosPersonalizados: true,
      permisosModulos: {
        billing: 'ESCRITURA',
      },
    };

    // Necesita consultar bancos para el selector de cuenta destino
    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'CONTABILIDAD', 'FACTURACION'],
          user: userBilling,
          method: 'GET',
          originalUrl: '/api/v1/accounting/bancos',
        }),
      ),
    ).toBe(true);

    // NO puede ver Balance General ni crear asientos contables
    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'CONTABILIDAD', 'FACTURACION'],
          user: userBilling,
          method: 'GET',
          originalUrl: '/api/v1/accounting/balance-general',
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'CONTABILIDAD'],
          user: userBilling,
          method: 'POST',
          originalUrl: '/api/v1/accounting/asientos',
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('distingue rutas de Supervisión de Ventas (/quotations/sales-ranking) del módulo Cotizaciones', () => {
    const userOnlyQuotations = {
      roles: ['GERENTE'],
      permisosModulosPersonalizados: true,
      permisosModulos: {
        quotations: 'ESCRITURA',
      },
    };

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'GERENTE'],
          user: userOnlyQuotations,
          method: 'GET',
          originalUrl: '/api/v1/quotations/sales-ranking',
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('permite escrituras de inventario a un no-ADMIN con inventory: ESCRITURA aunque la ruta exija ADMIN', () => {
    const user = {
      roles: ['COMERCIAL'],
      permisosModulosPersonalizados: true,
      permisosModulos: {
        inventory: 'ESCRITURA',
      },
    };

    const writeRoutes: Array<{ method: string; originalUrl: string }> = [
      { method: 'POST', originalUrl: '/api/v1/inventory/products' },
      {
        method: 'PUT',
        originalUrl:
          '/api/v1/inventory/products/11111111-1111-1111-1111-111111111111',
      },
      { method: 'PUT', originalUrl: '/api/v1/inventory/pricing' },
      {
        method: 'DELETE',
        originalUrl:
          '/api/v1/inventory/products/11111111-1111-1111-1111-111111111111',
      },
      { method: 'POST', originalUrl: '/api/v1/inventory' },
      {
        method: 'PUT',
        originalUrl: '/api/v1/inventory/11111111-1111-1111-1111-111111111111',
      },
      {
        method: 'DELETE',
        originalUrl: '/api/v1/inventory/11111111-1111-1111-1111-111111111111',
      },
      { method: 'POST', originalUrl: '/api/v1/inventory/categories' },
      {
        method: 'DELETE',
        originalUrl:
          '/api/v1/inventory/categories/11111111-1111-1111-1111-111111111111',
      },
      { method: 'POST', originalUrl: '/api/v1/inventory/subcategories' },
      {
        method: 'DELETE',
        originalUrl:
          '/api/v1/inventory/subcategories/11111111-1111-1111-1111-111111111111',
      },
      { method: 'POST', originalUrl: '/api/v1/inventory/brands' },
      {
        method: 'DELETE',
        originalUrl:
          '/api/v1/inventory/brands/11111111-1111-1111-1111-111111111111',
      },
    ];

    for (const route of writeRoutes) {
      expect(
        guard.canActivate(
          buildContext({
            requiredRoles: ['ADMIN'],
            user,
            method: route.method,
            originalUrl: route.originalUrl,
          }),
        ),
      ).toBe(true);
    }
  });

  it('bloquea escrituras de inventario con inventory: LECTURA y permite solo consultas GET', () => {
    const user = {
      roles: ['OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: {
        inventory: 'LECTURA',
      },
    };

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'OPERACIONES'],
          user,
          method: 'GET',
          originalUrl: '/api/v1/inventory/products',
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN'],
          user,
          method: 'POST',
          originalUrl: '/api/v1/inventory/products',
        }),
      ),
    ).toThrow(
      new ForbiddenException(
        'Tu cuenta tiene acceso de solo lectura en este módulo. No puedes crear, editar ni eliminar registros.',
      ),
    );

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN'],
          user,
          method: 'PUT',
          originalUrl: '/api/v1/inventory/pricing',
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('impide que un no-ADMIN cambie la contraseña de otro usuario aunque tenga security: ESCRITURA personalizado', () => {
    const user = {
      roles: ['GERENTE'],
      permisosModulosPersonalizados: true,
      permisosModulos: {
        security: 'ESCRITURA',
      },
    };

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN'],
          user,
          method: 'PATCH',
          originalUrl:
            '/api/v1/users/11111111-1111-1111-1111-111111111111/password',
        }),
      ),
    ).toThrow(
      new ForbiddenException(
        'Solo un administrador puede cambiar la contraseña de otro usuario',
      ),
    );
  });

  it('permite a ADMIN cambiar la contraseña de otro usuario por ID', () => {
    const ctx = buildContext({
      requiredRoles: ['ADMIN'],
      user: {
        roles: ['ADMIN'],
        permisosModulosPersonalizados: false,
      },
      method: 'PATCH',
      originalUrl:
        '/api/v1/users/11111111-1111-1111-1111-111111111111/password',
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('mantiene el rechazo heredado de escritura de inventario para no-ADMIN sin permiso personalizado', () => {
    const ctxDenied = buildContext({
      requiredRoles: ['ADMIN'],
      user: {
        roles: ['MANTENIMIENTO'],
        permisosModulosPersonalizados: false,
        permisosModulos: {},
      },
      method: 'POST',
      originalUrl: '/api/v1/inventory/products',
    });
    expect(() => guard.canActivate(ctxDenied)).toThrow(ForbiddenException);

    const ctxAdmin = buildContext({
      requiredRoles: ['ADMIN'],
      user: {
        roles: ['ADMIN'],
        permisosModulosPersonalizados: false,
      },
      method: 'POST',
      originalUrl: '/api/v1/inventory/products',
    });
    expect(guard.canActivate(ctxAdmin)).toBe(true);
  });

  it('permite a un usuario con permiso personalizado de billing gestionar liquidaciones y sobretiempo de retornos', () => {
    const userBilling = {
      roles: ['FACTURACION'],
      permisosModulosPersonalizados: true,
      permisosModulos: {
        billing: 'ESCRITURA',
      },
    };

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'GERENTE', 'FACTURACION', 'CONTABILIDAD'],
          user: userBilling,
          method: 'GET',
          originalUrl: '/api/v1/operations/retornos/liquidaciones',
        }),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'GERENTE', 'FACTURACION', 'CONTABILIDAD'],
          user: userBilling,
          method: 'POST',
          originalUrl:
            '/api/v1/operations/retornos/abc-123/sobretiempo/facturar',
        }),
      ),
    ).toBe(true);
  });

  it('con @StrictRoles exige el rol aunque el permiso personalizado sea ESCRITURA', () => {
    const user = {
      roles: ['OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: { commissions: 'ESCRITURA' },
    };
    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'GERENTE'],
          strictRoles: true,
          user,
          method: 'POST',
          originalUrl: '/api/v1/commissions/v2/liquidaciones/abc/aprobar',
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('nunca permite a un no-ADMIN modificar usuarios o roles por permiso personalizado', () => {
    const user = {
      roles: ['GERENTE'],
      permisosModulosPersonalizados: true,
      permisosModulos: { security: 'ESCRITURA' },
    };
    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN'],
          user,
          method: 'POST',
          originalUrl: '/api/v1/users',
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('permite al perfil de Jairo (inventory: ESCRITURA) editar precios, unidades y crear categorías, pero deniega DELETE con @StrictRoles', () => {
    const jairo = {
      roles: ['COMERCIAL', 'OPERACIONES', 'MANTENIMIENTO'],
      permisosModulosPersonalizados: true,
      permisosModulos: { inventory: 'ESCRITURA' },
    };

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN'],
          user: jairo,
          method: 'PUT',
          originalUrl: '/api/v1/inventory/pricing',
        }),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN'],
          user: jairo,
          method: 'PUT',
          originalUrl: '/api/v1/inventory/equipo-123',
        }),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN'],
          user: jairo,
          method: 'POST',
          originalUrl: '/api/v1/inventory/categories',
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN'],
          strictRoles: true,
          user: jairo,
          method: 'DELETE',
          originalUrl: '/api/v1/inventory/categories/cat-123',
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('permite anular actas (@StrictRoles) solo a ADMIN y usuarios con rol ANULAR_ACTAS', () => {
    const admin = { roles: ['ADMIN'] };
    const jairoConPermiso = {
      roles: ['COMERCIAL', 'MANTENIMIENTO', 'OPERACIONES', 'ANULAR_ACTAS'],
      permisosModulosPersonalizados: true,
      permisosModulos: { operations: 'ESCRITURA' },
    };
    const bodegaRegular = {
      roles: ['BODEGA', 'LOGISTICA', 'MANTENIMIENTO', 'OPERACIONES'],
      permisosModulosPersonalizados: true,
      permisosModulos: { operations: 'ESCRITURA' },
    };

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'ANULAR_ACTAS'],
          strictRoles: true,
          user: admin,
          method: 'POST',
          originalUrl: '/api/v1/operations/retornos/ret-1/anular',
        }),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'ANULAR_ACTAS'],
          strictRoles: true,
          user: jairoConPermiso,
          method: 'POST',
          originalUrl: '/api/v1/operations/retornos/ret-1/anular',
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        buildContext({
          requiredRoles: ['ADMIN', 'ANULAR_ACTAS'],
          strictRoles: true,
          user: bodegaRegular,
          method: 'POST',
          originalUrl: '/api/v1/operations/retornos/ret-1/anular',
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
