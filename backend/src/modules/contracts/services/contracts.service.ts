import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { lockRowForUpdate } from '../../../common/utils/row-lock.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { assertPromovibleParaRenta } from '../../inventory/utils/origen-equipo';
import { AvailabilityService } from '../../availability/availability.service';
import {
  CreateContractFromQuotationDto,
  CreateDirectContractDto,
} from '../dto/create-contract.dto';
import {
  ExtendContractDto,
  HorasPorDiaItemDto,
  RescheduleContractDatesDto,
  UpdateCorteDto,
} from '../dto/create-corte.dto';
import { rentalCalendarDay } from '../../billing/daily-usage';
import {
  EstadoContrato,
  EstadoCorteFacturacion,
  EstadoCotizacion,
  EstadoEquipo,
  TipoControlEquipo,
  EstadoReserva,
  TipoFactura,
  CondicionPagoFactura,
  EstadoFactura,
  EstadoCxcFactura,
  TipoDocumentoSerie,
  Prisma,
} from '@prisma/client';
import { NumberingService } from '../../numbering/services/numbering.service';
import { resolveQuotationEquipment } from '../utils/resolve-quotation-equipment';
import {
  roundMoney,
  assertNonNegative,
  assertPositive,
  assertPositiveHoras,
} from '../../../common/utils/financial-calculator';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';
import { cutDays, plannedDailyGrossRate, quotationMultiplier } from '../utils/contract-cut-pricing';
import { resolverHorasPactadas } from '../utils/hourly-package';
import { nextContractCode, nextDispatchRequestCode } from '../../../common/utils/numbering.util';
import { assertEmpresaId } from '../../../common/utils/tenant.util';
import { calcularBalanceRetorno } from '../utils/return-balance';
import {
  DecimalLike,
  multiplyDecimal,
  multiplyToMoney,
  positiveHorasOr,
  toNumberHoras,
} from '../../../common/utils/decimal.util';
import { isContractContado } from '../utils/contract-condition.util';

export const HISTORICAL_CONTRACT_MARKER = '[HISTORIAL_EXCEL_2024]';

export interface ContractsPaginatedQuery {
  page?: number;
  limit?: number;
  estado?: string;
  origen?: string;
  search?: string;
  advisorId?: string;
  all?: boolean;
}

@Injectable()

export class ContractsService {
  private readonly numberingService: NumberingService;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly availabilityService?: AvailabilityService,
    @Optional() numberingService?: NumberingService,
  ) {
    this.numberingService = numberingService ?? new NumberingService(prisma);
  }

  // El total cotizado puede incluir IVA/descuentos; conservar esa proporción
  // sobre las tarifas pactadas, sin dividir el total entre el número de cortes.
  private dailyGrossRate(contrato: {
    fechaInicio: Date; fechaFin: Date;
    items: Array<{ equipoId: string; precioRenta: number | Prisma.Decimal; cantidad: number; dias?: DecimalLike; horasPactadas?: DecimalLike; tipoTarifa?: string | null }>;
    cotizacion?: { total: number | Prisma.Decimal; items?: Array<{ precioUnitario: number | Prisma.Decimal; cantidad: number; dias?: DecimalLike; horas?: DecimalLike; tipoCobro?: string | null }> } | null;
  }): number | null {
    return plannedDailyGrossRate(contrato);
  }

  // 1. Creación Directa de Contrato (Asignando clienteId directamente sin obligar a Cotización previa)
  async createDirect(
    dto: CreateDirectContractDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      clienteId,
      fechaInicio,
      fechaFin,
      depositoGarantia,
      condiciones,
      periodoDiasCorte,
      items,
    } = dto;

    const duracionContratoDias = cutDays(new Date(fechaInicio), new Date(fechaFin));
    if (duracionContratoDias < 1) {
      throw new BadRequestException('La fecha final debe ser posterior a la fecha inicial del contrato.');
    }

    const cliente = await this.prisma.cliente.findFirst({
      where: { id: clienteId, empresaId },
    });

    if (!cliente) {
      throw new NotFoundException(
        `No se encontró el cliente con ID: ${clienteId}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const sucursal = await tx.sucursal.findFirst({ where: { empresaId } });
      if (!sucursal) {
        throw new BadRequestException(
          'No hay sucursales registradas para esta empresa.',
        );
      }

      const codigoContrato = await nextContractCode(tx, undefined, empresaId, sucursal.id, usuarioId);

      for (const item of items) {
        if (!item.equipoId) {
          throw new BadRequestException(
            'Debe asignar un equipo físico a cada ítem del contrato.',
          );
        }
        const cantidad = item.cantidad ?? 1;
        if (!Number.isInteger(cantidad) || cantidad < 1) {
          throw new BadRequestException(
            'La cantidad de cada equipo debe ser un entero mayor que cero.',
          );
        }
      }

      // Bloqueo pesimista de fila (Row Lock) para cada equipo involucrado
      const uniqueEquipoIds = [...new Set(items.map((item) => item.equipoId!))];
      for (const eqId of uniqueEquipoIds) {
        await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${eqId} FOR UPDATE`;
      }

      const equipos = await tx.equipo.findMany({
        where: {
          id: { in: uniqueEquipoIds },
          empresaId,
        },
      });
      const equiposById = new Map(equipos.map((equipo) => [equipo.id, equipo]));
      const cantidadesSolicitadas = new Map<string, number>();

      const processedItems = items.map((item) => {
        const equipo = equiposById.get(item.equipoId!);
        if (!equipo) {
          throw new BadRequestException(
            `El equipo ${item.equipoId} no existe en la empresa del contrato.`,
          );
        }
        assertPromovibleParaRenta(equipo);
        const cantidad = item.cantidad ?? 1;

        if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
          if (cantidad !== 1) {
            throw new BadRequestException(
              `El equipo serializado ${equipo.modelo} (serie: ${equipo.numeroSerie || 'S/N'}) solo puede contratarse en cantidad exactamente 1.`,
            );
          }
          if (
            equipo.cantidadDisponible < 1 ||
            equipo.estado !== EstadoEquipo.DISPONIBLE
          ) {
            throw new BadRequestException(
              `El equipo serializado ${equipo.modelo} (serie: ${equipo.numeroSerie || 'S/N'}) no está disponible para reserva (Estado: ${equipo.estado}).`,
            );
          }
        }

        const cantidadSolicitada =
          (cantidadesSolicitadas.get(equipo.id) ?? 0) + cantidad;
        if (equipo.cantidadDisponible < cantidadSolicitada) {
          throw new BadRequestException(
            `Stock insuficiente para el equipo ${equipo.descripcion || equipo.modelo}. Disponible: ${equipo.cantidadDisponible}`,
          );
        }
        cantidadesSolicitadas.set(equipo.id, cantidadSolicitada);

        const isHourly =
          item.tipoTarifa === 'HORA' || item.tipoCobro === 'POR_HORA';
        const officialRate = isHourly
          ? equipo.precioRentaHora
          : equipo.precioRentaDia;
        if (officialRate === undefined || officialRate === null) {
          throw new BadRequestException(
            `El equipo ${equipo.id} no tiene una tarifa oficial para ${isHourly ? 'hora' : 'día'}.`,
          );
        }
        const precioRenta = assertNonNegative(
          officialRate,
          'tarifa oficial del equipo',
        );
        const horasDiarias = isHourly && item.horasPorDia !== undefined
          ? assertPositiveHoras(item.horasPorDia, 'horasPorDia') : null;
        const horasTotales = isHourly
          ? horasDiarias !== null
            ? roundMoney(horasDiarias * duracionContratoDias)
            : assertPositiveHoras(item.horas ?? item.dias ?? 1, 'horas')
          : null;
        const unidadesPactadas = isHourly ? horasTotales : duracionContratoDias;
        const dias = unidadesPactadas !== undefined
          ? assertPositive(unidadesPactadas, isHourly ? 'horas' : 'dias')
          : 1;

        return {
          equipoId: equipo.id,
          precioRenta: roundMoney(precioRenta),
          cantidad,
          dias,
          tipoTarifa: isHourly ? 'HORA' : 'DIA',
          horasPorDia: horasDiarias,
          horasPactadas: horasTotales,
          tipoControl: equipo.tipoControl,
          horometroInicial: item.horometroInicial ?? equipo.horometro,
        };
      });
      const totalMonto = roundMoney(
        processedItems.reduce(
          (sum, item) =>
            sum + multiplyToMoney(item.precioRenta, item.cantidad, item.tipoTarifa === 'HORA' ? item.horasPactadas : item.dias),
          0,
        ),
      );

      const contrato = await tx.contrato.create({
        data: {
          codigo: codigoContrato,
          sucursalId: sucursal.id,
          clienteId: cliente.id,
          fechaInicio: new Date(fechaInicio),
          fechaFin: new Date(fechaFin),
          depositoGarantia: depositoGarantia
            ? assertNonNegative(depositoGarantia, 'depositoGarantia')
            : 0.0,
          condiciones:
            condiciones ||
            'Contrato directo estándar de alquiler de maquinaria.',
          estado: 'ACTIVO',
          items: {
            create: processedItems,
          },
        },
        include: {
          cliente: true,
          cotizacion: true,
          items: { include: { equipo: true } },
        },
      });

      // Reservar inventario real y crear registros en la tabla Reserva
      for (const [equipoId, cantReservada] of cantidadesSolicitadas.entries()) {
        const equipo = equiposById.get(equipoId)!;
        if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
          await tx.equipo.update({
            where: { id: equipoId },
            data: {
              cantidadDisponible: 0,
              estado: EstadoEquipo.RESERVADO,
            },
          });
        } else {
          await tx.equipo.update({
            where: { id: equipoId },
            data: {
              cantidadDisponible: Math.max(
                0,
                equipo.cantidadDisponible - cantReservada,
              ),
            },
          });
        }

        await tx.reserva.create({
          data: {
            contratoId: contrato.id,
            equipoId,
            fechaInicio: contrato.fechaInicio,
            fechaFin: contrato.fechaFin,
            estado: EstadoReserva.CONFIRMADA,
          },
        });
      }

      const isContado = isContractContado({ condiciones, cliente });
      const diasCorte = isContado ? duracionContratoDias : (periodoDiasCorte || 30);
      await this.generateCortesForContractTx(
        tx,
        contrato.id,
        diasCorte,
        totalMonto,
        contrato.fechaInicio,
        contrato.fechaFin,
        isContado ? 1 : undefined,
        0,
        this.dailyGrossRate(contrato),
      );


      if (usuarioId && tx.usuario?.findUnique && tx.cliente?.update) {
        const asesor = await tx.usuario.findUnique({
          where: { id: usuarioId },
          select: { nombre: true, apellido: true },
        });
        if (asesor) {
          await tx.cliente.update({
            where: { id: cliente.id },
            data: {
              vendedor: `${asesor.nombre} ${asesor.apellido}`.trim(),
              vendedorId: cliente.vendedorId ? undefined : usuarioId,
            },
          });
        }
      }

      // Generar automáticamente Solicitud de Despacho en Módulo de Operaciones
      const countDesp = await tx.solicitudDespacho.count({
        where: { empresaId },
      });
      const codigoDesp = await nextDispatchRequestCode(tx, empresaId, countDesp, contrato.sucursalId, usuarioId);
      await tx.solicitudDespacho.create({
        data: {
          codigo: codigoDesp,
          empresaId,
          sucursalId: contrato.sucursalId,
          contratoId: contrato.id,
          solicitadoPor: 'Sistema (Creación de Contrato)',
          fechaProgramada: contrato.fechaInicio,
          direccionEntrega:
            cliente.direccion || 'Dirección Registrada del Cliente',
          comentarios: `Despacho de equipos programado automáticamente por inicio del contrato ${contrato.codigo}`,
          estado: 'PENDIENTE',
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId || null,
        accion: 'CONTRATO_CREADO',
        entidadTipo: 'CONTRATO',
        entidadId: contrato.id,
        detalles: {
          codigo: contrato.codigo,
          clienteId: contrato.clienteId,
          fechaInicio: contrato.fechaInicio,
          fechaFin: contrato.fechaFin,
          estado: contrato.estado,
        },
      });

      return contrato;
    });
  }

  // 2. Creación desde Cotización Aceptada (Herencia automática de clienteId y bloqueo de cotización)
  async createFromQuotation(
    dto: CreateContractFromQuotationDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      cotizacionId,
      fechaInicio,
      fechaFin,
      depositoGarantia,
      condiciones,
      periodoDiasCorte,
    } = dto;

    return this.prisma.$transaction(async (tx) => {
      // Bloqueo pesimista a nivel de fila (Row Lock en PostgreSQL) para prevenir solicitudes concurrentes simultáneas
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE id = ${cotizacionId} FOR UPDATE`;

      // Verificar si ya existe un contrato activo/formalizado para esta cotización
      const existingContract = await tx.contrato.findFirst({
        where: { cotizacionId, sucursal: { empresaId } },
      });
      if (existingContract) {
        throw new ConflictException(
          `Ya existe un contrato formalizado (${existingContract.codigo}) para esta cotización.`,
        );
      }

      const cotizacion = await tx.cotizacion.findFirst({
        where: { id: cotizacionId, sucursal: { empresaId } },
        include: {
          cliente: true,
          items: {
            include: { equipo: true },
          },
        },
      });

      if (!cotizacion) {
        throw new NotFoundException(
          `No se encontró la cotización con ID: ${cotizacionId}`,
        );
      }

      if (cotizacion.estado !== EstadoCotizacion.ACEPTADA) {
        throw new BadRequestException(
          `Solo se pueden generar contratos a partir de cotizaciones en estado ACEPTADA. El estado actual es "${cotizacion.estado}"`,
        );
      }

      const pendientesExternos = (cotizacion.items || []).filter(
        (it: any) =>
          Boolean(it.requiereRentaExterna) &&
          !Boolean(it.disponibilidadExternaConfirmada),
      );
      if (pendientesExternos.length > 0) {
        const nombres = pendientesExternos
          .map((it: any) => it.descripcion || 'Equipo')
          .join(', ');
        throw new BadRequestException(
          `No se puede generar el contrato porque hay equipos pendientes de renta externa / confirmación de disponibilidad: ${nombres}.`,
        );
      }

      const sucursalId =
        cotizacion.sucursalId ||
        (await tx.sucursal.findFirst({ where: { empresaId } }))?.id;

      if (!sucursalId) {
        throw new BadRequestException(
          'No se encontró sucursal activa para registrar el contrato',
        );
      }

      const codigoContrato = await nextContractCode(tx, undefined, empresaId, sucursalId, usuarioId);

      const resolvedItems = (cotizacion.items || []).map((it: any) =>
        it.equipoSustitutoId ? { ...it, equipoId: it.equipoSustitutoId } : it,
      );

      const contractItems = await resolveQuotationEquipment(
        tx,
        resolvedItems,
        empresaId,
        sucursalId,
      );

      // Bloquear equipos y validar disponibilidad
      const uniqueEquipoIds = [
        ...new Set(
          contractItems
            .map((item) => item.equipo?.connect?.id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      for (const eqId of uniqueEquipoIds) {
        await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${eqId} FOR UPDATE`;
      }

      const equipos = await tx.equipo.findMany({
        where: { id: { in: uniqueEquipoIds }, empresaId },
      });
      const equiposById = new Map(equipos.map((eq) => [eq.id, eq]));
      const cantidadesSolicitadas = new Map<string, number>();

      for (const cItem of contractItems) {
        const equipoId = cItem.equipo?.connect?.id;
        if (!equipoId) {
          throw new BadRequestException(
            'El ítem no contiene un equipo válido.',
          );
        }
        const equipo = equiposById.get(equipoId);
        if (!equipo) {
          throw new BadRequestException(
            `El equipo ${equipoId} no fue encontrado.`,
          );
        }
        assertPromovibleParaRenta(equipo);
        const cantidad = cItem.cantidad ?? 1;
        if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
          if (cantidadesSolicitadas.has(equipoId)) {
            throw new BadRequestException(
              `El equipo serializado "${equipo.descripcion || equipo.modelo}" no puede contratarse más de una vez en el mismo contrato.`,
            );
          }
          if (cantidad !== 1) {
            throw new BadRequestException(
              `El equipo serializado ${equipo.modelo} solo puede contratarse en cantidad 1.`,
            );
          }
          if (
            equipo.cantidadDisponible < 1 ||
            equipo.estado !== EstadoEquipo.DISPONIBLE
          ) {
            throw new BadRequestException(
              `El equipo serializado ${equipo.modelo} (serie: ${equipo.numeroSerie || 'S/N'}) no está disponible.`,
            );
          }
        }

        const cantidadSolicitada =
          (cantidadesSolicitadas.get(equipoId) ?? 0) + cantidad;
        if (equipo.cantidadDisponible < cantidadSolicitada) {
          throw new BadRequestException(
            `Stock insuficiente para el equipo ${equipo.descripcion || equipo.modelo}. Disponible: ${equipo.cantidadDisponible}`,
          );
        }
        cantidadesSolicitadas.set(equipoId, cantidadSolicitada);
      }

      // Revalidar disponibilidad para el período del contrato (fechaInicio a fechaFin)
      const availService =
        this.availabilityService ?? new AvailabilityService(this.prisma);
      const startStr = new Date(fechaInicio).toISOString().slice(0, 10);
      const endStr = new Date(fechaFin).toISOString().slice(0, 10);
      let periodStatusMap = new Map<string, any>();
      if (
        this.availabilityService ||
        (this.prisma.reserva && this.prisma.contrato)
      ) {
        try {
          const pStatus = await availService.getEquipmentPeriodAvailability(
            startStr,
            endStr,
            empresaId,
          );
          periodStatusMap = new Map(pStatus.map((ps) => [ps.id, ps]));
        } catch {
          // testing fallback
        }
      }

      for (const [eqId, cantSol] of cantidadesSolicitadas.entries()) {
        const equipo = equiposById.get(eqId);
        const pStatus = periodStatusMap.get(eqId);
        const dispPeriodo =
          pStatus !== undefined
            ? pStatus.cantidadDisponiblePeriodo
            : (equipo?.cantidadDisponible ?? 0);
        if (cantSol > dispPeriodo) {
          throw new BadRequestException(
            `No hay suficiente stock de ${equipo?.descripcion || equipo?.modelo}: solicitado ${cantSol}, disponible ${dispPeriodo} del ${startStr} al ${endStr}.`,
          );
        }
      }

      const contrato = await tx.contrato.create({
        data: {
          codigo: codigoContrato,
          sucursalId,
          clienteId: cotizacion.clienteId, // Herencia automática de clienteId
          cotizacionId: cotizacion.id,
          fechaInicio: cotizacion.fechaInicioRenta ?? new Date(fechaInicio),
          fechaFin: cotizacion.fechaFinRenta ?? new Date(fechaFin),
          depositoGarantia:
            depositoGarantia ?? cotizacion.depositoGarantia ?? 0.0,
          condiciones:
            cotizacion.condiciones ||
            condiciones ||
            'Contrato estándar de arrendamiento de equipos.',
          estado: periodoDiasCorte
            ? EstadoContrato.ACTIVO
            : EstadoContrato.SIN_ABRIR,
          items: {
            create: contractItems,
          },
        },
        include: {
          cliente: true,
          cotizacion: true,
          items: { include: { equipo: true } },
        },
      });

      // Reservar inventario real y registrar en Reserva
      for (const [equipoId, cantReservada] of cantidadesSolicitadas.entries()) {
        const equipo = equiposById.get(equipoId)!;
        if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
          await tx.equipo.update({
            where: { id: equipoId },
            data: {
              cantidadDisponible: 0,
              estado: EstadoEquipo.RESERVADO,
            },
          });
        } else {
          await tx.equipo.update({
            where: { id: equipoId },
            data: {
              cantidadDisponible: Math.max(
                0,
                equipo.cantidadDisponible - cantReservada,
              ),
            },
          });
        }

        await tx.reserva.create({
          data: {
            contratoId: contrato.id,
            equipoId,
            fechaInicio: contrato.fechaInicio,
            fechaFin: contrato.fechaFin,
            estado: EstadoReserva.CONFIRMADA,
          },
        });
      }

      await tx.cotizacion.update({
        where: { id: cotizacion.id },
        data: { estado: EstadoCotizacion.CONVERTIDA_A_CONTRATO },
      });

      const isContado = isContractContado({ condiciones, cotizacion, cliente: cotizacion.cliente });
      const duracionContratoDias = cutDays(contrato.fechaInicio, contrato.fechaFin);
      const diasCorte = isContado ? duracionContratoDias : (periodoDiasCorte || 30);
      await this.generateCortesForContractTx(
        tx,
        contrato.id,
        diasCorte,
        Number(cotizacion.total),
        contrato.fechaInicio,
        contrato.fechaFin,
        isContado ? 1 : undefined,
        0,
        this.dailyGrossRate({ ...contrato, cotizacion }),
      );


      const effectiveAsesorId = cotizacion.asesorId || usuarioId;
      if (effectiveAsesorId && tx.usuario?.findUnique && tx.cliente?.update) {
        const asesor = await tx.usuario.findUnique({
          where: { id: effectiveAsesorId },
          select: { nombre: true, apellido: true },
        });
        if (asesor) {
          await tx.cliente.update({
            where: { id: cotizacion.clienteId },
            data: {
              vendedor: `${asesor.nombre} ${asesor.apellido}`.trim(),
              vendedorId: cotizacion.cliente.vendedorId
                ? undefined
                : effectiveAsesorId,
            },
          });
        }
      }

      // Generar automáticamente Solicitud de Despacho en Módulo de Operaciones
      const countDesp = await tx.solicitudDespacho.count({
        where: { empresaId },
      });
      const codigoDesp = await nextDispatchRequestCode(tx, empresaId, countDesp, contrato.sucursalId, usuarioId);
      await tx.solicitudDespacho.create({
        data: {
          codigo: codigoDesp,
          empresaId,
          sucursalId: contrato.sucursalId,
          contratoId: contrato.id,
          solicitadoPor: 'Sistema (Cotización Aprobada)',
          fechaProgramada: contrato.fechaInicio,
          direccionEntrega:
            cotizacion.cliente?.direccion || 'Dirección Registrada del Cliente',
          comentarios: `Despacho de equipos programado automáticamente desde cotización aprobada ${cotizacion.numeroCotizacion}`,
          estado: 'PENDIENTE',
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId || null,
        accion: 'CONTRATO_CONVERTIDO_DESDE_COTIZACION',
        entidadTipo: 'CONTRATO',
        entidadId: contrato.id,
        detalles: {
          codigo: contrato.codigo,
          cotizacionId: cotizacion.id,
          clienteId: contrato.clienteId,
          total: Number(cotizacion.total),
        },
      });

      return contrato;
    });
  }

  // Helper interno para proyectar cortes de facturación
  private async generateCortesForContractTx(
    tx: Prisma.TransactionClient,
    contratoId: string,
    periodoDias: number,
    totalMonto: number,
    fechaInicio: Date,
    fechaFin: Date,
    cantidadCortesExplicit?: number,
    corteOffsetNumero: number = 0,
    dailyRate: number | null = null,
  ) {
    if (!Number.isInteger(periodoDias) || periodoDias < 1 || fechaFin <= fechaInicio) {
      throw new BadRequestException('El período de corte y las fechas del contrato deben definir al menos un día válido.');
    }
    let cantidadCortes = 1;
    if (dailyRate === null && cantidadCortesExplicit && cantidadCortesExplicit >= 1) {
      cantidadCortes = Math.floor(cantidadCortesExplicit);
    } else {
      const diffMs = fechaFin.getTime() - fechaInicio.getTime();
      const diffDias = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      cantidadCortes = Math.max(1, Math.ceil(diffDias / periodoDias));
    }

    // Para renta diaria, cada corte acumula exactamente sus días; el último
    // termina en fechaFin aunque sea más corto que la frecuencia configurada.
    const totalCentavos = Math.round(totalMonto * 100);
    const baseCentavos = Math.floor(totalCentavos / cantidadCortes);
    let remCentavos = totalCentavos - baseCentavos * cantidadCortes;

    let inicioPeriodo = new Date(fechaInicio);
    let maxFechaFin = new Date(fechaFin);
    let diasAcumulados = 0;
    let centavosAcumulados = 0;

    for (let i = 1; i <= cantidadCortes; i++) {
      let finPeriodo = new Date(inicioPeriodo);
      finPeriodo.setDate(finPeriodo.getDate() + periodoDias);

      if ((dailyRate !== null || !cantidadCortesExplicit) && (finPeriodo > fechaFin || i === cantidadCortes)) {
        finPeriodo = new Date(fechaFin);
      }

      if (finPeriodo > maxFechaFin) {
        maxFechaFin = new Date(finPeriodo);
      }

      let corteCentavos: number;
      if (dailyRate !== null) {
        const diasCorte = Math.round((Date.UTC(finPeriodo.getUTCFullYear(), finPeriodo.getUTCMonth(), finPeriodo.getUTCDate()) - Date.UTC(inicioPeriodo.getUTCFullYear(), inicioPeriodo.getUTCMonth(), inicioPeriodo.getUTCDate())) / 86400000);
        diasAcumulados += diasCorte;
        const siguienteAcumulado = Math.round(diasAcumulados * dailyRate * 100);
        corteCentavos = siguienteAcumulado - centavosAcumulados;
        centavosAcumulados = siguienteAcumulado;
      } else {
        corteCentavos = baseCentavos + (remCentavos > 0 ? 1 : 0);
        if (remCentavos > 0) remCentavos--;
      }
      const montoPorCorte = roundMoney(corteCentavos / 100);

      await tx.corteFacturacion.create({
        data: {
          contratoId,
          numeroCorte: corteOffsetNumero + i,
          fechaInicio: inicioPeriodo,
          fechaFin: finPeriodo,
          monto: montoPorCorte,
          estado: EstadoCorteFacturacion.PENDIENTE,
        },
      });

      inicioPeriodo = new Date(finPeriodo);
    }

    if (maxFechaFin > fechaFin) {
      await tx.contrato.update({
        where: { id: contratoId },
        data: { fechaFin: maxFechaFin },
      });
    }
  }

  async generateCortes(
    contratoId: string,
    periodoDias: number = 30,
    empresaId: string,
    usuarioId?: string,
    cantidadCortes?: number,
  ) {
    const contrato = await this.findOne(contratoId, empresaId);

    // Decimal exacto (dias puede ser Decimal): dias || 1 se hace con comparacion explicita.
    const totalMonto = contrato.cotizacion
      ? Number(contrato.cotizacion.total)
      : contrato.items
          .reduce(
            (sum, item) =>
              sum.plus(
                multiplyDecimal(item.precioRenta, item.cantidad, positiveHorasOr(item.dias, 1)),
              ),
            new Prisma.Decimal(0),
          )
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          .toNumber();

    return this.prisma.$transaction(async (tx) => {
      const cortesFacturados = await tx.corteFacturacion.findMany({
        where: {
          contratoId,
          estado: EstadoCorteFacturacion.FACTURADO,
        },
        orderBy: { numeroCorte: 'asc' },
      });

      let inicioParaNuevos = new Date(contrato.fechaInicio);
      let montoParaNuevos = totalMonto;
      let offset = 0;

      if (cortesFacturados.length > 0) {
        offset = cortesFacturados.length;
        const lastFacturado = cortesFacturados[cortesFacturados.length - 1];
        inicioParaNuevos = new Date(lastFacturado.fechaFin);
        const montoFacturado = cortesFacturados.reduce(
          (sum, c) => sum + Number(c.monto),
          0,
        );
        montoParaNuevos = Math.max(0, roundMoney(totalMonto - montoFacturado));
      }

      await tx.corteFacturacion.deleteMany({
        where: { contratoId, estado: EstadoCorteFacturacion.PENDIENTE },
      });

      const isContado = isContractContado(contrato);
      const diffDiasContrato = cutDays(inicioParaNuevos, contrato.fechaFin);
      const effectivePeriodoDias = isContado ? diffDiasContrato : (periodoDias || 30);
      const effectiveCantidadCortes = isContado ? 1 : cantidadCortes;

      const dailyRate = this.dailyGrossRate(contrato);
      const totalMontoEfectivo =
        dailyRate !== null
          ? roundMoney(dailyRate * cutDays(contrato.fechaInicio, contrato.fechaFin))
          : totalMonto;
      if (cortesFacturados.length > 0 && dailyRate !== null) {
        const montoFacturado = cortesFacturados.reduce(
          (sum, c) => sum + Number(c.monto),
          0,
        );
        montoParaNuevos = Math.max(0, roundMoney(totalMontoEfectivo - montoFacturado));
      }
      if (inicioParaNuevos < contrato.fechaFin && (dailyRate !== null || montoParaNuevos > 0)) {
        await this.generateCortesForContractTx(
          tx,
          contrato.id,
          effectivePeriodoDias,
          montoParaNuevos,
          inicioParaNuevos,
          contrato.fechaFin,
          isContado
            ? 1
            : contrato.cotizacion?.fechaInicioRenta && contrato.cotizacion?.fechaFinRenta
              ? undefined
              : effectiveCantidadCortes,
          offset,
          dailyRate,
        );
      }


      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CORTES_GENERADOS',
        entidadTipo: 'CONTRATO',
        entidadId: contratoId,
        detalles: {
          codigo: contrato.codigo,
          periodoDias,
          cantidadCortes,
          cortesFacturadosPreservados: offset,
        },
      });

      return tx.corteFacturacion.findMany({
        where: { contratoId },
        orderBy: { numeroCorte: 'asc' },
      });
    });
  }

  async openContract(
    contratoId: string,
    periodoDias: number = 30,
    empresaId: string,
    usuarioId?: string,
    cantidadCortes?: number,
    fechaInicio?: string,
    fechaFin?: string,
    horasPorDiaPorItem?: HorasPorDiaItemDto[],
    condiciones?: string,
    depositoGarantia?: number,
  ) {
    const contrato = await this.findOne(contratoId, empresaId);

    // Si proviene de cotización, la condición comercial está fijada por la cotización
    const effectiveCondiciones = contrato.cotizacion?.condiciones
      ? contrato.cotizacion.condiciones
      : (condiciones || contrato.condiciones);

    const isContado = isContractContado({
      condiciones: effectiveCondiciones,
      cotizacion: contrato.cotizacion,
      cliente: contrato.cliente,
    });


    const quotedStart = contrato.cotizacion?.fechaInicioRenta
      ? new Date(contrato.cotizacion.fechaInicioRenta)
      : null;
    const quotedEnd = contrato.cotizacion?.fechaFinRenta
      ? new Date(contrato.cotizacion.fechaFinRenta)
      : null;
    const quotedDuration =
      quotedStart && quotedEnd ? cutDays(quotedStart, quotedEnd) : null;
    const effectiveFechaInicio = fechaInicio
      ? this.parseCalendarDate(
          fechaInicio,
          'La fecha inicial del contrato no es válida.',
        )
      : quotedStart
        ? new Date(quotedStart)
        : new Date(contrato.fechaInicio);
    const effectiveFechaFin = fechaFin
      ? this.parseCalendarDate(
          fechaFin,
          'La fecha final del contrato no es válida.',
        )
      : quotedEnd
        ? new Date(quotedEnd)
        : new Date(contrato.fechaFin);

    const duracionDias = cutDays(effectiveFechaInicio, effectiveFechaFin);
    if (!Number.isFinite(duracionDias) || duracionDias < 1) {
      throw new BadRequestException('La fecha final debe ser posterior a la fecha inicial del contrato.');
    }
    const datesChanged =
      rentalCalendarDay(effectiveFechaInicio) !== rentalCalendarDay(new Date(contrato.fechaInicio)) ||
      rentalCalendarDay(effectiveFechaFin) !== rentalCalendarDay(new Date(contrato.fechaFin));
    const sameDurationAsQuote =
      quotedDuration !== null
        ? duracionDias === quotedDuration
        : Boolean(contrato.cotizacion?.total && !fechaInicio && !fechaFin);
    if (contrato.cortesFacturacion?.some((corte) => corte.estado === EstadoCorteFacturacion.FACTURADO)) {
      throw new BadRequestException('No se puede cambiar el plan de horas de un contrato con cortes facturados.');
    }
    const hourlyItems = contrato.items.filter((item) => item.tipoTarifa === 'HORA');
    const supplied = horasPorDiaPorItem || [];
    const byId = new Map(supplied.map((item) => [item.detalleContratoId, item.horasPorDia]));
    if (byId.size !== supplied.length || supplied.some((item) => !hourlyItems.some((line) => line.id === item.detalleContratoId))) {
      throw new BadRequestException('Las horas por día deben pertenecer a líneas horarias únicas de este contrato.');
    }
    if (hourlyItems.some((item) => !byId.has(item.id))) {
      throw new BadRequestException('Defina las horas previstas por día de cada producto cobrado por hora.');
    }
    // Horas redondeadas a 2 decimales (como Decimal(10,2)) ANTES de calcular dinero.
    const planHoras = (item: { id: string; horasPactadas?: DecimalLike; dias?: DecimalLike }) => {
      const horasPorDia = assertPositiveHoras(byId.get(item.id), 'horasPorDia');
      const quoted = toNumberHoras(item.horasPactadas ?? item.dias, 0);
      return {
        horasPorDia,
        horasPactadas: resolverHorasPactadas(horasPorDia, quoted, duracionDias),
      };
    };
    const pricedItems = contrato.items.map((item) => item.tipoTarifa === 'HORA'
      ? { ...item, ...planHoras(item) }
      : { ...item, dias: duracionDias });
    const pricedContract = {
      ...contrato, items: pricedItems,
      fechaInicio: effectiveFechaInicio, fechaFin: effectiveFechaFin,
    };
    const baseRate = plannedDailyGrossRate({ ...pricedContract, cotizacion: null });
    const factorCotizado = quotationMultiplier(contrato) ?? 1;
    const dailyRate = baseRate === null ? null : baseRate * factorCotizado;
    if (contrato.items.length > 0 && (dailyRate === null || dailyRate <= 0)) {
      throw new BadRequestException('No se pudo calcular la tarifa del contrato con las cantidades y horas indicadas.');
    }
    const totalMonto = (contrato.cotizacion?.total && sameDurationAsQuote)
      ? Number(contrato.cotizacion.total)
      : (dailyRate === null
        ? Number(contrato.cotizacion?.total || 0)
        : roundMoney(dailyRate * duracionDias));

    return this.prisma.$transaction(async (tx) => {
      if (datesChanged) {
        await this.validateReservationConflictsTx(
          tx,
          contrato,
          effectiveFechaInicio,
          effectiveFechaFin,
          empresaId,
          'abrir el contrato con esas fechas',
        );
      }

      await tx.corteFacturacion.deleteMany({
        where: { contratoId, estado: EstadoCorteFacturacion.PENDIENTE },
      });

      const effectivePeriodoDias = isContado ? duracionDias : (periodoDias || 30);
      const effectiveCantidadCortes = isContado ? 1 : cantidadCortes;

      await tx.contrato.update({
        where: { id: contratoId },
        data: {
          estado: EstadoContrato.ACTIVO,
          fechaInicio: effectiveFechaInicio,
          fechaFin: effectiveFechaFin,
          fechaFinPactada: effectiveFechaFin,
          condiciones: effectiveCondiciones,
          ...(depositoGarantia !== undefined ? { depositoGarantia } : {}),
        },
      });

      for (const item of pricedItems) {
        if (!item.id || !tx.detalleContrato?.update) continue;
        await tx.detalleContrato.update({
          where: { id: item.id },
          data: item.tipoTarifa === 'HORA'
            ? planHoras(item)
            : { dias: duracionDias },
        });
      }

      await this.generateCortesForContractTx(
        tx,
        contrato.id,
        effectivePeriodoDias,
        totalMonto,
        effectiveFechaInicio,
        effectiveFechaFin,
        isContado ? 1 : (sameDurationAsQuote && quotedStart && quotedEnd ? undefined : effectiveCantidadCortes),
        0,
        dailyRate,
      );

      // Si la condición comercial es CONTADO, emitir directamente la factura comercial
      if (isContado && (tx as any).factura?.create) {
        const primerCorte = await tx.corteFacturacion.findFirst({
          where: { contratoId: contrato.id, estado: EstadoCorteFacturacion.PENDIENTE },
          orderBy: { numeroCorte: 'asc' },
        });

        if (primerCorte) {
          const corteMonto = Number(primerCorte.monto);
          const subtotal = roundMoney(corteMonto / 1.15);
          const iva = roundMoney(corteMonto - subtotal);
          const folio = await this.numberingService.next(tx, {
            empresaId,
            sucursalId: contrato.sucursalId,
            tipoDocumento: TipoDocumentoSerie.FACTURA,
            documentoId: primerCorte.id,
            usuarioId,
          });

          const createdFactura = await (tx as any).factura.create({
            data: {
              folio,
              empresaId,
              sucursalId: contrato.sucursalId,
              clienteId: contrato.clienteId,
              contratoId: contrato.id,
              corteId: primerCorte.id,
              corteNumero: primerCorte.numeroCorte,
              tipoFactura: TipoFactura.ESTANDAR,
              condicionPago: CondicionPagoFactura.CONTADO,
              plazoCreditoDias: 0,
              subtotal,
              iva,
              total: corteMonto,
              saldoPendiente: 0,
              estadoCxc: EstadoCxcFactura.NO_APLICA,
              estado: EstadoFactura.PENDIENTE,
              fechaVence: effectiveFechaInicio,
            },
          });

          await tx.corteFacturacion.update({
            where: { id: primerCorte.id },
            data: { estado: EstadoCorteFacturacion.FACTURADO },
          });

          await recordAuditInTx(tx, {
            empresaId,
            usuarioId,
            accion: 'FACTURA_CONTADO_AUTO_EMITIDA',
            entidadTipo: 'FACTURA',
            entidadId: createdFactura?.id || primerCorte.id,
            detalles: { contratoId: contrato.id, corteId: primerCorte.id, folio, total: corteMonto },
          });
        }
      }

      // Garantizar Solicitud de Despacho en Operaciones al abrir el contrato
      if ((tx as any).solicitudDespacho?.create && contrato.items.length > 0) {
        const existingSol = (tx as any).solicitudDespacho.findFirst
          ? await (tx as any).solicitudDespacho.findFirst({
              where: { contratoId: contrato.id, empresaId },
            })
          : null;
        if (!existingSol) {
          const codigoDesp = await nextDispatchRequestCode(tx, empresaId, undefined, contrato.sucursalId, usuarioId);
          await (tx as any).solicitudDespacho.create({
            data: {
              codigo: codigoDesp,
              empresaId,
              sucursalId: contrato.sucursalId,
              contratoId: contrato.id,
              solicitadoPor: 'Sistema (Apertura de Contrato)',
              fechaProgramada: effectiveFechaInicio,
              direccionEntrega:
                contrato.cliente?.direccion || 'Dirección Registrada del Cliente',
              comentarios: `Despacho de equipos programado automáticamente al abrir contrato ${contrato.codigo}`,
              estado: 'PENDIENTE',
            },
          });
        } else if (
          datesChanged &&
          ['PENDIENTE', 'APROBADA', 'EN_PROCESO'].includes(existingSol.estado) &&
          (tx as any).solicitudDespacho.update
        ) {
          await (tx as any).solicitudDespacho.update({
            where: { id: existingSol.id },
            data: { fechaProgramada: effectiveFechaInicio },
          });
        }
      }

      // Sincronizar fechas de reservas asociadas al contrato
      await tx.reserva.updateMany({
        where: { contratoId },
        data: {
          fechaInicio: effectiveFechaInicio,
          fechaFin: effectiveFechaFin,
        },
      });

      const updated = await (tx.contrato.findUniqueOrThrow
        ? tx.contrato.findUniqueOrThrow({
            where: { id: contratoId },
            include: {
              cliente: true,
              cotizacion: true,
              items: { include: { equipo: true } },
              cortesFacturacion: { orderBy: { numeroCorte: 'asc' } },
            },
          })
        : tx.contrato.findUnique({
            where: { id: contratoId },
            include: {
              cliente: true,
              cotizacion: true,
              items: { include: { equipo: true } },
              cortesFacturacion: { orderBy: { numeroCorte: 'asc' } },
            },
          }));

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CONTRATO_ABIERTO',
        entidadTipo: 'CONTRATO',
        entidadId: contratoId,
        detalles: {
          codigo: contrato.codigo,
          periodoDias,
          cantidadCortes,
          fechaInicio: effectiveFechaInicio,
          fechaFin: effectiveFechaFin,
          horasPorDiaPorItem: supplied,
          totalProyectado: totalMonto,
        },
      });

      return updated!;
    });
  }

  async getCortes(contratoId: string, empresaId: string) {
    await this.findOne(contratoId, empresaId);
    return this.prisma.corteFacturacion.findMany({
      where: {
        contratoId,
        estado: { not: EstadoCorteFacturacion.ANULADO },
      },
      include: { facturas: true },
      orderBy: { numeroCorte: 'asc' },
    });
  }

  /**
   * Consolida 2 o más cortes PENDIENTE contiguos de un contrato en un único corte
   * para emitir una sola factura consolidada. Los cortes absorbidos se marcan ANULADO
   * (sin borrar registros ni romper referencias con facturas anuladas previas).
   */
  async consolidatePendingCortes(
    contratoId: string,
    corteIds: string[] | undefined,
    empresaId: string,
    usuarioId?: string,
  ) {
    assertEmpresaId(empresaId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT c.id FROM "contratos" c JOIN "sucursales" s ON s.id = c.sucursal_id WHERE c.id = ${contratoId} AND s.empresa_id = ${empresaId} FOR UPDATE OF c`;

      const contrato = await tx.contrato.findFirst({
        where: { id: contratoId, sucursal: { empresaId } },
        include: {
          cortesFacturacion: {
            where: { estado: { not: EstadoCorteFacturacion.ANULADO } },
            include: {
              facturas: { select: { id: true, folio: true, estado: true } },
            },
            orderBy: { numeroCorte: 'asc' },
          },
        },
      });
      if (!contrato) {
        throw new NotFoundException(`No se encontró el contrato con ID: ${contratoId}`);
      }

      const activos = contrato.cortesFacturacion || [];
      const hasActiveInvoice = (c: (typeof activos)[number]) =>
        (c.facturas || []).some((f) => f.estado !== EstadoFactura.CANCELADA);

      let seleccionados: typeof activos;
      if (Array.isArray(corteIds) && corteIds.length > 0) {
        const wanted = new Set(corteIds);
        seleccionados = activos.filter((c) => wanted.has(c.id));
        if (seleccionados.length !== wanted.size) {
          throw new BadRequestException(
            'Uno o más cortes seleccionados no existen o ya fueron anulados.',
          );
        }
      } else {
        seleccionados = activos.filter(
          (c) => c.estado === EstadoCorteFacturacion.PENDIENTE && !hasActiveInvoice(c),
        );
      }

      if (seleccionados.length < 2) {
        throw new BadRequestException(
          'Se necesitan al menos 2 cortes pendientes sin facturar para consolidar en una sola factura.',
        );
      }

      for (const c of seleccionados) {
        if (c.estado !== EstadoCorteFacturacion.PENDIENTE || hasActiveInvoice(c)) {
          throw new BadRequestException(
            `El corte #${c.numeroCorte} ya tiene una factura vigente y no puede consolidarse. Anule primero la factura desde el Centro de Anulaciones.`,
          );
        }
      }

      // Verificar que los cortes seleccionados sean contiguos (sin un corte FACTURADO en medio)
      const indices = seleccionados.map((s) => activos.findIndex((a) => a.id === s.id));
      for (let i = 1; i < indices.length; i++) {
        if (indices[i] !== indices[i - 1] + 1) {
          throw new BadRequestException(
            'Solo se pueden consolidar cortes pendientes consecutivos sin cortes facturados intermedios.',
          );
        }
      }

      const principal = seleccionados[0];
      const absorbidos = seleccionados.slice(1);
      const ultimo = seleccionados[seleccionados.length - 1];
      const montoConsolidado = roundMoney(
        seleccionados.reduce((sum, c) => sum + Number(c.monto || 0), 0),
      );

      const corteConsolidado = await tx.corteFacturacion.update({
        where: { id: principal.id },
        data: {
          fechaInicio: principal.fechaInicio,
          fechaFin: ultimo.fechaFin,
          monto: montoConsolidado,
          estado: EstadoCorteFacturacion.PENDIENTE,
        },
      });

      for (const abs of absorbidos) {
        await tx.corteFacturacion.update({
          where: { id: abs.id },
          data: { estado: EstadoCorteFacturacion.ANULADO },
        });
      }

      // Renumerar únicamente los cortes pendientes posteriores para mantener secuencia limpia
      const restantes = await tx.corteFacturacion.findMany({
        where: {
          contratoId: contrato.id,
          estado: { not: EstadoCorteFacturacion.ANULADO },
        },
        orderBy: [{ fechaInicio: 'asc' }, { numeroCorte: 'asc' }],
      });
      for (let i = 0; i < restantes.length; i++) {
        const expected = i + 1;
        if (
          restantes[i].numeroCorte !== expected &&
          restantes[i].estado === EstadoCorteFacturacion.PENDIENTE
        ) {
          await tx.corteFacturacion.update({
            where: { id: restantes[i].id },
            data: { numeroCorte: expected },
          });
        }
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CORTES_CONSOLIDADOS',
        entidadTipo: 'CONTRATO',
        entidadId: contrato.id,
        detalles: {
          codigo: contrato.codigo,
          cortePrincipalId: principal.id,
          cortesAbsorbidosIds: absorbidos.map((a) => a.id),
          fechaInicio: principal.fechaInicio.toISOString(),
          fechaFin: ultimo.fechaFin.toISOString(),
          montoConsolidado,
          totalCortesUnificados: seleccionados.length,
        },
      });

      return {
        corteConsolidado,
        cortesAbsorbidos: absorbidos.map((a) => ({
          id: a.id,
          numeroCorte: a.numeroCorte,
          fechaInicio: a.fechaInicio,
          fechaFin: a.fechaFin,
          monto: Number(a.monto || 0),
        })),
        totalCortesUnificados: seleccionados.length,
      };
    });
  }

  async createManualCorte(
    contratoId: string,
    fechaCorte: string,
    monto: number | undefined,
    empresaId: string,
    usuarioId?: string,
  ) {
    const contrato = await this.findOne(contratoId, empresaId);

    const countCortes = await this.prisma.corteFacturacion.count({
      where: { contratoId },
    });

    const lastCorte = await this.prisma.corteFacturacion.findFirst({
      where: { contratoId },
      orderBy: { numeroCorte: 'desc' },
    });

    const inicio = lastCorte
      ? new Date(lastCorte.fechaFin)
      : new Date(contrato.fechaInicio);
    const fin = new Date(fechaCorte);

    const totalCalculado = contrato.cotizacion
      ? Number(contrato.cotizacion.total)
      : contrato.items.reduce(
          (sum, item) =>
            sum + roundMoney(Number(item.precioRenta) * item.cantidad),
          0,
        );
    const montoFinal =
      monto && monto > 0
        ? assertPositive(monto, 'monto')
        : roundMoney(totalCalculado / Math.max(1, countCortes + 1));

    return this.prisma.$transaction(async (tx) => {
      const corte = await tx.corteFacturacion.create({
        data: {
          contratoId: contrato.id,
          numeroCorte: countCortes + 1,
          fechaInicio: inicio,
          fechaFin: fin,
          monto: montoFinal,
          estado: EstadoCorteFacturacion.PENDIENTE,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CORTE_FACTURACION_CREADO',
        entidadTipo: 'CORTE_FACTURACION',
        entidadId: corte.id,
        detalles: {
          contratoId,
          numeroCorte: countCortes + 1,
          fechaInicio: inicio.toISOString(),
          fechaFin: fin.toISOString(),
          monto: montoFinal,
        },
      });
      return corte;
    });
  }

  async updateCorte(
    contratoId: string,
    corteId: string,
    dto: UpdateCorteDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const contrato = await this.findOne(contratoId, empresaId);
    const corte = await this.prisma.corteFacturacion.findFirst({
      where: { id: corteId, contratoId: contrato.id },
    });
    if (!corte) {
      throw new NotFoundException('Corte de facturación no encontrado.');
    }
    if (corte.estado === EstadoCorteFacturacion.FACTURADO) {
      throw new BadRequestException('No se puede modificar un corte que ya ha sido facturado.');
    }

    if (dto.monto !== undefined && (!Number.isFinite(Number(dto.monto)) || Number(dto.monto) < 0)) {
      throw new BadRequestException('El monto del corte no puede ser negativo.');
    }
    const nuevoInicio = dto.fechaInicio ? new Date(dto.fechaInicio) : corte.fechaInicio;
    const nuevoFin = dto.fechaFin ? new Date(dto.fechaFin) : corte.fechaFin;
    if (
      Number.isNaN(new Date(nuevoInicio).getTime()) ||
      Number.isNaN(new Date(nuevoFin).getTime()) ||
      new Date(nuevoFin).getTime() < new Date(nuevoInicio).getTime()
    ) {
      throw new BadRequestException('Las fechas del corte no son válidas.');
    }

    return this.prisma.$transaction(async (tx) => {
      // Un corte facturado en paralelo ya no puede alterarse.
      await lockRowForUpdate(tx, 'cortes_facturacion', corteId);
      const vigente = await tx.corteFacturacion.findFirst({
        where: { id: corteId, contratoId: contrato.id },
        select: { estado: true },
      });
      if (!vigente || vigente.estado === EstadoCorteFacturacion.FACTURADO) {
        throw new ConflictException('El corte ya fue facturado; no se puede modificar.');
      }
      const updated = await tx.corteFacturacion.update({
        where: { id: corteId },
        data: {
          ...(dto.fechaInicio ? { fechaInicio: new Date(dto.fechaInicio) } : {}),
          ...(dto.fechaFin ? { fechaFin: new Date(dto.fechaFin) } : {}),
          ...(dto.monto !== undefined ? { monto: roundMoney(dto.monto) } : {}),
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CORTE_FACTURACION_ACTUALIZADO',
        entidadTipo: 'CORTE_FACTURACION',
        entidadId: corte.id,
        detalles: {
          contratoId,
          corteId,
          cambios: dto,
        },
      });

      return updated;
    });
  }

  async deleteCorte(
    contratoId: string,
    corteId: string,
    empresaId: string,
    usuarioId?: string,
  ) {
    const contrato = await this.findOne(contratoId, empresaId);
    const corte = await this.prisma.corteFacturacion.findFirst({
      where: { id: corteId, contratoId: contrato.id },
    });
    if (!corte) {
      throw new NotFoundException('Corte de facturación no encontrado.');
    }
    if (corte.estado === EstadoCorteFacturacion.FACTURADO) {
      throw new BadRequestException('No se puede eliminar un corte que ya ha sido facturado.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.corteFacturacion.delete({
        where: { id: corteId },
      });

      // Renumerar los cortes restantes
      const restantes = await tx.corteFacturacion.findMany({
        where: { contratoId: contrato.id },
        orderBy: { fechaInicio: 'asc' },
      });

      for (let i = 0; i < restantes.length; i++) {
        await tx.corteFacturacion.update({
          where: { id: restantes[i].id },
          data: { numeroCorte: i + 1 },
        });
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CORTE_FACTURACION_ELIMINADO',
        entidadTipo: 'CORTE_FACTURACION',
        entidadId: corte.id,
        detalles: { contratoId, corteId, numeroCorte: corte.numeroCorte },
      });

      return { success: true, message: 'Corte eliminado exitosamente' };
    });
  }

  private isRestrictedComercialScope(user?: {
    id?: string;
    roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    permisosModulosPersonalizados?: boolean;
    permisosModulos?: Record<string, string> | null;
  }): boolean {
    const roles = (user?.roles || [])
      .map((r) =>
        typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '',
      )
      .map((r) => r.trim().toUpperCase())
      .filter(Boolean);

    const companyWideRoles = new Set([
      'ADMIN',
      'GERENTE',
      'OPERACIONES',
      'MANTENIMIENTO',
      'FACTURACION',
      'CONTABILIDAD',
      'LOGISTICA',
      'BODEGA',
      'SUPERVISOR',
      'INVENTARIO',
      'AUDITOR',
    ]);

    if (roles.some((r) => companyWideRoles.has(r))) {
      return false;
    }

    if (user?.permisosModulosPersonalizados && user.permisosModulos) {
      const companyWideModules = [
        'operations',
        'billing',
        'maintenance',
        'accounting',
        'cxc',
        'reports',
        'audit',
      ];
      const hasCompanyWideModule = companyWideModules.some((mod) => {
        const level = String(user.permisosModulos?.[mod] || '').toUpperCase();
        return level === 'LECTURA' || level === 'ESCRITURA';
      });
      if (hasCompanyWideModule) {
        return false;
      }
    }

    return roles.includes('COMERCIAL') || roles.includes('VENDEDOR');
  }

  private getContractListInclude(): Prisma.ContratoInclude {
    return {
      cliente: true,
      cotizacion: {
        include: {
          items: true,
          asesor: {
            select: { id: true, nombre: true, apellido: true, email: true },
          },
        },
      },
      items: {
        include: { equipo: { include: { categoria: true } } },
      },
      cortesFacturacion: true,
      despachos: {
        include: {
          items: { include: { equipo: true, inspeccionesSalida: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
      devoluciones: {
        include: {
          items: { include: { equipo: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
      liquidacionRetorno: true,
    };
  }

  private buildBaseScopeWhere(
    empresaId: string,
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
      permisosModulosPersonalizados?: boolean;
      permisosModulos?: Record<string, string> | null;
    },
    all?: boolean,
  ): { whereClause: Prisma.ContratoWhereInput; isComercialOnly: boolean } {
    const whereClause: Prisma.ContratoWhereInput = {
      sucursal: { empresaId },
    };

    const isComercialOnly = this.isRestrictedComercialScope(user);

    if (all !== true && isComercialOnly && user?.id) {
      whereClause.AND = [
        {
          OR: [
            { cotizacion: { asesorId: user.id } },
            { cliente: { vendedorId: user.id } },
          ],
        },
      ];
    }

    return { whereClause, isComercialOnly };
  }

  async findAll(
    empresaId: string,
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
      permisosModulosPersonalizados?: boolean;
      permisosModulos?: Record<string, string> | null;
    },
    all?: boolean,
    options?: { excludeHistorical?: boolean },
  ) {
    const { whereClause } = this.buildBaseScopeWhere(empresaId, user, all);

    if (options?.excludeHistorical === true) {
      const existingAnd = Array.isArray(whereClause.AND)
        ? whereClause.AND
        : whereClause.AND
          ? [whereClause.AND]
          : [];
      whereClause.AND = [
        ...existingAnd,
        {
          NOT: {
            condiciones: { contains: HISTORICAL_CONTRACT_MARKER },
          },
        },
      ];
    }

    const contratos = await this.prisma.contrato.findMany({
      where: whereClause,
      include: this.getContractListInclude(),
      orderBy: { createdAt: 'desc' },
    });

    return this.attachExtensionsHistory(contratos, empresaId);
  }

  async findPaginated(
    empresaId: string,
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
      permisosModulosPersonalizados?: boolean;
      permisosModulos?: Record<string, string> | null;
    },
    query: ContractsPaginatedQuery = {},
  ) {
    const rawPage = Number(query.page);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const rawLimit = Number(query.limit);
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1
        ? Math.min(100, Math.floor(rawLimit))
        : 24;
    const skip = (page - 1) * limit;

    const { whereClause: baseScopeWhere, isComercialOnly } =
      this.buildBaseScopeWhere(empresaId, user, query.all);

    const extraConditions: Prisma.ContratoWhereInput[] = [];

    const validStates = new Set<string>(Object.values(EstadoContrato));
    const estadoParam = (query.estado || '').trim().toUpperCase();
    if (estadoParam && estadoParam !== 'ALL' && validStates.has(estadoParam)) {
      extraConditions.push({ estado: estadoParam as EstadoContrato });
    }

    const origenParam = (query.origen || '').trim().toUpperCase();
    if (origenParam === 'HISTORICO') {
      extraConditions.push({
        condiciones: { contains: HISTORICAL_CONTRACT_MARKER },
      });
    } else if (origenParam === 'OPERATIVO') {
      extraConditions.push({
        NOT: {
          condiciones: { contains: HISTORICAL_CONTRACT_MARKER },
        },
      });
    }

    const advisorIdParam = (query.advisorId || '').trim();
    if (advisorIdParam && advisorIdParam !== 'ALL') {
      if (advisorIdParam.startsWith('HIST:')) {
        const vendorName = advisorIdParam.slice('HIST:'.length).trim();
        if (vendorName) {
          extraConditions.push({
            condiciones: {
              contains: `Vendedor: ${vendorName}`,
              mode: 'insensitive',
            },
          });
        }
      } else {
        extraConditions.push({
          OR: [
            { cotizacion: { asesorId: advisorIdParam } },
            { cliente: { vendedorId: advisorIdParam } },
          ],
        });
      }
    }

    const search = (query.search || '').trim();
    if (search) {
      extraConditions.push({
        OR: [
          { codigo: { contains: search, mode: 'insensitive' } },
          { cliente: { nombre: { contains: search, mode: 'insensitive' } } },
          {
            cotizacion: {
              numeroCotizacion: { contains: search, mode: 'insensitive' },
            },
          },
          { condiciones: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    const filteredWhere: Prisma.ContratoWhereInput =
      extraConditions.length > 0
        ? { AND: [baseScopeWhere, ...extraConditions] }
        : baseScopeWhere;

    const historicalScopeWhere: Prisma.ContratoWhereInput = {
      AND: [
        baseScopeWhere,
        { condiciones: { contains: HISTORICAL_CONTRACT_MARKER } },
      ],
    };

    const usuarioRepo = (this.prisma as any).usuario;

    const [itemsRaw, total, groupedCounts, historicoCount, advisorsRaw] =
      await Promise.all([
        this.prisma.contrato.findMany({
          where: filteredWhere,
          include: this.getContractListInclude(),
          orderBy: [
            { fechaInicio: 'desc' },
            { createdAt: 'desc' },
            { codigo: 'desc' },
          ],
          skip,
          take: limit,
        }),
        this.prisma.contrato.count({ where: filteredWhere }),
        this.prisma.contrato.groupBy({
          by: ['estado'],
          where: baseScopeWhere,
          _count: { _all: true },
        }),
        this.prisma.contrato.count({ where: historicalScopeWhere }),
        !isComercialOnly && usuarioRepo?.findMany
          ? usuarioRepo.findMany({
              where: { empresaId },
              select: { id: true, nombre: true, apellido: true },
              orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
            })
          : Promise.resolve([]),
      ]);

    const items = await this.attachExtensionsHistory(itemsRaw, empresaId);

    const counts = {
      ALL: 0,
      SIN_ABRIR: 0,
      ACTIVO: 0,
      FINALIZADO: 0,
      CANCELADO: 0,
      HISTORICO: historicoCount || 0,
      OPERATIVO: 0,
    };

    for (const row of groupedCounts || []) {
      const n = Number(row?._count?._all || 0);
      counts.ALL += n;
      if (row.estado === EstadoContrato.SIN_ABRIR) counts.SIN_ABRIR = n;
      else if (row.estado === EstadoContrato.ACTIVO) counts.ACTIVO = n;
      else if (row.estado === EstadoContrato.FINALIZADO) counts.FINALIZADO = n;
      else if (row.estado === EstadoContrato.CANCELADO) counts.CANCELADO = n;
    }
    counts.OPERATIVO = Math.max(0, counts.ALL - counts.HISTORICO);

    const advisors = (advisorsRaw || []).map(
      (u: { id: string; nombre: string; apellido?: string | null }) => ({
        id: u.id,
        nombre: `${u.nombre || ''} ${u.apellido || ''}`.trim(),
      }),
    );

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      counts,
      advisors,
    };
  }

  async findOne(
    id: string,
    empresaId: string,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
      permisosModulosPersonalizados?: boolean;
      permisosModulos?: Record<string, string> | null;
    },
  ) {
    const contrato = await this.prisma.contrato.findFirst({
      where: {
        id,
        sucursal: { empresaId },
      },
      include: {
        cliente: true,
        cotizacion: {
          include: {
            items: true,
            asesor: {
              select: { id: true, nombre: true, apellido: true, email: true },
            },
          },
        },
        items: {
          include: {
            equipo: {
              include: { categoria: true, subcategoria: true, marca: true },
            },
          },
        },
        cortesFacturacion: {
          include: { facturas: true },
          orderBy: { numeroCorte: 'asc' },
        },
        despachos: {
          include: {
            items: {
              include: { equipo: true, inspeccionesSalida: true },
            },
          },
        },
        devoluciones: {
          include: {
            items: {
              include: { equipo: true, inspeccionesDanio: true },
            },
          },
        },
        liquidacionRetorno: true,
      },
    });

    if (!contrato) {
      throw new NotFoundException(`No se encontró el contrato con ID: ${id}`);
    }

    if (user?.id) {
      const isComercialOnly = this.isRestrictedComercialScope(user);

      if (isComercialOnly) {
        const isOwner =
          contrato.cotizacion?.asesorId === user.id ||
          contrato.cliente?.vendedorId === user.id;
        if (!isOwner) {
          throw new ForbiddenException(
            'No tienes permisos para consultar contratos asignados a otros asesores.',
          );
        }
      }
    }

    const [withHistory] = await this.attachExtensionsHistory([contrato], empresaId);
    return withHistory ?? contrato;
  }

  private async attachExtensionsHistory<T extends { id: string }>(
    contratos: T[],
    empresaId: string,
  ): Promise<T[]> {
    const auditoriaRepo = (this.prisma as any).auditoria;
    if (!contratos.length || !auditoriaRepo?.findMany) {
      return contratos;
    }

    const ids = contratos.map((c) => c.id);
    const logs = await auditoriaRepo.findMany({
      where: {
        empresaId,
        accion: { in: ['CONTRATO_AMPLIADO', 'CONTRATO_FECHAS_REPROGRAMADAS'] },
        entidadTipo: 'CONTRATO',
        entidadId: { in: ids },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!logs || !logs.length) {
      return contratos;
    }

    const ampliacionesByContractId = new Map<string, any[]>();
    const reprogramacionesByContractId = new Map<string, any[]>();
    for (const log of logs) {
      let det: Record<string, any> = {};
      if (typeof log.detalles === 'string') {
        try {
          const parsed = JSON.parse(log.detalles);
          det = parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
          det = {};
        }
      } else if (log.detalles && typeof log.detalles === 'object') {
        det = log.detalles as Record<string, any>;
      }
      if (log.accion === 'CONTRATO_FECHAS_REPROGRAMADAS') {
        const list = reprogramacionesByContractId.get(log.entidadId) ?? [];
        list.push({
          id: log.id,
          fechaRegistro: log.createdAt,
          fechaInicioAnterior: det.fechaInicioAnterior || null,
          fechaFinAnterior: det.fechaFinAnterior || null,
          fechaInicioNueva: det.fechaInicioNueva || null,
          fechaFinNueva: det.fechaFinNueva || null,
          diasAnteriores: Number(det.diasAnteriores || 0),
          diasNuevos: Number(det.diasNuevos || 0),
          desplazamientoDias: Number(det.desplazamientoDias || 0),
          conCortesFacturados: Boolean(det.conCortesFacturados),
          motivo: det.motivo || null,
          reservasActualizadas: Number(det.reservasActualizadas || 0),
          solicitudesDespachoActualizadas: Number(det.solicitudesDespachoActualizadas || 0),
          solicitudesRetornoActualizadas: Number(det.solicitudesRetornoActualizadas || 0),
        });
        reprogramacionesByContractId.set(log.entidadId, list);
      } else {
        const list = ampliacionesByContractId.get(log.entidadId) ?? [];
        list.push({
          id: log.id,
          fechaRegistro: log.createdAt,
          fechaFinAnterior: det.fechaFinAnterior || null,
          fechaFinNueva: det.fechaFinNueva || null,
          diasAdicionales: Number(det.diasAdicionales || 0),
          montoAdicional: Number(det.montoAdicional || 0),
          tarifaDiaria: det.tarifaDiaria !== undefined && det.tarifaDiaria !== null ? Number(det.tarifaDiaria) : null,
          motivo: det.motivo || null,
          cortesCreados: Array.isArray(det.cortesCreados) ? det.cortesCreados : [],
          reservasActualizadas: Number(det.reservasActualizadas || 0),
          solicitudesRetornoActualizadas: Number(det.solicitudesRetornoActualizadas || 0),
        });
        ampliacionesByContractId.set(log.entidadId, list);
      }
    }

    return contratos.map((c) => {
      const ampliaciones = ampliacionesByContractId.get(c.id);
      const reprogramaciones = reprogramacionesByContractId.get(c.id);
      if (!ampliaciones?.length && !reprogramaciones?.length) return c;
      return {
        ...c,
        ...(ampliaciones?.length ? { ampliaciones } : {}),
        ...(reprogramaciones?.length ? { reprogramaciones } : {}),
      };
    });
  }

  private parseCalendarDate(dateStr: string, errorMessage: string): Date {
    const clean = (dateStr || '').trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(clean)
      ? new Date(`${clean}T12:00:00.000Z`)
      : new Date(clean);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(errorMessage);
    }
    return parsed;
  }

  private parseCalendarEndDate(dateStr: string): Date {
    return this.parseCalendarDate(
      dateStr,
      'La nueva fecha de finalización no es una fecha válida.',
    );
  }

  private shiftCalendarDate(date: Date, deltaDays: number): Date {
    const dayUtc = rentalCalendarDay(date);
    return new Date(dayUtc + deltaDays * 86400000 + 12 * 3600000);
  }

  private async validateReservationConflictsTx(
    tx: Prisma.TransactionClient,
    contrato: {
      id: string;
      items?: Array<{
        equipoId: string;
        cantidad?: number | null;
        equipo?: {
          tipoControl?: TipoControlEquipo | null;
          descripcion?: string | null;
          modelo?: string | null;
          cantidadTotal?: number | null;
        } | null;
      }>;
    },
    rangeStart: Date,
    rangeEnd: Date,
    empresaId: string,
    actionLabel: string,
  ): Promise<void> {
    if (!tx.reserva?.findMany) return;
    const uniqueEquipoIds = [
      ...new Set((contrato.items || []).map((it) => it.equipoId)),
    ].sort();
    if (uniqueEquipoIds.length === 0) return;

    for (const eqId of uniqueEquipoIds) {
      await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${eqId} FOR UPDATE`;
    }

    const overlappingReservas = await tx.reserva.findMany({
      where: {
        equipoId: { in: uniqueEquipoIds },
        contratoId: { not: contrato.id },
        estado: { in: [EstadoReserva.CONFIRMADA, EstadoReserva.PENDIENTE] },
        contrato: {
          sucursal: { empresaId },
          estado: { notIn: [EstadoContrato.CANCELADO, EstadoContrato.FINALIZADO] },
        },
        AND: [
          { fechaInicio: { lt: rangeEnd } },
          { fechaFin: { gt: rangeStart } },
        ],
      },
      include: {
        contrato: {
          select: {
            id: true,
            codigo: true,
            items: { select: { equipoId: true, cantidad: true } },
          },
        },
      },
    });

    const qtyThisContractByEq = new Map<string, number>();
    for (const it of contrato.items || []) {
      qtyThisContractByEq.set(
        it.equipoId,
        (qtyThisContractByEq.get(it.equipoId) ?? 0) + (Number(it.cantidad) || 1),
      );
    }

    for (const eqId of uniqueEquipoIds) {
      const itemRef = (contrato.items || []).find((it) => it.equipoId === eqId);
      const equipo = itemRef?.equipo;
      const conflictos = (overlappingReservas || []).filter(
        (r: any) => r.equipoId === eqId,
      );
      if (!conflictos.length) continue;

      if (equipo?.tipoControl === TipoControlEquipo.SERIALIZADO) {
        const codigos = [
          ...new Set(conflictos.map((r: any) => r.contrato?.codigo).filter(Boolean)),
        ].join(', ');
        throw new ConflictException(
          `No se puede ${actionLabel}: el equipo ${equipo.descripcion || equipo.modelo} ya está reservado en ese período por el contrato ${codigos || 'otro contrato activo'}.`,
        );
      }

      const cantOtros = conflictos.reduce((sum: number, r: any) => {
        const match = (r.contrato?.items || [])
          .filter((ci: any) => ci.equipoId === eqId)
          .reduce((s: number, ci: any) => s + (Number(ci.cantidad) || 1), 0);
        return sum + (match > 0 ? match : 1);
      }, 0);
      const cantPropia = qtyThisContractByEq.get(eqId) ?? 1;
      const totalStock = Number(equipo?.cantidadTotal ?? 0);
      if (totalStock > 0 && cantOtros + cantPropia > totalStock) {
        const codigos = [
          ...new Set(conflictos.map((r: any) => r.contrato?.codigo).filter(Boolean)),
        ].join(', ');
        throw new ConflictException(
          `Stock insuficiente para ${actionLabel} (${equipo?.descripcion || equipo?.modelo}): requeridas ${cantPropia}, reservadas por otros contratos ${cantOtros} de ${totalStock} totales (${codigos}).`,
        );
      }
    }
  }

  async rescheduleContractDates(
    id: string,
    dto: RescheduleContractDatesDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    assertEmpresaId(empresaId);
    const nuevaFechaInicio = this.parseCalendarDate(
      dto.fechaInicio,
      'La nueva fecha de inicio no es válida.',
    );
    const nuevaFechaFin = this.parseCalendarDate(
      dto.fechaFin,
      'La nueva fecha de finalización no es válida.',
    );

    const newDurationDays = cutDays(nuevaFechaInicio, nuevaFechaFin);
    if (!Number.isFinite(newDurationDays) || newDurationDays < 1) {
      throw new BadRequestException(
        'La fecha de finalización debe ser al menos 1 día posterior a la fecha de inicio.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT c.id FROM "contratos" c JOIN "sucursales" s ON s.id = c.sucursal_id WHERE c.id = ${id} AND s.empresa_id = ${empresaId} FOR UPDATE OF c`;

      const contrato = await tx.contrato.findFirst({
        where: { id, sucursal: { empresaId } },
        include: {
          cliente: true,
          cotizacion: {
            include: { items: true },
          },
          items: {
            include: { equipo: true },
          },
          cortesFacturacion: {
            include: {
              facturas: { select: { id: true, estado: true } },
            },
            orderBy: { numeroCorte: 'asc' },
          },
          despachos: { include: { items: true } },
          devoluciones: { include: { items: true } },
          liquidacionRetorno: true,
        },
      });

      if (!contrato) {
        throw new NotFoundException(`No se encontró el contrato con ID: ${id}`);
      }

      if (
        contrato.estado !== EstadoContrato.SIN_ABRIR &&
        contrato.estado !== EstadoContrato.ACTIVO
      ) {
        throw new BadRequestException(
          `Solo se pueden reprogramar fechas de contratos SIN_ABRIR o ACTIVO. Estado actual: ${contrato.estado}`,
        );
      }

      if ((contrato as any).liquidacionRetorno) {
        throw new BadRequestException(
          'No se pueden reprogramar las fechas de un contrato que ya cuenta con una liquidación por retorno anticipado.',
        );
      }

      const fechaInicioAnterior = new Date(contrato.fechaInicio);
      const fechaFinAnterior =
        contrato.fechaFinPactada && contrato.fechaFinPactada > contrato.fechaFin
          ? new Date(contrato.fechaFinPactada)
          : new Date(contrato.fechaFin);

      const oldStartDay = rentalCalendarDay(fechaInicioAnterior);
      const oldEndDay = rentalCalendarDay(fechaFinAnterior);
      const newStartDay = rentalCalendarDay(nuevaFechaInicio);
      const newEndDay = rentalCalendarDay(nuevaFechaFin);

      if (oldStartDay === newStartDay && oldEndDay === newEndDay) {
        throw new BadRequestException(
          'Las fechas ingresadas son iguales a las fechas actuales del contrato.',
        );
      }

      const oldDurationDays = Math.max(
        1,
        cutDays(fechaInicioAnterior, fechaFinAnterior),
      );
      const deltaStartDays = Math.round((newStartDay - oldStartDay) / 86400000);
      const isSameDuration = newDurationDays === oldDurationDays;

      const cortesActivos = (contrato.cortesFacturacion || []).filter(
        (c) => c.estado !== EstadoCorteFacturacion.ANULADO,
      );
      const hasBilledCortes = cortesActivos.some(
        (c) =>
          c.estado === EstadoCorteFacturacion.FACTURADO ||
          ((c as any).facturas || []).some(
            (f: any) => f.estado !== EstadoFactura.CANCELADA,
          ),
      );

      if (hasBilledCortes && !isSameDuration) {
        if (newDurationDays > oldDurationDays) {
          throw new BadRequestException(
            `Este contrato ya tiene cortes facturados. Para agregar días adicionales use "Ampliar plazo"; aquí solo puede desplazar las fechas manteniendo la duración de ${oldDurationDays} día(s).`,
          );
        }
        throw new BadRequestException(
          `Este contrato ya tiene cortes facturados. Para reducir días ya facturados registre un retorno anticipado o anule la factura primero; aquí solo puede desplazar las fechas manteniendo la duración de ${oldDurationDays} día(s).`,
        );
      }

      await this.validateReservationConflictsTx(
        tx,
        contrato,
        nuevaFechaInicio,
        nuevaFechaFin,
        empresaId,
        'reprogramar las fechas del contrato',
      );

      // Calcular tarifa diaria ANTES de mutar contrato/ítems si cambia la duración sin cortes facturados
      let dailyRate: number | null = null;
      const resolvedHorasPorDia = new Map<string, number>();
      if (!isSameDuration && !hasBilledCortes) {
        for (const item of contrato.items || []) {
          if (item.tipoTarifa === 'HORA') {
            const hpd =
              item.horasPorDia && Number(item.horasPorDia) > 0
                ? Number(item.horasPorDia)
                : toNumberHoras(item.horasPactadas ?? item.dias) / oldDurationDays;
            resolvedHorasPorDia.set(item.id, hpd > 0 ? hpd : 8);
          }
        }
        const multiplier =
          quotationMultiplier({
            ...contrato,
            fechaInicio: fechaInicioAnterior,
            fechaFin: fechaFinAnterior,
          }) ?? 1;
        const perDayBase = (contrato.items || []).reduce((sum, item) => {
          const unitsPerDay =
            item.tipoTarifa === 'HORA'
              ? (resolvedHorasPorDia.get(item.id) ?? 8)
              : 1;
          return (
            sum + Number(item.precioRenta) * (Number(item.cantidad) || 1) * unitsPerDay
          );
        }, 0);
        dailyRate =
          perDayBase > 0
            ? perDayBase * multiplier
            : this.dailyGrossRate({
                ...contrato,
                fechaInicio: fechaInicioAnterior,
                fechaFin: fechaFinAnterior,
              });
      }

      await tx.contrato.update({
        where: { id: contrato.id },
        data: {
          fechaInicio: nuevaFechaInicio,
          fechaFin: nuevaFechaFin,
          fechaFinPactada: nuevaFechaFin,
        },
      });

      if (!isSameDuration && !hasBilledCortes) {
        for (const item of contrato.items || []) {
          if (!item.id || !tx.detalleContrato?.update) continue;
          if (item.tipoTarifa === 'HORA') {
            const hpd = resolvedHorasPorDia.get(item.id) ?? 8;
            const nuevasHorasPactadas = toNumberHoras(
              multiplyDecimal(hpd, newDurationDays),
            );
            await tx.detalleContrato.update({
              where: { id: item.id },
              data: {
                horasPorDia: hpd,
                horasPactadas: nuevasHorasPactadas,
                dias: nuevasHorasPactadas,
              },
            });
          } else {
            await tx.detalleContrato.update({
              where: { id: item.id },
              data: { dias: newDurationDays },
            });
          }
        }
      }

      // Actualizar cortes sin alterar facturas ni asientos contables
      if (isSameDuration) {
        if (deltaStartDays !== 0 && tx.corteFacturacion?.update) {
          for (const corte of cortesActivos) {
            await tx.corteFacturacion.update({
              where: { id: corte.id },
              data: {
                fechaInicio: this.shiftCalendarDate(
                  new Date(corte.fechaInicio),
                  deltaStartDays,
                ),
                fechaFin: this.shiftCalendarDate(
                  new Date(corte.fechaFin),
                  deltaStartDays,
                ),
              },
            });
          }
        }
      } else if (
        contrato.estado === EstadoContrato.ACTIVO ||
        cortesActivos.length > 0
      ) {
        if (tx.corteFacturacion?.deleteMany) {
          await tx.corteFacturacion.deleteMany({
            where: {
              contratoId: contrato.id,
              estado: EstadoCorteFacturacion.PENDIENTE,
            },
          });
        }

        const esContado = isContractContado(contrato);
        const firstCutDays = cortesActivos[0]
          ? cutDays(
              new Date(cortesActivos[0].fechaInicio),
              new Date(cortesActivos[0].fechaFin),
            )
          : 0;
        const effectivePeriodoDias = esContado
          ? newDurationDays
          : firstCutDays >= 1
            ? Math.min(firstCutDays, newDurationDays)
            : Math.min(30, newDurationDays);
        const newTotalMonto =
          dailyRate !== null
            ? roundMoney(dailyRate * newDurationDays)
            : roundMoney(
                cortesActivos.reduce((s, c) => s + Number(c.monto || 0), 0),
              );

        await this.generateCortesForContractTx(
          tx,
          contrato.id,
          effectivePeriodoDias,
          newTotalMonto,
          nuevaFechaInicio,
          nuevaFechaFin,
          esContado ? 1 : undefined,
          0,
          dailyRate,
        );
      }

      const reservasRes = tx.reserva?.updateMany
        ? await tx.reserva.updateMany({
            where: {
              contratoId: contrato.id,
              estado: { in: [EstadoReserva.CONFIRMADA, EstadoReserva.PENDIENTE] },
            },
            data: {
              fechaInicio: nuevaFechaInicio,
              fechaFin: nuevaFechaFin,
            },
          })
        : { count: 0 };

      const motivoClean = (dto.motivo || '').trim();
      const fechaHoyStr = new Date().toISOString().slice(0, 10);
      const oldRangeStr = `${fechaInicioAnterior.toISOString().slice(0, 10)} → ${fechaFinAnterior.toISOString().slice(0, 10)}`;
      const newRangeStr = `${nuevaFechaInicio.toISOString().slice(0, 10)} → ${nuevaFechaFin.toISOString().slice(0, 10)}`;
      const notaReprog = `[REPROGRAMACIÓN ${fechaHoyStr}] Fechas ajustadas de ${oldRangeStr} a ${newRangeStr}.${motivoClean ? ` Motivo: ${motivoClean}` : ''}`;

      let solicitudesDespachoActualizadas = 0;
      if (tx.solicitudDespacho?.findMany && tx.solicitudDespacho?.update) {
        const abiertasDesp = await tx.solicitudDespacho.findMany({
          where: {
            contratoId: contrato.id,
            estado: { in: ['PENDIENTE', 'APROBADA', 'EN_PROCESO'] as any },
          },
        });
        for (const sol of abiertasDesp) {
          await tx.solicitudDespacho.update({
            where: { id: sol.id },
            data: {
              fechaProgramada: nuevaFechaInicio,
              comentarios: sol.comentarios?.trim()
                ? `${sol.comentarios.trim()}\n${notaReprog}`
                : notaReprog,
            },
          });
          solicitudesDespachoActualizadas++;
        }
      }

      let solicitudesRetornoActualizadas = 0;
      if (tx.solicitudRetorno?.findMany && tx.solicitudRetorno?.update) {
        const abiertasRet = await tx.solicitudRetorno.findMany({
          where: {
            contratoId: contrato.id,
            estado: { in: ['PENDIENTE', 'APROBADA', 'EN_PROCESO'] as any },
          },
        });
        for (const sol of abiertasRet) {
          await tx.solicitudRetorno.update({
            where: { id: sol.id },
            data: {
              fechaProgramada: nuevaFechaFin,
              comentarios: sol.comentarios?.trim()
                ? `${sol.comentarios.trim()}\n${notaReprog}`
                : notaReprog,
            },
          });
          solicitudesRetornoActualizadas++;
        }
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CONTRATO_FECHAS_REPROGRAMADAS',
        entidadTipo: 'CONTRATO',
        entidadId: contrato.id,
        detalles: {
          codigo: contrato.codigo,
          fechaInicioAnterior: fechaInicioAnterior.toISOString(),
          fechaFinAnterior: fechaFinAnterior.toISOString(),
          fechaInicioNueva: nuevaFechaInicio.toISOString(),
          fechaFinNueva: nuevaFechaFin.toISOString(),
          diasAnteriores: oldDurationDays,
          diasNuevos: newDurationDays,
          desplazamientoDias: deltaStartDays,
          conCortesFacturados: hasBilledCortes,
          motivo: motivoClean || null,
          reservasActualizadas: reservasRes?.count ?? 0,
          solicitudesDespachoActualizadas,
          solicitudesRetornoActualizadas,
        },
      });

      const reloaded = await (tx.contrato.findUniqueOrThrow
        ? tx.contrato.findUniqueOrThrow({
            where: { id: contrato.id },
            include: {
              cliente: true,
              cotizacion: { include: { items: true } },
              items: { include: { equipo: true } },
              cortesFacturacion: {
                include: { facturas: true },
                orderBy: { numeroCorte: 'asc' },
              },
              despachos: { include: { items: true } },
              devoluciones: { include: { items: true } },
              liquidacionRetorno: true,
            },
          })
        : tx.contrato.findUnique({
            where: { id: contrato.id },
            include: {
              cliente: true,
              cotizacion: { include: { items: true } },
              items: { include: { equipo: true } },
              cortesFacturacion: {
                include: { facturas: true },
                orderBy: { numeroCorte: 'asc' },
              },
            },
          }));

      return reloaded!;
    });

    const [withHistory] = await this.attachExtensionsHistory([updated], empresaId);
    return withHistory ?? updated;
  }

  async extendContract(
    id: string,
    dto: ExtendContractDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    assertEmpresaId(empresaId);
    const nuevaFechaFinDate = this.parseCalendarEndDate(dto.nuevaFechaFin);

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT c.id FROM "contratos" c JOIN "sucursales" s ON s.id = c.sucursal_id WHERE c.id = ${id} AND s.empresa_id = ${empresaId} FOR UPDATE OF c`;

      const contrato = await tx.contrato.findFirst({
        where: { id, sucursal: { empresaId } },
        include: {
          cliente: true,
          cotizacion: {
            include: {
              items: true,
            },
          },
          items: {
            include: {
              equipo: true,
            },
          },
          cortesFacturacion: {
            include: {
              facturas: { select: { id: true, estado: true } },
            },
            orderBy: { numeroCorte: 'asc' },
          },
          despachos: {
            include: { items: true },
          },
          devoluciones: {
            include: { items: true },
          },
          liquidacionRetorno: true,
        },
      });

      if (!contrato) {
        throw new NotFoundException(`No se encontró el contrato con ID: ${id}`);
      }

      if (contrato.estado !== EstadoContrato.ACTIVO) {
        throw new BadRequestException(
          contrato.estado === EstadoContrato.SIN_ABRIR
            ? 'Este contrato aún no ha sido abierto. Ajuste las fechas al abrirlo en lugar de ampliarlo.'
            : `Solo se pueden ampliar contratos en estado ACTIVO. Estado actual: ${contrato.estado}`,
        );
      }

      if ((contrato as any).liquidacionRetorno) {
        throw new BadRequestException(
          'No se puede ampliar este contrato porque ya cuenta con una liquidación por retorno anticipado.',
        );
      }

      const balance = calcularBalanceRetorno(
        contrato.despachos || [],
        contrato.devoluciones || [],
      );
      if (balance.totalDespachado > 0 && balance.pendiente === 0) {
        throw new BadRequestException(
          'No se puede ampliar este contrato porque todos los equipos despachados ya fueron devueltos.',
        );
      }

      const fechaFinActual =
        contrato.fechaFinPactada && contrato.fechaFinPactada > contrato.fechaFin
          ? new Date(contrato.fechaFinPactada)
          : new Date(contrato.fechaFin);

      const diasAdicionales = cutDays(fechaFinActual, nuevaFechaFinDate);
      if (!Number.isFinite(diasAdicionales) || diasAdicionales < 1) {
        throw new BadRequestException(
          `La nueva fecha de finalización debe ser al menos 1 día posterior a la fecha pactada actual (${fechaFinActual.toISOString().slice(0, 10)}).`,
        );
      }

      // Validar conflictos de reservas de otros contratos en el tramo extendido (fechaFinActual, nuevaFechaFinDate]
      const uniqueEquipoIds = [...new Set((contrato.items || []).map((it) => it.equipoId))].sort();
      for (const eqId of uniqueEquipoIds) {
        await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${eqId} FOR UPDATE`;
      }

      if (uniqueEquipoIds.length > 0 && tx.reserva?.findMany) {
        const overlappingReservas = await tx.reserva.findMany({
          where: {
            equipoId: { in: uniqueEquipoIds },
            contratoId: { not: contrato.id },
            estado: { in: [EstadoReserva.CONFIRMADA, EstadoReserva.PENDIENTE] },
            contrato: {
              sucursal: { empresaId },
              estado: { notIn: [EstadoContrato.CANCELADO, EstadoContrato.FINALIZADO] },
            },
            AND: [
              { fechaInicio: { lt: nuevaFechaFinDate } },
              { fechaFin: { gt: fechaFinActual } },
            ],
          },
          include: {
            contrato: {
              select: {
                id: true,
                codigo: true,
                items: { select: { equipoId: true, cantidad: true } },
              },
            },
          },
        });

        const qtyThisContractByEq = new Map<string, number>();
        for (const it of contrato.items || []) {
          qtyThisContractByEq.set(
            it.equipoId,
            (qtyThisContractByEq.get(it.equipoId) ?? 0) + (Number(it.cantidad) || 1),
          );
        }

        for (const eqId of uniqueEquipoIds) {
          const itemRef = contrato.items.find((it) => it.equipoId === eqId);
          const equipo = itemRef?.equipo;
          const conflictos = (overlappingReservas || []).filter((r: any) => r.equipoId === eqId);
          if (!conflictos.length) continue;

          if (equipo?.tipoControl === TipoControlEquipo.SERIALIZADO) {
            const codigos = [...new Set(conflictos.map((r: any) => r.contrato?.codigo).filter(Boolean))].join(', ');
            throw new ConflictException(
              `No se puede ampliar: el equipo ${equipo.descripcion || equipo.modelo} ya está reservado en ese período por el contrato ${codigos || 'otro contrato activo'}.`,
            );
          }

          const cantOtros = conflictos.reduce((sum: number, r: any) => {
            const match = (r.contrato?.items || [])
              .filter((ci: any) => ci.equipoId === eqId)
              .reduce((s: number, ci: any) => s + (Number(ci.cantidad) || 1), 0);
            return sum + (match > 0 ? match : 1);
          }, 0);
          const cantPropia = qtyThisContractByEq.get(eqId) ?? 1;
          const totalStock = Number(equipo?.cantidadTotal ?? 0);
          if (totalStock > 0 && cantOtros + cantPropia > totalStock) {
            const codigos = [...new Set(conflictos.map((r: any) => r.contrato?.codigo).filter(Boolean))].join(', ');
            throw new ConflictException(
              `Stock insuficiente para ampliar ${equipo?.descripcion || equipo?.modelo} en el nuevo período: requeridas ${cantPropia}, reservadas por otros contratos ${cantOtros} de ${totalStock} totales (${codigos}).`,
            );
          }
        }
      }

      // Calcular tarifa diaria ANTES de mutar fechas y actualizar líneas (días y horas pactadas)
      const oldContractDays = Math.max(1, cutDays(contrato.fechaInicio, fechaFinActual));
      const newTotalDays = cutDays(contrato.fechaInicio, nuevaFechaFinDate);

      const suppliedHoras = dto.horasPorDiaPorItem || [];
      const horasOverrideById = new Map(
        suppliedHoras.map((h) => [h.detalleContratoId, assertPositiveHoras(h.horasPorDia, 'horasPorDia')]),
      );

      const resolvedHorasPorDia = new Map<string, number>();
      for (const item of contrato.items || []) {
        if (item.tipoTarifa === 'HORA') {
          const hpd =
            horasOverrideById.get(item.id) ??
            (item.horasPorDia && Number(item.horasPorDia) > 0
              ? Number(item.horasPorDia)
              : toNumberHoras(item.horasPactadas ?? item.dias) / oldContractDays) ??
            8;
          resolvedHorasPorDia.set(item.id, hpd > 0 ? hpd : 8);
        }
      }

      const multiplier = quotationMultiplier({
        ...contrato,
        fechaFin: fechaFinActual,
      }) ?? 1;
      const perDayBase = (contrato.items || []).reduce((sum, item) => {
        const unitsPerDay =
          item.tipoTarifa === 'HORA' ? (resolvedHorasPorDia.get(item.id) ?? 8) : 1;
        return sum + Number(item.precioRenta) * (Number(item.cantidad) || 1) * unitsPerDay;
      }, 0);
      const dailyRate = perDayBase > 0 ? perDayBase * multiplier : this.dailyGrossRate(contrato);

      // Actualizar DetalleContrato (mantener proporcionalidad exacta en horas y días)
      for (const item of contrato.items || []) {
        if (!item.id || !tx.detalleContrato?.update) continue;
        if (item.tipoTarifa === 'HORA') {
          const hpd = resolvedHorasPorDia.get(item.id) ?? 8;
          const horasPrevias = toNumberHoras(item.horasPactadas ?? item.dias, 0);
          const horasExtra = toNumberHoras(multiplyDecimal(hpd, diasAdicionales));
          const nuevasHorasPactadas = toNumberHoras(horasPrevias + horasExtra);
          await tx.detalleContrato.update({
            where: { id: item.id },
            data: {
              horasPorDia: hpd,
              horasPactadas: nuevasHorasPactadas,
              dias: nuevasHorasPactadas,
            },
          });
        } else {
          await tx.detalleContrato.update({
            where: { id: item.id },
            data: { dias: newTotalDays },
          });
        }
      }

      // Determinar el rango de los nuevos cortes de ampliación sin tocar los cortes anteriores
      const cortesExistentes = (contrato.cortesFacturacion || []).filter(
        (c) => c.estado !== EstadoCorteFacturacion.ANULADO,
      );
      const maxNumeroCorte = cortesExistentes.reduce(
        (max, c) => Math.max(max, c.numeroCorte),
        0,
      );
      const ultimoCorte = cortesExistentes[cortesExistentes.length - 1];
      const inicioNuevosCortes =
        ultimoCorte && new Date(ultimoCorte.fechaFin) > fechaFinActual
          ? new Date(ultimoCorte.fechaFin)
          : new Date(fechaFinActual);

      const diasParaCortes = cutDays(inicioNuevosCortes, nuevaFechaFinDate);
      const montoAdicional =
        dailyRate !== null ? roundMoney(dailyRate * diasParaCortes) : 0;

      const motivoClean = (dto.motivo || '').trim();
      const fechaHoyStr = new Date().toISOString().slice(0, 10);
      const fechaAntStr = fechaFinActual.toISOString().slice(0, 10);
      const fechaNuevaStr = nuevaFechaFinDate.toISOString().slice(0, 10);
      const adendaTexto = `[AMPLIACIÓN ${fechaHoyStr}] Plazo extendido del ${fechaAntStr} al ${fechaNuevaStr} (+${diasAdicionales} día${diasAdicionales === 1 ? '' : 's'}, monto adicional C$ ${montoAdicional.toFixed(2)}).${motivoClean ? ` Motivo: ${motivoClean}` : ''}`;
      const nuevasCondiciones = contrato.condiciones?.trim()
        ? `${contrato.condiciones.trim()}\n${adendaTexto}`
        : adendaTexto;

      // Actualizar contrato (fechaFin y fechaFinPactada sincronizadas para Operaciones y Facturación)
      await tx.contrato.update({
        where: { id: contrato.id },
        data: {
          fechaFin: nuevaFechaFinDate,
          fechaFinPactada: nuevaFechaFinDate,
          condiciones: nuevasCondiciones,
        },
      });

      // Generar nuevos cortes PENDIENTE o extender el último corte PENDIENTE si así se solicitó
      let corteExtendido: {
        id: string;
        numeroCorte: number;
        fechaInicio: Date;
        fechaFin: Date;
        montoAnterior: number;
        montoNuevo: number;
      } | null = null;

      const ultimoTieneFacturaActiva = Boolean(
        ultimoCorte &&
          ((ultimoCorte as any).facturas || []).some(
            (f: any) => f.estado !== EstadoFactura.CANCELADA,
          ),
      );
      const puedeExtenderUltimoPendiente = Boolean(
        dto.extenderCortePendiente &&
          ultimoCorte &&
          ultimoCorte.estado === EstadoCorteFacturacion.PENDIENTE &&
          !ultimoTieneFacturaActiva &&
          tx.corteFacturacion?.update,
      );

      if (diasParaCortes >= 1 && (dailyRate !== null || montoAdicional > 0)) {
        if (puedeExtenderUltimoPendiente && ultimoCorte) {
          const montoAnterior = Number(ultimoCorte.monto || 0);
          const diasConsolidados = cutDays(
            new Date(ultimoCorte.fechaInicio),
            nuevaFechaFinDate,
          );
          const montoNuevo =
            dailyRate !== null && diasConsolidados >= 1
              ? roundMoney(dailyRate * diasConsolidados)
              : roundMoney(montoAnterior + montoAdicional);

          await tx.corteFacturacion.update({
            where: { id: ultimoCorte.id },
            data: {
              fechaFin: nuevaFechaFinDate,
              monto: montoNuevo,
            },
          });

          corteExtendido = {
            id: ultimoCorte.id,
            numeroCorte: ultimoCorte.numeroCorte,
            fechaInicio: new Date(ultimoCorte.fechaInicio),
            fechaFin: nuevaFechaFinDate,
            montoAnterior,
            montoNuevo,
          };
        } else {
          const esContado = isContractContado(contrato);
          const effectivePeriodoDias = dto.periodoDias
            ? Math.max(1, dto.periodoDias)
            : esContado
              ? diasParaCortes
              : Math.min(30, diasParaCortes);

          await this.generateCortesForContractTx(
            tx,
            contrato.id,
            effectivePeriodoDias,
            montoAdicional,
            inicioNuevosCortes,
            nuevaFechaFinDate,
            esContado && !dto.periodoDias ? 1 : dto.cantidadCortes,
            maxNumeroCorte,
            dailyRate,
          );
        }
      }

      // Sincronizar Reservas activas para reflejar la ocupación extendida en Disponibilidad
      const reservasRes = tx.reserva?.updateMany
        ? await tx.reserva.updateMany({
            where: {
              contratoId: contrato.id,
              estado: { in: [EstadoReserva.CONFIRMADA, EstadoReserva.PENDIENTE] },
            },
            data: { fechaFin: nuevaFechaFinDate },
          })
        : { count: 0 };

      // Sincronizar Solicitudes de Retorno abiertas en Operaciones para evitar falsos retrasos/mora
      let solicitudesRetornoActualizadas = 0;
      if (tx.solicitudRetorno?.findMany && tx.solicitudRetorno?.update) {
        const solicitudesAbiertas = await tx.solicitudRetorno.findMany({
          where: {
            contratoId: contrato.id,
            estado: { in: ['PENDIENTE', 'APROBADA', 'EN_PROCESO'] as any },
          },
        });
        const notaOps = `[AMPLIACIÓN ${fechaHoyStr}] Retorno reprogramado del ${fechaAntStr} al ${fechaNuevaStr} (+${diasAdicionales} día${diasAdicionales === 1 ? '' : 's'}).`;
        for (const sol of solicitudesAbiertas) {
          await tx.solicitudRetorno.update({
            where: { id: sol.id },
            data: {
              fechaProgramada: nuevaFechaFinDate,
              comentarios: sol.comentarios?.trim()
                ? `${sol.comentarios.trim()}\n${notaOps}`
                : notaOps,
            },
          });
          solicitudesRetornoActualizadas++;
        }
      }

      const allCortes = tx.corteFacturacion?.findMany
        ? await tx.corteFacturacion.findMany({
            where: { contratoId: contrato.id },
            orderBy: { numeroCorte: 'asc' },
          })
        : [];
      const cortesCreados = allCortes
        .filter((c) => c.numeroCorte > maxNumeroCorte)
        .map((c) => ({
          id: c.id,
          numeroCorte: c.numeroCorte,
          fechaInicio: c.fechaInicio,
          fechaFin: c.fechaFin,
          monto: Number(c.monto),
        }));

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CONTRATO_AMPLIADO',
        entidadTipo: 'CONTRATO',
        entidadId: contrato.id,
        detalles: {
          codigo: contrato.codigo,
          fechaFinAnterior: fechaFinActual.toISOString(),
          fechaFinNueva: nuevaFechaFinDate.toISOString(),
          diasAdicionales,
          tarifaDiaria: dailyRate !== null ? roundMoney(dailyRate) : null,
          montoAdicional,
          periodoDias: dto.periodoDias ?? null,
          motivo: motivoClean || null,
          cortesCreados,
          corteExtendido,
          reservasActualizadas: reservasRes?.count ?? 0,
          solicitudesRetornoActualizadas,
        },
      });

      const updatedContract = await (tx.contrato.findUniqueOrThrow
        ? tx.contrato.findUniqueOrThrow({
            where: { id: contrato.id },
            include: {
              cliente: true,
              cotizacion: { include: { items: true } },
              items: { include: { equipo: true } },
              cortesFacturacion: {
                include: { facturas: true },
                orderBy: { numeroCorte: 'asc' },
              },
              despachos: { include: { items: true } },
              devoluciones: { include: { items: true } },
              liquidacionRetorno: true,
            },
          })
        : tx.contrato.findUnique({
            where: { id: contrato.id },
            include: {
              cliente: true,
              cotizacion: { include: { items: true } },
              items: { include: { equipo: true } },
              cortesFacturacion: {
                include: { facturas: true },
                orderBy: { numeroCorte: 'asc' },
              },
            },
          }));

      return {
        ...updatedContract!,
        ampliacionResumen: {
          fechaFinAnterior: fechaFinActual.toISOString(),
          fechaFinNueva: nuevaFechaFinDate.toISOString(),
          diasAdicionales,
          tarifaDiaria: dailyRate !== null ? roundMoney(dailyRate) : null,
          montoAdicional,
          cortesCreados,
          corteExtendido,
          reservasActualizadas: reservasRes?.count ?? 0,
          solicitudesRetornoActualizadas,
        },
      };
    });
  }

  async cancelContract(id: string, empresaId: string, usuarioId?: string) {
    const contrato = await this.findOne(id, empresaId);

    if (contrato.estado !== 'ACTIVO') {
      throw new BadRequestException(
        `Solo se pueden cancelar contratos en estado ACTIVO. Estado actual: ${contrato.estado}`,
      );
    }

    if (contrato.despachos && contrato.despachos.length > 0) {
      throw new BadRequestException(
        'No se puede cancelar un contrato que ya tiene despachos ejecutados. Debe procesar la devolución de equipos.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const reservas = await tx.reserva.findMany({
        where: { contratoId: id, estado: EstadoReserva.CONFIRMADA },
        include: { equipo: true },
      });

      for (const res of reservas) {
        if (res.equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
          await tx.equipo.update({
            where: { id: res.equipoId },
            data: { cantidadDisponible: 1, estado: EstadoEquipo.DISPONIBLE },
          });
        } else {
          const itemContrato = contrato.items.find(
            (it) => it.equipoId === res.equipoId,
          );
          const cant = itemContrato ? itemContrato.cantidad : 1;
          const nuevaDisp = Math.min(
            res.equipo.cantidadTotal,
            res.equipo.cantidadDisponible + cant,
          );
          await tx.equipo.update({
            where: { id: res.equipoId },
            data: {
              cantidadDisponible: nuevaDisp,
              estado: nuevaDisp > 0 ? EstadoEquipo.DISPONIBLE : res.equipo.estado,
            },
          });
        }

        await tx.reserva.update({
          where: { id: res.id },
          data: { estado: EstadoReserva.CANCELADA },
        });
      }

      await tx.solicitudDespacho.updateMany({
        where: { contratoId: id, estado: 'PENDIENTE' },
        data: { estado: 'CANCELADA' },
      });

      const updated = await tx.contrato.update({
        where: { id },
        data: { estado: 'CANCELADO' },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CONTRATO_CANCELADO',
        entidadTipo: 'CONTRATO',
        entidadId: id,
        detalles: {
          codigo: contrato.codigo,
          estado: 'CANCELADO',
        },
      });

      return updated;
    });
  }

  async finalizeContract(id: string, empresaId: string, usuarioId?: string) {
    assertEmpresaId(empresaId);

    return this.prisma.$transaction(async (tx) => {
      // Bloqueo de la fila del contrato (acotado al tenant) para que una
      // devolución/despacho concurrente no cambie el balance entre la
      // validación y la finalización.
      await tx.$executeRaw`SELECT c.id FROM "contratos" c JOIN "sucursales" s ON s.id = c.sucursal_id WHERE c.id = ${id} AND s.empresa_id = ${empresaId} FOR UPDATE OF c`;

      const contrato = await tx.contrato.findFirst({
        where: { id, sucursal: { empresaId } },
        include: {
          despachos: { include: { items: true } },
          devoluciones: { include: { items: true } },
          cortesFacturacion: true,
          liquidacionRetorno: true,
        },
      });
      if (!contrato) {
        throw new NotFoundException(`No se encontró el contrato con ID: ${id}`);
      }

      if (contrato.estado !== 'ACTIVO') {
        throw new BadRequestException(
          `Solo se pueden finalizar contratos en estado ACTIVO. Estado actual: ${contrato.estado}`,
        );
      }

      const balance = calcularBalanceRetorno(
        contrato.despachos,
        contrato.devoluciones,
      );
      if (balance.pendiente > 0) {
        throw new BadRequestException(
          `No se puede finalizar el contrato: hay equipos pendientes de retorno (${balance.totalRetornado}/${balance.totalDespachado} devueltos o declarados perdidos).`,
        );
      }

      const liq = (contrato as any).liquidacionRetorno;
      if (liq && liq.estado === 'PENDIENTE_APROBACION') {
        throw new BadRequestException(
          'No se puede finalizar el contrato: existe una liquidación por retorno anticipado pendiente de aprobación en Facturación y Caja.',
        );
      }
      if (
        liq &&
        liq.estado === 'APROBADA' &&
        Number(liq.creditoCliente || 0) > 0 &&
        !liq.destinoCredito
      ) {
        throw new BadRequestException(
          'No se puede finalizar el contrato: debe elegir en Facturación y Caja si el excedente del cliente se deja como Saldo a Favor o se devuelve (Reembolso).',
        );
      }

      const cortesPendientes = ((contrato as any).cortesFacturacion || []).filter(
        (c: any) => c.estado === EstadoCorteFacturacion.PENDIENTE,
      );
      if (cortesPendientes.length > 0) {
        throw new BadRequestException(
          `No se puede finalizar el contrato: existen ${cortesPendientes.length} corte(s) de facturación en estado PENDIENTE. Factúrelos o ajústelos antes de cerrar el contrato.`,
        );
      }

      await tx.reserva.updateMany({
        where: { contratoId: id },
        data: { estado: EstadoReserva.CANCELADA },
      });

      const updated = await tx.contrato.update({
        where: { id },
        data: {
          estado: 'FINALIZADO',
          ...(!contrato.fechaCierreReal ? { fechaCierreReal: new Date() } : {}),
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CONTRATO_FINALIZADO',
        entidadTipo: 'CONTRATO',
        entidadId: id,
        detalles: {
          codigo: contrato.codigo,
          estado: 'FINALIZADO',
        },
      });

      return updated;
    });
  }
}
