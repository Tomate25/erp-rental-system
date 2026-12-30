import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CreateDespachoDto,
  CreateRetornoDto,
  CreateSolicitudDespachoDto,
  ScheduleSolicitudDespachoDto,
  CreateSolicitudRetornoDto,
  UpdateEstadoSolicitudDto,
  SwapEquipmentDto,
  SeleccionarDestinoCreditoDto,
  ConfirmarEntregaObraDto,
  FacturarSobretiempoRetornoDto,
  ExonerarSobretiempoRetornoDto,
  VoidOperationActaDto,
} from '../dto/create-operations.dto';
import {
  EstadoContrato,
  EstadoEquipo,
  TipoControlEquipo,
  SeveridadDano,
  EstadoSolicitudOperativa,
  EstadoCorteFacturacion,
  OrigenLecturaHorometro,
  TipoMantenimiento,
  EstadoMantenimiento,
  EstadoLiquidacionRetorno,
  EstadoReserva,
  EstadoUsoDocumento,
  TipoCierreContrato,
  TipoDocumentoSerie,
  EstadoNotaCxc,
  OrigenNotaCxc,
  TipoNotaCxc,
  TipoFactura,
  CondicionPagoFactura,
  EstadoFactura,
  EstadoCxcFactura,
  Prisma,
} from '@prisma/client';
import {
  calculateReturnOvertime,
  type ReturnOvertimeSummary,
} from '../utils/overtime-calculator.util';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';
import {
  assertScheduledDate,
  parseValidDate,
} from '../utils/operation-dates.util';
import { rentalCalendarDay, rentalCutUsage } from '../../billing/daily-usage';
import {
  nextDispatchRequestCode,
  nextReturnRequestCode,
} from '../../../common/utils/numbering.util';
import { NumberingService } from '../../numbering/services/numbering.service';
import { formatEquipmentFullName } from '../../../common/utils/equipment-description.util';

@Injectable()
export class OperationsService {
  private readonly numberingService: NumberingService;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() numberingService?: NumberingService,
  ) {
    this.numberingService = numberingService ?? new NumberingService(prisma);
  }

  // --- SOLICITUDES DE DESPACHO ---

  async createSolicitudDespacho(
    dto: CreateSolicitudDespachoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      contratoId,
      solicitadoPor,
      fechaProgramada,
      direccionEntrega,
      comentarios,
    } = dto;

    const contrato = await this.prisma.contrato.findFirst({
      where: { id: contratoId, sucursal: { empresaId } },
      include: { sucursal: true, cliente: true },
    });

    if (!contrato)
      throw new NotFoundException(
        `No se encontró el contrato con ID: ${contratoId}`,
      );

    const fechaProgramadaValida = parseValidDate(
      fechaProgramada,
      'La fecha programada',
    );

    return this.prisma.$transaction(async (tx) => {
      const codigo = await nextDispatchRequestCode(
        tx,
        empresaId,
        undefined,
        contrato.sucursalId,
        usuarioId,
      );
      const solicitud = await tx.solicitudDespacho.create({
        data: {
          codigo,
          empresaId,
          sucursalId: contrato.sucursalId,
          contratoId: contrato.id,
          solicitadoPor,
          fechaProgramada: fechaProgramadaValida,
          direccionEntrega: direccionEntrega || contrato.cliente.direccion,
          comentarios,
          estado: EstadoSolicitudOperativa.PENDIENTE,
        },
        include: {
          contrato: { include: { cliente: true } },
          sucursal: true,
          despachos: true,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'SOLICITUD_DESPACHO_CREADA',
        entidadTipo: 'SOLICITUD_DESPACHO',
        entidadId: solicitud.id,
        detalles: { contratoId, codigo, fechaProgramada },
      });
      return solicitud;
    });
  }

  async findAllSolicitudesDespacho(
    empresaId: string,
    estado?: EstadoSolicitudOperativa,
  ) {
    const whereClause: Prisma.SolicitudDespachoWhereInput = { empresaId };
    if (estado) whereClause.estado = estado;

    return this.prisma.solicitudDespacho.findMany({
      where: whereClause,
      include: {
        contrato: { include: { cliente: true } },
        sucursal: true,
        despachos: { include: { items: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async scheduleSolicitudDespacho(
    id: string,
    dto: ScheduleSolicitudDespachoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const solicitud = await this.prisma.solicitudDespacho.findFirst({
      where: { id, empresaId },
    });
    if (!solicitud)
      throw new NotFoundException(`Solicitud de despacho no encontrada: ${id}`);
    if (['COMPLETADA', 'CANCELADA', 'RECHAZADA'].includes(solicitud.estado)) {
      throw new BadRequestException(
        'Solo se pueden programar solicitudes de despacho pendientes',
      );
    }
    const fechaProgramada = parseValidDate(dto.fechaProgramada, 'La fecha programada');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.solicitudDespacho.update({
        where: { id },
        data: { fechaProgramada },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'SOLICITUD_DESPACHO_REPROGRAMADA',
        entidadTipo: 'SOLICITUD_DESPACHO',
        entidadId: id,
        detalles: {
          contratoId: solicitud.contratoId,
          fechaAnterior: solicitud.fechaProgramada,
          fechaProgramada,
        },
      });
      return updated;
    });
  }

  async updateEstadoSolicitudDespacho(
    id: string,
    dto: UpdateEstadoSolicitudDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const solicitud = await this.prisma.solicitudDespacho.findFirst({
      where: { id, empresaId },
    });

    if (!solicitud)
      throw new NotFoundException(`Solicitud de despacho no encontrada: ${id}`);

    return this.prisma.$transaction(async (tx) => {
      const actualizada = await tx.solicitudDespacho.update({
        where: { id },
        data: {
          estado: dto.estado,
          comentarios: dto.comentarios || solicitud.comentarios,
        },
        include: { contrato: true },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: `SOLICITUD_DESPACHO_${dto.estado}`,
        entidadTipo: 'SOLICITUD_DESPACHO',
        entidadId: id,
        detalles: {
          estadoAnterior: solicitud.estado,
          estadoNuevo: dto.estado,
          contratoId: solicitud.contratoId,
        },
      });
      return actualizada;
    });
  }

  // --- SOLICITUDES DE RETORNO ---

  async createSolicitudRetorno(
    dto: CreateSolicitudRetornoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      contratoId,
      solicitadoPor,
      fechaProgramada,
      lugarRecoleccion,
      comentarios,
    } = dto;

    const contrato = await this.prisma.contrato.findFirst({
      where: { id: contratoId, sucursal: { empresaId } },
      include: { sucursal: true, cliente: true },
    });

    if (!contrato)
      throw new NotFoundException(
        `No se encontró el contrato con ID: ${contratoId}`,
      );

    // Fecha programada válida, no anterior al inicio del contrato ni > 1 año adelante.
    const fechaProgramadaValida = assertScheduledDate(fechaProgramada, {
      desde: contrato.fechaInicio,
      campo: 'La fecha programada de retorno',
    });

    return this.prisma.$transaction(async (tx) => {
      const codigo = await nextReturnRequestCode(
        tx,
        empresaId,
        undefined,
        contrato.sucursalId,
        usuarioId,
      );
      const solicitud = await tx.solicitudRetorno.create({
        data: {
          codigo,
          empresaId,
          sucursalId: contrato.sucursalId,
          contratoId: contrato.id,
          solicitadoPor,
          fechaProgramada: fechaProgramadaValida,
          lugarRecoleccion: lugarRecoleccion || contrato.cliente.direccion,
          comentarios,
          estado: EstadoSolicitudOperativa.PENDIENTE,
        },
        include: {
          contrato: { include: { cliente: true } },
          sucursal: true,
          devoluciones: true,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'SOLICITUD_RETORNO_CREADA',
        entidadTipo: 'SOLICITUD_RETORNO',
        entidadId: solicitud.id,
        detalles: { contratoId, codigo, fechaProgramada },
      });
      return solicitud;
    });
  }

  async findAllSolicitudesRetorno(
    empresaId: string,
    estado?: EstadoSolicitudOperativa,
  ) {
    const whereClause: Prisma.SolicitudRetornoWhereInput = { empresaId };
    if (estado) whereClause.estado = estado;

    return this.prisma.solicitudRetorno.findMany({
      where: whereClause,
      include: {
        contrato: { include: { cliente: true } },
        sucursal: true,
        devoluciones: { include: { items: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateEstadoSolicitudRetorno(
    id: string,
    dto: UpdateEstadoSolicitudDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const solicitud = await this.prisma.solicitudRetorno.findFirst({
      where: { id, empresaId },
    });

    if (!solicitud)
      throw new NotFoundException(`Solicitud de retorno no encontrada: ${id}`);

    return this.prisma.$transaction(async (tx) => {
      const actualizada = await tx.solicitudRetorno.update({
        where: { id },
        data: {
          estado: dto.estado,
          comentarios: dto.comentarios || solicitud.comentarios,
        },
        include: { contrato: true },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: `SOLICITUD_RETORNO_${dto.estado}`,
        entidadTipo: 'SOLICITUD_RETORNO',
        entidadId: id,
        detalles: {
          estadoAnterior: solicitud.estado,
          estadoNuevo: dto.estado,
          contratoId: solicitud.contratoId,
        },
      });
      return actualizada;
    });
  }

  // --- EJECUCIÓN FÍSICA: DESPACHO E INSPECCIÓN DE SALIDA ---

  // --- EJECUCIÓN FÍSICA: DESPACHO E INSPECCIÓN DE SALIDA ---

  async createDespacho(
    dto: CreateDespachoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      contratoId,
      solicitudDespachoId,
      operadorNombre,
      vehiculoEnvio,
      comentarios,
      items,
    } = dto;

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const contrato = await tx.contrato.findFirst({
        where: {
          id: contratoId,
          sucursal: { empresaId },
        },
        include: { sucursal: true, cliente: true, items: true, reservas: true },
      });

      if (!contrato) {
        throw new NotFoundException(
          `No se encontró el contrato con ID: ${contratoId}`,
        );
      }
      if (contrato.estado && contrato.estado !== 'ACTIVO') {
        throw new BadRequestException(
          `Solo se pueden realizar despachos sobre contratos en estado ACTIVO. Estado actual: ${contrato.estado}`,
        );
      }

      if (solicitudDespachoId) {
        const solicitud = await tx.solicitudDespacho.findFirst({
          where: {
            id: solicitudDespachoId,
            empresaId,
            contratoId: contrato.id,
          },
          select: { id: true, estado: true },
        });
        if (!solicitud) {
          throw new BadRequestException(
            'La solicitud de despacho no pertenece a la empresa o al contrato indicado',
          );
        }
        if (
          solicitud.estado === EstadoSolicitudOperativa.COMPLETADA ||
          solicitud.estado === EstadoSolicitudOperativa.CANCELADA ||
          solicitud.estado === EstadoSolicitudOperativa.RECHAZADA
        ) {
          throw new BadRequestException(
            `La solicitud de despacho ya está ${solicitud.estado}.`,
          );
        }
      }

      // Validar sobredespacho, doble despacho y pertenencia de cada equipo
      for (const item of items) {
        await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${item.equipoId} FOR UPDATE`;

        const equipo = await tx.equipo.findFirst({
          where: {
            id: item.equipoId,
            empresaId,
          },
        });
        if (!equipo) {
          throw new BadRequestException(
            'El equipo no pertenece a la empresa indicada',
          );
        }

        const cantDespachada = item.cantidad !== undefined ? item.cantidad : 1;
        if (!Number.isInteger(cantDespachada) || cantDespachada < 1) {
          throw new BadRequestException(
            'La cantidad a despachar debe ser un entero mayor a cero.',
          );
        }

        // Solo se despacha lo contratado, y solo equipos aptos y con existencia.
        if (
          Array.isArray(contrato.items) &&
          contrato.items.length > 0 &&
          !contrato.items.some((it) => it.equipoId === equipo.id)
        ) {
          throw new BadRequestException(
            `El equipo ${equipo.modelo} no forma parte del contrato ${contrato.codigo}.`,
          );
        }
        const estadosNoAptos: string[] = [
          EstadoEquipo.BAJA,
          EstadoEquipo.FUERA_DE_SERVICIO,
          EstadoEquipo.EN_MANTENIMIENTO,
          EstadoEquipo.MANTENIMIENTO,
          EstadoEquipo.EN_INSPECCION,
        ];
        if (estadosNoAptos.includes(equipo.estado)) {
          throw new BadRequestException(
            `El equipo ${equipo.modelo} no puede despacharse: estado ${equipo.estado}.`,
          );
        }
        const reservadoParaContrato = Boolean(
          (contrato.reservas || []).some((r) => r.equipoId === equipo.id),
        );
        if (!reservadoParaContrato) {
          if (
            equipo.tipoControl === TipoControlEquipo.SERIALIZADO &&
            equipo.estado !== EstadoEquipo.DISPONIBLE
          ) {
            throw new BadRequestException(
              `El equipo ${equipo.modelo} no está disponible (estado ${equipo.estado}).`,
            );
          }
          if (
            equipo.tipoControl !== TipoControlEquipo.SERIALIZADO &&
            (equipo.cantidadDisponible ?? equipo.cantidadTotal ?? 0) < cantDespachada
          ) {
            throw new BadRequestException(
              `Existencia insuficiente de ${equipo.modelo}: disponibles ${equipo.cantidadDisponible ?? 0}, solicitadas ${cantDespachada}.`,
            );
          }
        }

        if (tx.detalleDespacho?.findMany) {
          const despachosPrevios = await tx.detalleDespacho.findMany({
            where: {
              despacho: { contratoId: contrato.id },
              equipoId: equipo.id,
            },
            select: { cantidad: true },
          });
          const totalPrevio = (despachosPrevios || []).reduce(
            (acc: number, d) => acc + d.cantidad,
            0,
          );

          const detalleContrato = (contrato.items || []).find(
            (it) => it.equipoId === equipo.id,
          );
          if (
            detalleContrato &&
            totalPrevio + cantDespachada > detalleContrato.cantidad
          ) {
            throw new BadRequestException(
              `Sobredespacho rechazado: ya se han despachado ${totalPrevio} de ${detalleContrato.cantidad} unidades contratadas.`,
            );
          }

          if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
            if (cantDespachada !== 1) {
              throw new BadRequestException(
                `El equipo serializado ${equipo.modelo} solo puede despacharse en cantidad 1.`,
              );
            }
            if (totalPrevio >= 1) {
              throw new BadRequestException(
                `Doble despacho rechazado: el equipo serializado ${equipo.modelo} ya fue despachado para este contrato.`,
              );
            }
          }
        }
      }

      // La renta diaria comienza en la primera entrega física. Si todavía no
      // hay cortes facturados, desplazar el calendario proyectado completo.
      const fechaDespacho = new Date();
      const esPrimerDespacho = tx.despacho.count
        ? (await tx.despacho.count({ where: { contratoId: contrato.id } })) ===
          0
        : false;
      if (esPrimerDespacho && !contrato.fechaFinPactada) {
        await tx.contrato.update({
          where: { id: contrato.id },
          data: { fechaFinPactada: contrato.fechaFin },
        });
      }
      if (
        contrato.items?.length &&
        contrato.items.every((item) => item.tipoTarifa !== 'HORA') &&
        esPrimerDespacho
      ) {
        const cortes = await tx.corteFacturacion.findMany({
          where: { contratoId: contrato.id },
        });
        if (
          cortes.every(
            (corte) => corte.estado !== EstadoCorteFacturacion.FACTURADO,
          )
        ) {
          const dayKey = (date: Date) => {
            const parts = new Intl.DateTimeFormat('en-US', {
              timeZone: 'America/Managua',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).formatToParts(date);
            const get = (type: string) =>
              Number(parts.find((part) => part.type === type)?.value);
            return Date.UTC(get('year'), get('month') - 1, get('day'));
          };
          const deltaDays = Math.round(
            (dayKey(fechaDespacho) - dayKey(contrato.fechaInicio)) / 86400000,
          );
          if (deltaDays !== 0) {
            const shift = (date: Date) =>
              new Date(date.getTime() + deltaDays * 86400000);
            await tx.contrato.update({
              where: { id: contrato.id },
              data: {
                fechaInicio: shift(contrato.fechaInicio),
                fechaFin: shift(contrato.fechaFin),
                fechaFinPactada: shift(contrato.fechaFin),
              },
            });
            for (const corte of cortes) {
              await tx.corteFacturacion.update({
                where: { id: corte.id },
                data: {
                  fechaInicio: shift(corte.fechaInicio),
                  fechaFin: shift(corte.fechaFin),
                },
              });
            }
            await tx.reserva.updateMany({
              where: { contratoId: contrato.id },
              data: {
                fechaInicio: shift(contrato.fechaInicio),
                fechaFin: shift(contrato.fechaFin),
              },
            });
          }
        }
      }

      // Registrar Orden de Despacho
      const codigoDespacho = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: contrato.sucursalId,
        tipoDocumento: TipoDocumentoSerie.ACTA_ENTREGA,
        documentoId: contrato.id,
        usuarioId,
      });
      const actaEntregaPayload = dto.actaEntregaData
        ? (JSON.parse(
            JSON.stringify(dto.actaEntregaData),
          ) as Prisma.InputJsonObject)
        : ({ folio: codigoDespacho } as Prisma.InputJsonObject);

      const entregadoEnObra = dto.entregadoEnObra !== false;
      const fechaEntregaObra = entregadoEnObra
        ? dto.fechaEntregaObra
          ? parseValidDate(dto.fechaEntregaObra, 'fechaEntregaObra')
          : fechaDespacho
        : null;
      const estadoEntrega = entregadoEnObra ? 'ENTREGADO_EN_OBRA' : 'EN_TRANSITO';

      const despacho = await tx.despacho.create({
        data: {
          codigo: codigoDespacho,
          sucursalId: contrato.sucursalId,
          contratoId: contrato.id,
          fechaDespacho,
          estadoEntrega,
          fechaEntregaObra,
          confirmadoEntregaPor: entregadoEnObra ? (operadorNombre || 'Patio BM') : null,
          solicitudDespachoId: solicitudDespachoId || undefined,
          operadorNombre,
          vehiculoEnvio,
          comentarios,
          // El DTO es una instancia de clase: se guarda como JSON plano con folio oficial.
          actaEntregaData: actaEntregaPayload as Prisma.InputJsonObject,
          items: {
            create: items.map((item) => ({
              equipoId: item.equipoId,
              numeroSerie: item.numeroSerie,
              cantidad: item.cantidad || 1,
              horometroInicial: item.horometroInicial || 0.0,
              estadoSalida: item.estadoSalida || 'BUENO',
              checklistOk: item.checklistOk ?? true,
              observaciones: item.observaciones,
              inspeccionesSalida: item.inspeccionSalida
                ? {
                    create: {
                      combustible: item.inspeccionSalida.combustible ?? null,
                      nivelCombustible:
                        item.inspeccionSalida.nivelCombustible ?? null,
                      aceiteOk: item.inspeccionSalida.aceiteOk ?? true,
                      llantasOk: item.inspeccionSalida.llantasOk ?? true,
                      hidraulicoOk: item.inspeccionSalida.hidraulicoOk ?? true,
                      motorOk: item.inspeccionSalida.motorOk ?? true,
                      fugasDetectadas:
                        item.inspeccionSalida.fugasDetectadas ?? false,
                      observaciones: item.inspeccionSalida.observaciones,
                    },
                  }
                : undefined,
            })),
          },
        },
        include: {
          contrato: { include: { cliente: true } },
          items: {
            include: { equipo: true, inspeccionesSalida: true },
          },
        },
      });

      // Si viene de una solicitud de despacho, marcarla como completada
      if (solicitudDespachoId) {
        await tx.solicitudDespacho.update({
          where: { id: solicitudDespachoId },
          data: { estado: EstadoSolicitudOperativa.COMPLETADA },
        });
      }

      // Actualizar estados de equipos e insertar lectura histórica de horómetro
      for (const item of items) {
        const equipo = await tx.equipo.findFirst({
          where: {
            id: item.equipoId,
            empresaId,
          },
        });
        if (equipo) {
          const horometroDespacho =
            item.horometroInicial && item.horometroInicial > equipo.horometro
              ? item.horometroInicial
              : equipo.horometro;

          const cantDespachada = item.cantidad !== undefined ? item.cantidad : 1;
          const yaReservado = Boolean(
            (contrato as any).reservas?.some((r: any) => r.equipoId === equipo.id) ||
            (tx.reserva?.findFirst &&
              (await tx.reserva.findFirst({
                where: { contratoId: contrato.id, equipoId: equipo.id },
              }))),
          );
          const nuevaCantidadDisponible =
            equipo.tipoControl === TipoControlEquipo.SERIALIZADO
              ? 0
              : yaReservado
                ? (equipo.cantidadDisponible ?? 0)
                : Math.max(0, (equipo.cantidadDisponible ?? equipo.cantidadTotal) - cantDespachada);

          await tx.equipo.update({
            where: { id: equipo.id },
            data: {
              estado:
                nuevaCantidadDisponible === 0
                  ? EstadoEquipo.DESPACHADO
                  : EstadoEquipo.DISPONIBLE,
              cantidadDisponible: nuevaCantidadDisponible,
              horometro: horometroDespacho,
            },
          });

          // Registrar lectura histórica de horómetro al despacho
          if (
            item.horometroInicial !== undefined &&
            item.horometroInicial !== null
          ) {
            await tx.lecturaHorometro.create({
              data: {
                equipoId: equipo.id,
                horometroAnterior: equipo.horometro,
                horometroNuevo: horometroDespacho,
                horasTrabajadas: Math.max(
                  0,
                  horometroDespacho - equipo.horometro,
                ),
                origen: OrigenLecturaHorometro.DESPACHO,
                registradoPor: operadorNombre || 'Operador Despacho',
                observaciones: `Despacho de contrato ${contrato.codigo} (Remisión: ${despacho.id})`,
              },
            });
          }
        }
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'DESPACHO_REGISTRADO',
        entidadTipo: 'DESPACHO',
        entidadId: despacho.id,
        detalles: {
          contratoId: contrato.id,
          codigoContrato: contrato.codigo,
          operadorNombre,
          itemsCount: items.length,
        },
      });

      return despacho;
    });
  }

  // --- EJECUCIÓN FÍSICA: RETORNO E INSPECCIÓN DE DAÑOS ---

  async createRetorno(
    dto: CreateRetornoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      contratoId,
      solicitudRetornoId,
      recibidoPor,
      entregadoPor,
      cedulaEntregante,
      actaRetornoData,
      fechaDevolucion,
      items,
    } = dto;

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const contrato = await tx.contrato.findFirst({
        where: {
          id: contratoId,
          sucursal: { empresaId },
        },
        include: {
          items: true,
        },
      });

      if (!contrato) {
        throw new NotFoundException(
          `No se encontró el contrato con ID: ${contratoId}`,
        );
      }
      // Serializa retornos parciales concurrentes y la creación 1:1 de la liquidación.
      await tx.$executeRaw`SELECT id FROM "contratos" WHERE id = ${contrato.id} FOR UPDATE`;

      if (solicitudRetornoId) {
        const solicitud = await tx.solicitudRetorno.findFirst({
          where: {
            id: solicitudRetornoId,
            empresaId,
            contratoId: contrato.id,
          },
          select: { id: true, estado: true },
        });
        if (!solicitud) {
          throw new BadRequestException(
            'La solicitud de retorno no pertenece a la empresa o al contrato indicado',
          );
        }
        if (
          solicitud.estado === EstadoSolicitudOperativa.COMPLETADA ||
          solicitud.estado === EstadoSolicitudOperativa.CANCELADA ||
          solicitud.estado === EstadoSolicitudOperativa.RECHAZADA
        ) {
          throw new BadRequestException(
            `La solicitud de retorno ya está ${solicitud.estado}.`,
          );
        }
      }

      const equipoIdsRetorno = items.map((i) => i.equipoId);
      if (new Set(equipoIdsRetorno).size !== equipoIdsRetorno.length) {
        throw new BadRequestException(
          'Un mismo equipo no puede aparecer dos veces en el retorno.',
        );
      }
      for (const item of items) {
        const sanas = item.cantidadBuenEstado;
        if (sanas !== undefined && sanas !== null) {
          const maxSanas = (item.cantidadRetornada ?? 1) - (item.cantidadDañada || 0);
          if (!Number.isInteger(sanas) || sanas < 0 || sanas > maxSanas) {
            throw new BadRequestException(
              'Las unidades en buen estado no pueden superar las recibidas menos las dañadas.',
            );
          }
        }
      }

      // Validar cantidades contra despachos y retornos previos para prevenir retornos excesivos o dobles
      const itemsConHoras = await Promise.all(
        items.map(async (item) => {
          await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${item.equipoId} FOR UPDATE`;

          const equipo = await tx.equipo.findFirst({
            where: {
              id: item.equipoId,
              empresaId,
            },
          });
          if (!equipo) {
            throw new BadRequestException(
              'El equipo no pertenece a la empresa indicada',
            );
          }
          if (!item.inspeccionEstado) {
            throw new BadRequestException(
              `Debe completar la inspección física del equipo ${equipo.modelo || equipo.id} antes de recibirlo`,
            );
          }
          const requiereHorometro =
            equipo.tieneHorometro === true ||
            (equipo.tieneHorometro === undefined &&
              (equipo.horometro > 0 ||
                equipo.tipoControl === TipoControlEquipo.SERIALIZADO));

          // El horómetro final es opcional incluso en maquinaria con horómetro:
          // si el operador lo registra se valida y actualiza; si lo omite se conserva la última lectura del equipo.

          const cantRetornada =
            item.cantidadRetornada !== undefined ? item.cantidadRetornada : 1;
          const cantPerdida = item.cantidadPerdida || 0;
          const cantDanada = item.cantidadDañada || 0;
          if (
            !Number.isInteger(cantRetornada) ||
            cantRetornada < 0 ||
            !Number.isInteger(cantPerdida) ||
            cantPerdida < 0 ||
            !Number.isInteger(cantDanada) ||
            cantDanada < 0 ||
            cantRetornada + cantPerdida < 1
          ) {
            throw new BadRequestException(
              'Las cantidades recibidas, dañadas y perdidas deben ser enteros válidos.',
            );
          }
          if (cantDanada > cantRetornada) {
            throw new BadRequestException(
              'Las unidades dañadas no pueden superar las unidades recibidas.',
            );
          }
          const hayDanio = Boolean(
            item.daniosDetectados ||
            item.danios?.length ||
            item.inspeccionEstado?.estadoFisico === 'DANADO' ||
            item.inspeccionEstado?.funcionamiento === 'NO_FUNCIONA' ||
            item.inspeccionEstado?.accesoriosCompletos === false,
          );
          if (
            equipo.tipoControl === TipoControlEquipo.POR_CANTIDAD &&
            hayDanio &&
            cantDanada === 0
          ) {
            throw new BadRequestException(
              'Indique cuántas unidades del lote retornaron dañadas para separar el inventario sano.',
            );
          }

          if (tx.detalleDespacho?.findMany && tx.detalleDevolucion?.findMany) {
            const despachosEquipo = await tx.detalleDespacho.findMany({
              where: {
                despacho: { contratoId: contrato.id },
                equipoId: equipo.id,
              },
              select: { cantidad: true },
            });
            const totalDespachado = (despachosEquipo || []).reduce(
              (acc: number, d) => acc + d.cantidad,
              0,
            );

            const retornosPrevios = await tx.detalleDevolucion.findMany({
              where: {
                devolucion: { contratoId: contrato.id },
                equipoId: equipo.id,
              },
              select: { cantidadRetornada: true, cantidadPerdida: true },
            });
            const totalRetornado = (retornosPrevios || []).reduce(
              (acc: number, r) =>
                acc + r.cantidadRetornada + (r.cantidadPerdida || 0),
              0,
            );

            const pendienteRetorno = totalDespachado - totalRetornado;
            // Sin despacho previo no puede haber retorno (evita inflar inventario).
            if (totalDespachado <= 0) {
              throw new BadRequestException(
                `El equipo ${equipo.modelo} no tiene despachos registrados en este contrato.`,
              );
            }
            if (totalDespachado > 0 && pendienteRetorno <= 0) {
              throw new BadRequestException(
                `Doble retorno rechazado: el equipo ya fue devuelto en su totalidad para este contrato (${totalRetornado}/${totalDespachado}).`,
              );
            }
            if (
              totalDespachado > 0 &&
              cantRetornada + cantPerdida > pendienteRetorno
            ) {
              throw new BadRequestException(
                `Retorno excesivo rechazado: se intentan procesar ${cantRetornada + cantPerdida} unidades, pero solo hay ${pendienteRetorno} pendientes de retorno.`,
              );
            }
          }

          const horoAnterior = equipo ? equipo.horometro : 0;
          const hasHorometroFinal =
            item.horometroFinal !== undefined && item.horometroFinal !== null;
          const horoFinal = hasHorometroFinal ? item.horometroFinal! : 0.0;
          if (
            requiereHorometro &&
            hasHorometroFinal &&
            item.horometroFinal! < horoAnterior
          ) {
            throw new BadRequestException(
              `El horómetro final del equipo ${equipo.modelo} no puede ser menor que la lectura registrada (${horoAnterior}).`,
            );
          }
          const horasCalc = hasHorometroFinal
            ? Math.max(0, horoFinal - horoAnterior)
            : 0;
          return {
            item,
            equipo,
            horoAnterior,
            horoFinal,
            hasHorometroFinal,
            horasCalc,
            requiereHorometro,
          };
        }),
      );

      const fechaRecepcionFisica = fechaDevolucion
        ? new Date(fechaDevolucion)
        : actaRetornoData &&
            typeof actaRetornoData.fechaRecepcionFisica === 'string'
          ? new Date(String(actaRetornoData.fechaRecepcionFisica))
          : new Date();
      if (Number.isNaN(fechaRecepcionFisica.getTime())) {
        throw new BadRequestException('La fecha de devolución no es válida.');
      }
      if (fechaRecepcionFisica.getTime() > Date.now() + 86400000) {
        throw new BadRequestException('La fecha de devolución no puede estar en el futuro.');
      }

      const codigoRetorno = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: contrato.sucursalId,
        tipoDocumento: TipoDocumentoSerie.ACTA_RECEPCION,
        documentoId: contrato.id,
        usuarioId,
      });
      const actaRetornoPayload = actaRetornoData
        ? {
            ...actaRetornoData,
            folio:
              (actaRetornoData as any)?.folio?.toString().trim() ||
              codigoRetorno,
          }
        : { folio: codigoRetorno };

      const retorno = await tx.devolucion.create({
        data: {
          codigo: codigoRetorno,
          sucursalId: contrato.sucursalId,
          contratoId: contrato.id,
          fechaDevolucion: fechaRecepcionFisica,
          solicitudRetornoId: solicitudRetornoId || undefined,
          recibidoPor,
          entregadoPor,
          cedulaEntregante,
          actaRetornoData: actaRetornoPayload as Prisma.InputJsonObject,
          items: {
            create: itemsConHoras.map(({ item, horasCalc }) => ({
              equipoId: item.equipoId,
              numeroSerie: item.numeroSerie,
              cantidadRetornada: item.cantidadRetornada ?? 1,
              cantidadDañada: item.cantidadDañada || 0,
              cantidadPerdida: item.cantidadPerdida || 0,
              horometroFinal: item.horometroFinal || 0.0,
              horasCalculadas: horasCalc,
              combustibleRetorno: item.combustibleRetorno,
              nivelCombustible: item.nivelCombustible,
              cargoCombustible: item.cargoCombustible || 0.0,
              daniosDetectados:
                item.daniosDetectados ||
                (item.danios && item.danios.length > 0) ||
                item.inspeccionEstado?.estadoFisico === 'DANADO' ||
                item.inspeccionEstado?.funcionamiento === 'NO_FUNCIONA' ||
                false,
              descripcionDanios: item.descripcionDanios,
              inspeccionEstado:
                item.inspeccionEstado as unknown as Prisma.InputJsonValue,
              fotosUrls: item.inspeccionEstado?.fotosUrls || [],
              inspeccionesDanio: item.danios
                ? {
                    create: item.danios.map((d) => ({
                      componente: d.componente || 'General',
                      tipoDano: d.tipoDano || (d as any).descripcion || 'Daño reportado',
                      severidad:
                        (d.severidad as SeveridadDano) || SeveridadDano.MEDIA,
                      cobrable: d.cobrable ?? true,
                      costoEstimado: d.costoEstimado || 0.0,
                      observaciones: d.observaciones,
                    })),
                  }
                : undefined,
            })),
          },
        },
        include: {
          contrato: { include: { cliente: true } },
          items: {
            include: { equipo: true, inspeccionesDanio: true },
          },
        },
      });

      // Si viene de una solicitud de retorno, marcarla como completada
      if (solicitudRetornoId) {
        await tx.solicitudRetorno.update({
          where: { id: solicitudRetornoId },
          data: { estado: EstadoSolicitudOperativa.COMPLETADA },
        });
      }

      // Actualizar estados de equipos, devolver stock de unidades sanas y registrar lectura de horómetro
      for (const {
        item,
        equipo,
        horoAnterior,
        horoFinal,
        horasCalc,
        requiereHorometro,
      } of itemsConHoras) {
        if (equipo) {
          const cantRetornada = item.cantidadRetornada ?? 1;
          const nuevoHorometro = requiereHorometro ? Math.max(horoAnterior, horoFinal) : horoAnterior;

          if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
            const conDanio =
              item.daniosDetectados ||
              (item.cantidadDañada && item.cantidadDañada > 0) ||
              (item.danios && item.danios.length > 0) ||
              item.inspeccionEstado?.estadoFisico === 'DANADO' ||
              item.inspeccionEstado?.funcionamiento === 'NO_FUNCIONA';
            await tx.equipo.update({
              where: { id: equipo.id },
              data: {
                cantidadDisponible: item.cantidadPerdida ? 0 : conDanio ? 0 : 1,
                estado: item.cantidadPerdida
                  ? EstadoEquipo.FUERA_DE_SERVICIO
                  : conDanio
                    ? EstadoEquipo.EN_MANTENIMIENTO
                    : EstadoEquipo.DISPONIBLE,
                horometro: nuevoHorometro,
              },
            });
          } else {
            // POR_CANTIDAD: No poner todo el lote en mantenimiento si solo una unidad se dañó
            const unidadesSanas =
              item.cantidadBuenEstado !== undefined
                ? item.cantidadBuenEstado
                : Math.max(0, cantRetornada - (item.cantidadDañada || 0));
            const newDisp = Math.min(
              equipo.cantidadTotal,
              (equipo.cantidadDisponible ?? 0) + unidadesSanas,
            );

            await tx.equipo.update({
              where: { id: equipo.id },
              data: {
                cantidadDisponible: newDisp,
                estado: newDisp > 0 ? EstadoEquipo.DISPONIBLE : equipo.estado,
                horometro: nuevoHorometro,
              },
            });
          }

          const requiereReparacion =
            (item.cantidadDañada || 0) > 0 ||
            item.daniosDetectados ||
            Boolean(item.danios?.length) ||
            item.inspeccionEstado?.estadoFisico === 'DANADO' ||
            item.inspeccionEstado?.funcionamiento === 'NO_FUNCIONA';
          const detalle = retorno.items?.find(
            (detail) => detail.equipoId === equipo.id,
          );
          if (requiereReparacion && detalle) {
            const codigoOt = await this.numberingService.next(tx, {
              empresaId,
              sucursalId: contrato.sucursalId,
              tipoDocumento: TipoDocumentoSerie.OT_TALLER,
              documentoId: detalle.id,
              usuarioId,
            });
            await tx.mantenimiento.create({
              data: {
                codigo: codigoOt,
                equipoId: equipo.id,
                detalleDevolucionId: detalle.id,
                tipo: TipoMantenimiento.CORRECTIVO,
                estado: EstadoMantenimiento.EN_PROCESO,
                fechaProgramacion: new Date(),
                horometroServicio: nuevoHorometro,
                descripcion:
                  item.descripcionDanios ||
                  `Reparación por retorno del contrato ${contrato.codigo}`,
                costo: 0,
                cobrableCliente: Boolean(
                  item.danios?.some((d) => d.cobrable === true),
                ),
              },
            });
          }

          // Registrar lectura histórica de horómetro al retorno
          if (
            requiereHorometro &&
            item.horometroFinal !== undefined &&
            item.horometroFinal !== null
          ) {
            await tx.lecturaHorometro.create({
              data: {
                equipoId: equipo.id,
                horometroAnterior: horoAnterior,
                horometroNuevo: nuevoHorometro,
                horasTrabajadas: horasCalc,
                origen: OrigenLecturaHorometro.RETORNO,
                registradoPor: recibidoPor || 'Receptor Devolución',
                observaciones: `Retorno de contrato ${contrato.codigo} (Devolución: ${retorno.id})`,
              },
            });
          }
        }
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'RETORNO_REGISTRADO',
        entidadTipo: 'DEVOLUCION',
        entidadId: retorno.id,
        detalles: {
          contratoId: contrato.id,
          codigoContrato: contrato.codigo,
          recibidoPor,
          itemsCount: items.length,
        },
      });

      // Si todos los equipos despachados fueron devueltos, registrar fechaCierreReal
      // pero mantener el contrato ACTIVO para cierre manual controlado desde Contratos
      // (esto garantiza que se validen cortes, daños y liquidaciones anticipadas antes de finalizar).
      if (tx.detalleDespacho?.findMany && tx.detalleDevolucion?.findMany) {
        const despachosTodos = await tx.detalleDespacho.findMany({
          where: { despacho: { contratoId: contrato.id } },
          select: { cantidad: true },
        });
        const retornosTodos = await tx.detalleDevolucion.findMany({
          where: { devolucion: { contratoId: contrato.id } },
          select: { cantidadRetornada: true, cantidadPerdida: true },
        });
        const totDesp = (despachosTodos || []).reduce((s, d) => s + d.cantidad, 0);
        const totRet = (retornosTodos || []).reduce(
          (s, r) => s + r.cantidadRetornada + (r.cantidadPerdida || 0),
          0,
        );
        if (totDesp > 0 && totRet >= totDesp) {
          await tx.contrato.update({
            where: { id: contrato.id },
            data: {
              fechaCierreReal: fechaRecepcionFisica,
            },
          });
        }
      }

      const liquidacionRetorno =
        await this.createEarlyReturnSettlementIfComplete(
          tx,
          contrato.id,
          retorno.id,
        );

      // Calcular control de horas usadas, promedio por día y sobretiempo (horas/días extra)
      let controlHoras: ReturnOvertimeSummary | null = null;
      if (tx.despacho?.findMany && tx.devolucion?.update) {
        const empresaPolitica = tx.empresa?.findUnique
          ? await tx.empresa.findUnique({
              where: { id: empresaId },
              select: {
                horasPromedioJornada: true,
                toleranciaAtrasoMinutos: true,
                modoCalculoHorasExtra: true,
              },
            })
          : null;
        const despachosContrato = await tx.despacho.findMany({
          where: { contratoId: contrato.id },
          include: { items: true },
          orderBy: { fechaDespacho: 'asc' },
        });
        const fechaFinPactadaContrato =
          (contrato as any).fechaFinPactada ?? contrato.fechaFin;
        const contratoItems = ((contrato as any).items || []) as any[];
        const overtimeInputs = itemsConHoras.map(({ item, equipo, horoAnterior, horoFinal, hasHorometroFinal, requiereHorometro }) => {
          const itemContrato = contratoItems.find(
            (ci: any) => ci.equipoId === item.equipoId,
          ) as any;
          const matchingDispatch = (despachosContrato || []).find((d: any) =>
            (d.items || []).some((di: any) => di.equipoId === item.equipoId),
          ) as any;
          const dispatchItem = (matchingDispatch?.items || []).find(
            (di: any) => di.equipoId === item.equipoId,
          );
          const fechaInicioCobroItem: Date =
            matchingDispatch?.fechaEntregaObra ||
            matchingDispatch?.fechaDespacho ||
            contrato.fechaInicio;
          const horoSalidaReal =
            dispatchItem?.horometroInicial !== undefined &&
            dispatchItem?.horometroInicial !== null &&
            Number(dispatchItem.horometroInicial) > 0
              ? Number(dispatchItem.horometroInicial)
              : horoAnterior;
          const tipoTarifaRaw = String(itemContrato?.tipoTarifa || 'DIA').toUpperCase();
          return {
            equipoId: item.equipoId,
            equipoNombre: formatEquipmentFullName(equipo, { includeCode: true }),
            tipoTarifa: (tipoTarifaRaw === 'HORA' ? 'HORA' : 'DIA') as 'DIA' | 'HORA',
            tieneHorometro: Boolean(requiereHorometro && hasHorometroFinal),
            cantidad: item.cantidadRetornada ?? 1,
            precioTarifa: Number(itemContrato?.precioRenta || 0),
            horasPactadas: Number(itemContrato?.horasPactadas || itemContrato?.dias || 0),
            diasPactados: Number(itemContrato?.dias || 1),
            horometroSalida: horoSalidaReal,
            horometroRetorno: hasHorometroFinal ? horoFinal : horoSalidaReal,
            fechaInicioCobro: new Date(fechaInicioCobroItem),
            fechaFinPactada: new Date(fechaFinPactadaContrato),
            fechaRecepcion: fechaRecepcionFisica,
          };
        });
        if (overtimeInputs.length > 0) {
          controlHoras = calculateReturnOvertime(overtimeInputs, empresaPolitica as any);
          const prevActa =
            retorno.actaRetornoData && typeof retorno.actaRetornoData === 'object'
              ? (retorno.actaRetornoData as Record<string, unknown>)
              : {};
          await tx.devolucion.update({
            where: { id: retorno.id },
            data: {
              actaRetornoData: {
                ...prevActa,
                controlHoras,
              } as unknown as Prisma.InputJsonObject,
            },
          });
        }
      }

      return {
        ...retorno,
        ...(liquidacionRetorno ? { liquidacionRetorno } : {}),
        ...(controlHoras ? { controlHoras } : {}),
      };
    });
  }

  private async createEarlyReturnSettlementIfComplete(
    tx: Prisma.TransactionClient,
    contratoId: string,
    devolucionCierreId: string,
  ) {
    // La comprobación defensiva mantiene compatibles dobles de prueba antiguos.
    if (!tx.liquidacionRetorno || !tx.contrato.findUnique) return null;

    const contrato = await tx.contrato.findUnique({
      where: { id: contratoId },
      include: {
        items: { include: { equipo: true } },
        cotizacion: { include: { items: true } },
        despachos: { include: { items: true } },
        devoluciones: { include: { items: true } },
        cortesFacturacion: true,
        liquidacionRetorno: true,
      },
    });
    if (!contrato || contrato.liquidacionRetorno) {
      return contrato?.liquidacionRetorno ?? null;
    }

    const totalDespachado = contrato.despachos.reduce(
      (sum, despacho) =>
        sum + despacho.items.reduce((acc, item) => acc + item.cantidad, 0),
      0,
    );
    const totalRetornado = contrato.devoluciones.reduce(
      (sum, devolucion) =>
        sum +
        devolucion.items.reduce(
          (acc, item) => acc + item.cantidadRetornada + item.cantidadPerdida,
          0,
        ),
      0,
    );
    if (totalDespachado === 0 || totalRetornado < totalDespachado) return null;

    const devolucionCierre = contrato.devoluciones.find(
      (item) => item.id === devolucionCierreId,
    );
    if (!devolucionCierre) return null;
    const fechaRecepcion = devolucionCierre.fechaDevolucion;
    const recepcionDay = rentalCalendarDay(fechaRecepcion);
    const fechaFinPactada = contrato.fechaFinPactada ?? contrato.fechaFin;
    const finPactadoDay = rentalCalendarDay(fechaFinPactada);
    const diasAnticipados = Math.max(
      0,
      Math.round((finPactadoDay - recepcionDay) / 86400000),
    );
    if (diasAnticipados < 1) return null;

    const firstDispatch = contrato.despachos.reduce<Date | null>(
      (earliest, despacho: any) => {
        if (despacho.estadoEntrega === 'EN_TRANSITO' && !despacho.fechaEntregaObra) {
          return earliest;
        }
        const effectiveStart: Date = despacho.fechaEntregaObra || despacho.fechaDespacho;
        return !earliest || effectiveStart < earliest ? effectiveStart : earliest;
      },
      null,
    );
    if (!firstDispatch) return null;
    const diasPactados = Math.max(
      0,
      Math.round((finPactadoDay - rentalCalendarDay(firstDispatch)) / 86400000),
    );
    // El día de recepción no se cobra: [primer despacho, recepción física).
    const diasCobrados = Math.max(
      0,
      Math.round((recepcionDay - rentalCalendarDay(firstDispatch)) / 86400000),
    );
    const usage = rentalCutUsage(contrato, firstDispatch, fechaFinPactada);
    const montoDevengado = usage?.total ?? 0;
    const montoCortes = contrato.cortesFacturacion
      .filter((corte) => corte.estado !== EstadoCorteFacturacion.ANULADO)
      .reduce((sum, corte) => sum + Number(corte.monto), 0);
    const montoPactado =
      montoCortes > 0
        ? montoCortes
        : contrato.cotizacion
          ? Number(contrato.cotizacion.total)
          : contrato.items.reduce(
              (sum, item) =>
                sum +
                Number(item.precioRenta) *
                  item.cantidad *
                  Number(
                    item.tipoTarifa === 'HORA'
                      ? (item.horasPactadas ?? item.dias ?? 1)
                      : (item.dias ?? 1),
                  ),
              0,
            );
    // Incluye anticipos/facturas de cotización y facturas del contrato. El estado
    // FACTURADO del corte no demuestra por sí solo cuánto se documentó fiscalmente.
    const facturas = await tx.factura.findMany({
      where: {
        OR: [
          { contratoId },
          ...(contrato.cotizacionId
            ? [{ cotizacionId: contrato.cotizacionId }]
            : []),
        ],
        estado: { not: 'CANCELADA' },
        tipoFactura: { in: ['ESTANDAR', 'ANTICIPO'] },
      },
      select: { total: true },
    });
    const montoFacturado = facturas.reduce(
      (sum, factura) => sum + Number(factura.total),
      0,
    );
    const creditoCliente = Math.max(
      0,
      Math.round((montoFacturado - montoDevengado) * 100) / 100,
    );

    await tx.devolucion.update({
      where: { id: devolucionCierreId },
      data: { esRetornoAnticipado: true, diasAnticipados },
    });
    return tx.liquidacionRetorno.create({
      data: {
        contratoId,
        devolucionCierreId,
        fechaInicioCobro: firstDispatch,
        fechaRecepcion,
        fechaFinPactada,
        diasPactados,
        diasCobrados,
        diasAnticipados,
        montoPactado,
        montoDevengado,
        montoFacturado,
        creditoCliente,
        requiereNotaCredito: creditoCliente > 0,
        detalle: {
          politica: 'TIEMPO_EFECTIVO_TARIFA_PACTADA',
          diaDevolucionCobrado: false,
          ceseCobro: 'RECEPCION_FISICA',
          lineas: usage?.lines ?? [],
        },
      },
    });
  }

  async findAllReturnSettlements(empresaId: string) {
    return this.prisma.liquidacionRetorno.findMany({
      where: {
        contrato: { sucursal: { empresaId } },
      },
      include: {
        contrato: {
          include: {
            cliente: true,
            sucursal: { select: { id: true, nombre: true, codigo: true } },
            cortesFacturacion: { orderBy: { numeroCorte: 'asc' } },
          },
        },
        devolucionCierre: {
          include: {
            items: { include: { equipo: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findReturnSettlement(retornoId: string, empresaId: string) {
    const liquidacion = await this.prisma.liquidacionRetorno.findFirst({
      where: {
        devolucionCierreId: retornoId,
        contrato: { sucursal: { empresaId } },
      },
      include: { contrato: true, devolucionCierre: true },
    });
    if (!liquidacion) {
      throw new NotFoundException(
        'No existe una liquidación anticipada para este retorno',
      );
    }
    return liquidacion;
  }

  async approveReturnSettlement(
    retornoId: string,
    empresaId: string,
    usuarioId?: string,
  ) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      let liquidacion = await tx.liquidacionRetorno.findFirst({
        where: {
          devolucionCierreId: retornoId,
          contrato: { sucursal: { empresaId } },
        },
      });
      if (!liquidacion) {
        throw new NotFoundException(
          'No existe una liquidación anticipada para este retorno',
        );
      }
      await tx.$executeRaw`SELECT id FROM "contratos" WHERE id = ${liquidacion.contratoId} FOR UPDATE`;
      await tx.$executeRaw`SELECT id FROM "liquidaciones_retorno" WHERE id = ${liquidacion.id} FOR UPDATE`;
      await tx.$executeRaw`SELECT id FROM "cortes_facturacion" WHERE contrato_id = ${liquidacion.contratoId} FOR UPDATE`;
      // Releer después de los locks: una aprobación concurrente puede haber
      // finalizado el contrato mientras esta transacción esperaba.
      const lockedLiquidacion = await tx.liquidacionRetorno.findFirst({
        where: {
          id: liquidacion.id,
          contrato: { sucursal: { empresaId } },
        },
      });
      if (!lockedLiquidacion)
        throw new NotFoundException('Liquidación anticipada no encontrada');
      liquidacion = lockedLiquidacion;
      if (liquidacion.estado === EstadoLiquidacionRetorno.APROBADA)
        return liquidacion;
      if (
        liquidacion.estado !== EstadoLiquidacionRetorno.PENDIENTE_APROBACION
      ) {
        throw new BadRequestException(
          `La liquidación está en estado ${liquidacion.estado}`,
        );
      }
      const contrato = await tx.contrato.findUnique({
        where: { id: liquidacion.contratoId },
        include: {
          items: { include: { equipo: true } },
          cotizacion: { include: { items: true } },
          despachos: { include: { items: true } },
          devoluciones: { include: { items: true } },
          cortesFacturacion: { orderBy: { numeroCorte: 'asc' } },
        },
      });
      if (!contrato || contrato.estado !== 'ACTIVO') {
        throw new BadRequestException(
          'El contrato debe estar ACTIVO para aprobar la liquidación',
        );
      }

      const totalDespachado = contrato.despachos.reduce(
        (sum, despacho) =>
          sum + despacho.items.reduce((acc, item) => acc + item.cantidad, 0),
        0,
      );
      const totalRetornado = contrato.devoluciones.reduce(
        (sum, devolucion) =>
          sum +
          devolucion.items.reduce(
            (acc, item) => acc + item.cantidadRetornada + item.cantidadPerdida,
            0,
          ),
        0,
      );
      if (totalRetornado < totalDespachado) {
        throw new BadRequestException(
          'No se puede aprobar: todavía existen unidades pendientes de retorno',
        );
      }

      // El monto de la creación es preliminar. Se recalcula bajo lock al aprobar
      // para incorporar anticipos o facturas emitidas después de la recepción.
      const facturasActuales = await tx.factura.findMany({
        where: {
          OR: [
            { contratoId: contrato.id },
            ...(contrato.cotizacionId
              ? [{ cotizacionId: contrato.cotizacionId }]
              : []),
          ],
          estado: { not: 'CANCELADA' },
          tipoFactura: { in: ['ESTANDAR', 'ANTICIPO'] },
        },
        select: { total: true },
      });
      const montoFacturadoActual = facturasActuales.reduce(
        (sum, factura) => sum + Number(factura.total),
        0,
      );
      const creditoActual = Math.max(
        0,
        Math.round(
          (montoFacturadoActual - Number(liquidacion.montoDevengado)) * 100,
        ) / 100,
      );

      for (const corte of contrato.cortesFacturacion) {
        // Lo ya facturado es evidencia fiscal y nunca se modifica.
        if (corte.estado === EstadoCorteFacturacion.FACTURADO) continue;
        if (corte.estado !== EstadoCorteFacturacion.PENDIENTE) continue;
        if (
          rentalCalendarDay(corte.fechaInicio) >=
          rentalCalendarDay(liquidacion.fechaRecepcion)
        ) {
          await tx.corteFacturacion.update({
            where: { id: corte.id },
            data: { estado: EstadoCorteFacturacion.ANULADO },
          });
          continue;
        }
        const fechaFin =
          rentalCalendarDay(corte.fechaFin) >
          rentalCalendarDay(liquidacion.fechaRecepcion)
            ? liquidacion.fechaRecepcion
            : corte.fechaFin;
        const usage = rentalCutUsage(contrato, corte.fechaInicio, fechaFin);
        if (!usage || usage.total <= 0) {
          await tx.corteFacturacion.update({
            where: { id: corte.id },
            data: { estado: EstadoCorteFacturacion.ANULADO },
          });
        } else {
          await tx.corteFacturacion.update({
            where: { id: corte.id },
            data: { fechaFin, monto: usage.total },
          });
        }
      }

      await tx.reserva.updateMany({
        where: { contratoId: contrato.id },
        data: { estado: 'CANCELADA' },
      });
      await tx.contrato.update({
        where: { id: contrato.id },
        data: {
          fechaCierreReal: liquidacion.fechaRecepcion,
          tipoCierre: TipoCierreContrato.ANTICIPADO,
        },
      });
      const aprobada = await tx.liquidacionRetorno.update({
        where: { id: liquidacion.id },
        data: {
          estado: EstadoLiquidacionRetorno.APROBADA,
          aprobadoPor: usuarioId,
          aprobadoAt: new Date(),
          montoFacturado: montoFacturadoActual,
          creditoCliente: creditoActual,
          requiereNotaCredito: creditoActual > 0,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'LIQUIDACION_RETORNO_ANTICIPADO_APROBADA',
        entidadTipo: 'LIQUIDACION_RETORNO',
        entidadId: liquidacion.id,
        detalles: {
          contratoId: contrato.id,
          retornoId,
          diasCobrados: liquidacion.diasCobrados,
          montoDevengado: Number(liquidacion.montoDevengado),
        },
      });
      return aprobada;
    });
  }

  async selectReturnCreditDestination(
    retornoId: string,
    destinoOrDto: 'REEMBOLSO' | 'SALDO_FAVOR' | SeleccionarDestinoCreditoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const payload: SeleccionarDestinoCreditoDto =
      typeof destinoOrDto === 'string'
        ? { destinoCredito: destinoOrDto }
        : destinoOrDto;
    const { destinoCredito } = payload;

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const liquidacion = await tx.liquidacionRetorno.findFirst({
        where: {
          devolucionCierreId: retornoId,
          contrato: { sucursal: { empresaId } },
        },
        include: {
          contrato: {
            include: {
              cliente: true,
              sucursal: true,
            },
          },
        },
      });
      if (!liquidacion)
        throw new NotFoundException('Liquidación anticipada no encontrada');

      await tx.$executeRaw`SELECT id FROM "liquidaciones_retorno" WHERE id = ${liquidacion.id} FOR UPDATE`;

      if (liquidacion.estado !== EstadoLiquidacionRetorno.APROBADA) {
        throw new BadRequestException(
          'Primero debe aprobarse manualmente la liquidación',
        );
      }
      const creditoCliente = Number(liquidacion.creditoCliente || 0);
      if (creditoCliente <= 0) {
        throw new BadRequestException(
          'La liquidación no genera crédito para el cliente',
        );
      }
      if (liquidacion.destinoCredito) {
        throw new BadRequestException(
          `El destino del excedente ya fue procesado como ${liquidacion.destinoCredito === 'SALDO_FAVOR' ? 'Saldo a Favor' : 'Reembolso'}.`,
        );
      }

      const detallePrevio =
        liquidacion.detalle && typeof liquidacion.detalle === 'object'
          ? (liquidacion.detalle as Record<string, unknown>)
          : {};

      const contratoInfo = (liquidacion as any).contrato;
      const sucursalId = contratoInfo?.sucursalId;
      const clienteId = contratoInfo?.clienteId;
      const clienteNombre = contratoInfo?.cliente?.nombre || 'Cliente';
      const codigoContrato = contratoInfo?.codigo || liquidacion.contratoId;

      const resolucionCredito: Record<string, unknown> = {
        destinoCredito,
        monto: creditoCliente,
        fechaProcesamiento: new Date().toISOString(),
        procesadoPorId: usuarioId || null,
        observaciones: payload.observaciones?.trim() || null,
      };

      // Calcular base + IVA proporcional (15% Nicaragua) para contabilización estándar
      const subtotalBase = Math.round((creditoCliente / 1.15) * 100) / 100;
      const ivaBase = Math.round((creditoCliente - subtotalBase) * 100) / 100;

      if (
        destinoCredito === 'SALDO_FAVOR' &&
        sucursalId &&
        clienteId &&
        tx.notaDebito?.create &&
        tx.asientoContable?.create
      ) {
        const cotizacionIdContrato = (liquidacion.contrato as any)?.cotizacionId;
        let creditoRestante = Math.round(creditoCliente * 100) / 100;
        const facturasAplicadas: Array<{
          facturaId: string;
          folio: string;
          montoAplicado: number;
          nuevoSaldo: number;
        }> = [];

        // Si el contrato tiene facturas pendientes de cobro (ej. factura a crédito
        // emitida antes del retorno anticipado), aplicar la Nota de Crédito primero
        // contra esas facturas para evitar que queden abiertas "Por Cobrar".
        if (tx.factura?.findMany && tx.factura?.update && liquidacion.contratoId) {
          const facturasAbiertas = await tx.factura.findMany({
            where: {
              OR: [
                { contratoId: liquidacion.contratoId },
                ...(cotizacionIdContrato
                  ? [{ cotizacionId: cotizacionIdContrato }]
                  : []),
              ],
              estado: { notIn: ['CANCELADA', 'PAGADA'] },
              estadoCxc: { notIn: ['ANULADA', 'PAGADA'] },
              tipoFactura: { in: ['ESTANDAR', 'ANTICIPO'] },
            },
            include: {
              pagos: { select: { monto: true } },
              reciboAplicaciones: {
                select: {
                  montoCapitalAplicado: true,
                  reciboCaja: { select: { estado: true } },
                },
              },
            },
            orderBy: { fechaEmision: 'asc' },
          });

          for (const fac of facturasAbiertas) {
            if (creditoRestante <= 0.009) break;
            const totalFac = Math.round(Number(fac.total || 0) * 100) / 100;
            const pagadoDirecto = (fac.pagos || []).reduce(
              (acc, p) => acc + Number(p.monto || 0),
              0,
            );
            const pagadoRecibos = (fac.reciboAplicaciones || [])
              .filter((r) => !r.reciboCaja || r.reciboCaja.estado !== 'ANULADO')
              .reduce((acc, r) => acc + Number(r.montoCapitalAplicado || 0), 0);
            const cobrado = Math.round((pagadoDirecto + pagadoRecibos) * 100) / 100;

            let saldoAbierto = Math.max(
              0,
              Math.round((totalFac - cobrado) * 100) / 100,
            );
            if (
              fac.condicionPago === 'CREDITO' &&
              fac.saldoPendiente !== undefined &&
              fac.saldoPendiente !== null
            ) {
              saldoAbierto = Math.min(
                saldoAbierto,
                Math.max(0, Math.round(Number(fac.saldoPendiente) * 100) / 100),
              );
            }
            if (saldoAbierto <= 0.009) continue;

            const montoAplicado =
              Math.round(Math.min(creditoRestante, saldoAbierto) * 100) / 100;
            const nuevoSaldo = Math.max(
              0,
              Math.round((saldoAbierto - montoAplicado) * 100) / 100,
            );
            const quedaSaldada = nuevoSaldo <= 0.01;

            await tx.factura.update({
              where: { id: fac.id },
              data: {
                saldoPendiente: quedaSaldada ? 0 : nuevoSaldo,
                estadoCxc: quedaSaldada ? 'PAGADA' : 'PARCIAL',
                ...(quedaSaldada ? { estado: 'PAGADA' } : {}),
              },
            });

            facturasAplicadas.push({
              facturaId: fac.id,
              folio: fac.folio,
              montoAplicado,
              nuevoSaldo: quedaSaldada ? 0 : nuevoSaldo,
            });
            creditoRestante = Math.max(
              0,
              Math.round((creditoRestante - montoAplicado) * 100) / 100,
            );
          }
        }

        const saldoNotaPendiente = creditoRestante <= 0.01 ? 0 : creditoRestante;
        const estadoNota =
          saldoNotaPendiente <= 0.01
            ? EstadoNotaCxc.PAGADA
            : EstadoNotaCxc.PENDIENTE;
        const facturaReferenciaId =
          facturasAplicadas.length === 1 ? facturasAplicadas[0].facturaId : null;

        const numeroNota = await this.numberingService.next(tx, {
          empresaId,
          sucursalId,
          tipoDocumento: TipoDocumentoSerie.NOTA_CREDITO,
          documentoId: liquidacion.id,
          usuarioId,
        });
        const notaCredito = await tx.notaDebito.create({
          data: {
            empresaId,
            sucursalId,
            clienteId,
            tipoNota: TipoNotaCxc.CREDITO,
            numeroNota,
            fechaEmision: new Date(),
            fechaVence: new Date(),
            moneda: 'NIO',
            montoMonedaOrigen: creditoCliente,
            tipoCambioEmision: 1.0,
            subtotal: subtotalBase,
            iva: ivaBase,
            total: creditoCliente,
            saldoPendiente: saldoNotaPendiente,
            condicionPago: 'CREDITO',
            estado: estadoNota,
            origen: OrigenNotaCxc.DEVOLUCION_EQUIPO,
            concepto: `Saldo a favor por retorno anticipado de contrato ${codigoContrato} (${liquidacion.diasAnticipados} días no utilizados). ${payload.observaciones || ''}`.trim(),
            devolucionId: retornoId,
            ...(facturaReferenciaId ? { facturaReferenciaId } : {}),
          },
        });

        const numeroAsiento = await this.numberingService.next(tx, {
          empresaId,
          sucursalId,
          tipoDocumento: TipoDocumentoSerie.ASIENTO,
          documentoId: notaCredito.id,
          usuarioId,
        });
        await tx.asientoContable.create({
          data: {
            empresaId,
            sucursalId,
            numeroAsiento,
            fecha: new Date(),
            tipoAsiento: 'DIARIO',
            origenModulo: 'CXC',
            documentoReferencia: numeroNota,
            concepto: `Nota de Crédito ${numeroNota} por retorno anticipado ${codigoContrato} – ${clienteNombre}`,
            totalDebe: creditoCliente,
            totalHaber: creditoCliente,
            cuadrado: true,
            estado: 'PUBLICADO',
            creadoPorId: usuarioId || null,
            lineas: {
              create: [
                {
                  cuentaCodigo: '410103',
                  cuentaNombre: 'DESCUENTOS Y DEVOLUCIONES SOBRE VENTAS',
                  debe: subtotalBase,
                  haber: 0,
                  conceptoLinea: `Ajuste por retorno anticipado ${codigoContrato} (${numeroNota})`,
                },
                ...(ivaBase > 0
                  ? [
                      {
                        cuentaCodigo: '210201',
                        cuentaNombre: 'IVA 15% POR PAGAR',
                        debe: ivaBase,
                        haber: 0,
                        conceptoLinea: `IVA 15% ajuste ${numeroNota}`,
                      },
                    ]
                  : []),
                {
                  cuentaCodigo: '110301',
                  cuentaNombre: 'CUENTAS POR COBRAR CLIENTES',
                  debe: 0,
                  haber: creditoCliente,
                  conceptoLinea: `Saldo a favor cliente por ${numeroNota} – ${clienteNombre}`,
                  clienteId,
                },
              ],
            },
          },
        });

        resolucionCredito.notaCreditoId = notaCredito.id;
        resolucionCredito.numeroNotaCredito = numeroNota;
        resolucionCredito.numeroAsiento = numeroAsiento;
        if (facturasAplicadas.length > 0) {
          resolucionCredito.facturasAplicadas = facturasAplicadas;
          resolucionCredito.saldoFavorDisponible = saldoNotaPendiente;
        }
      } else if (
        destinoCredito === 'REEMBOLSO' &&
        sucursalId &&
        tx.asientoContable?.create
      ) {
        const metodoReembolso = payload.metodoReembolso || 'EFECTIVO';
        const cuentaEgresoCodigo =
          payload.bancoCuentaCodigo ||
          (metodoReembolso === 'EFECTIVO' ? '110101' : '110201');
        const CUENTAS_TESORERIA_BM: Record<string, string> = {
          '110101': 'CAJA GENERAL',
          '110102': 'CAJA CHICA',
          '110201': 'LA FISE 750-100-489',
          '110202': 'LA FISE 133-023-603',
          '110203': 'BANPRO 701-279-700',
          '110204': 'LA FISE US 751-100-361',
          '110205': 'BANPRO US 711-279-691',
          '110207': 'LA FISE 541-501-104',
        };
        const cuentaEgresoNombre =
          CUENTAS_TESORERIA_BM[cuentaEgresoCodigo] ||
          `BANCO / TESORERÍA (${cuentaEgresoCodigo})`;

        const numeroAsiento = await this.numberingService.next(tx, {
          empresaId,
          sucursalId,
          tipoDocumento: TipoDocumentoSerie.ASIENTO,
          documentoId: liquidacion.id,
          usuarioId,
        });
        await tx.asientoContable.create({
          data: {
            empresaId,
            sucursalId,
            numeroAsiento,
            fecha: new Date(),
            tipoAsiento: 'EGRESOS',
            origenModulo: 'FACTURACION',
            documentoReferencia: `REEMB-${codigoContrato}`,
            concepto: `Reembolso por retorno anticipado ${codigoContrato} (${metodoReembolso}${payload.referenciaReembolso ? ` · Ref: ${payload.referenciaReembolso}` : ''}) – ${clienteNombre}`,
            totalDebe: creditoCliente,
            totalHaber: creditoCliente,
            cuadrado: true,
            estado: 'PUBLICADO',
            creadoPorId: usuarioId || null,
            lineas: {
              create: [
                {
                  cuentaCodigo: '410103',
                  cuentaNombre: 'DESCUENTOS Y DEVOLUCIONES SOBRE VENTAS',
                  debe: subtotalBase,
                  haber: 0,
                  conceptoLinea: `Devolución renta anticipada ${codigoContrato}`,
                },
                ...(ivaBase > 0
                  ? [
                      {
                        cuentaCodigo: '210201',
                        cuentaNombre: 'IVA 15% POR PAGAR',
                        debe: ivaBase,
                        haber: 0,
                        conceptoLinea: `IVA 15% reembolso ${codigoContrato}`,
                      },
                    ]
                  : []),
                {
                  cuentaCodigo: cuentaEgresoCodigo,
                  cuentaNombre: cuentaEgresoNombre,
                  debe: 0,
                  haber: creditoCliente,
                  conceptoLinea: `Salida por reembolso (${metodoReembolso}) – ${clienteNombre}`,
                  clienteId: clienteId || null,
                },
              ],
            },
          },
        });

        resolucionCredito.metodoReembolso = metodoReembolso;
        resolucionCredito.bancoCuentaCodigo = cuentaEgresoCodigo;
        resolucionCredito.bancoCuentaNombre = cuentaEgresoNombre;
        resolucionCredito.referenciaReembolso =
          payload.referenciaReembolso?.trim() || null;
        resolucionCredito.numeroAsiento = numeroAsiento;
      }

      const updateData: Record<string, unknown> = { destinoCredito };
      if (
        resolucionCredito.numeroNotaCredito ||
        resolucionCredito.numeroAsiento ||
        payload.metodoReembolso ||
        payload.observaciones
      ) {
        updateData.detalle = {
          ...detallePrevio,
          resolucionCredito,
        } as Prisma.InputJsonObject;
      }

      const updated = await tx.liquidacionRetorno.update({
        where: { id: liquidacion.id },
        data: updateData,
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'DESTINO_CREDITO_RETORNO_SELECCIONADO',
        entidadTipo: 'LIQUIDACION_RETORNO',
        entidadId: liquidacion.id,
        detalles: resolucionCredito,
      });
      return updated;
    });
  }

  // --- SUSTITUCIÓN DE EQUIPO POR AVERÍA (EQUIPMENT SWAP) ---

  async getCompatibleReplacements(
    contratoId: string,
    equipoId: string,
    empresaId: string,
  ) {
    const contrato = await this.prisma.contrato.findFirst({
      where: { id: contratoId, sucursal: { empresaId } },
      include: {
        cliente: true,
        items: { include: { equipo: true } },
      },
    });

    if (!contrato) {
      throw new NotFoundException(
        `No se encontró el contrato con ID: ${contratoId}`,
      );
    }

    const equipoActual = await this.prisma.equipo.findFirst({
      where: { id: equipoId, empresaId },
      include: { categoria: true, subcategoria: true, marca: true },
    });

    if (!equipoActual) {
      throw new NotFoundException(
        `No se encontró el equipo a sustituir con ID: ${equipoId}`,
      );
    }

    // Buscar equipos disponibles en la sucursal o empresa
    const equiposDisponibles = (
      await this.prisma.equipo.findMany({
      where: {
        empresaId,
        id: { not: equipoId },
        estado: EstadoEquipo.DISPONIBLE,
        cantidadDisponible: { gt: 0 },
        disponibleParaRenta: true,
      },
      include: { categoria: true, subcategoria: true, marca: true },
      orderBy: [{ categoriaId: 'asc' }, { modelo: 'asc' }],
    })
    );

    // Clasificar: compatible directa (misma categoría / subcategoría / modelo) vs otros disponibles
    const compatibles = equiposDisponibles.map((eq) => {
      const mismaCategoria = eq.categoriaId === equipoActual.categoriaId;
      const mismaSubcategoria = Boolean(
        eq.subcategoriaId && eq.subcategoriaId === equipoActual.subcategoriaId,
      );
      const mismoModelo =
        eq.modelo.trim().toLowerCase() === equipoActual.modelo.trim().toLowerCase();

      return {
        ...eq,
        esReemplazoDirecto: mismoModelo || mismaSubcategoria,
        mismaCategoria,
      };
    });

    // Ordenar poniendo primero los reemplazos directos
    compatibles.sort((a, b) => {
      if (a.esReemplazoDirecto && !b.esReemplazoDirecto) return -1;
      if (!a.esReemplazoDirecto && b.esReemplazoDirecto) return 1;
      if (a.mismaCategoria && !b.mismaCategoria) return -1;
      if (!a.mismaCategoria && b.mismaCategoria) return 1;
      return 0;
    });

    return {
      contrato: {
        id: contrato.id,
        codigo: contrato.codigo,
        cliente: contrato.cliente,
      },
      equipoActual,
      reemplazosDisponibles: compatibles,
    };
  }

  async swapEquipment(
    dto: SwapEquipmentDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      contratoId,
      equipoActualId,
      equipoNuevoId,
      motivo,
      horometroFinalActual,
      combustibleRetornoActual,
      observaciones,
      responsableEntrega,
      responsableRecepcion,
      cedulaReceptor,
    } = dto;

    if (equipoActualId === equipoNuevoId) {
      throw new BadRequestException(
        'El equipo sustituto debe ser diferente al equipo actual averiado.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Validar y bloquear el Contrato
      await tx.$executeRaw`SELECT id FROM "contratos" WHERE id = ${contratoId} FOR UPDATE`;
      const contrato = await tx.contrato.findFirst({
        where: { id: contratoId, sucursal: { empresaId } },
        include: {
          cliente: true,
          items: { include: { equipo: true } },
        },
      });

      if (!contrato) {
        throw new NotFoundException(
          `No se encontró el contrato con ID: ${contratoId}`,
        );
      }

      if (['FINALIZADO', 'CANCELADO'].includes(contrato.estado)) {
        throw new BadRequestException(
          `No se puede sustituir equipo en un contrato en estado ${contrato.estado}.`,
        );
      }

      // 2. Validar que el equipo actual pertenezca al contrato
      const detalleActual = contrato.items.find(
        (it) => it.equipoId === equipoActualId,
      );
      if (!detalleActual) {
        throw new BadRequestException(
          'El equipo averiado a retirar no forma parte de los ítems del contrato.',
        );
      }

      // 3. Validar y bloquear equipo actual
      await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${equipoActualId} FOR UPDATE`;
      const equipoActual = await tx.equipo.findFirst({
        where: { id: equipoActualId, empresaId },
      });
      if (!equipoActual) {
        throw new NotFoundException('No se encontró el equipo averiado a retirar.');
      }

      // 4. Validar y bloquear equipo nuevo
      await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${equipoNuevoId} FOR UPDATE`;
      const equipoNuevo = await tx.equipo.findFirst({
        where: { id: equipoNuevoId, empresaId },
      });
      if (!equipoNuevo) {
        throw new NotFoundException('No se encontró el equipo sustituto seleccionado.');
      }
      if (equipoNuevo.estado !== EstadoEquipo.DISPONIBLE) {
        throw new BadRequestException(
          `El equipo sustituto ${equipoNuevo.modelo} no está disponible (estado actual: ${equipoNuevo.estado}).`,
        );
      }
      if (equipoNuevo.cantidadDisponible <= 0) {
        throw new BadRequestException(
          `El equipo sustituto ${equipoNuevo.modelo} no tiene existencias disponibles en almacén.`,
        );
      }

      // 5. Retirar equipo averiado:
      const horoActual = equipoActual.horometro || 0;
      const nuevoHoroActual =
        horometroFinalActual !== undefined && horometroFinalActual >= horoActual
          ? horometroFinalActual
          : horoActual;

      await tx.equipo.update({
        where: { id: equipoActual.id },
        data: {
          estado: EstadoEquipo.EN_MANTENIMIENTO,
          cantidadDisponible: 0,
          horometro: nuevoHoroActual,
        },
      });

      if (
        horometroFinalActual !== undefined &&
        horometroFinalActual !== null &&
        (nuevoHoroActual > horoActual || equipoActual.tieneHorometro)
      ) {
        await tx.lecturaHorometro.create({
          data: {
            equipoId: equipoActual.id,
            horometroAnterior: horoActual,
            horometroNuevo: nuevoHoroActual,
            horasTrabajadas: Math.max(0, nuevoHoroActual - horoActual),
            origen: OrigenLecturaHorometro.RETORNO,
            registradoPor: responsableEntrega || 'Operador de Patio',
            observaciones: `Retiro por sustitución en contrato ${contrato.codigo}. Motivo: ${motivo}`,
          },
        });
      }

      // Crear Orden de Mantenimiento Correctivo sin costo para el cliente
      const codigoOtSustitucion = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: contrato.sucursalId,
        tipoDocumento: TipoDocumentoSerie.OT_TALLER,
        documentoId: contrato.id,
        usuarioId,
      });
      const mantenimiento = await tx.mantenimiento.create({
        data: {
          codigo: codigoOtSustitucion,
          equipoId: equipoActual.id,
          tipo: TipoMantenimiento.CORRECTIVO,
          estado: EstadoMantenimiento.EN_PROCESO,
          fechaProgramacion: new Date(),
          horometroServicio: nuevoHoroActual,
          descripcion: `Avería en obra - Sustitución de contrato ${contrato.codigo}: ${motivo}.`,
          costo: 0.0,
        },
      });

      // 6. Asignar equipo sustituto al contrato:
      await tx.detalleContrato.update({
        where: { id: detalleActual.id },
        data: {
          equipoId: equipoNuevo.id,
          tipoControl: equipoNuevo.tipoControl,
          horometroInicial: equipoNuevo.horometro,
        },
      });

      // Reasignar reservas si existen
      await tx.reserva.updateMany({
        where: {
          contratoId: contrato.id,
          equipoId: equipoActual.id,
          estado: { not: 'CANCELADA' },
        },
        data: {
          equipoId: equipoNuevo.id,
        },
      });

      // Poner equipo nuevo en estado DESPACHADO
      await tx.equipo.update({
        where: { id: equipoNuevo.id },
        data: {
          estado: EstadoEquipo.DESPACHADO,
          cantidadDisponible:
            equipoNuevo.tipoControl === TipoControlEquipo.SERIALIZADO
              ? 0
              : Math.max(0, equipoNuevo.cantidadDisponible - 1),
        },
      });

      // 7. Generar Despacho Oficial con Acta de Sustitución
      const ahora = new Date();
      const horaStr = ahora.toLocaleTimeString('es-NI', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const ampm = ahora.getHours() >= 12 ? 'PM' : 'AM';

      const codigoDespachoSustitucion = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: contrato.sucursalId,
        tipoDocumento: TipoDocumentoSerie.ACTA_ENTREGA,
        documentoId: contrato.id,
        usuarioId,
      });

      const actaData = {
        tipoActa: 'SUSTITUCION',
        folio: codigoDespachoSustitucion,
        titulo: 'ACTA OFICIAL DE SUSTITUCIÓN Y ENTREGA DE EQUIPO REEMPLAZO',
        fecha: ahora.toLocaleDateString('es-NI'),
        hora: horaStr,
        ampm,
        contratoNo: contrato.codigo,
        fechaInicioPactada: contrato.fechaInicio.toISOString(),
        fechaFinPactada: (contrato.fechaFinPactada || contrato.fechaFin).toISOString(),
        entregadoPor: responsableEntrega || 'BM Construcciones / Logística',
        recibidoPor: responsableRecepcion || contrato.cliente?.nombre || 'Cliente',
        cedula: cedulaReceptor || contrato.cliente?.rfc || contrato.cliente?.cedula || '',
        observaciones: `Sustitución por avería en obra. Equipo Retirado: ${formatEquipmentFullName(equipoActual, { includeCode: true })} (Serie: ${equipoActual.numeroSerie || 'N/A'}, Horómetro: ${nuevoHoroActual} hrs). Equipo Entregado: ${formatEquipmentFullName(equipoNuevo, { includeCode: true })} (Serie: ${equipoNuevo.numeroSerie || 'N/A'}, Horómetro: ${equipoNuevo.horometro} hrs). Motivo: ${motivo}. ${observaciones || ''}`.trim(),
        items: [
          {
            itemNum: '01',
            cant: 1,
            descripcion: `${formatEquipmentFullName(equipoNuevo, { includeCode: true, includeSerial: true })} [EQUIPO DE SUSTITUCIÓN]`,
            horas: equipoNuevo.tieneHorometro ? String(equipoNuevo.horometro) : 'N/A',
            combustible: combustibleRetornoActual || '100%',
          },
        ],
      };

      const despacho = await tx.despacho.create({
        data: {
          codigo: codigoDespachoSustitucion,
          sucursalId: contrato.sucursalId,
          contratoId: contrato.id,
          operadorNombre: responsableEntrega || 'Operador Despacho',
          comentarios: `Despacho de sustitución por avería del equipo ${formatEquipmentFullName(equipoActual, { includeCode: true })}. Motivo: ${motivo}`,
          actaEntregaData: actaData as Prisma.InputJsonObject,
          items: {
            create: [
              {
                equipoId: equipoNuevo.id,
                numeroSerie: equipoNuevo.numeroSerie,
                cantidad: 1,
                horometroInicial: equipoNuevo.horometro,
                estadoSalida: 'BUENO',
                checklistOk: true,
                observaciones: `Sustitución de equipo ${formatEquipmentFullName(equipoActual, { includeCode: true })} por avería: ${motivo}`,
              },
            ],
          },
        },
        include: {
          items: { include: { equipo: true } },
        },
      });

      // 7b. Registrar devolución técnica del equipo averiado retirado para mantener exacto
      // el balance de unidades despachadas vs retornadas en Operaciones y Contratos
      if (tx.devolucion?.create) {
        const codigoRetiroSustitucion = await this.numberingService.next(tx, {
          empresaId,
          sucursalId: contrato.sucursalId,
          tipoDocumento: TipoDocumentoSerie.ACTA_RECEPCION,
          documentoId: contrato.id,
          usuarioId,
        });
        await tx.devolucion.create({
          data: {
            codigo: codigoRetiroSustitucion,
            sucursalId: contrato.sucursalId,
            contratoId: contrato.id,
            recibidoPor: responsableEntrega || 'Operador de Patio',
            entregadoPor: responsableRecepcion || contrato.cliente?.nombre || 'Cliente',
            fechaDevolucion: ahora,
            actaRetornoData: {
              tipoRetorno: 'SUSTITUCION',
              folio: codigoRetiroSustitucion,
              motivo,
              equipoSalienteId: equipoActual.id,
              equipoEntranteId: equipoNuevo.id,
              mantenimientoId: mantenimiento.id,
              despachoSustitucionId: despacho.id,
            } as Prisma.InputJsonObject,
            items: {
              create: [
                {
                  equipoId: equipoActual.id,
                  numeroSerie: equipoActual.numeroSerie,
                  cantidadRetornada: 1,
                  cantidadDañada: 1,
                  cantidadPerdida: 0,
                  horometroFinal: nuevoHoroActual,
                  daniosDetectados: true,
                  descripcionDanios: `Retiro por sustitución en obra: ${motivo}`,
                },
              ],
            },
          },
        });
      }

      // 8. Auditoría Forense
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'EQUIPO_SUSTITUIDO_POR_AVERIA',
        entidadTipo: 'CONTRATO',
        entidadId: contrato.id,
        detalles: {
          contratoId: contrato.id,
          codigoContrato: contrato.codigo,
          equipoSalienteId: equipoActual.id,
          equipoSalienteModelo: equipoActual.modelo,
          equipoEntranteId: equipoNuevo.id,
          equipoEntranteModelo: equipoNuevo.modelo,
          motivo,
          mantenimientoId: mantenimiento.id,
          despachoId: despacho.id,
        },
      });

      return {
        contratoId: contrato.id,
        codigoContrato: contrato.codigo,
        equipoSaliente: {
          id: equipoActual.id,
          modelo: equipoActual.modelo,
          estado: EstadoEquipo.EN_MANTENIMIENTO,
          mantenimientoId: mantenimiento.id,
        },
        equipoEntrante: {
          id: equipoNuevo.id,
          modelo: equipoNuevo.modelo,
          estado: EstadoEquipo.DESPACHADO,
          despachoId: despacho.id,
        },
        despacho,
      };
    });
  }

  // --- CONFIRMACIÓN DE ENTREGA EN OBRA (INICIO REAL DE COBRO) ---

  async confirmDeliveryOnSite(
    despachoId: string,
    dto: ConfirmarEntregaObraDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT d.id FROM "despachos" d JOIN "sucursales" s ON s.id = d.sucursal_id WHERE d.id = ${despachoId} AND s.empresa_id = ${empresaId} FOR UPDATE OF d`;

      const despacho = await tx.despacho.findFirst({
        where: { id: despachoId, sucursal: { empresaId } },
        include: {
          contrato: { include: { cliente: true } },
          items: { include: { equipo: true } },
        },
      });
      if (!despacho) {
        throw new NotFoundException(`No se encontró el despacho con ID: ${despachoId}`);
      }
      if (despacho.estadoEntrega === 'ENTREGADO_EN_OBRA' && despacho.fechaEntregaObra) {
        return despacho;
      }

      const fechaEntregaObra = dto.fechaEntregaObra
        ? parseValidDate(dto.fechaEntregaObra, 'fechaEntregaObra')
        : new Date();

      if (dto.horometrosEntrega?.length) {
        for (const h of dto.horometrosEntrega) {
          await tx.detalleDespacho.updateMany({
            where: { despachoId: despacho.id, equipoId: h.equipoId },
            data: { horometroInicial: h.horometroEntrega },
          });
        }
      }

      const prevActa =
        despacho.actaEntregaData && typeof despacho.actaEntregaData === 'object'
          ? (despacho.actaEntregaData as Record<string, unknown>)
          : {};

      const updated = await tx.despacho.update({
        where: { id: despacho.id },
        data: {
          estadoEntrega: 'ENTREGADO_EN_OBRA',
          fechaEntregaObra,
          confirmadoEntregaPor: dto.recibidoPor?.trim() || despacho.operadorNombre || 'Confirmado en obra',
          actaEntregaData: {
            ...prevActa,
            estadoEntrega: 'ENTREGADO_EN_OBRA',
            fechaEntregaObra: fechaEntregaObra.toISOString(),
            recibidoEnObraPor: dto.recibidoPor?.trim() || null,
            observacionesEntregaObra: dto.observaciones?.trim() || null,
          } as Prisma.InputJsonObject,
        },
        include: {
          contrato: { include: { cliente: true } },
          items: { include: { equipo: true } },
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'DESPACHO_ENTREGADO_EN_OBRA',
        entidadTipo: 'DESPACHO',
        entidadId: despacho.id,
        detalles: {
          despachoId: despacho.id,
          codigo: despacho.codigo,
          contratoId: despacho.contratoId,
          fechaEntregaObra: fechaEntregaObra.toISOString(),
          recibidoPor: dto.recibidoPor || null,
        },
      });

      return updated;
    });
  }

  // --- SOBRETIEMPO / HORAS EXTRA (FACTURACIÓN Y CAJA) ---

  async findAllOvertimeReturns(empresaId: string) {
    const retornos = await this.prisma.devolucion.findMany({
      where: { sucursal: { empresaId } },
      include: {
        contrato: {
          include: {
            cliente: true,
            sucursal: { select: { id: true, nombre: true, codigo: true } },
          },
        },
        items: { include: { equipo: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return retornos
      .map((r) => {
        const acta =
          r.actaRetornoData && typeof r.actaRetornoData === 'object'
            ? (r.actaRetornoData as Record<string, any>)
            : null;
        const controlHoras = acta?.controlHoras as ReturnOvertimeSummary | undefined;
        if (!controlHoras || Number(controlHoras.totalExtra || 0) <= 0) {
          return null;
        }
        return {
          ...r,
          controlHoras,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  }

  async invoiceReturnOvertime(
    retornoId: string,
    dto: FacturarSobretiempoRetornoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT d.id FROM "devoluciones" d JOIN "sucursales" s ON s.id = d.sucursal_id WHERE d.id = ${retornoId} AND s.empresa_id = ${empresaId} FOR UPDATE OF d`;

      const retorno = await tx.devolucion.findFirst({
        where: { id: retornoId, sucursal: { empresaId } },
        include: {
          contrato: { include: { cliente: true } },
          items: { include: { equipo: true } },
        },
      });
      if (!retorno) {
        throw new NotFoundException(`Retorno ${retornoId} no encontrado.`);
      }

      const prevActa =
        retorno.actaRetornoData && typeof retorno.actaRetornoData === 'object'
          ? (retorno.actaRetornoData as Record<string, any>)
          : {};
      const controlHoras = prevActa.controlHoras as ReturnOvertimeSummary | undefined;
      if (!controlHoras || Number(controlHoras.totalExtra || 0) <= 0) {
        throw new BadRequestException('Este retorno no tiene horas o días extra pendientes por facturar.');
      }
      if (controlHoras.estadoSobretiempo === 'FACTURADO') {
        throw new BadRequestException(
          `El sobretiempo de este retorno ya fue facturado (${controlHoras.numeroFactura || controlHoras.facturaId}).`,
        );
      }
      if (controlHoras.estadoSobretiempo === 'EXONERADO') {
        throw new BadRequestException('El sobretiempo de este retorno ya fue exonerado.');
      }

      const subtotal =
        dto.subtotalAjustado !== undefined
          ? Math.round(Number(dto.subtotalAjustado) * 100) / 100
          : Math.round(Number(controlHoras.subtotalExtra) * 100) / 100;
      const iva = Math.round(subtotal * 0.15 * 100) / 100;
      const total = Math.round((subtotal + iva) * 100) / 100;

      const condicionPago =
        dto.condicionPago === 'CONTADO'
          ? CondicionPagoFactura.CONTADO
          : CondicionPagoFactura.CREDITO;
      const esContado = condicionPago === CondicionPagoFactura.CONTADO;
      const now = new Date();
      const fechaVence = new Date(now.getTime() + (esContado ? 0 : 30 * 86_400_000));

      const numeroFactura = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: retorno.sucursalId,
        tipoDocumento: TipoDocumentoSerie.FACTURA,
        documentoId: retorno.id,
        usuarioId,
      });

      const conceptoItems = controlHoras.items
        .filter((it) => it.totalExtra > 0)
        .map((it) =>
          it.tipoTarifa === 'HORA'
            ? `${it.equipoNombre}: ${it.horasExtra} hr(s) extra`
            : `${it.equipoNombre}: ${it.diasExtra} día(s) extra`,
        )
        .join(' | ');

      const factura = await tx.factura.create({
        data: {
          empresaId,
          sucursalId: retorno.sucursalId,
          clienteId: retorno.contrato.clienteId,
          contratoId: retorno.contratoId,
          folio: numeroFactura,
          tipoFactura: TipoFactura.ESTANDAR,
          condicionPago,
          plazoCreditoDias: esContado ? 0 : 30,
          fechaEmision: now,
          fechaVence,
          moneda: 'NIO',
          subtotal,
          iva,
          total,
          montoMonedaOrigen: total,
          saldoPendiente: esContado ? 0 : total,
          estado: esContado ? EstadoFactura.PAGADA : EstadoFactura.PENDIENTE,
          estadoCxc: esContado ? EstadoCxcFactura.PAGADA : EstadoCxcFactura.PENDIENTE,
          detalleCargo: {
            tipoCargo: 'SOBRETIEMPO_HORAS_EXTRA',
            retornoId: retorno.id,
            retornoCodigo: retorno.codigo || null,
            contratoCodigo: retorno.contrato.codigo,
            concepto: `Cargo por sobretiempo / horas extra (${retorno.contrato.codigo} · Retorno ${retorno.codigo || ''}). ${conceptoItems}. ${dto.observaciones || ''}`.trim(),
            items: controlHoras.items
              .filter((it) => it.totalExtra > 0)
              .map((it) => ({
                equipoId: it.equipoId,
                descripcion:
                  it.tipoTarifa === 'HORA'
                    ? `Sobretiempo ${it.equipoNombre} (${it.horasExtra} hrs extra · Horóm: ${it.horometroSalida}→${it.horometroRetorno})`
                    : `Días extra ${it.equipoNombre} (${it.diasExtra} día(s) adicionales)`,
                cantidad: it.cantidad,
                horasExtra: it.horasExtra,
                diasExtra: it.diasExtra,
                tarifaAplicada: it.tarifaAplicada,
                subtotal: it.subtotalExtra,
              })),
          } as unknown as Prisma.InputJsonObject,
        },
      });

      const CUENTAS_TESORERIA_BM: Record<string, string> = {
        '110101': 'CAJA GENERAL',
        '110102': 'CAJA CHICA',
        '110201': 'LA FISE 750-100-489',
        '110202': 'LA FISE 133-023-603',
        '110203': 'BANPRO 701-279-700',
        '110204': 'LA FISE US 751-100-361',
        '110205': 'BANPRO US 711-279-691',
        '110207': 'LA FISE 541-501-104',
      };

      const metodoPago = dto.metodoPago || 'EFECTIVO';
      const cuentaDebitoCodigo = esContado
        ? dto.bancoCuentaCodigo || (metodoPago === 'EFECTIVO' ? '110101' : '110201')
        : '110301';
      const cuentaDebitoNombre = esContado
        ? CUENTAS_TESORERIA_BM[cuentaDebitoCodigo] || `BANCO / CAJA (${cuentaDebitoCodigo})`
        : 'CUENTAS POR COBRAR CLIENTES';

      let numeroRecibo: string | null = null;
      if (esContado && tx.pago?.create) {
        numeroRecibo = await this.numberingService.next(tx, {
          empresaId,
          sucursalId: retorno.sucursalId,
          tipoDocumento: TipoDocumentoSerie.RECIBO_CAJA,
          documentoId: factura.id,
          usuarioId,
        });
        await tx.pago.create({
          data: {
            facturaId: factura.id,
            numeroRecibo,
            monto: total,
            metodo: metodoPago as any,
            referencia: dto.referenciaPago?.trim() || null,
            banco: `${cuentaDebitoCodigo} - ${cuentaDebitoNombre}`,
            fechaPago: now,
          },
        });
      }

      // Nota contable: AccountingService contabiliza automáticamente cada Factura y sus Pagos
      // (410101 Ingreso por Alquiler + 210201 IVA 15% vs 110301 CxC o 110101/1102xx Caja/Banco).
      // No se duplica un AsientoContable adicional para evitar doble conteo en Balanza/EE.RR.

      const updatedControlHoras: ReturnOvertimeSummary = {
        ...controlHoras,
        subtotalExtra: subtotal,
        ivaExtra: iva,
        totalExtra: total,
        estadoSobretiempo: 'FACTURADO',
        facturaId: factura.id,
        numeroFactura,
      };

      await tx.devolucion.update({
        where: { id: retorno.id },
        data: {
          actaRetornoData: {
            ...prevActa,
            controlHoras: updatedControlHoras,
          } as unknown as Prisma.InputJsonObject,
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'SOBRETIEMPO_RETORNO_FACTURADO',
        entidadTipo: 'FACTURA',
        entidadId: factura.id,
        detalles: {
          retornoId: retorno.id,
          contratoId: retorno.contratoId,
          numeroFactura,
          numeroRecibo,
          subtotal,
          iva,
          total,
          condicionPago,
        },
      });

      return { factura, numeroFactura, numeroRecibo, controlHoras: updatedControlHoras };
    });
  }

  async waiveReturnOvertime(
    retornoId: string,
    dto: ExonerarSobretiempoRetornoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT d.id FROM "devoluciones" d JOIN "sucursales" s ON s.id = d.sucursal_id WHERE d.id = ${retornoId} AND s.empresa_id = ${empresaId} FOR UPDATE OF d`;

      const retorno = await tx.devolucion.findFirst({
        where: { id: retornoId, sucursal: { empresaId } },
      });
      if (!retorno) {
        throw new NotFoundException(`Retorno ${retornoId} no encontrado.`);
      }
      const prevActa =
        retorno.actaRetornoData && typeof retorno.actaRetornoData === 'object'
          ? (retorno.actaRetornoData as Record<string, any>)
          : {};
      const controlHoras = prevActa.controlHoras as ReturnOvertimeSummary | undefined;
      if (!controlHoras || Number(controlHoras.totalExtra || 0) <= 0) {
        throw new BadRequestException('Este retorno no tiene sobretiempo pendiente.');
      }
      if (controlHoras.estadoSobretiempo !== 'PENDIENTE') {
        throw new BadRequestException(`El sobretiempo ya está en estado ${controlHoras.estadoSobretiempo}.`);
      }

      const updatedControlHoras: ReturnOvertimeSummary = {
        ...controlHoras,
        estadoSobretiempo: 'EXONERADO',
        motivoExoneracion: dto.motivo.trim(),
      };

      await tx.devolucion.update({
        where: { id: retorno.id },
        data: {
          actaRetornoData: {
            ...prevActa,
            controlHoras: updatedControlHoras,
          } as unknown as Prisma.InputJsonObject,
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'SOBRETIEMPO_RETORNO_EXONERADO',
        entidadTipo: 'DEVOLUCION',
        entidadId: retorno.id,
        detalles: { motivo: dto.motivo.trim(), montoExonerado: controlHoras.totalExtra },
      });

      return updatedControlHoras;
    });
  }

  // --- ANULACIÓN CONTROLADA DE ACTAS DE DESPACHO Y RETORNO ---

  async voidRetorno(
    id: string,
    dto: VoidOperationActaDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const motivoClean = (dto.motivo || '').trim();
    if (motivoClean.length < 5) {
      throw new BadRequestException(
        'Debe indicar el motivo de la anulación (mínimo 5 caracteres).',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT d.id FROM "devoluciones" d JOIN "sucursales" s ON s.id = d.sucursal_id WHERE d.id = ${id} AND s.empresa_id = ${empresaId} FOR UPDATE OF d`;

      const retorno = await tx.devolucion.findFirst({
        where: { id, sucursal: { empresaId } },
        include: {
          contrato: true,
          solicitudRetorno: true,
          liquidacionCierre: true,
          items: {
            include: {
              equipo: true,
              inspeccionesDanio: true,
              reparaciones: {
                include: { consumosInsumo: { select: { id: true } } },
              },
            },
          },
        },
      });

      if (!retorno) {
        throw new NotFoundException(`No se encontró el acta de retorno con ID: ${id}`);
      }

      await tx.$executeRaw`SELECT id FROM "contratos" WHERE id = ${retorno.contratoId} FOR UPDATE`;

      if (retorno.contrato?.estado !== EstadoContrato.ACTIVO) {
        throw new BadRequestException(
          `Solo se pueden anular actas de contratos en estado ACTIVO. Estado actual: ${retorno.contrato?.estado || 'DESCONOCIDO'}.`,
        );
      }

      const actaData = (retorno.actaRetornoData || {}) as Record<string, any>;
      if (actaData.tipoRetorno === 'SUSTITUCION') {
        throw new BadRequestException(
          'No se puede anular individualmente un retiro por sustitución.',
        );
      }

      if (
        retorno.liquidacionCierre &&
        (retorno.liquidacionCierre.estado !== EstadoLiquidacionRetorno.PENDIENTE_APROBACION ||
          Boolean(retorno.liquidacionCierre.destinoCredito))
      ) {
        throw new BadRequestException(
          'No se puede anular: la liquidación por retorno anticipado ya fue aprobada en Caja/Facturación.',
        );
      }

      const facturasActivas = tx.factura?.findMany
        ? await tx.factura.findMany({
            where: {
              devolucionId: retorno.id,
              estado: { not: EstadoFactura.CANCELADA },
            },
            select: { id: true, folio: true },
          })
        : [];
      if (facturasActivas.length > 0 || actaData.controlHoras?.facturaId) {
        throw new BadRequestException(
          'No se puede anular este retorno porque tiene una factura de cargo activa. Anule la factura primero.',
        );
      }

      const reparaciones = (retorno.items || []).flatMap(
        (it) => it.reparaciones || [],
      );
      for (const ot of reparaciones) {
        const tieneConsumos = (ot.consumosInsumo || []).length > 0;
        if (
          ot.estado === EstadoMantenimiento.COMPLETADO ||
          Number(ot.costo || 0) > 0 ||
          tieneConsumos
        ) {
          throw new BadRequestException(
            `No se puede anular este retorno porque generó la orden de taller ${ot.codigo || ot.id} con avances, costos o consumo de insumos.`,
          );
        }
      }

      // Bloquear equipos en orden determinístico
      const uniqueEquipoIds = [
        ...new Set((retorno.items || []).map((it) => it.equipoId)),
      ].sort();
      for (const eqId of uniqueEquipoIds) {
        await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${eqId} FOR UPDATE`;
      }

      // Agrupar cantidades sanas retornadas por equipo (espejo de createRetorno)
      const byEquipoId = new Map<
        string,
        { qtyTotalRet: number; qtySanas: number; qtyDanada: number; qtyPerdida: number }
      >();
      for (const item of retorno.items || []) {
        const prev = byEquipoId.get(item.equipoId) ?? {
          qtyTotalRet: 0,
          qtySanas: 0,
          qtyDanada: 0,
          qtyPerdida: 0,
        };
        const ret = Number(item.cantidadRetornada || 0);
        const dan = Number(item.cantidadDañada || 0);
        const per = Number(item.cantidadPerdida || 0);
        byEquipoId.set(item.equipoId, {
          qtyTotalRet: prev.qtyTotalRet + ret,
          qtySanas: prev.qtySanas + Math.max(0, ret - dan),
          qtyDanada: prev.qtyDanada + dan,
          qtyPerdida: prev.qtyPerdida + per,
        });
      }

      const equipoUpdates: Array<{
        id: string;
        data: { estado: EstadoEquipo; cantidadDisponible: number; horometro?: number };
        summary: {
          equipoId: string;
          codigo: string | null;
          descripcion: string;
          tipoControl: TipoControlEquipo;
          cantidadRevertida: number;
          disponibleAnterior: number;
          disponibleNuevo: number;
          estadoAnterior: EstadoEquipo;
          estadoNuevo: EstadoEquipo;
        };
      }> = [];
      const horometroReadsToDelete: string[] = [];

      for (const eqId of uniqueEquipoIds) {
        const equipo = await tx.equipo.findFirst({
          where: { id: eqId, empresaId },
        });
        if (!equipo) {
          throw new NotFoundException(`Equipo ${eqId} no encontrado.`);
        }
        const agg = byEquipoId.get(eqId)!;

        // Revisar lectura de horómetro asociada a esta devolución
        let horometroRestore: number | undefined;
        if (tx.lecturaHorometro?.findMany) {
          const lecturas = await tx.lecturaHorometro.findMany({
            where: {
              equipoId: eqId,
              origen: OrigenLecturaHorometro.RETORNO,
              observaciones: { contains: `(Devolución: ${retorno.id})` },
            },
            orderBy: { createdAt: 'desc' },
          });
          for (const lect of lecturas || []) {
            horometroReadsToDelete.push(lect.id);
            if (
              horometroRestore === undefined &&
              Number(equipo.horometro) === Number(lect.horometroNuevo)
            ) {
              horometroRestore = Number(lect.horometroAnterior);
            }
          }
        }

        if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
          if (equipo.estado === EstadoEquipo.DESPACHADO) {
            throw new BadRequestException(
              `No se puede anular: el equipo serializado ${equipo.descripcion || equipo.modelo} ya fue despachado a otra obra.`,
            );
          }
          equipoUpdates.push({
            id: eqId,
            data: {
              estado: EstadoEquipo.DESPACHADO,
              cantidadDisponible: 0,
              ...(horometroRestore !== undefined ? { horometro: horometroRestore } : {}),
            },
            summary: {
              equipoId: eqId,
              codigo: equipo.codigo,
              descripcion: equipo.descripcion || equipo.modelo,
              tipoControl: equipo.tipoControl,
              cantidadRevertida: agg.qtyTotalRet || 1,
              disponibleAnterior: equipo.cantidadDisponible ?? 0,
              disponibleNuevo: 0,
              estadoAnterior: equipo.estado,
              estadoNuevo: EstadoEquipo.DESPACHADO,
            },
          });
        } else {
          const dispActual = Number(equipo.cantidadDisponible ?? 0);
          if (dispActual < agg.qtySanas) {
            throw new BadRequestException(
              `No se puede anular: parte del stock retornado de ${equipo.descripcion || equipo.modelo} ya fue asignado o despachado a otro contrato (disponible actual: ${dispActual}, a revertir: ${agg.qtySanas}).`,
            );
          }
          const newDisp = dispActual - agg.qtySanas;
          const newEstado =
            newDisp > 0 ? EstadoEquipo.DISPONIBLE : EstadoEquipo.DESPACHADO;
          equipoUpdates.push({
            id: eqId,
            data: {
              estado: newEstado,
              cantidadDisponible: newDisp,
              ...(horometroRestore !== undefined ? { horometro: horometroRestore } : {}),
            },
            summary: {
              equipoId: eqId,
              codigo: equipo.codigo,
              descripcion: equipo.descripcion || equipo.modelo,
              tipoControl: equipo.tipoControl,
              cantidadRevertida: agg.qtyTotalRet,
              disponibleAnterior: dispActual,
              disponibleNuevo: newDisp,
              estadoAnterior: equipo.estado,
              estadoNuevo: newEstado,
            },
          });
        }
      }

      // Aplicar reversiones de inventario y horómetro
      for (const upd of equipoUpdates) {
        await tx.equipo.update({
          where: { id: upd.id },
          data: upd.data,
        });
      }

      if (horometroReadsToDelete.length > 0 && tx.lecturaHorometro?.deleteMany) {
        await tx.lecturaHorometro.deleteMany({
          where: { id: { in: horometroReadsToDelete } },
        });
      }

      // Anular y eliminar OTs sin costo ni consumo generadas por este retorno
      if (reparaciones.length > 0) {
        const otCodes = reparaciones.map((ot) => ot.codigo).filter(Boolean) as string[];
        if (otCodes.length > 0 && tx.serieDocumentoUso?.updateMany) {
          await tx.serieDocumentoUso.updateMany({
            where: {
              serie: { empresaId },
              codigoFormateado: { in: otCodes },
            },
            data: { estado: EstadoUsoDocumento.ANULADO },
          });
        }
        await tx.mantenimiento.deleteMany({
          where: { id: { in: reparaciones.map((ot) => ot.id) } },
        });
      }

      // Eliminar liquidación pendiente si existía
      let liquidacionPendienteEliminada = false;
      if (retorno.liquidacionCierre && tx.liquidacionRetorno?.delete) {
        await tx.liquidacionRetorno.delete({
          where: { id: retorno.liquidacionCierre.id },
        });
        liquidacionPendienteEliminada = true;
      }

      // Revertir solicitud de retorno asociada si quedó COMPLETADA
      if (
        retorno.solicitudRetornoId &&
        retorno.solicitudRetorno?.estado === EstadoSolicitudOperativa.COMPLETADA &&
        tx.solicitudRetorno?.update
      ) {
        await tx.solicitudRetorno.update({
          where: { id: retorno.solicitudRetornoId },
          data: { estado: EstadoSolicitudOperativa.PENDIENTE },
        });
      }

      // Eliminar devolución (en cascada borra detalle_devolucion e inspecciones_danio)
      await tx.devolucion.delete({ where: { id: retorno.id } });

      // Marcar folio ACTA-REC-xxxx como ANULADO sin perder correlativo
      if (retorno.codigo && tx.serieDocumentoUso?.updateMany) {
        await tx.serieDocumentoUso.updateMany({
          where: {
            serie: { empresaId },
            codigoFormateado: retorno.codigo,
          },
          data: { estado: EstadoUsoDocumento.ANULADO },
        });
      }

      // Si el contrato tenía fechaCierreReal y ahora vuelven a faltar unidades, limpiar cierre
      if (
        retorno.contrato?.fechaCierreReal &&
        tx.detalleDespacho?.findMany &&
        tx.detalleDevolucion?.findMany
      ) {
        const despTodos = await tx.detalleDespacho.findMany({
          where: { despacho: { contratoId: retorno.contratoId } },
          select: { cantidad: true },
        });
        const retRestantes = await tx.detalleDevolucion.findMany({
          where: { devolucion: { contratoId: retorno.contratoId } },
          select: { cantidadRetornada: true, cantidadPerdida: true },
        });
        const totDesp = (despTodos || []).reduce((s, d) => s + Number(d.cantidad || 0), 0);
        const totRet = (retRestantes || []).reduce(
          (s, r) => s + Number(r.cantidadRetornada || 0) + Number(r.cantidadPerdida || 0),
          0,
        );
        if (totRet < totDesp) {
          await tx.contrato.update({
            where: { id: retorno.contratoId },
            data: { fechaCierreReal: null, tipoCierre: null },
          });
        }
      }

      const itemsRevertidos = equipoUpdates.map((u) => u.summary);

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'RETORNO_ANULADO',
        entidadTipo: 'DEVOLUCION',
        entidadId: retorno.id,
        detalles: {
          codigo: retorno.codigo,
          contratoId: retorno.contratoId,
          codigoContrato: retorno.contrato?.codigo,
          recibidoPor: retorno.recibidoPor,
          fechaDevolucionOriginal: retorno.fechaDevolucion?.toISOString?.() || null,
          motivo: motivoClean,
          liquidacionPendienteEliminada,
          ordenesTallerEliminadas: reparaciones.map((ot) => ot.codigo || ot.id),
          itemsRevertidos,
        },
      });

      return {
        id: retorno.id,
        codigo: retorno.codigo,
        contratoId: retorno.contratoId,
        codigoContrato: retorno.contrato?.codigo,
        itemsRevertidos,
      };
    });
  }

  async voidDespacho(
    id: string,
    dto: VoidOperationActaDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const motivoClean = (dto.motivo || '').trim();
    if (motivoClean.length < 5) {
      throw new BadRequestException(
        'Debe indicar el motivo de la anulación (mínimo 5 caracteres).',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT d.id FROM "despachos" d JOIN "sucursales" s ON s.id = d.sucursal_id WHERE d.id = ${id} AND s.empresa_id = ${empresaId} FOR UPDATE OF d`;

      const despacho = await tx.despacho.findFirst({
        where: { id, sucursal: { empresaId } },
        include: {
          contrato: { include: { reservas: true } },
          solicitudDespacho: true,
          items: { include: { equipo: true } },
        },
      });

      if (!despacho) {
        throw new NotFoundException(`No se encontró el acta de despacho con ID: ${id}`);
      }

      await tx.$executeRaw`SELECT id FROM "contratos" WHERE id = ${despacho.contratoId} FOR UPDATE`;

      if (despacho.contrato?.estado !== EstadoContrato.ACTIVO) {
        throw new BadRequestException(
          `Solo se pueden anular actas de despacho de contratos en estado ACTIVO. Estado actual: ${despacho.contrato?.estado || 'DESCONOCIDO'}.`,
        );
      }

      const actaData = (despacho.actaEntregaData || {}) as Record<string, any>;
      if (actaData.tipoActa === 'SUSTITUCION') {
        throw new BadRequestException(
          'No se puede anular individualmente un acta de sustitución por avería.',
        );
      }

      // Agrupar cantidades del despacho por equipo
      const cantEnEsteDespacho = new Map<string, number>();
      for (const item of despacho.items || []) {
        cantEnEsteDespacho.set(
          item.equipoId,
          (cantEnEsteDespacho.get(item.equipoId) ?? 0) + Number(item.cantidad || 1),
        );
      }

      // Validar que no existan retornos que quedarían huérfanos sin este despacho
      if (tx.detalleDespacho?.findMany && tx.detalleDevolucion?.findMany) {
        const allDespItems = await tx.detalleDespacho.findMany({
          where: { despacho: { contratoId: despacho.contratoId } },
          select: { equipoId: true, cantidad: true },
        });
        const allRetItems = await tx.detalleDevolucion.findMany({
          where: { devolucion: { contratoId: despacho.contratoId } },
          select: { equipoId: true, cantidadRetornada: true, cantidadPerdida: true },
        });

        const despPorEq = new Map<string, number>();
        for (const d of allDespItems || []) {
          despPorEq.set(d.equipoId, (despPorEq.get(d.equipoId) ?? 0) + Number(d.cantidad || 0));
        }
        const retPorEq = new Map<string, number>();
        for (const r of allRetItems || []) {
          retPorEq.set(
            r.equipoId,
            (retPorEq.get(r.equipoId) ?? 0) +
              Number(r.cantidadRetornada || 0) +
              Number(r.cantidadPerdida || 0),
          );
        }

        for (const [eqId, cantDesp] of cantEnEsteDespacho.entries()) {
          const totalDespRestante = (despPorEq.get(eqId) ?? 0) - cantDesp;
          const totalRet = retPorEq.get(eqId) ?? 0;
          if (totalRet > totalDespRestante) {
            throw new BadRequestException(
              'No se puede anular este despacho porque ya existen retornos registrados para estos equipos. Anule primero el acta de retorno correspondiente.',
            );
          }
        }
      }

      // Bloquear equipos en orden determinístico
      const uniqueEquipoIds = [...cantEnEsteDespacho.keys()].sort();
      for (const eqId of uniqueEquipoIds) {
        await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${eqId} FOR UPDATE`;
      }

      const horometroReadsToDelete: string[] = [];
      const itemsRevertidos: Array<{
        equipoId: string;
        codigo: string | null;
        descripcion: string;
        tipoControl: TipoControlEquipo;
        cantidadRevertida: number;
        disponibleAnterior: number;
        disponibleNuevo: number;
        estadoAnterior: EstadoEquipo;
        estadoNuevo: EstadoEquipo;
        teniaReservaActiva: boolean;
      }> = [];

      for (const eqId of uniqueEquipoIds) {
        const equipo = await tx.equipo.findFirst({
          where: { id: eqId, empresaId },
        });
        if (!equipo) {
          throw new NotFoundException(`Equipo ${eqId} no encontrado.`);
        }
        const cantDesp = cantEnEsteDespacho.get(eqId) ?? 1;

        let horometroRestore: number | undefined;
        if (tx.lecturaHorometro?.findMany) {
          const lecturas = await tx.lecturaHorometro.findMany({
            where: {
              equipoId: eqId,
              origen: OrigenLecturaHorometro.DESPACHO,
              observaciones: { contains: `(Remisión: ${despacho.id})` },
            },
            orderBy: { createdAt: 'desc' },
          });
          for (const lect of lecturas || []) {
            horometroReadsToDelete.push(lect.id);
            if (
              horometroRestore === undefined &&
              Number(equipo.horometro) === Number(lect.horometroNuevo)
            ) {
              horometroRestore = Number(lect.horometroAnterior);
            }
          }
        }

        const yaReservado = Boolean(
          (despacho.contrato?.reservas || []).some(
            (r) =>
              r.equipoId === eqId &&
              (r.estado === EstadoReserva.CONFIRMADA ||
                r.estado === EstadoReserva.PENDIENTE),
          ),
        );

        const dispAnterior = Number(equipo.cantidadDisponible ?? 0);
        let newDisp = dispAnterior;
        let newEstado = equipo.estado;

        if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
          newDisp = 1;
          newEstado = EstadoEquipo.DISPONIBLE;
        } else if (!yaReservado) {
          // Solo sumar si createDespacho restó (cuando no existía reserva previa)
          newDisp = Math.min(Number(equipo.cantidadTotal ?? 0), dispAnterior + cantDesp);
          newEstado = newDisp > 0 ? EstadoEquipo.DISPONIBLE : equipo.estado;
        } else {
          newEstado = dispAnterior > 0 ? EstadoEquipo.DISPONIBLE : equipo.estado;
        }

        await tx.equipo.update({
          where: { id: eqId },
          data: {
            estado: newEstado,
            cantidadDisponible: newDisp,
            ...(horometroRestore !== undefined ? { horometro: horometroRestore } : {}),
          },
        });

        itemsRevertidos.push({
          equipoId: eqId,
          codigo: equipo.codigo,
          descripcion: equipo.descripcion || equipo.modelo,
          tipoControl: equipo.tipoControl,
          cantidadRevertida: cantDesp,
          disponibleAnterior: dispAnterior,
          disponibleNuevo: newDisp,
          estadoAnterior: equipo.estado,
          estadoNuevo: newEstado,
          teniaReservaActiva: yaReservado,
        });
      }

      if (horometroReadsToDelete.length > 0 && tx.lecturaHorometro?.deleteMany) {
        await tx.lecturaHorometro.deleteMany({
          where: { id: { in: horometroReadsToDelete } },
        });
      }

      if (
        despacho.solicitudDespachoId &&
        despacho.solicitudDespacho?.estado === EstadoSolicitudOperativa.COMPLETADA &&
        tx.solicitudDespacho?.update
      ) {
        await tx.solicitudDespacho.update({
          where: { id: despacho.solicitudDespachoId },
          data: { estado: EstadoSolicitudOperativa.PENDIENTE },
        });
      }

      await tx.despacho.delete({ where: { id: despacho.id } });

      if (despacho.codigo && tx.serieDocumentoUso?.updateMany) {
        await tx.serieDocumentoUso.updateMany({
          where: {
            serie: { empresaId },
            codigoFormateado: despacho.codigo,
          },
          data: { estado: EstadoUsoDocumento.ANULADO },
        });
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'DESPACHO_ANULADO',
        entidadTipo: 'DESPACHO',
        entidadId: despacho.id,
        detalles: {
          codigo: despacho.codigo,
          contratoId: despacho.contratoId,
          codigoContrato: despacho.contrato?.codigo,
          operadorNombre: despacho.operadorNombre,
          fechaDespachoOriginal: despacho.fechaDespacho?.toISOString?.() || null,
          motivo: motivoClean,
          itemsRevertidos,
        },
      });

      return {
        id: despacho.id,
        codigo: despacho.codigo,
        contratoId: despacho.contratoId,
        codigoContrato: despacho.contrato?.codigo,
        itemsRevertidos,
      };
    });
  }

  // --- CONSULTAS ---

  async findAllDespachos(empresaId: string) {
    return this.prisma.despacho.findMany({
      where: { sucursal: { empresaId } },
      include: {
        contrato: { include: { cliente: true } },
        solicitudDespacho: true,
        items: { include: { equipo: true, inspeccionesSalida: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findAllRetornos(empresaId: string) {
    const retornos = await this.prisma.devolucion.findMany({
      where: { sucursal: { empresaId } },
      include: {
        contrato: {
          include: {
            cliente: true,
            items: { include: { equipo: true } },
            cotizacion: { include: { items: true } },
          },
        },
        solicitudRetorno: true,
        items: { include: { equipo: true, inspeccionesDanio: true } },
        liquidacionCierre: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    // Alias estable de API; `liquidacionCierre` es el nombre interno de Prisma.
    return retornos.map((retorno) => ({
      ...retorno,
      liquidacionRetorno: retorno.liquidacionCierre,
    }));
  }
}
