import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  EstadoContrato,
  EstadoCotizacion,
  EstadoEquipo,
  EstadoMantenimiento,
  EstadoReserva,
  Prisma,
  TipoControlEquipo,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { isEnTaller, isOcupado } from '../../common/utils/equipment-status.util';

export interface AvailabilityTimelineEvent {
  id: string;
  equipoId: string;
  contratoId: string;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  equipo: unknown;
  contrato: unknown;
}

export interface EquipmentPeriodStatus {
  id: string;
  estadoEquipo?: EstadoEquipo;
  codigo: string | null;
  descripcion: string;
  modelo: string;
  numeroSerie: string | null;
  categoriaId: string;
  categoriaNombre?: string;
  subcategoriaNombre?: string;
  productoId?: string | null;
  productoNombre?: string | null;
  marcaNombre?: string;
  tipoControl: TipoControlEquipo;
  cantidadTotal: number;
  cantidadDisponibleActual: number;
  cantidadDisponiblePeriodo: number;
  isAvailable: boolean;
  statusPeriodo: 'DISPONIBLE' | 'OCUPADO' | 'PARCIAL' | 'MANTENIMIENTO';
  fechaEstimadaLiberacion: string | null;
  motivoOcupacion: string | null;
  unidadesEnUso: number;
  unidadesEnCotizacion: number;
  unidadesEnMantenimiento: number;
  enMantenimientoProgramado: boolean;
  detalleUso: string[];
  detalleCotizaciones: string[];
  detalleMantenimiento: string[];
  precioRentaDia: number;
  precioRentaHora: number;
  precioDiaB?: number;
  precioDiaC?: number;
  precioHoraB?: number;
  precioHoraC?: number;
  modalidadRenta?: string;
  isLineaAmarilla?: boolean;
  origenEquipo?: 'PROPIO' | 'PROVEEDOR';
  proveedorNombre?: string | null;
  precioProveedor?: number | null;
  disponibleParaRenta?: boolean;
}

@Injectable()
export class AvailabilityService {
  constructor(private prisma: PrismaService) {}

  async getReservations(startDate: string, endDate: string, empresaId: string) {
    if (typeof empresaId !== 'string' || !empresaId.trim()) {
      throw new ForbiddenException('El usuario no tiene una empresa asignada.');
    }
    const start = new Date(startDate);
    const end = new Date(endDate);

    // 1. Obtener Reservas explícitas de la tabla Reserva
    const reservas = await this.prisma.reserva.findMany({
      where: {
        equipo: { empresaId },
        contrato: { sucursal: { empresaId }, cliente: { empresaId } },
        AND: [{ fechaInicio: { lte: end } }, { fechaFin: { gte: start } }],
      },
      include: {
        equipo: {
          include: {
            marca: true,
          },
        },
        contrato: {
          include: {
            cliente: true,
          },
        },
      },
      orderBy: {
        fechaInicio: 'asc',
      },
    });

    // 2. Obtener Contratos activos y mapear sus equipos al calendario
    const contratos = await this.prisma.contrato.findMany({
      where: {
        sucursal: { empresaId },
        cliente: { empresaId },
        AND: [{ fechaInicio: { lte: end } }, { fechaFin: { gte: start } }],
      },
      include: {
        cliente: true,
        items: {
          where: { equipo: { empresaId } },
          include: {
            equipo: {
              include: {
                marca: true,
              },
            },
          },
        },
      },
    });

    const contratoEvents: AvailabilityTimelineEvent[] = [];
    for (const c of contratos) {
      for (const d of c.items) {
        if (d.equipo) {
          contratoEvents.push({
            id: `ctr-${c.id}-${d.id}`,
            equipoId: d.equipoId,
            contratoId: c.id,
            fechaInicio: c.fechaInicio.toISOString(),
            fechaFin: c.fechaFin.toISOString(),
            estado: 'CONFIRMADA',
            equipo: d.equipo,
            contrato: {
              id: c.id,
              numeroContrato: c.codigo,
              cliente: c.cliente,
            },
          });
        }
      }
    }

    // 3. Obtener Despachos activos y mapear si no fueron incluidos ya
    const despachos = await this.prisma.despacho.findMany({
      where: {
        sucursal: { empresaId },
        contrato: { sucursal: { empresaId }, cliente: { empresaId } },
      },
      include: {
        contrato: {
          include: {
            cliente: true,
          },
        },
        items: {
          where: { equipo: { empresaId } },
          include: {
            equipo: {
              include: {
                marca: true,
              },
            },
          },
        },
      },
    });

    const despachoEvents: AvailabilityTimelineEvent[] = [];
    for (const desp of despachos) {
      for (const item of desp.items) {
        if (item.equipo) {
          const alreadyMapped = contratoEvents.some(
            (ce) =>
              ce.equipoId === item.equipoId &&
              ce.contratoId === desp.contratoId,
          );
          if (!alreadyMapped) {
            const fechaFinCalc = desp.contrato?.fechaFin
              ? desp.contrato.fechaFin.toISOString()
              : new Date(
                  new Date().setDate(new Date().getDate() + 30),
                ).toISOString();

            despachoEvents.push({
              id: `desp-${desp.id}-${item.id}`,
              equipoId: item.equipoId,
              contratoId: desp.contratoId,
              fechaInicio: desp.fechaDespacho.toISOString(),
              fechaFin: fechaFinCalc,
              estado: 'CONFIRMADA',
              equipo: item.equipo,
              contrato: desp.contrato,
            });
          }
        }
      }
    }

    return [...reservas, ...contratoEvents, ...despachoEvents];
  }

  async getEquipmentPeriodAvailability(
    startDate: string,
    endDate: string,
    empresaId: string,
    categoriaId?: string,
    excludeCotizacionId?: string,
  ): Promise<EquipmentPeriodStatus[]> {
    if (typeof empresaId !== 'string' || !empresaId.trim()) {
      throw new ForbiddenException('El usuario no tiene una empresa asignada.');
    }
    const start = startDate ? new Date(startDate) : new Date();
    const end = endDate
      ? new Date(endDate)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException('Fechas de período inválidas.');
    }

    const whereEquipos: Prisma.EquipoWhereInput = {
      empresaId,
      ...(categoriaId && categoriaId !== 'ALL' ? { categoriaId } : {}),
    };

    const equipos = (
      await this.prisma.equipo.findMany({
      where: whereEquipos,
      include: {
        categoria: { select: { id: true, nombre: true, isLineaAmarilla: true } },
        marca: { select: { id: true, nombre: true } },
        subcategoria: { select: { id: true, nombre: true } },
        producto: { select: { id: true, nombre: true, descripcion: true } },
      },
      orderBy: [{ categoria: { nombre: 'asc' } }, { codigo: 'asc' }],
    })
    ).filter((equipo) => equipo.disponibleParaRenta !== false);

    // 1. Reservas activas dentro del rango
    const reservas = await this.prisma.reserva.findMany({
      where: {
        equipo: { empresaId },
        estado: { in: [EstadoReserva.CONFIRMADA, EstadoReserva.PENDIENTE] },
        contrato: {
          sucursal: { empresaId },
          cliente: { empresaId },
          estado: {
            notIn: [EstadoContrato.CANCELADO, EstadoContrato.FINALIZADO],
          },
        },
        AND: [{ fechaInicio: { lte: end } }, { fechaFin: { gte: start } }],
      },
      select: {
        equipoId: true,
        contratoId: true,
        fechaInicio: true,
        fechaFin: true,
        contrato: {
          select: {
            codigo: true,
            cliente: { select: { nombre: true } },
          },
        },
      },
    });

    // 2. Contratos activos solapados y contratos activos con despachos sin retorno
    const contratos = await this.prisma.contrato.findMany({
      where: {
        sucursal: { empresaId },
        cliente: { empresaId },
        estado: { in: [EstadoContrato.ACTIVO, EstadoContrato.SIN_ABRIR] },
        OR: [
          // Solapados con el período consultado
          {
            AND: [{ fechaInicio: { lte: end } }, { fechaFin: { gte: start } }],
          },
          // Contratos activos iniciados antes del fin del período (pueden tener despachos sin retornar)
          {
            estado: EstadoContrato.ACTIVO,
            fechaInicio: { lte: end },
          },
        ],
      },
      select: {
        id: true,
        codigo: true,
        fechaInicio: true,
        fechaFin: true,
        cliente: { select: { nombre: true } },
        items: {
          where: { equipo: { empresaId } },
          select: {
            equipoId: true,
            cantidad: true,
          },
        },
        despachos: {
          select: {
            id: true,
            items: {
              where: { equipo: { empresaId } },
              select: {
                equipoId: true,
                cantidad: true,
              },
            },
          },
        },
        devoluciones: {
          select: {
            id: true,
            items: {
              where: { equipo: { empresaId } },
              select: {
                equipoId: true,
                cantidadRetornada: true,
              },
            },
          },
        },
      },
    });

    // Construcción de mapa de ocupación por equipo con deduplicación por contrato
    const occupancyByEquipment = new Map<
      string,
      Array<{
        contratoId: string;
        codigoContrato: string;
        clienteNombre?: string;
        fechaFin: Date;
        cantidad: number;
      }>
    >();
    const usageByEquipment = new Map<
      string,
      Array<{
        codigoContrato: string;
        clienteNombre?: string;
        cantidad: number;
        fechaFin: Date;
      }>
    >();
    const quotesByEquipment = new Map<
      string,
      Array<{
        numeroCotizacion: string;
        clienteNombre?: string;
        cantidad: number;
        fechaFin: Date;
      }>
    >();
    const maintenanceByEquipment = new Map<
      string,
      Array<{
        codigo: string | null;
        estado: EstadoMantenimiento;
        tipo: string;
        fechaProgramacion: Date;
        descripcion: string;
      }>
    >();
    const fullyReturned = new Set<string>();

    const now = new Date();

    for (const c of contratos) {
      // Equipos del contrato y de sus despachos
      const eqIdsInContract = new Set<string>();
      for (const item of c.items) {
        if (item.equipoId) eqIdsInContract.add(item.equipoId);
      }
      for (const d of c.despachos) {
        for (const di of d.items) {
          if (di.equipoId) eqIdsInContract.add(di.equipoId);
        }
      }

      for (const equipoId of eqIdsInContract) {
        const sent = c.despachos
          .flatMap((d) => d.items)
          .filter((di) => di.equipoId === equipoId)
          .reduce((sum, di) => sum + (Number(di.cantidad) || 1), 0);
        const received = c.devoluciones
          .flatMap((r) => r.items)
          .filter((ri) => ri.equipoId === equipoId)
          .reduce((sum, ri) => sum + Number(ri.cantidadRetornada || 0), 0);
        const netOut = Math.max(0, sent - received);

        const itemContrato = c.items.find((i) => i.equipoId === equipoId);
        const cantContratada = itemContrato
          ? Number(itemContrato.cantidad) || 1
          : 0;

        if (sent > 0 && received >= cantContratada && netOut === 0) {
          fullyReturned.add(`${c.id}:${equipoId}`);
        }

        const isOverdue = c.fechaFin < now && netOut > 0;
        const overlapsPeriod = c.fechaInicio <= end && c.fechaFin >= start;

        if (isOverdue) {
          // Despacho no devuelto cuya fecha contractual ya expiró:
          // Bloquea disponibilidad hasta que se registre la devolución física formal
          const list = occupancyByEquipment.get(equipoId) || [];
          list.push({
            contratoId: c.id,
            codigoContrato: `${c.codigo} (Vencido sin retorno)`,
            clienteNombre: c.cliente?.nombre,
            fechaFin: c.fechaFin,
            cantidad: netOut,
          });
          occupancyByEquipment.set(equipoId, list);
          const uList = usageByEquipment.get(equipoId) || [];
          uList.push({
            codigoContrato: `${c.codigo} (Vencido sin retorno)`,
            clienteNombre: c.cliente?.nombre,
            cantidad: netOut,
            fechaFin: c.fechaFin,
          });
          usageByEquipment.set(equipoId, uList);
        } else if (overlapsPeriod) {
          // Contrato en curso o programado que coincide con el período consultado
          const effectiveCant = Math.max(cantContratada - received, netOut);
          if (effectiveCant > 0) {
            const list = occupancyByEquipment.get(equipoId) || [];
            list.push({
              contratoId: c.id,
              codigoContrato: c.codigo,
              clienteNombre: c.cliente?.nombre,
              fechaFin: c.fechaFin,
              cantidad: effectiveCant,
            });
            occupancyByEquipment.set(equipoId, list);
            const uList = usageByEquipment.get(equipoId) || [];
            uList.push({
              codigoContrato: c.codigo,
              clienteNombre: c.cliente?.nombre,
              cantidad: effectiveCant,
              fechaFin: c.fechaFin,
            });
            usageByEquipment.set(equipoId, uList);
          }
        }
      }
    }

    // Mapear reservas huérfanas y cotizaciones activas
    const quoteCommittedByEquipment = new Map<string, number>();
    if ((this.prisma as any).cotizacion?.findMany) {
      const cotizacionesActivas = await (this.prisma as any).cotizacion.findMany({
        where: {
          empresaId,
          ...(excludeCotizacionId ? { id: { not: excludeCotizacionId } } : {}),
          estado: {
            in: [
              EstadoCotizacion.BORRADOR,
              EstadoCotizacion.PENDIENTE,
              EstadoCotizacion.EN_REVISION,
              EstadoCotizacion.ENVIADA,
              EstadoCotizacion.VISTA,
              EstadoCotizacion.ACEPTADA,
            ],
          },
          contratos: { none: {} },
        },
        select: {
          id: true,
          numeroCotizacion: true,
          fechaInicioRenta: true,
          fechaFinRenta: true,
          fechaVence: true,
          cliente: { select: { nombre: true } },
          items: {
            select: {
              equipoId: true,
              cantidad: true,
              requiereRentaExterna: true,
            },
          },
        },
      });
      for (const cot of cotizacionesActivas || []) {
        const cotStart = cot.fechaInicioRenta ? new Date(cot.fechaInicioRenta) : null;
        const cotEnd = cot.fechaFinRenta ? new Date(cot.fechaFinRenta) : null;
        const overlaps =
          cotStart && cotEnd
            ? cotStart <= end && cotEnd >= start
            : true;
        if (!overlaps) continue;
        const effectiveFin = cotEnd || (cot.fechaVence ? new Date(cot.fechaVence) : end);
        for (const item of cot.items || []) {
          if (!item.equipoId || item.requiereRentaExterna) continue;
          const cant = Math.max(1, Number(item.cantidad) || 1);
          quoteCommittedByEquipment.set(
            item.equipoId,
            (quoteCommittedByEquipment.get(item.equipoId) || 0) + cant,
          );
          const list = occupancyByEquipment.get(item.equipoId) || [];
          list.push({
            contratoId: cot.id,
            codigoContrato: cot.numeroCotizacion || 'Cotización',
            clienteNombre: cot.cliente?.nombre,
            fechaFin: effectiveFin,
            cantidad: cant,
          });
          occupancyByEquipment.set(item.equipoId, list);
          const qList = quotesByEquipment.get(item.equipoId) || [];
          qList.push({
            numeroCotizacion: cot.numeroCotizacion || 'Cotización',
            clienteNombre: cot.cliente?.nombre,
            cantidad: cant,
            fechaFin: effectiveFin,
          });
          quotesByEquipment.set(item.equipoId, qList);
        }
      }
    }

    if ((this.prisma as any).mantenimiento?.findMany) {
      const mantenimientosActivos = await (this.prisma as any).mantenimiento.findMany({
        where: {
          equipo: { empresaId },
          estado: { in: [EstadoMantenimiento.PROGRAMADO, EstadoMantenimiento.EN_PROCESO] },
        },
        select: {
          codigo: true,
          equipoId: true,
          estado: true,
          tipo: true,
          fechaProgramacion: true,
          descripcion: true,
        },
        orderBy: { fechaProgramacion: 'asc' },
      });
      for (const m of mantenimientosActivos || []) {
        if (!m.equipoId) continue;
        const mList = maintenanceByEquipment.get(m.equipoId) || [];
        mList.push(m);
        maintenanceByEquipment.set(m.equipoId, mList);
      }
    }

    for (const res of reservas) {
      if (fullyReturned.has(`${res.contratoId}:${res.equipoId}`)) continue;
      const list = occupancyByEquipment.get(res.equipoId) || [];
      const alreadyIncluded = list.some(
        (occ) => occ.contratoId === res.contratoId,
      );
      if (!alreadyIncluded) {
        list.push({
          contratoId: res.contratoId,
          codigoContrato: res.contrato?.codigo || 'Reserva',
          clienteNombre: res.contrato?.cliente?.nombre,
          fechaFin: res.fechaFin,
          cantidad: 1,
        });
        occupancyByEquipment.set(res.equipoId, list);
        const uList = usageByEquipment.get(res.equipoId) || [];
        uList.push({
          codigoContrato: res.contrato?.codigo || 'Reserva',
          clienteNombre: res.contrato?.cliente?.nombre,
          cantidad: 1,
          fechaFin: res.fechaFin,
        });
        usageByEquipment.set(res.equipoId, uList);
      }
    }

    return equipos.map((eq) => {
      const pDia = Number(eq.precioRentaDia) || 0;
      const pHora =
        Number(eq.precioRentaHora) ||
        (pDia > 0 ? Math.round((pDia / 8) * 100) / 100 : 0);

      const quoteCommitted = quoteCommittedByEquipment.get(eq.id) || 0;
      const quoteList = quotesByEquipment.get(eq.id) || [];
      const usageList = usageByEquipment.get(eq.id) || [];
      const maintList = maintenanceByEquipment.get(eq.id) || [];

      const enProcesoOrders = maintList.filter(
        (m) => m.estado === EstadoMantenimiento.EN_PROCESO,
      );
      const programadoOrders = maintList.filter(
        (m) => m.estado === EstadoMantenimiento.PROGRAMADO,
      );
      const hasEnProceso = enProcesoOrders.length > 0;
      const enMantenimientoProgramado = programadoOrders.length > 0;

      const detalleMantenimiento: string[] = [];
      for (const m of enProcesoOrders) {
        detalleMantenimiento.push(`${m.codigo || 'OT'} (En proceso)`);
      }
      for (const m of programadoOrders) {
        const fechaProg =
          m.fechaProgramacion instanceof Date
            ? m.fechaProgramacion.toISOString().slice(0, 10)
            : String(m.fechaProgramacion).slice(0, 10);
        detalleMantenimiento.push(`${m.codigo || 'OT'} (Programado ${fechaProg})`);
      }
      if (isEnTaller(eq.estado) && enProcesoOrders.length === 0) {
        detalleMantenimiento.push('En mantenimiento / Taller');
      }
      if (eq.estado === EstadoEquipo.FUERA_DE_SERVICIO) {
        detalleMantenimiento.push('Fuera de servicio');
      }
      if (eq.estado === EstadoEquipo.BAJA) {
        detalleMantenimiento.push('Dado de baja');
      }

      const detalleCotizaciones = quoteList.map(
        (q) =>
          `${q.numeroCotizacion}${q.clienteNombre ? ` (${q.clienteNombre})` : ''}${
            eq.tipoControl === TipoControlEquipo.POR_CANTIDAD ? ` · ${q.cantidad} u.` : ''
          }`,
      );

      // Verificación de estado de mantenimiento / fuera de servicio
      const isMantenimiento =
        isEnTaller(eq.estado) ||
        eq.estado === EstadoEquipo.FUERA_DE_SERVICIO ||
        eq.estado === EstadoEquipo.BAJA ||
        (eq.tipoControl === TipoControlEquipo.SERIALIZADO && hasEnProceso);

      if (isMantenimiento) {
        return {
          id: eq.id,
          estadoEquipo: eq.estado,
          codigo: eq.codigo,
          descripcion: eq.descripcion || eq.modelo,
          modelo: eq.modelo,
          numeroSerie: eq.numeroSerie,
          categoriaId: eq.categoriaId,
          categoriaNombre: eq.categoria?.nombre,
          subcategoriaNombre: eq.subcategoria?.nombre,
          productoId: eq.productoId,
          productoNombre: eq.producto?.nombre,
          marcaNombre: eq.marca?.nombre,
          tipoControl: eq.tipoControl,
          cantidadTotal: eq.cantidadTotal,
          cantidadDisponibleActual: Math.max(0, (eq.cantidadDisponible ?? 0) - quoteCommitted),
          cantidadDisponiblePeriodo: 0,
          isAvailable: false,
          statusPeriodo: 'MANTENIMIENTO' as const,
          fechaEstimadaLiberacion: null,
          motivoOcupacion: 'Equipo en mantenimiento o fuera de servicio',
          unidadesEnUso: 0,
          unidadesEnCotizacion:
            eq.tipoControl === TipoControlEquipo.SERIALIZADO
              ? quoteCommitted > 0
                ? 1
                : 0
              : Math.min(eq.cantidadTotal || 1, quoteCommitted),
          unidadesEnMantenimiento: eq.cantidadTotal || 1,
          enMantenimientoProgramado,
          detalleUso: [],
          detalleCotizaciones,
          detalleMantenimiento,
          precioRentaDia: pDia,
          precioRentaHora: pHora,
          precioDiaB: Number(eq.precioDiaB) || 0,
          precioDiaC: Number(eq.precioDiaC) || 0,
          precioHoraB: Number(eq.precioHoraB) || 0,
          precioHoraC: Number(eq.precioHoraC) || 0,
          modalidadRenta: eq.modalidadRenta,
          isLineaAmarilla: Boolean(eq.categoria?.isLineaAmarilla || (eq.codigo && eq.codigo.startsWith('08-')) || eq.modalidadRenta === 'SOLO_HORA'),
          origenEquipo: eq.origenEquipo,
          proveedorNombre: eq.proveedorNombre,
          precioProveedor: eq.precioProveedor != null ? Number(eq.precioProveedor) : null,
          disponibleParaRenta: eq.disponibleParaRenta,
        };
      }

      const commitments = occupancyByEquipment.get(eq.id) || [];
      const totalCommitted = commitments.reduce(
        (sum, c) => sum + c.cantidad,
        0,
      );

      // Fecha estimada de liberación más lejana
      let latestFin: Date | null = null;
      let primaryMotivo: string | null = null;

      if (commitments.length > 0) {
        const sorted = [...commitments].sort(
          (a, b) => b.fechaFin.getTime() - a.fechaFin.getTime(),
        );
        latestFin = sorted[0].fechaFin;
        primaryMotivo = `${sorted[0].codigoContrato}${
          sorted[0].clienteNombre ? ` (${sorted[0].clienteNombre})` : ''
        }`;
      }

      const detalleUso = usageList.map(
        (u) =>
          `${u.codigoContrato}${u.clienteNombre ? ` (${u.clienteNombre})` : ''}${
            eq.tipoControl === TipoControlEquipo.POR_CANTIDAD ? ` · ${u.cantidad} u.` : ''
          }`,
      );
      const usageCommitted = usageList.reduce((sum, u) => sum + u.cantidad, 0);

      if (eq.tipoControl === TipoControlEquipo.SERIALIZADO) {
        const isCurrentPeriod = start <= now;
        const isPhysicallyUnavailable =
          eq.cantidadDisponible <= 0 ||
          isOcupado(eq.estado);

        // Falla segura / despacho inconsistente:
        // Si está marcado físicamente como RENTADO o DESPACHADO pero ningún contrato
        // en el sistema reporta cuándo terminará, por seguridad física permanece ocupado
        const hasUnscheduledRent =
          isPhysicallyUnavailable &&
          !contratos.some(
            (c) =>
              c.items.some((it) => it.equipoId === eq.id) ||
              c.despachos.some((d) =>
                d.items.some((di) => di.equipoId === eq.id),
              ),
          );

        const isUsed =
          usageCommitted > 0 ||
          (isCurrentPeriod && isPhysicallyUnavailable) ||
          hasUnscheduledRent;

        if (isUsed && detalleUso.length === 0 && isPhysicallyUnavailable) {
          detalleUso.push(
            eq.estado === EstadoEquipo.RESERVADO
              ? 'Reservado en inventario'
              : 'Despachado / en uso',
          );
        }

        const isOccupied = totalCommitted > 0 || isUsed;

        return {
          id: eq.id,
          estadoEquipo: eq.estado,
          codigo: eq.codigo,
          descripcion: eq.descripcion || eq.modelo,
          modelo: eq.modelo,
          numeroSerie: eq.numeroSerie,
          categoriaId: eq.categoriaId,
          categoriaNombre: eq.categoria?.nombre,
          subcategoriaNombre: eq.subcategoria?.nombre,
          productoId: eq.productoId,
          productoNombre: eq.producto?.nombre,
          marcaNombre: eq.marca?.nombre,
          tipoControl: eq.tipoControl,
          cantidadTotal: 1,
          cantidadDisponibleActual: Math.max(0, (eq.cantidadDisponible ?? 0) - quoteCommitted),
          cantidadDisponiblePeriodo: isOccupied ? 0 : 1,
          isAvailable: !isOccupied,
          statusPeriodo: isOccupied
            ? ('OCUPADO' as const)
            : ('DISPONIBLE' as const),
          fechaEstimadaLiberacion:
            isOccupied && latestFin ? latestFin.toISOString() : null,
          motivoOcupacion: isOccupied
            ? primaryMotivo || 'Rentado / en despacho'
            : null,
          unidadesEnUso: isUsed ? 1 : 0,
          unidadesEnCotizacion: quoteCommitted > 0 ? 1 : 0,
          unidadesEnMantenimiento: 0,
          enMantenimientoProgramado,
          detalleUso,
          detalleCotizaciones,
          detalleMantenimiento,
          precioRentaDia: pDia,
          precioRentaHora: pHora,
          precioDiaB: Number(eq.precioDiaB) || 0,
          precioDiaC: Number(eq.precioDiaC) || 0,
          precioHoraB: Number(eq.precioHoraB) || 0,
          precioHoraC: Number(eq.precioHoraC) || 0,
          modalidadRenta: eq.modalidadRenta,
          isLineaAmarilla: Boolean(eq.categoria?.isLineaAmarilla || (eq.codigo && eq.codigo.startsWith('08-')) || eq.modalidadRenta === 'SOLO_HORA'),
          origenEquipo: eq.origenEquipo,
          proveedorNombre: eq.proveedorNombre,
          precioProveedor: eq.precioProveedor != null ? Number(eq.precioProveedor) : null,
          disponibleParaRenta: eq.disponibleParaRenta,
        };
      } else {
        const totalCap = eq.cantidadTotal || 1;
        const isCurrentPeriod = start <= now;
        const physicalUnavailable = isCurrentPeriod
          ? Math.max(0, totalCap - Math.min(eq.cantidadDisponible, totalCap))
          : 0;
        if (physicalUnavailable > 0 && detalleUso.length === 0) {
          detalleUso.push(
            eq.estado === EstadoEquipo.RESERVADO
              ? `Reservado en inventario · ${physicalUnavailable} u.`
              : `Despachado / en uso · ${physicalUnavailable} u.`,
          );
        }
        // La disponibilidad física ya refleja unidades despachadas. Restar además
        // todos los compromisos duplicaba la ocupación. Para el período se toma
        // el mayor bloqueo conocido: físico actual o contractual.
        const blockedUnits = Math.min(
          totalCap,
          Math.max(physicalUnavailable, Math.max(0, totalCommitted - quoteCommitted)) + quoteCommitted,
        );
        const dispPeriodo = Math.max(0, totalCap - blockedUnits);
        const isAvailable = dispPeriodo > 0;
        const statusPeriodo =
          dispPeriodo >= totalCap
            ? ('DISPONIBLE' as const)
            : dispPeriodo > 0
              ? ('PARCIAL' as const)
              : ('OCUPADO' as const);

        return {
          id: eq.id,
          estadoEquipo: eq.estado,
          codigo: eq.codigo,
          descripcion: eq.descripcion || eq.modelo,
          modelo: eq.modelo,
          numeroSerie: eq.numeroSerie,
          categoriaId: eq.categoriaId,
          categoriaNombre: eq.categoria?.nombre,
          subcategoriaNombre: eq.subcategoria?.nombre,
          productoId: eq.productoId,
          productoNombre: eq.producto?.nombre,
          marcaNombre: eq.marca?.nombre,
          tipoControl: eq.tipoControl,
          cantidadTotal: totalCap,
          cantidadDisponibleActual: Math.max(0, (eq.cantidadDisponible ?? 0) - quoteCommitted),
          cantidadDisponiblePeriodo: dispPeriodo,
          isAvailable,
          statusPeriodo,
          fechaEstimadaLiberacion:
            totalCommitted > 0 && latestFin ? latestFin.toISOString() : null,
          motivoOcupacion:
            blockedUnits > 0
              ? `${blockedUnits} de ${totalCap} u. comprometidas (${
                  primaryMotivo || 'Contratos activos'
                })`
              : null,
          unidadesEnUso: Math.min(totalCap, Math.max(physicalUnavailable, usageCommitted)),
          unidadesEnCotizacion: Math.min(totalCap, quoteCommitted),
          unidadesEnMantenimiento: hasEnProceso ? Math.min(totalCap, enProcesoOrders.length) : 0,
          enMantenimientoProgramado,
          detalleUso,
          detalleCotizaciones,
          detalleMantenimiento,
          precioRentaDia: pDia,
          precioRentaHora: pHora,
          precioDiaB: Number(eq.precioDiaB) || 0,
          precioDiaC: Number(eq.precioDiaC) || 0,
          precioHoraB: Number(eq.precioHoraB) || 0,
          precioHoraC: Number(eq.precioHoraC) || 0,
          modalidadRenta: eq.modalidadRenta,
          isLineaAmarilla: Boolean(eq.categoria?.isLineaAmarilla || (eq.codigo && eq.codigo.startsWith('08-')) || eq.modalidadRenta === 'SOLO_HORA'),
          origenEquipo: eq.origenEquipo,
          proveedorNombre: eq.proveedorNombre,
          precioProveedor: eq.precioProveedor != null ? Number(eq.precioProveedor) : null,
          disponibleParaRenta: eq.disponibleParaRenta,
        };
      }
    });
  }
}
