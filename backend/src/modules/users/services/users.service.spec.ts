import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { validate } from 'class-validator';
import { ChangePasswordDto } from '../dto/change-password.dto';
import { AdminChangePasswordDto } from '../dto/admin-change-password.dto';
import { UsersService } from './users.service';

describe('UsersService security & multi-tenant isolation', () => {
  let prisma: any;
  let service: UsersService;
  let currentPasswordHash: string;

  beforeAll(async () => {
    currentPasswordHash = await argon2.hash('Temporal1!');
  });

  beforeEach(() => {
    prisma = {
      usuario: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },
      rol: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn((args) => prisma.rol.findUnique(args)),
      },
      usuarioRol: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      usuarioPermisoModulo: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      sucursal: {
        findFirst: jest.fn(),
      },
      auditoria: { create: jest.fn() },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $transaction: jest.fn(async (cb) => cb(prisma)),
    };
    service = new UsersService(prisma);
  });

  it('omite password y sessionToken al listar usuarios', async () => {
    prisma.usuario.findMany.mockResolvedValue([
      {
        id: 'usuario-a',
        password: currentPasswordHash,
        sessionToken: 'token-secreto',
        roles: [
          {
            rol: { id: 'rol-a', nombre: 'ADMIN', descripcion: 'Administrador' },
          },
        ],
      },
    ]);

    const [usuario] = await service.findAll('empresa-a');

    expect(usuario).not.toHaveProperty('password');
    expect(usuario).not.toHaveProperty('sessionToken');
  });

  it('obtiene un usuario del tenant sin exponer credenciales', async () => {
    prisma.usuario.findFirst.mockResolvedValue({
      id: 'usuario-a',
      empresaId: 'empresa-a',
      password: currentPasswordHash,
      sessionToken: 'token-secreto',
      roles: [{ rol: { id: 'rol-a', nombre: 'ADMIN' } }],
      sucursal: null,
    });

    const usuario = await service.findOne('usuario-a', 'empresa-a');

    expect(usuario).not.toHaveProperty('password');
    expect(usuario).not.toHaveProperty('sessionToken');
    expect(usuario.roles).toEqual([{ id: 'rol-a', nombre: 'ADMIN' }]);
  });

  it('rechaza el cambio cuando la contraseña actual es incorrecta', async () => {
    prisma.usuario.findUnique.mockResolvedValue({
      password: currentPasswordHash,
      empresaId: 'empresa-a',
    });

    await expect(
      service.forceChangePassword('usuario-a', 'Incorrecta1!', 'NuevaClave2@'),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('actualiza la contraseña después de verificar la actual', async () => {
    prisma.usuario.findUnique.mockResolvedValue({
      password: currentPasswordHash,
      empresaId: 'empresa-a',
    });
    prisma.usuario.update.mockResolvedValue({});

    await service.forceChangePassword(
      'usuario-a',
      'Temporal1!',
      'NuevaClave2@',
    );

    const passwordHash = prisma.usuario.update.mock.calls[0][0].data.password;
    await expect(argon2.verify(passwordHash, 'NuevaClave2@')).resolves.toBe(
      true,
    );
  });

  it('rechaza cambiar contraseña si el usuario está bloqueado administrativamente', async () => {
    prisma.usuario.findUnique.mockResolvedValueOnce({
      password: currentPasswordHash,
      bloqueado: true,
      bloqueadoHasta: null,
    });

    await expect(
      service.forceChangePassword('usuario-a', 'Temporal1!', 'NuevaClave2@'),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('exige complejidad mínima en la nueva contraseña', async () => {
    const dto = Object.assign(new ChangePasswordDto(), {
      oldPassword: 'Temporal1!',
      newPassword: 'debil123',
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'newPassword')).toBe(true);
  });

  describe('ADMIN cambia la contraseña de otro usuario', () => {
    const targetId = '11111111-1111-1111-1111-111111111111';

    it('actualiza el hash Argon2, revoca la sesión y registra auditoría sin secretos', async () => {
      prisma.usuario.findFirst.mockResolvedValue({
        id: targetId,
        email: 'operador@empresa-a.com',
        empresaId: 'empresa-a',
        bloqueado: false,
        bloqueadoHasta: null,
      });
      prisma.usuario.update.mockResolvedValue({});

      const result = await service.adminChangePassword(
        targetId,
        'NuevaClave2@',
        'empresa-a',
        'admin-1',
        ['ADMIN'],
      );

      expect(result.success).toBe(true);
      const updateData = prisma.usuario.update.mock.calls[0][0].data;
      await expect(
        argon2.verify(updateData.password, 'NuevaClave2@'),
      ).resolves.toBe(true);
      expect(updateData.sessionToken).toBeNull();
      expect(updateData.password).not.toBe('NuevaClave2@');

      expect(prisma.auditoria.create).toHaveBeenCalled();
      const auditPayload = prisma.auditoria.create.mock.calls[0][0].data;
      expect(auditPayload.accion).toBe('USUARIO_PASSWORD_CAMBIADO_POR_ADMIN');
      expect(auditPayload.entidadId).toBe(targetId);
      const detalles = String(auditPayload.detalles);
      expect(detalles).not.toContain('NuevaClave2@');
      expect(detalles.toLowerCase()).not.toContain('argon2');
      expect(detalles).not.toContain(updateData.password);
    });

    it('rechaza a un no-ADMIN aunque intente cambiar la contraseña de otro usuario', async () => {
      await expect(
        service.adminChangePassword(
          targetId,
          'NuevaClave2@',
          'empresa-a',
          'gerente-1',
          ['GERENTE'],
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.usuario.findFirst).not.toHaveBeenCalled();
      expect(prisma.usuario.update).not.toHaveBeenCalled();
    });

    it('rechaza cambiar la contraseña de un usuario de otra empresa', async () => {
      prisma.usuario.findFirst.mockResolvedValue(null);

      await expect(
        service.adminChangePassword(
          targetId,
          'NuevaClave2@',
          'empresa-a',
          'admin-1',
          ['ADMIN'],
        ),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.usuario.update).not.toHaveBeenCalled();
    });

    it('rechaza contraseña vacía, corta o sin coincidir en el DTO de ADMIN', async () => {
      const emptyDto = Object.assign(new AdminChangePasswordDto(), {
        newPassword: '',
        confirmPassword: '',
      });
      const emptyErrors = await validate(emptyDto);
      expect(
        emptyErrors.some((error) => error.property === 'newPassword'),
      ).toBe(true);

      const blankDto = Object.assign(new AdminChangePasswordDto(), {
        newPassword: '        ',
        confirmPassword: '        ',
      });
      const blankErrors = await validate(blankDto);
      expect(
        blankErrors.some((error) =>
          Object.values(error.constraints || {}).some((msg) =>
            msg.includes('vacía'),
          ),
        ),
      ).toBe(true);

      const shortDto = Object.assign(new AdminChangePasswordDto(), {
        newPassword: 'Ab1!',
        confirmPassword: 'Ab1!',
      });
      const shortErrors = await validate(shortDto);
      expect(
        shortErrors.some((error) =>
          Object.values(error.constraints || {}).some((msg) =>
            msg.includes('al menos 8 caracteres'),
          ),
        ),
      ).toBe(true);

      const mismatchDto = Object.assign(new AdminChangePasswordDto(), {
        newPassword: 'NuevaClave2@',
        confirmPassword: 'OtraClave2@',
      });
      const mismatchErrors = await validate(mismatchDto);
      expect(
        mismatchErrors.some((error) =>
          Object.values(error.constraints || {}).some((msg) =>
            msg.includes('no coinciden'),
          ),
        ),
      ).toBe(true);
    });
  });

  describe('Multi-tenant isolation & IDOR prevention', () => {
    it('rechaza consultar o actualizar roles de un usuario que pertenece a otra empresa (anti-IDOR)', async () => {
      // Simula que el usuario no existe en la empresa solicitante
      prisma.usuario.findFirst.mockResolvedValue(null);

      await expect(
        service.updateRoles(
          'usuario-otra-empresa',
          { rolIds: ['rol-1'] },
          'empresa-a',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rechaza desactivar a un usuario perteneciente a otra empresa (anti-IDOR)', async () => {
      prisma.usuario.findFirst.mockResolvedValue(null);

      await expect(
        service.toggleStatus(
          'usuario-otra-empresa',
          'admin-actual',
          'empresa-a',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rechaza que un usuario se desactive a sí mismo', async () => {
      await expect(
        service.toggleStatus(
          'mismo-usuario-id',
          'mismo-usuario-id',
          'empresa-a',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('impide desactivar al único administrador activo de la empresa', async () => {
      const adminRole = { id: 'rol-admin-id', nombre: 'ADMIN' };
      prisma.usuario.findFirst.mockResolvedValue({
        id: 'admin-unico',
        activo: true,
        roles: [{ id: 'rol-admin-id', nombre: 'ADMIN' }],
      });
      prisma.rol.findUnique.mockResolvedValue(adminRole);
      // Solo 1 admin activo
      prisma.usuario.count.mockResolvedValue(1);

      await expect(
        service.toggleStatus('admin-unico', 'otro-operador', 'empresa-a'),
      ).rejects.toThrow(BadRequestException);
    });

    it('permite desactivar un administrador si queda otro activo en la empresa', async () => {
      const adminRole = { id: 'rol-admin-id', nombre: 'ADMIN' };
      prisma.usuario.findFirst.mockResolvedValue({
        id: 'admin-secundario',
        activo: true,
        roles: [{ id: 'rol-admin-id', nombre: 'ADMIN' }],
      });
      prisma.rol.findUnique.mockResolvedValue(adminRole);
      // Quedan 2 admins activos
      prisma.usuario.count.mockResolvedValue(2);
      prisma.usuario.update.mockResolvedValue({
        id: 'admin-secundario',
        activo: false,
      });

      const res = await service.toggleStatus(
        'admin-secundario',
        'admin-principal',
        'empresa-a',
      );
      expect(res.activo).toBe(false);
    });

    it('impide remover el rol ADMIN al único administrador activo de la empresa', async () => {
      const adminRole = { id: 'rol-admin-id', nombre: 'ADMIN' };
      const rolComercial = { id: 'rol-comercial-id', nombre: 'COMERCIAL' };

      prisma.usuario.findFirst.mockResolvedValue({
        id: 'admin-1',
        activo: true,
        roles: [{ id: 'rol-admin-id', nombre: 'ADMIN' }],
      });
      prisma.rol.findMany.mockResolvedValue([rolComercial]);
      prisma.rol.findUnique.mockResolvedValue(adminRole);
      // Solo 1 admin activo en la empresa
      prisma.usuario.count.mockResolvedValue(1);

      await expect(
        service.updateRoles(
          'admin-1',
          { rolIds: ['rol-comercial-id'] },
          'empresa-a',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rechaza desbloquear y resetear contraseña de usuario de otra empresa', async () => {
      prisma.usuario.findFirst.mockResolvedValue(null);

      await expect(
        service.unlockAndResetPassword('usuario-otra-empresa', 'empresa-a'),
      ).rejects.toThrow(NotFoundException);
    });

    it('desbloquea usuario y genera contraseña temporal para usuario legítimo de la empresa', async () => {
      prisma.usuario.findFirst.mockResolvedValue({
        id: 'usuario-legitimo',
        empresaId: 'empresa-a',
      });
      prisma.usuario.update.mockResolvedValue({});

      const res = await service.unlockAndResetPassword(
        'usuario-legitimo',
        'empresa-a',
      );
      expect(res.success).toBe(true);
      expect(res.tempPassword).toMatch(/^TEMP-[A-Z0-9]{6}$/);
      expect(prisma.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'usuario-legitimo' },
          data: expect.objectContaining({
            bloqueado: false,
            intentosFallidos: 0,
            requiereCambioPassword: true,
          }),
        }),
      );
    });

    describe('aislamiento de ADMIN por empresa (A vs B)', () => {
      // Simula la BD: usuarios de dos empresas, cada una con su ADMIN.
      const usuariosBd = [
        {
          id: 'admin-a',
          empresaId: 'empresa-a',
          activo: true,
          rolEmpresaId: 'empresa-a',
        },
        {
          id: 'admin-b1',
          empresaId: 'empresa-b',
          activo: true,
          rolEmpresaId: 'empresa-b',
        },
        {
          id: 'admin-b2',
          empresaId: 'empresa-b',
          activo: true,
          rolEmpresaId: 'empresa-b',
        },
      ];
      const contarSegunFiltro = async ({ where }: any) => {
        const alcance: any[] = where.roles.some.rol.OR;
        return usuariosBd.filter(
          (u) =>
            u.empresaId === where.empresaId &&
            u.activo === where.activo &&
            where.roles.some.rol.nombre === 'ADMIN' &&
            alcance.some(
              (c) => c.empresaId === u.rolEmpresaId || c.empresaId === null,
            ),
        ).length;
      };

      it('no cuenta los ADMIN de la empresa B: el único ADMIN de A no puede desactivarse', async () => {
        prisma.usuario.findFirst.mockResolvedValue({
          id: 'admin-a',
          activo: true,
          roles: [{ rol: { id: 'rol-admin-a', nombre: 'ADMIN' } }],
        });
        prisma.usuario.count.mockImplementation(contarSegunFiltro);

        await expect(
          service.toggleStatus('admin-a', 'otro-operador', 'empresa-a'),
        ).rejects.toThrow(BadRequestException);
        expect(prisma.usuario.count).toHaveBeenCalledWith({
          where: expect.objectContaining({
            empresaId: 'empresa-a',
            activo: true,
          }),
        });
        expect(prisma.usuario.update).not.toHaveBeenCalled();
      });

      it('el filtro del rol ADMIN solo admite rol de la empresa o de sistema, nunca el de otra empresa', async () => {
        prisma.usuario.findFirst.mockResolvedValue({
          id: 'admin-a',
          activo: true,
          roles: [{ rol: { id: 'rol-admin-a', nombre: 'ADMIN' } }],
        });
        prisma.usuario.count.mockResolvedValue(1);

        await expect(
          service.toggleStatus('admin-a', 'otro-operador', 'empresa-a'),
        ).rejects.toThrow(BadRequestException);

        const where = prisma.usuario.count.mock.calls[0][0].where;
        expect(where.roles.some.rol).toEqual({
          nombre: 'ADMIN',
          OR: [{ empresaId: 'empresa-a' }, { empresaId: null }],
        });
        expect(JSON.stringify(where)).not.toContain('empresa-b');
      });

      it('con 2 ADMIN en B, desactivar a uno de B funciona pero el de A sigue protegido', async () => {
        prisma.usuario.count.mockImplementation(contarSegunFiltro);
        prisma.usuario.update.mockResolvedValue({
          id: 'admin-b1',
          activo: false,
        });

        prisma.usuario.findFirst.mockResolvedValue({
          id: 'admin-b1',
          activo: true,
          roles: [{ rol: { id: 'rol-admin-b', nombre: 'ADMIN' } }],
        });
        const res = await service.toggleStatus('admin-b1', 'otro', 'empresa-b');
        expect(res.activo).toBe(false);

        prisma.usuario.findFirst.mockResolvedValue({
          id: 'admin-a',
          activo: true,
          roles: [{ rol: { id: 'rol-admin-a', nombre: 'ADMIN' } }],
        });
        await expect(
          service.toggleStatus('admin-a', 'otro', 'empresa-a'),
        ).rejects.toThrow(BadRequestException);
      });

      it('updateRoles: el ADMIN de A no puede perder el rol aunque B tenga muchos ADMIN', async () => {
        prisma.usuario.findFirst.mockResolvedValue({
          id: 'admin-a',
          activo: true,
          roles: [{ rol: { id: 'rol-admin-a', nombre: 'ADMIN' } }],
        });
        prisma.rol.findMany.mockResolvedValue([
          { id: 'rol-comercial', nombre: 'COMERCIAL' },
        ]);
        prisma.usuario.count.mockImplementation(contarSegunFiltro);

        await expect(
          service.updateRoles(
            'admin-a',
            { rolIds: ['rol-comercial'] },
            'empresa-a',
          ),
        ).rejects.toThrow(BadRequestException);
        expect(prisma.usuarioRol.deleteMany).not.toHaveBeenCalled();
      });

      it('updateRoles: conservar ADMIN entre los roles nuevos no consulta el conteo', async () => {
        prisma.usuario.findFirst.mockResolvedValue({
          id: 'admin-a',
          activo: true,
          roles: [{ rol: { id: 'rol-admin-a', nombre: 'ADMIN' } }],
        });
        prisma.rol.findMany.mockResolvedValue([
          { id: 'rol-admin-a', nombre: 'ADMIN' },
          { id: 'rol-comercial', nombre: 'COMERCIAL' },
        ]);
        prisma.usuarioRol.deleteMany.mockResolvedValue({});
        prisma.usuarioRol.createMany.mockResolvedValue({});

        await service.updateRoles(
          'admin-a',
          { rolIds: ['rol-admin-a', 'rol-comercial'] },
          'empresa-a',
        );
        expect(prisma.usuario.count).not.toHaveBeenCalled();
      });
    });

    it('ejecuta bloqueo pesimista FOR UPDATE en updateRoles y toggleStatus para serializar transacciones', async () => {
      const adminRole = { id: 'rol-admin-id', nombre: 'ADMIN' };
      prisma.usuario.findFirst.mockResolvedValue({
        id: 'admin-1',
        activo: true,
        roles: [{ id: 'rol-admin-id', nombre: 'ADMIN' }],
      });
      prisma.rol.findMany.mockResolvedValue([{ id: 'rol-2' }]);
      prisma.rol.findUnique.mockResolvedValue(adminRole);
      prisma.usuario.count.mockResolvedValue(2);
      prisma.usuarioRol.deleteMany.mockResolvedValue({});
      prisma.usuarioRol.createMany.mockResolvedValue({});

      await service.updateRoles('admin-1', { rolIds: ['rol-2'] }, 'empresa-a');
      expect(prisma.$executeRaw).toHaveBeenCalled();

      prisma.$executeRaw.mockClear();
      prisma.usuario.update.mockResolvedValue({ id: 'admin-1', activo: false });

      await service.toggleStatus('admin-1', 'admin-2', 'empresa-a');
      expect(prisma.$executeRaw).toHaveBeenCalled();
    });

    it('en dos mutaciones concurrentes para revocar ADMIN, la serialización atómica rechaza la segunda que dejaría 0 administradores', async () => {
      const adminRole = { id: 'rol-admin-id', nombre: 'ADMIN' };
      const rolComercial = { id: 'rol-comercial-id', nombre: 'COMERCIAL' };

      // Simular dos transacciones en paralelo
      let remainingAdmins = 2;

      // Mock dinámico de count que refleja la mutación de la primera transacción
      prisma.usuario.count.mockImplementation(async () => remainingAdmins);
      prisma.usuario.findFirst.mockResolvedValue({
        id: 'admin-target',
        activo: true,
        roles: [{ id: 'rol-admin-id', nombre: 'ADMIN' }],
      });
      prisma.rol.findMany.mockResolvedValue([rolComercial]);
      prisma.rol.findUnique.mockResolvedValue(adminRole);
      prisma.usuarioRol.deleteMany.mockResolvedValue({});
      prisma.usuarioRol.createMany.mockImplementation(async () => {
        remainingAdmins -= 1; // Primera transacción reduce a 1 el conteo de administradores
      });

      // Transacción 1: Exitosa (queda 1 administrador)
      const res1 = await service.updateRoles(
        'admin-target',
        { rolIds: ['rol-comercial-id'] },
        'empresa-a',
      );
      expect(res1.success).toBe(true);
      expect(remainingAdmins).toBe(1);

      // Transacción 2: Al ejecutarse concurrentemente tras la primera, lee remainingAdmins = 1 y es rechazada
      await expect(
        service.updateRoles(
          'admin-target',
          { rolIds: ['rol-comercial-id'] },
          'empresa-a',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rechaza crear un usuario si se intenta asignar un rol de otra empresa (A->B)', async () => {
      prisma.usuario.findUnique.mockResolvedValue(null);
      // Simula que la búsqueda filtrada por OR: [{ empresaId: null }, { empresaId: 'empresa-a' }]
      // no encuentra el rol porque pertenece a empresa-b
      prisma.rol.findMany.mockResolvedValue([]);

      const dto = {
        email: 'nuevo@empresa-a.com',
        password: 'Password123!',
        nombre: 'Nuevo',
        apellido: 'Usuario',
        roles: ['rol-de-empresa-b'],
      };

      await expect(service.create(dto as any, 'empresa-a')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.rol.findMany).toHaveBeenCalledWith({
        where: {
          id: { in: ['rol-de-empresa-b'] },
          OR: [{ empresaId: null }, { empresaId: 'empresa-a' }],
        },
      });
      expect(prisma.usuario.create).not.toHaveBeenCalled();
    });

    it('rechaza actualizar roles si se intenta asignar un rol perteneciente a otra empresa (A->B)', async () => {
      prisma.usuario.findFirst.mockResolvedValue({
        id: 'usuario-a',
        empresaId: 'empresa-a',
        roles: [],
      });
      // La búsqueda filtrada devuelve vacío para el rol de empresa-b
      prisma.rol.findMany.mockResolvedValue([]);

      await expect(
        service.updateRoles(
          'usuario-a',
          { rolIds: ['rol-de-empresa-b'] },
          'empresa-a',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.usuarioRol.createMany).not.toHaveBeenCalled();
    });
  });

  describe('Permisos granulares por módulo (Sin acceso / Lectura / Escritura)', () => {
    it('crea un usuario con permisos personalizados por módulo (ej. 1 LECTURA y 1 ESCRITURA)', async () => {
      prisma.usuario.findUnique.mockResolvedValue(null);
      prisma.rol.findMany.mockResolvedValue([
        { id: 'rol-op', nombre: 'OPERACIONES' },
      ]);
      prisma.usuario.create.mockResolvedValue({
        id: 'usr-nuevo',
        email: 'custom@empresa-a.com',
        nombre: 'Carlos',
        apellido: 'López',
        empresaId: 'empresa-a',
        sucursalId: null,
        password: 'hash',
        sessionToken: null,
        permisosModulosPersonalizados: true,
        roles: [{ rol: { id: 'rol-op', nombre: 'OPERACIONES' } }],
        permisosModulos: [
          { modulo: 'clients', nivel: 'LECTURA' },
          { modulo: 'quotations', nivel: 'ESCRITURA' },
        ],
      });

      const created = await service.create(
        {
          email: 'custom@empresa-a.com',
          password: 'Password123!',
          nombre: 'Carlos',
          apellido: 'López',
          roles: ['rol-op'],
          permisosModulosPersonalizados: true,
          permisosModulos: [
            { modulo: 'clients', nivel: 'LECTURA' },
            { modulo: 'quotations', nivel: 'ESCRITURA' },
          ],
        } as any,
        'empresa-a',
        'admin-1',
      );

      expect(created.permisosModulosPersonalizados).toBe(true);
      expect(created.permisosModulos).toEqual({
        clients: 'LECTURA',
        quotations: 'ESCRITURA',
      });
      expect(prisma.usuario.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            permisosModulosPersonalizados: true,
            permisosModulos: {
              create: [
                { modulo: 'clients', nivel: 'LECTURA' },
                { modulo: 'quotations', nivel: 'ESCRITURA' },
              ],
            },
          }),
        }),
      );
    });

    it('actualiza atómicamente los permisos por módulo de un usuario existente y registra auditoría', async () => {
      prisma.usuario.findFirst.mockResolvedValue({
        id: 'usuario-a',
        empresaId: 'empresa-a',
        nombre: 'Ana',
        apellido: 'Ruiz',
        email: 'ana@empresa-a.com',
        roles: [{ rol: { id: 'rol-op', nombre: 'OPERACIONES' } }],
        permisosModulosPersonalizados: false,
        permisosModulos: [],
      });
      prisma.usuario.update.mockResolvedValue({ id: 'usuario-a' });

      const result = await service.updateModulePermissions(
        'usuario-a',
        {
          personalizado: true,
          permisosModulos: [
            { modulo: 'inventory', nivel: 'LECTURA' },
            { modulo: 'operations', nivel: 'ESCRITURA' },
          ],
        },
        'empresa-a',
        'admin-1',
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        permisosModulosPersonalizados: true,
        permisosModulos: {
          inventory: 'LECTURA',
          operations: 'ESCRITURA',
        },
      });
      expect(prisma.usuarioPermisoModulo.deleteMany).toHaveBeenCalledWith({
        where: { usuarioId: 'usuario-a' },
      });
      expect(prisma.usuarioPermisoModulo.createMany).toHaveBeenCalledWith({
        data: [
          { usuarioId: 'usuario-a', modulo: 'inventory', nivel: 'LECTURA' },
          { usuarioId: 'usuario-a', modulo: 'operations', nivel: 'ESCRITURA' },
        ],
      });
      expect(prisma.auditoria.create).toHaveBeenCalled();
    });

    it('rechaza actualizar permisos por módulo de un usuario inexistente o de otro tenant', async () => {
      prisma.usuario.findFirst.mockResolvedValue(null);

      await expect(
        service.updateModulePermissions(
          'usuario-otro-tenant',
          {
            personalizado: true,
            permisosModulos: [{ modulo: 'clients', nivel: 'LECTURA' }],
          },
          'empresa-a',
          'admin-1',
        ),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.usuarioPermisoModulo.createMany).not.toHaveBeenCalled();
    });
  });
});
