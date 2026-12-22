import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateUserDto } from '../dto/create-user.dto';
import { UpdateUserRolesDto } from '../dto/update-user-roles.dto';
import { UpdateUserModulePermissionsDto } from '../dto/update-user-module-permissions.dto';
import * as argon2 from 'argon2';
import { randomInt } from 'crypto';
import { Prisma } from '@prisma/client';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';
import {
  normalizeUserModulePermissions,
  type ErpModuleId,
  type ModuleAccessLevel,
} from '../../auth/constants/modules.constant';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    createUserDto: CreateUserDto,
    empresaId: string,
    currentUserId?: string,
  ) {
    const {
      email,
      password,
      nombre,
      apellido,
      sucursalId,
      roles,
      permisosModulosPersonalizados,
      permisosModulos,
    } = createUserDto;

    // 1. Verificar duplicidad de correo
    const userExists = await this.prisma.usuario.findUnique({
      where: { email },
    });
    if (userExists) {
      throw new ConflictException('El correo electrónico ya está registrado');
    }

    // 2. Verificar que la sucursal exista (si se proporciona) y pertenezca a la empresa
    if (sucursalId) {
      const sucursal = await this.prisma.sucursal.findFirst({
        where: { id: sucursalId, empresaId },
      });
      if (!sucursal) {
        throw new BadRequestException(
          'La sucursal seleccionada no existe o no pertenece a tu empresa',
        );
      }
    }

    // 3. Encriptar contraseña con Argon2
    const passwordHash = await argon2.hash(password);

    // 4. Verificar que todos los roles seleccionados existan y sean válidos para el tenant (roles de sistema o de la empresa)
    const rolesEnDb = await this.prisma.rol.findMany({
      where: {
        id: { in: roles },
        OR: [{ empresaId: null }, { empresaId }],
      },
    });

    if (rolesEnDb.length !== roles.length) {
      throw new BadRequestException(
        'Uno o más roles seleccionados no existen o pertenecen a otra empresa',
      );
    }

    const normalizedPermsMap = permisosModulosPersonalizados
      ? normalizeUserModulePermissions(permisosModulos)
      : {};
    const modulePermEntries = Object.entries(normalizedPermsMap) as Array<
      [ErpModuleId, ModuleAccessLevel]
    >;

    // 5. Crear usuario y asociar roles (y permisos granulares por módulo si fueron configurados)
    const nuevoUsuario = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const createData: Prisma.UsuarioUncheckedCreateInput & {
          roles: { create: Array<{ rolId: string }> };
          permisosModulos?: {
            create: Array<{ modulo: string; nivel: ModuleAccessLevel }>;
          };
        } = {
          email,
          password: passwordHash,
          nombre,
          apellido,
          empresaId,
          sucursalId,
          roles: {
            create: rolesEnDb.map((rol) => ({
              rolId: rol.id,
            })),
          },
        };

        if (permisosModulosPersonalizados) {
          createData.permisosModulosPersonalizados = true;
          if (modulePermEntries.length > 0) {
            createData.permisosModulos = {
              create: modulePermEntries.map(([modulo, nivel]) => ({
                modulo,
                nivel,
              })),
            };
          }
        }

        const created = await tx.usuario.create({
          data: createData,
          include: {
            roles: {
              include: {
                rol: true,
              },
            },
            permisosModulos: true,
          },
        });

        await recordAuditInTx(tx, {
          empresaId,
          usuarioId: currentUserId ?? null,
          accion: 'USUARIO_CREADO',
          entidadTipo: 'USUARIO',
          entidadId: created.id,
          detalles: {
            email: created.email,
            nombre: created.nombre,
            apellido: created.apellido,
            sucursalId: created.sucursalId,
            roles: rolesEnDb.map((rol) => rol.nombre),
            permisosModulosPersonalizados: Boolean(
              permisosModulosPersonalizados,
            ),
            permisosModulos: normalizedPermsMap,
          },
        });

        if (
          rolesEnDb.some(
            (rol) => rol.nombre === 'COMERCIAL' || rol.nombre === 'VENDEDOR',
          )
        ) {
          await this.syncVendedorYEmpleadoParaUsuario(tx, created);
        }

        return created;
      },
    );

    const { password: _, sessionToken: __, ...result } = nuevoUsuario;
    return {
      ...result,
      permisosModulosPersonalizados: Boolean(
        nuevoUsuario.permisosModulosPersonalizados,
      ),
      permisosModulos: normalizeUserModulePermissions(
        nuevoUsuario.permisosModulos,
      ),
    };
  }

  async findAll(empresaId: string) {
    const usuarios = await this.prisma.usuario.findMany({
      where: { empresaId },
      include: {
        roles: {
          include: {
            rol: true,
          },
        },
        permisosModulos: true,
        sucursal: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return usuarios.map((user) => {
      const { password: _, sessionToken: __, ...result } = user;
      return {
        ...result,
        roles: user.roles.map((ur) => ({
          id: ur.rol.id,
          nombre: ur.rol.nombre,
          descripcion: ur.rol.descripcion,
        })),
        permisosModulosPersonalizados: Boolean(
          user.permisosModulosPersonalizados,
        ),
        permisosModulos: normalizeUserModulePermissions(user.permisosModulos),
      };
    });
  }

  async findOne(id: string, empresaId: string) {
    const usuario = await this.prisma.usuario.findFirst({
      where: { id, empresaId },
      include: {
        roles: {
          include: {
            rol: true,
          },
        },
        permisosModulos: true,
        sucursal: true,
      },
    });

    if (!usuario) {
      throw new NotFoundException(`No se encontró el usuario con ID: ${id}`);
    }

    const { password: _, sessionToken: __, ...result } = usuario;
    return {
      ...result,
      roles: (usuario.roles || []).map((ur) => ur.rol),
      permisosModulosPersonalizados: Boolean(
        usuario.permisosModulosPersonalizados,
      ),
      permisosModulos: normalizeUserModulePermissions(usuario.permisosModulos),
    };
  }

  /** Indica si el usuario tiene el rol ADMIN entre sus roles cargados. */
  private esAdministrador(roles: unknown[] | undefined | null): boolean {
    return (roles || []).some((r) => {
      const item = r as {
        nombre?: string;
        rol?: { nombre?: string };
      } | null;
      return Boolean(
        item && (item.rol?.nombre === 'ADMIN' || item.nombre === 'ADMIN'),
      );
    });
  }

  /**
   * Cuenta administradores activos SOLO de la empresa indicada. El rol ADMIN
   * se filtra por tenant (rol propio o de sistema con empresaId null), de modo
   * que un ADMIN de otra empresa jamás cuenta ni se confunde.
   */
  private contarAdminsActivos(
    tx: Prisma.TransactionClient,
    empresaId: string,
  ): Promise<number> {
    return tx.usuario.count({
      where: {
        empresaId,
        activo: true,
        roles: {
          some: {
            rol: {
              nombre: 'ADMIN',
              OR: [{ empresaId }, { empresaId: null }],
            },
          },
        },
      },
    });
  }

  async updateRoles(
    id: string,
    updateDto: UpdateUserRolesDto,
    empresaId: string,
    currentUserId?: string,
  ) {
    const { rolIds } = updateDto;

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // 1. Bloqueo pesimista exclusivo a nivel de empresa para serializar mutaciones concurrentes de roles
      await tx.$executeRaw`SELECT id FROM "empresas" WHERE id = ${empresaId} FOR UPDATE`;

      // 2. Verificar existencia del usuario dentro del tenant
      const usuario = await tx.usuario.findFirst({
        where: { id, empresaId },
        include: {
          roles: {
            include: {
              rol: true,
            },
          },
          sucursal: true,
        },
      });

      if (!usuario) {
        throw new NotFoundException(`No se encontró el usuario con ID: ${id}`);
      }

      // 3. Verificar que los roles existan en la BD y pertenezcan al tenant o al sistema
      const rolesEnDb = await tx.rol.findMany({
        where: {
          id: { in: rolIds },
          OR: [{ empresaId: null }, { empresaId }],
        },
      });

      if (rolesEnDb.length !== rolIds.length) {
        throw new BadRequestException(
          'Uno o más roles seleccionados no existen o pertenecen a otra empresa',
        );
      }

      // 4. Proteger contra orfandad administrativa atómica del tenant:
      // Si el usuario era ADMIN y la nueva lista de roles no incluye ADMIN,
      // validar bajo bloqueo exclusivo que quede al menos otro administrador activo en la empresa.
      // El rol ADMIN se resuelve SIEMPRE dentro del alcance del tenant (rol propio
      // de la empresa o rol de sistema con empresaId null), nunca el de otra empresa.
      const conservaAdmin = rolesEnDb.some((rol) => rol.nombre === 'ADMIN');
      if (!conservaAdmin && this.esAdministrador(usuario.roles)) {
        const totalAdminsActivos = await this.contarAdminsActivos(
          tx,
          empresaId,
        );
        if (totalAdminsActivos <= 1) {
          throw new BadRequestException(
            'No se puede revocar el rol ADMIN al único administrador activo de la empresa',
          );
        }
      }

      // 5. Reemplazar roles de forma atómica dentro de la transacción
      await tx.usuarioRol.deleteMany({
        where: { usuarioId: id },
      });

      await tx.usuarioRol.createMany({
        data: rolesEnDb.map((rol) => ({
          usuarioId: id,
          rolId: rol.id,
        })),
      });

      // Si el usuario ahora tiene rol ADMIN, limpiar restricciones personalizadas de módulos para garantizar acceso completo
      if (conservaAdmin) {
        if (tx.usuario?.update) {
          await tx.usuario.update({
            where: { id },
            data: { permisosModulosPersonalizados: false },
          });
        }
        if (tx.usuarioPermisoModulo?.deleteMany) {
          await tx.usuarioPermisoModulo.deleteMany({
            where: { usuarioId: id },
          });
        }
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: currentUserId ?? null,
        accion: 'USUARIO_ROLES_ACTUALIZADOS',
        entidadTipo: 'USUARIO',
        entidadId: id,
        detalles: {
          rolesAnteriores: (usuario.roles || []).map((item) => {
            const role = item as unknown as {
              rol?: { nombre?: string };
              nombre?: string;
              rolId?: string;
            };
            return role.rol?.nombre ?? role.nombre ?? role.rolId ?? 'UNKNOWN';
          }),
          rolesNuevos: rolesEnDb.map((rol) => rol.nombre),
        },
      });

      if (
        rolesEnDb.some(
          (rol) => rol.nombre === 'COMERCIAL' || rol.nombre === 'VENDEDOR',
        )
      ) {
        await this.syncVendedorYEmpleadoParaUsuario(tx, usuario);
      }

      return {
        success: true,
        message: 'Roles del usuario actualizados con éxito',
      };
    });
  }

  async updateModulePermissions(
    id: string,
    dto: UpdateUserModulePermissionsDto,
    empresaId: string,
    currentUserId?: string,
  ) {
    const { personalizado, permisosModulos, rolIds } = dto;
    const normalizedMap = personalizado
      ? normalizeUserModulePermissions(permisosModulos)
      : {};
    const entries = Object.entries(normalizedMap) as Array<
      [ErpModuleId, ModuleAccessLevel]
    >;

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SELECT id FROM "empresas" WHERE id = ${empresaId} FOR UPDATE`;

      const usuario = await tx.usuario.findFirst({
        where: { id, empresaId },
        include: {
          roles: {
            include: {
              rol: true,
            },
          },
          permisosModulos: true,
          sucursal: true,
        },
      });

      if (!usuario) {
        throw new NotFoundException(`No se encontró el usuario con ID: ${id}`);
      }

      let rolesNuevosNombres: string[] | undefined;

      // Si el cliente también envía rolIds, actualizar roles atómicamente con protección del último ADMIN
      if (Array.isArray(rolIds) && rolIds.length > 0) {
        const rolesEnDb = await tx.rol.findMany({
          where: {
            id: { in: rolIds },
            OR: [{ empresaId: null }, { empresaId }],
          },
        });

        if (rolesEnDb.length !== rolIds.length) {
          throw new BadRequestException(
            'Uno o más roles seleccionados no existen o pertenecen a otra empresa',
          );
        }

        const conservaAdmin = rolesEnDb.some((rol) => rol.nombre === 'ADMIN');
        if (!conservaAdmin && this.esAdministrador(usuario.roles)) {
          const totalAdminsActivos = await this.contarAdminsActivos(
            tx,
            empresaId,
          );
          if (totalAdminsActivos <= 1) {
            throw new BadRequestException(
              'No se puede revocar el rol ADMIN al único administrador activo de la empresa',
            );
          }
        }

        await tx.usuarioRol.deleteMany({ where: { usuarioId: id } });
        await tx.usuarioRol.createMany({
          data: rolesEnDb.map((rol) => ({
            usuarioId: id,
            rolId: rol.id,
          })),
        });

        rolesNuevosNombres = rolesEnDb.map((rol) => rol.nombre);

        if (
          rolesEnDb.some(
            (rol) => rol.nombre === 'COMERCIAL' || rol.nombre === 'VENDEDOR',
          )
        ) {
          await this.syncVendedorYEmpleadoParaUsuario(tx, usuario);
        }
      }

      const rolesFinalesSonAdmin = rolesNuevosNombres
        ? rolesNuevosNombres.includes('ADMIN')
        : this.esAdministrador(usuario.roles);
      const effectivePersonalizado = rolesFinalesSonAdmin
        ? false
        : personalizado;
      const effectiveMap = effectivePersonalizado ? normalizedMap : {};
      const effectiveEntries = effectivePersonalizado ? entries : [];

      const permisosAnteriores = normalizeUserModulePermissions(
        usuario.permisosModulos,
      );

      await tx.usuario.update({
        where: { id },
        data: {
          permisosModulosPersonalizados: effectivePersonalizado,
        },
      });

      await tx.usuarioPermisoModulo.deleteMany({
        where: { usuarioId: id },
      });

      if (effectivePersonalizado && effectiveEntries.length > 0) {
        await tx.usuarioPermisoModulo.createMany({
          data: effectiveEntries.map(([modulo, nivel]) => ({
            usuarioId: id,
            modulo,
            nivel,
          })),
        });
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: currentUserId ?? null,
        accion: 'USUARIO_PERMISOS_MODULO_ACTUALIZADOS',
        entidadTipo: 'USUARIO',
        entidadId: id,
        detalles: {
          personalizadoAnterior: Boolean(usuario.permisosModulosPersonalizados),
          personalizadoNuevo: effectivePersonalizado,
          permisosAnteriores,
          permisosNuevos: effectiveMap,
          ...(rolesNuevosNombres ? { rolesNuevos: rolesNuevosNombres } : {}),
        },
      });

      return {
        success: true,
        message: rolesFinalesSonAdmin
          ? 'Rol ADMIN completo asignado con acceso total a todos los módulos'
          : 'Permisos por módulo actualizados con éxito',
        data: {
          permisosModulosPersonalizados: effectivePersonalizado,
          permisosModulos: effectiveMap,
        },
      };
    });
  }

  async toggleStatus(id: string, currentUserId: string, empresaId: string) {
    if (id === currentUserId) {
      throw new BadRequestException(
        'No puedes desactivarte a ti mismo en el sistema',
      );
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // 1. Bloqueo pesimista exclusivo a nivel de empresa para serializar desactivaciones concurrentes
      await tx.$executeRaw`SELECT id FROM "empresas" WHERE id = ${empresaId} FOR UPDATE`;

      // 2. Verificar existencia del usuario dentro del tenant
      const usuario = await tx.usuario.findFirst({
        where: { id, empresaId },
        include: {
          roles: {
            include: {
              rol: true,
            },
          },
        },
      });

      if (!usuario) {
        throw new NotFoundException(`No se encontró el usuario con ID: ${id}`);
      }

      // 3. Si el usuario está activo y se va a desactivar, verificar bajo cerrojo que no sea el único ADMIN activo
      if (usuario.activo && this.esAdministrador(usuario.roles)) {
        const totalAdminsActivos = await this.contarAdminsActivos(
          tx,
          empresaId,
        );
        if (totalAdminsActivos <= 1) {
          throw new BadRequestException(
            'No se puede desactivar al único administrador activo de la empresa',
          );
        }
      }

      const usuarioActualizado = (await tx.usuario.update({
        where: { id },
        data: {
          activo: !usuario.activo,
        },
      })) || { activo: !usuario.activo };

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: currentUserId,
        accion: usuarioActualizado.activo
          ? 'USUARIO_ACTIVADO'
          : 'USUARIO_DESACTIVADO',
        entidadTipo: 'USUARIO',
        entidadId: id,
        detalles: {
          activoAnterior: usuario.activo,
          activoNuevo: usuarioActualizado.activo,
        },
      });

      return {
        success: true,
        message: `Usuario ${usuarioActualizado.activo ? 'activado' : 'desactivado'} con éxito`,
        activo: usuarioActualizado.activo,
      };
    });
  }

  async unlockAndResetPassword(
    id: string,
    empresaId: string,
    currentUserId?: string,
  ) {
    const usuario = await this.prisma.usuario.findFirst({
      where: { id, empresaId },
    });
    if (!usuario) {
      throw new NotFoundException(`No se encontró el usuario con ID: ${id}`);
    }

    // Generar contraseña temporal legible (ej. TEMP-4A2D)
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let randCode = '';
    for (let i = 0; i < 6; i++) {
      randCode += chars.charAt(randomInt(chars.length));
    }
    const tempPassword = `TEMP-${randCode}`;
    const passwordHash = await argon2.hash(tempPassword);

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.usuario.update({
        where: { id },
        data: {
          password: passwordHash,
          bloqueado: false,
          bloqueadoHasta: null,
          intentosFallidos: 0,
          requiereCambioPassword: true,
          // La contraseña cambió: se cierran todas las sesiones abiertas.
          sessionToken: null,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: currentUserId ?? null,
        accion: 'USUARIO_DESBLOQUEADO',
        entidadTipo: 'USUARIO',
        entidadId: id,
        detalles: { requiereCambioPassword: true },
      });
    });

    return {
      success: true,
      message: 'Usuario desbloqueado con éxito y contraseña temporal generada.',
      tempPassword,
    };
  }

  async forceChangePassword(
    userId: string,
    oldPassword: string,
    newPassword: string,
  ) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: userId },
      select: {
        password: true,
        bloqueado: true,
        bloqueadoHasta: true,
        empresaId: true,
      },
    });
    if (!usuario || !(await argon2.verify(usuario.password, oldPassword))) {
      throw new BadRequestException('La contraseña actual es incorrecta');
    }

    if (usuario.bloqueado && !usuario.bloqueadoHasta) {
      throw new ForbiddenException(
        'La cuenta está bloqueada por administración y no puede cambiar contraseña.',
      );
    }

    const passwordHash = await argon2.hash(newPassword);

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.usuario.update({
        where: { id: userId },
        data: {
          password: passwordHash,
          requiereCambioPassword: false,
          intentosFallidos: 0,
          bloqueado: usuario.bloqueado && !usuario.bloqueadoHasta,
          bloqueadoHasta: null,
        },
      });
      await recordAuditInTx(tx, {
        empresaId: usuario.empresaId,
        usuarioId: userId,
        accion: 'USUARIO_PASSWORD_CAMBIADO',
        entidadTipo: 'USUARIO',
        entidadId: userId,
        detalles: { requiereCambioPassword: false },
      });
    });

    return {
      success: true,
      message: 'Tu contraseña ha sido actualizada con éxito.',
    };
  }

  /**
   * Permite únicamente a un ADMIN cambiar la contraseña de cualquier usuario
   * de su misma empresa. Usa Argon2 (mismo algoritmo que login/alta) y revoca
   * la sesión activa del usuario afectado para invalidar refresh tokens.
   */
  async adminChangePassword(
    targetUserId: string,
    newPassword: string,
    empresaId: string,
    currentUserId: string,
    currentUserRoles?: string[] | null,
  ) {
    const callerRoles = (currentUserRoles || []).map((role) =>
      String(role).toUpperCase(),
    );
    if (!callerRoles.includes('ADMIN')) {
      throw new ForbiddenException(
        'Solo un administrador puede cambiar la contraseña de otro usuario.',
      );
    }

    const usuario = await this.prisma.usuario.findFirst({
      where: { id: targetUserId, empresaId },
      select: {
        id: true,
        email: true,
        empresaId: true,
        bloqueado: true,
        bloqueadoHasta: true,
      },
    });

    if (!usuario) {
      throw new NotFoundException(
        `No se encontró el usuario con ID: ${targetUserId}`,
      );
    }

    const passwordHash = await argon2.hash(newPassword);
    const clearTemporaryLock = Boolean(usuario.bloqueadoHasta);

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.usuario.update({
        where: { id: targetUserId },
        data: {
          password: passwordHash,
          requiereCambioPassword: false,
          intentosFallidos: 0,
          sessionToken: null,
          ...(clearTemporaryLock
            ? { bloqueado: false, bloqueadoHasta: null }
            : {}),
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: currentUserId,
        accion: 'USUARIO_PASSWORD_CAMBIADO_POR_ADMIN',
        entidadTipo: 'USUARIO',
        entidadId: targetUserId,
        detalles: {
          email: usuario.email,
          sesionesRevocadas: true,
        },
      });
    });

    return {
      success: true,
      message: 'La contraseña del usuario ha sido actualizada con éxito.',
    };
  }

  /**
   * Sincroniza y asegura que un usuario con rol COMERCIAL o VENDEDOR esté
   * registrado en la tabla `vendedores` y vinculado a su `empleado` para nómina.
   */
  async syncVendedorYEmpleadoParaUsuario(
    tx: Prisma.TransactionClient,
    usuario: {
      id: string;
      empresaId: string;
      nombre: string;
      apellido: string;
      email: string;
      sucursalId?: string | null;
    },
  ) {
    if (!tx.vendedor?.findFirst || !tx.empleado?.findFirst) {
      return;
    }

    try {
      // 1. Buscar o vincular el registro de vendedor para este usuario
      let vendedor = await tx.vendedor.findFirst({
        where: { usuarioId: usuario.id, empresaId: usuario.empresaId },
      });

      if (!vendedor) {
        // Intentar vincular por nombre similar o email
        vendedor = await tx.vendedor.findFirst({
          where: {
            empresaId: usuario.empresaId,
            OR: [
              {
                nombreMostrar: {
                  contains: usuario.nombre,
                  mode: 'insensitive',
                },
              },
              { usuario: { email: usuario.email } },
            ],
          },
        });

        if (vendedor) {
          vendedor = await tx.vendedor.update({
            where: { id: vendedor.id },
            data: { usuarioId: usuario.id },
          });
        } else {
          // Crear nuevo registro de vendedor
          const vCount = await tx.vendedor.count({
            where: { empresaId: usuario.empresaId },
          });
          const vCodigo = `VEN-${String(vCount + 1).padStart(3, '0')}`;
          vendedor = await tx.vendedor.create({
            data: {
              empresaId: usuario.empresaId,
              codigo: vCodigo,
              nombreMostrar: `${usuario.nombre} ${usuario.apellido}`.trim(),
              usuarioId: usuario.id,
              sucursalId: usuario.sucursalId ?? null,
              esComisionable: true,
              activo: true,
            },
          });
        }
      }

      // 2. Asegurar que el vendedor tenga su colaborador / empleado para nómina
      if (!vendedor.empleadoId) {
        let empleado = await tx.empleado.findFirst({
          where: {
            empresaId: usuario.empresaId,
            OR: [
              { email: usuario.email },
              {
                AND: [
                  {
                    nombres: { contains: usuario.nombre, mode: 'insensitive' },
                  },
                  {
                    apellidos: {
                      contains: usuario.apellido,
                      mode: 'insensitive',
                    },
                  },
                ],
              },
            ],
          },
        });

        if (!empleado) {
          const empCount = await tx.empleado.count({
            where: { empresaId: usuario.empresaId },
          });
          const empCodigo = `EMP-VEN-${String(empCount + 1).padStart(3, '0')}`;
          const randNum = Math.floor(100000 + Math.random() * 900000);
          const randInss = Math.floor(10000000 + Math.random() * 90000000);
          const cedulaGen = `001-${randNum}-0000V`;
          const inssGen = `${randInss}`;

          empleado = await tx.empleado.create({
            data: {
              empresaId: usuario.empresaId,
              codigo: empCodigo,
              nombres: usuario.nombre,
              apellidos: usuario.apellido,
              email: usuario.email,
              cedula: cedulaGen,
              numeroInss: inssGen,
              cargo: 'Asesor Comercial / Vendedor',
              areaContable: 'VENTAS',
              tipoContrato: 'INDETERMINADO',
              fechaIngreso: new Date(),
              salarioMensual: new Prisma.Decimal(12000),
              estado: 'ACTIVO',
              sucursalId: usuario.sucursalId ?? null,
            },
          });
        }

        await tx.vendedor.update({
          where: { id: vendedor.id },
          data: { empleadoId: empleado.id },
        });
      }
    } catch (e) {
      console.warn('Advertencia en syncVendedorYEmpleadoParaUsuario:', e);
    }
  }

  /**
   * Sincroniza todos los vendedores existentes con sus usuarios y empleados.
   */
  async syncAllVendedores(empresaId: string) {
    if (!this.prisma.usuario?.findMany) return { totalSincronizados: 0 };
    const usuariosComerciales = await this.prisma.usuario.findMany({
      where: {
        empresaId,
        roles: {
          some: {
            rol: {
              nombre: { in: ['COMERCIAL', 'VENDEDOR'] },
            },
          },
        },
      },
    });

    for (const u of usuariosComerciales) {
      await this.syncVendedorYEmpleadoParaUsuario(this.prisma, u);
    }

    return { totalSincronizados: usuariosComerciales.length };
  }
}
