import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EstadoCotizacion, ReglaComision } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateReglaComisionDto } from '../dto/create-regla-comision.dto';
import { UpdateReglaComisionDto } from '../dto/update-regla-comision.dto';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';

type ReglaSeed = {
  nombreVendedor: string | null;
  montoMinimo: number;
  montoMaximo: number | null;
  porcentaje: number;
};

@Injectable()
export class CommissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Escala estándar aplicable por defecto según directriz de dirección comercial:
   * - De C$ 1 a C$ 800,000: 3%
   * - De C$ 800,001 a C$ 1,200,000: 2%
   * - Más de C$ 1,200,000: 1%
   */
  private readonly escalaEstandarUniversal: ReglaSeed[] = [
    {
      nombreVendedor: null,
      montoMinimo: 1,
      montoMaximo: 800000,
      porcentaje: 3,
    },
    {
      nombreVendedor: null,
      montoMinimo: 800001,
      montoMaximo: 1200000,
      porcentaje: 2,
    },
    {
      nombreVendedor: null,
      montoMinimo: 1200001,
      montoMaximo: null,
      porcentaje: 1,
    },
  ];

  private readonly reglasPredeterminadas: ReglaSeed[] = [
    {
      nombreVendedor: 'DAVID',
      montoMinimo: 1,
      montoMaximo: 800000,
      porcentaje: 3,
    },
    {
      nombreVendedor: 'DAVID',
      montoMinimo: 800001,
      montoMaximo: 1200000,
      porcentaje: 2,
    },
    {
      nombreVendedor: 'DAVID',
      montoMinimo: 1200001,
      montoMaximo: null,
      porcentaje: 1,
    },
    {
      nombreVendedor: 'NYLSKA',
      montoMinimo: 1,
      montoMaximo: 300000,
      porcentaje: 2,
    },
    {
      nombreVendedor: 'NYLSKA',
      montoMinimo: 300001,
      montoMaximo: null,
      porcentaje: 1,
    },
  ];

  private validarTramo(
    montoMinimo: number,
    montoMaximo: number | null | undefined,
    porcentaje: number,
  ) {
    if (
      ![montoMinimo, porcentaje].every(Number.isFinite) ||
      montoMinimo < 0 ||
      porcentaje < 0
    ) {
      throw new BadRequestException(
        'Los montos y el porcentaje deben ser números positivos',
      );
    }
    if (montoMaximo !== null && montoMaximo !== undefined) {
      if (!Number.isFinite(montoMaximo) || montoMaximo < montoMinimo) {
        throw new BadRequestException(
          'El monto máximo no puede ser menor que el monto mínimo',
        );
      }
    }
  }

  private async validarUsuarioEmpresa(usuarioId: string, empresaId: string) {
    const usuario = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, empresaId },
      select: { id: true },
    });
    if (!usuario) {
      throw new NotFoundException(
        'El vendedor no existe o no pertenece a tu empresa',
      );
    }
  }

  async create(
    createDto: CreateReglaComisionDto,
    empresaId: string,
    usuarioActorId?: string,
  ) {
    this.validarTramo(
      createDto.montoMinimo,
      createDto.montoMaximo,
      createDto.porcentaje,
    );
    if (createDto.usuarioId) {
      await this.validarUsuarioEmpresa(createDto.usuarioId, empresaId);
    }

    return this.prisma.$transaction(async (tx) => {
      const regla = await tx.reglaComision.create({
        data: {
          ...createDto,
          nombreVendedor: createDto.nombreVendedor?.trim() || null,
          empresaId,
          activo: createDto.activo ?? true,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioActorId,
        accion: 'REGLA_COMISION_CREADA',
        entidadTipo: 'REGLA_COMISION',
        entidadId: regla.id,
        detalles: {
          usuarioVendedorId: createDto.usuarioId ?? null,
          nombreVendedor: createDto.nombreVendedor?.trim() || null,
          montoMinimo: createDto.montoMinimo,
          montoMaximo: createDto.montoMaximo ?? null,
          porcentaje: createDto.porcentaje,
        },
      });
      return regla;
    });
  }

  async findAll(empresaId: string) {
    return this.prisma.reglaComision.findMany({
      where: { empresaId },
      orderBy: [{ nombreVendedor: 'asc' }, { montoMinimo: 'asc' }],
      include: {
        usuario: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
      },
    });
  }

  async findOne(id: string, empresaId: string) {
    const regla = await this.prisma.reglaComision.findFirst({
      where: { id, empresaId },
    });
    if (!regla) {
      throw new NotFoundException(
        `No se encontró la regla de comisión con ID: ${id}`,
      );
    }
    return regla;
  }

  async update(
    id: string,
    updateDto: UpdateReglaComisionDto,
    empresaId: string,
    usuarioActorId?: string,
  ) {
    const regla = await this.findOne(id, empresaId);
    if (updateDto.usuarioId) {
      await this.validarUsuarioEmpresa(updateDto.usuarioId, empresaId);
    }

    const montoMinimo =
      updateDto.montoMinimo !== undefined
        ? updateDto.montoMinimo
        : Number(regla.montoMinimo);
    const montoMaximo =
      updateDto.montoMaximo === undefined
        ? regla.montoMaximo !== null
          ? Number(regla.montoMaximo)
          : null
        : updateDto.montoMaximo;
    const porcentaje = updateDto.porcentaje ?? regla.porcentaje;
    this.validarTramo(montoMinimo, montoMaximo, porcentaje);

    return this.prisma.$transaction(async (tx) => {
      const actualizada = await tx.reglaComision.update({
        where: { id },
        data: {
          ...updateDto,
          ...(updateDto.nombreVendedor !== undefined
            ? { nombreVendedor: updateDto.nombreVendedor?.trim() || null }
            : {}),
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioActorId,
        accion: 'REGLA_COMISION_ACTUALIZADA',
        entidadTipo: 'REGLA_COMISION',
        entidadId: id,
        detalles: {
          camposModificados: Object.keys(updateDto),
          porcentajeAnterior: regla.porcentaje,
          porcentajeNuevo: actualizada.porcentaje,
          activoAnterior: regla.activo,
          activoNuevo: actualizada.activo,
        },
      });
      return actualizada;
    });
  }

  async remove(id: string, empresaId: string, usuarioActorId?: string) {
    const existente = await this.findOne(id, empresaId);
    return this.prisma.$transaction(async (tx) => {
      const eliminada = await tx.reglaComision.delete({ where: { id } });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioActorId,
        accion: 'REGLA_COMISION_ELIMINADA',
        entidadTipo: 'REGLA_COMISION',
        entidadId: id,
        detalles: {
          usuarioVendedorId: existente.usuarioId,
          nombreVendedor: existente.nombreVendedor,
          montoMinimo: String(existente.montoMinimo),
          montoMaximo:
            existente.montoMaximo === null
              ? null
              : String(existente.montoMaximo),
          porcentaje: existente.porcentaje,
        },
      });
      return eliminada;
    });
  }

  async seedDefaultRules(empresaId: string, usuarioActorId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const resultados: ReglaComision[] = [];

      for (const regla of this.reglasPredeterminadas) {
        const existente = await tx.reglaComision.findFirst({
          where: {
            empresaId,
            usuarioId: null,
            nombreVendedor: regla.nombreVendedor,
            montoMinimo: regla.montoMinimo,
            montoMaximo: regla.montoMaximo,
          },
        });

        if (existente) {
          resultados.push(
            await tx.reglaComision.update({
              where: { id: existente.id },
              data: { porcentaje: regla.porcentaje, activo: true },
            }),
          );
        } else {
          resultados.push(
            await tx.reglaComision.create({
              data: { ...regla, empresaId, usuarioId: null, activo: true },
            }),
          );
        }
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioActorId,
        accion: 'REGLAS_COMISION_PREDETERMINADAS_APLICADAS',
        entidadTipo: 'EMPRESA',
        entidadId: empresaId,
        detalles: { reglasProcesadas: resultados.length },
      });
      return resultados;
    });
  }

  /**
   * Siembra la escala universal para todos los vendedores activos de la empresa
   * (C$ 1-800k: 3%, C$ 800k-1.2M: 2%, C$ >1.2M: 1%), tanto a nivel global como vinculado por usuarioId.
   */
  async seedRulesForAllSellers(empresaId: string, usuarioActorId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const resultados: ReglaComision[] = [];

      // 1. Escala Universal (Global: usuarioId = null, nombreVendedor = null)
      for (const regla of this.escalaEstandarUniversal) {
        const existente = await tx.reglaComision.findFirst({
          where: {
            empresaId,
            usuarioId: null,
            nombreVendedor: null,
            montoMinimo: regla.montoMinimo,
            montoMaximo: regla.montoMaximo,
          },
        });

        if (existente) {
          resultados.push(
            await tx.reglaComision.update({
              where: { id: existente.id },
              data: { porcentaje: regla.porcentaje, activo: true },
            }),
          );
        } else {
          resultados.push(
            await tx.reglaComision.create({
              data: { ...regla, empresaId, usuarioId: null, activo: true },
            }),
          );
        }
      }

      // 2. Escala explícita para cada asesor comercial de la empresa
      const vendedores = await tx.usuario.findMany({
        where: {
          empresaId,
          roles: {
            some: {
              rol: { nombre: { in: ['COMERCIAL', 'GERENTE', 'ADMIN'] } },
            },
          },
        },
        select: { id: true, nombre: true, apellido: true },
      });

      for (const vendedor of vendedores) {
        for (const regla of this.escalaEstandarUniversal) {
          const existente = await tx.reglaComision.findFirst({
            where: {
              empresaId,
              usuarioId: vendedor.id,
              montoMinimo: regla.montoMinimo,
              montoMaximo: regla.montoMaximo,
            },
          });

          if (existente) {
            resultados.push(
              await tx.reglaComision.update({
                where: { id: existente.id },
                data: { porcentaje: regla.porcentaje, activo: true },
              }),
            );
          } else {
            resultados.push(
              await tx.reglaComision.create({
                data: {
                  empresaId,
                  usuarioId: vendedor.id,
                  nombreVendedor:
                    `${vendedor.nombre} ${vendedor.apellido}`.trim(),
                  montoMinimo: regla.montoMinimo,
                  montoMaximo: regla.montoMaximo,
                  porcentaje: regla.porcentaje,
                  activo: true,
                },
              }),
            );
          }
        }
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioActorId,
        accion: 'REGLAS_COMISION_VENDEDORES_APLICADAS',
        entidadTipo: 'EMPRESA',
        entidadId: empresaId,
        detalles: {
          vendedoresProcesados: vendedores.length,
          reglasProcesadas: resultados.length,
        },
      });
      return resultados;
    });
  }

  async calculateCommission(
    empresaId: string,
    usuarioId: string,
    montoVentas: number,
  ) {
    if (!Number.isFinite(montoVentas) || montoVentas < 0) {
      throw new BadRequestException(
        'El monto de ventas debe ser un número positivo',
      );
    }

    const usuario = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, empresaId },
      select: { id: true, nombre: true, apellido: true },
    });
    if (!usuario) {
      throw new NotFoundException(
        'El vendedor no existe o no pertenece a tu empresa',
      );
    }

    const reglas = await this.prisma.reglaComision.findMany({
      where: {
        empresaId,
        activo: true,
        montoMinimo: { lte: montoVentas },
        OR: [{ montoMaximo: null }, { montoMaximo: { gte: montoVentas } }],
      },
      orderBy: { montoMinimo: 'desc' },
    });

    const nombresUsuario = [
      usuario.nombre,
      `${usuario.nombre} ${usuario.apellido}`,
    ].map((nombre) => nombre.trim().toLocaleUpperCase('es'));
    const regla = reglas
      .map((candidata: ReglaComision) => {
        const coincideUsuario = candidata.usuarioId === usuarioId;
        const coincideNombre =
          !candidata.usuarioId &&
          Boolean(
            candidata.nombreVendedor &&
            nombresUsuario.includes(
              candidata.nombreVendedor.trim().toLocaleUpperCase('es'),
            ),
          );
        const esGeneral = !candidata.usuarioId && !candidata.nombreVendedor;
        return {
          candidata,
          prioridad: coincideUsuario
            ? 3
            : coincideNombre
              ? 2
              : esGeneral
                ? 1
                : 0,
        };
      })
      .filter(({ prioridad }) => prioridad > 0)
      .sort((a, b) => b.prioridad - a.prioridad)[0]?.candidata;

    if (!regla) {
      throw new NotFoundException(
        'No existe una regla de comisión aplicable para este vendedor y monto',
      );
    }

    return {
      porcentaje: regla.porcentaje,
      montoComision:
        Math.round(((montoVentas * regla.porcentaje) / 100) * 100) / 100,
    };
  }

  /**
   * Genera el tablero y reporte consolidado de liquidación de comisiones para todo el equipo de ventas.
   * REGLA OFICIAL DE PROPIEDAD: Las ventas, ganancias y comisiones se acreditan SIEMPRE al vendedor
   * titular del cliente (`cliente.vendedorId`), incluso cuando otro asesor atendió la operación en su ausencia.
   */
  async getTeamSettlement(empresaId: string, mes?: string) {
    let dateRangeFilter: { gte: Date; lte: Date } | undefined;
    if (mes && /^\d{4}-\d{2}$/.test(mes.trim())) {
      const [y, m] = mes.trim().split('-').map(Number);
      dateRangeFilter = {
        gte: new Date(Date.UTC(y, m - 1, 1, 0, 0, 0)),
        lte: new Date(Date.UTC(y, m, 0, 23, 59, 59, 999)),
      };
    }

    const usuarios = await this.prisma.usuario.findMany({
      where: {
        empresaId,
        activo: true,
        roles: {
          some: {
            rol: { nombre: { in: ['COMERCIAL', 'VENDEDOR', 'GERENTE', 'ADMIN'] } },
          },
        },
      },
      select: { id: true, nombre: true, apellido: true, email: true },
      orderBy: { nombre: 'asc' },
    });

    const cotizacionesRaw = await this.prisma.cotizacion.findMany({
      where: {
        OR: [{ empresaId }, { cliente: { empresaId } }],
        ...(dateRangeFilter ? { createdAt: dateRangeFilter } : {}),
      },
      include: {
        cliente: {
          include: {
            vendedorAsignado: {
              select: { id: true, nombre: true, apellido: true, email: true },
            },
          },
        },
        asesor: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
        contratos: {
          select: { id: true, estado: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Deduplicar versiones: tomar únicamente la versión vigente de cada cotización
    const latestByGroup = new Map<string, (typeof cotizacionesRaw)[number]>();
    for (const q of cotizacionesRaw) {
      const groupKey = q.numeroCotizacion || q.id;
      const prev = latestByGroup.get(groupKey);
      if (!prev || Number(q.version || 1) >= Number(prev.version || 1)) {
        latestByGroup.set(groupKey, q);
      }
    }
    const cotizaciones = Array.from(latestByGroup.values());

    // Facturas reales no canceladas para reflejar lo facturado por titular
    const facturas = this.prisma.factura?.findMany
      ? await this.prisma.factura.findMany({
          where: {
            OR: [{ empresaId }, { cliente: { empresaId } }],
            estado: { not: 'CANCELADA' as any },
            tipoFactura: { not: 'CARGO_DANOS' as any },
            ...(dateRangeFilter ? { fechaEmision: dateRangeFilter } : {}),
          },
          include: {
            cliente: { select: { vendedorId: true } },
            vendedor: { select: { usuarioId: true } },
            cotizacion: { select: { asesorId: true } },
            contrato: { select: { cotizacion: { select: { asesorId: true } } } },
          },
        })
      : [];

    const reglas = await this.prisma.reglaComision.findMany({
      where: { empresaId, activo: true },
      orderBy: { montoMinimo: 'desc' },
    });

    type VentaDetalle = {
      cotizacionId: string;
      numeroCotizacion: string;
      clienteNombre: string;
      fecha: string;
      subtotal: number;
      total: number;
      estado: string;
      atendidoPor: string | null;
      fueApoyo: boolean;
    };

    const statsByUser = new Map<
      string,
      {
        totalCotizaciones: number;
        cotizacionesAprobadas: number;
        contratosGenerados: number;
        montoTotalVendido: number;
        montoFacturado: number;
        facturasEmitidas: number;
        ventasAtendidasPorApoyo: number;
        apoyosBrindados: number;
        detalleVentas: VentaDetalle[];
      }
    >();

    for (const u of usuarios) {
      statsByUser.set(u.id, {
        totalCotizaciones: 0,
        cotizacionesAprobadas: 0,
        contratosGenerados: 0,
        montoTotalVendido: 0,
        montoFacturado: 0,
        facturasEmitidas: 0,
        ventasAtendidasPorApoyo: 0,
        apoyosBrindados: 0,
        detalleVentas: [],
      });
    }

    for (const q of cotizaciones) {
      // REGLA DE PROPIEDAD: Prioridad absoluta al titular del cliente (cliente.vendedorId)
      const ownerId = q.cliente?.vendedorId || q.asesorId || q.asesor?.id;
      if (!ownerId || !statsByUser.has(ownerId)) continue;

      const atendioId = q.asesorId || q.asesor?.id || null;
      const fueApoyo = Boolean(
        q.cliente?.vendedorId && atendioId && atendioId !== q.cliente.vendedorId,
      );

      const st = statsByUser.get(ownerId)!;
      st.totalCotizaciones += 1;

      const isWon =
        q.estado === EstadoCotizacion.ACEPTADA ||
        q.estado === EstadoCotizacion.CONVERTIDA_A_CONTRATO ||
        q.estado === EstadoCotizacion.FACTURADA;

      if (isWon) {
        st.cotizacionesAprobadas += 1;
        st.montoTotalVendido += Number(q.total || 0);
        st.contratosGenerados += (q.contratos || []).filter(
          (c) => c.estado !== 'CANCELADO',
        ).length;
        if (fueApoyo) {
          st.ventasAtendidasPorApoyo += 1;
        }
        st.detalleVentas.push({
          cotizacionId: q.id,
          numeroCotizacion: q.numeroCotizacion,
          clienteNombre: q.cliente?.nombre || 'Cliente',
          fecha: q.createdAt
            ? new Date(q.createdAt).toISOString()
            : new Date().toISOString(),
          subtotal: Math.round(Number(q.subtotal || 0) * 100) / 100,
          total: Math.round(Number(q.total || 0) * 100) / 100,
          estado: q.estado,
          atendidoPor: q.asesor
            ? `${q.asesor.nombre} ${q.asesor.apellido}`.trim()
            : null,
          fueApoyo,
        });
      }

      if (fueApoyo && atendioId && statsByUser.has(atendioId)) {
        statsByUser.get(atendioId)!.apoyosBrindados += 1;
      }
    }

    for (const f of facturas) {
      const ownerId =
        f.cliente?.vendedorId ||
        f.vendedor?.usuarioId ||
        f.cotizacion?.asesorId ||
        f.contrato?.cotizacion?.asesorId;
      if (!ownerId || !statsByUser.has(ownerId)) continue;
      const st = statsByUser.get(ownerId)!;
      st.montoFacturado += Number(f.total || 0);
      st.facturasEmitidas += 1;
    }

    const usuariosVisibles = usuarios.filter((u) => {
      const st = statsByUser.get(u.id);
      if (st && (st.montoTotalVendido > 0 || st.totalCotizaciones > 0 || st.montoFacturado > 0)) {
        return true;
      }
      const mail = (u.email || '').toLowerCase();
      return !(
        mail.includes('prueba') ||
        mail.includes('preuba') ||
        mail.includes('rentaaal') ||
        mail === 'admin@rental.com'
      );
    });

    const liquidaciones = usuariosVisibles.map((u) => {
      const stats = statsByUser.get(u.id) || {
        totalCotizaciones: 0,
        cotizacionesAprobadas: 0,
        contratosGenerados: 0,
        montoTotalVendido: 0,
        montoFacturado: 0,
        facturasEmitidas: 0,
        ventasAtendidasPorApoyo: 0,
        apoyosBrindados: 0,
        detalleVentas: [],
      };

      const montoVentas = Math.round(stats.montoTotalVendido * 100) / 100;
      const montoFacturado = Math.round(stats.montoFacturado * 100) / 100;
      let porcentaje = 0;
      let comisionTotal = 0;
      let tramoAplicado = 'Sin ventas registradas';
      let estado = 'SIN_VENTAS';

      if (montoVentas > 0) {
        const reglasAplicables = reglas.filter((r) => {
          const rMin = Number(r.montoMinimo);
          const rMax = r.montoMaximo !== null ? Number(r.montoMaximo) : null;
          return rMin <= montoVentas && (rMax === null || rMax >= montoVentas);
        });

        const nombresUsuario = [u.nombre, `${u.nombre} ${u.apellido}`].map(
          (n) => n.trim().toLocaleUpperCase('es'),
        );

        const regla = reglasAplicables
          .map((candidata: ReglaComision) => {
            const coincideUsuario = candidata.usuarioId === u.id;
            const coincideNombre =
              !candidata.usuarioId &&
              Boolean(
                candidata.nombreVendedor &&
                nombresUsuario.includes(
                  candidata.nombreVendedor.trim().toLocaleUpperCase('es'),
                ),
              );
            const esGeneral = !candidata.usuarioId && !candidata.nombreVendedor;
            return {
              candidata,
              prioridad: coincideUsuario
                ? 3
                : coincideNombre
                  ? 2
                  : esGeneral
                    ? 1
                    : 0,
            };
          })
          .filter(({ prioridad }) => prioridad > 0)
          .sort((a, b) => b.prioridad - a.prioridad)[0]?.candidata;

        if (regla) {
          porcentaje = regla.porcentaje;
          comisionTotal =
            Math.round(((montoVentas * regla.porcentaje) / 100) * 100) / 100;
          const rMin = Number(regla.montoMinimo);
          const rMax =
            regla.montoMaximo !== null ? Number(regla.montoMaximo) : null;
          tramoAplicado = `De C$ ${rMin.toLocaleString()} a ${rMax ? `C$ ${rMax.toLocaleString()}` : 'más'} (${regla.porcentaje}%)`;
          estado = 'POR_LIQUIDAR';
        } else {
          if (montoVentas <= 800000) {
            porcentaje = 3;
            tramoAplicado = 'De C$ 1 a C$ 800,000 (3%)';
          } else if (montoVentas <= 1200000) {
            porcentaje = 2;
            tramoAplicado = 'De C$ 800,001 a C$ 1,200,000 (2%)';
          } else {
            porcentaje = 1;
            tramoAplicado = 'Más de C$ 1,200,000 (1%)';
          }
          comisionTotal =
            Math.round(((montoVentas * porcentaje) / 100) * 100) / 100;
          estado = 'POR_LIQUIDAR';
        }
      }

      return {
        usuarioId: u.id,
        nombre: `${u.nombre} ${u.apellido}`.trim(),
        email: u.email,
        totalCotizaciones: stats.totalCotizaciones,
        cotizacionesAprobadas: stats.cotizacionesAprobadas,
        contratosGenerados: stats.contratosGenerados,
        totalVendido: montoVentas,
        totalFacturado: montoFacturado,
        facturasEmitidas: stats.facturasEmitidas,
        ventasAtendidasPorApoyo: stats.ventasAtendidasPorApoyo,
        apoyosBrindados: stats.apoyosBrindados,
        porcentajeAplicado: porcentaje,
        comisionTotal,
        tramoAplicado,
        estado,
        detalleVentas: stats.detalleVentas,
      };
    });

    liquidaciones.sort((a, b) => {
      if (b.totalVendido !== a.totalVendido) return b.totalVendido - a.totalVendido;
      return b.totalFacturado - a.totalFacturado;
    });

    const totalVendidoEquipo = liquidaciones.reduce(
      (acc, l) => acc + l.totalVendido,
      0,
    );
    const totalFacturadoEquipo = liquidaciones.reduce(
      (acc, l) => acc + l.totalFacturado,
      0,
    );
    const totalComisionesEquipo = liquidaciones.reduce(
      (acc, l) => acc + l.comisionTotal,
      0,
    );
    const totalContratos = liquidaciones.reduce(
      (acc, l) => acc + l.contratosGenerados,
      0,
    );
    const totalVentasPorApoyo = liquidaciones.reduce(
      (acc, l) => acc + l.ventasAtendidasPorApoyo,
      0,
    );
    const vendedoresConVentas = liquidaciones.filter(
      (l) => l.totalVendido > 0,
    ).length;
    const vendedorLider = liquidaciones.find((l) => l.totalVendido > 0) || liquidaciones[0] || null;
    const tasaEfectivaPromedio =
      totalVendidoEquipo > 0
        ? Math.round((totalComisionesEquipo / totalVendidoEquipo) * 1000) / 10
        : 0;

    return {
      periodo: mes || 'TODOS',
      resumen: {
        totalVendidoEquipo: Math.round(totalVendidoEquipo * 100) / 100,
        totalFacturadoEquipo: Math.round(totalFacturadoEquipo * 100) / 100,
        totalComisionesEquipo: Math.round(totalComisionesEquipo * 100) / 100,
        totalContratos,
        totalVentasPorApoyo,
        vendedoresConVentas,
        totalVendedores: liquidaciones.length,
        vendedorLider: vendedorLider
          ? {
              usuarioId: vendedorLider.usuarioId,
              nombre: vendedorLider.nombre,
              montoVendido: vendedorLider.totalVendido,
              comision: vendedorLider.comisionTotal,
            }
          : null,
        tasaEfectivaPromedio,
      },
      liquidaciones,
    };
  }
}
