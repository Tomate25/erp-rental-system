import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  UnauthorizedException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { OutboxService } from '../../mail/services/outbox.service';
import { TelegramNotificationService } from '../../mail/services/telegram-notification.service';
import { generateQuotationEmailHtml } from '../../mail/templates/quotation-email.template';
import { SendQuotationEmailDto } from '../dto/send-quotation-email.dto';
import { PrismaService } from '../../../prisma/prisma.service';
import { AvailabilityService } from '../../availability/availability.service';
import {
  CreateQuotationDto,
  QuotationItemDto,
} from '../dto/create-quotation.dto';
import {
  CreatePublicQuotationDto,
  PublicQuotationItemDto,
} from '../dto/create-public-quotation.dto';
import { UpdateQuotationDto } from '../dto/update-quotation.dto';
import { AcceptOnBehalfDto } from '../dto/accept-on-behalf.dto';
import {
  ConfirmExternalAvailabilityDto,
  ConfirmExternalItemDto,
} from '../dto/confirm-external-availability.dto';
import {
  EstadoContrato,
  EstadoCotizacion,
  EstadoFactura,
  TipoCobro,
  EstadoEquipo,
  EstadoReserva,
  TipoControlEquipo,
  EstadoCorteFacturacion,
  NivelPrecio,
  OrigenEquipo,
  Prisma,
  Equipo,
} from '@prisma/client';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';
import { assertPromovibleParaRenta } from '../../inventory/utils/origen-equipo';
import {
  assertEmpresaId,
  assertSucursalEnEmpresa,
  resolveSucursalIdEnEmpresa,
} from '../../../common/utils/tenant.util';
import {
  toNumberHorasOrNull,
} from '../../../common/utils/decimal.util';
import {
  nextContractCode,
  nextQuoteNumber,
  nextDispatchRequestCode,
} from '../../../common/utils/numbering.util';
import { resolveQuotationEquipment } from '../../contracts/utils/resolve-quotation-equipment';
import { duracionContratoDias } from '../utils/contract-duration';
import { LIMITS } from '../../../common/validation/dto-limits';
import {
  calculateItemAmount,
  calculateTotals,
  assertNonNegative,
  DEFAULT_IVA_RATE,
  FinancialTotalsResult,
} from '../../../common/utils/financial-calculator';

type PrismaDbClient = PrismaService | Prisma.TransactionClient;

interface AdvisorStats {
  asesorId: string;
  nombre: string;
  email: string;
  totalCotizaciones: number;
  cotizacionesAprobadas: number;
  cotizacionesPendientes: number;
  cotizacionesRechazadas: number;
  montoTotalCotizado: number;
  montoTotalVendido: number;
  montoFacturado: number;
  facturasEmitidas: number;
  ticketPromedio: number;
  tasaConversion: number;
  contratosGenerados: number;
  ventasAtendidasPorApoyo: number;
  apoyosBrindados: number;
}

const APPROVAL_PENDING_STATES = new Set<EstadoCotizacion>([
  EstadoCotizacion.BORRADOR,
  EstadoCotizacion.PENDIENTE,
  EstadoCotizacion.EN_REVISION,
]);

/** Una cotización nueva solo puede nacer en un estado previo a la aprobación. */
function resolveInitialQuotationState(
  requested?: EstadoCotizacion | null,
): EstadoCotizacion {
  if (!requested) return EstadoCotizacion.BORRADOR;
  if (!APPROVAL_PENDING_STATES.has(requested)) {
    throw new BadRequestException(
      `Una cotización nueva no puede crearse en estado ${requested}.`,
    );
  }
  return requested;
}

@Injectable()
export class QuotationsService {
  constructor(
    private prisma: PrismaService,
    @Optional() private readonly outboxService?: OutboxService,
    @Optional() private readonly availabilityService?: AvailabilityService,
    @Optional() private readonly telegramService?: TelegramNotificationService,
  ) {}

  private async notifyPendingApprovalIfNeeded(
    cotizacion: any,
    asesorId?: string | null,
    usuarioId?: string | null,
    customEstadoLabel?: string | null,
  ): Promise<void> {
    if (!this.telegramService || !cotizacion) return;
    try {
      let asesorNombre: string | null = null;
      if (cotizacion.asesor?.nombre) {
        asesorNombre = `${cotizacion.asesor.nombre} ${cotizacion.asesor.apellido || ''}`.trim();
      } else {
        const lookupId = asesorId || cotizacion.asesorId || usuarioId;
        if (lookupId && this.prisma.usuario?.findUnique) {
          const asesor = await this.prisma.usuario
            .findUnique({
              where: { id: lookupId },
              select: { nombre: true, apellido: true },
            })
            .catch(() => null);
          if (asesor) {
            asesorNombre = `${asesor.nombre || ''} ${asesor.apellido || ''}`.trim() || null;
          }
        }
      }

      const condRaw =
        cotizacion.condiciones ||
        cotizacion.cliente?.condicionPago ||
        null;
      const condUpper = String(condRaw || '').toUpperCase();
      const condicionPago = condUpper.includes('CONTADO')
        ? 'CONTADO'
        : condUpper.includes('CREDITO') || condUpper.includes('CRÉDITO')
          ? String(condRaw).slice(0, 60)
          : condRaw
            ? String(condRaw).slice(0, 60)
            : null;

      const estadoLabel =
        customEstadoLabel ||
        (cotizacion.estado === EstadoCotizacion.EN_REVISION
          ? 'Por aprobar (En revisión)'
          : cotizacion.estado === EstadoCotizacion.PENDIENTE
            ? 'Pendiente de aprobación'
            : cotizacion.estado === EstadoCotizacion.BORRADOR
              ? 'Borrador (pendiente de aprobación)'
              : String(cotizacion.estado || ''));

      await this.telegramService.notifyQuotationPendingApproval({
        numeroCotizacion: cotizacion.numeroCotizacion || cotizacion.id,
        version: Number(cotizacion.version || 1),
        estadoLabel,
        clienteNombre: cotizacion.cliente?.nombre || 'Cliente',
        asesorNombre,
        proyecto: cotizacion.proyecto || null,
        itemsCount: Array.isArray(cotizacion.items) ? cotizacion.items.length : undefined,
        condicionPago,
        total: Number(cotizacion.total || 0),
        notasRevision: cotizacion.notasRevision || null,
        esNuevaVersion: Number(cotizacion.version || 1) > 1,
      });
    } catch {
      // No bloqueante: un fallo de notificación nunca debe afectar la cotización.
    }
  }

  private getAvailabilityService(): AvailabilityService {
    return this.availabilityService ?? new AvailabilityService(this.prisma);
  }

  async validateQuotationAvailability(
    db: PrismaDbClient,
    items: Array<{
      equipoId?: string | null;
      productoId?: string | null;
      cantidad?: number | null;
      descripcion?: string | null;
      requiereRentaExterna?: boolean | null;
    }>,
    empresaId: string,
    fechaInicio?: string | Date | null,
    fechaFin?: string | Date | null,
    excludeCotizacionId?: string,
  ): Promise<void> {
    if (!items || items.length === 0) return;

    // 1. Validar equipos serializados duplicados en la misma cotización
    const serialSeen = new Set<string>();
    for (const item of items) {
      if (item.equipoId) {
        const eq = await db.equipo.findFirst({
          where: { id: item.equipoId, empresaId },
          select: {
            id: true,
            tipoControl: true,
            numeroSerie: true,
            codigo: true,
            modelo: true,
            descripcion: true,
            productoId: true,
          },
        });
        if (eq && eq.tipoControl === TipoControlEquipo.SERIALIZADO) {
          const cantidad = Number(item.cantidad ?? 1);
          const serieInfo = eq.numeroSerie
            ? `serie: ${eq.numeroSerie}`
            : `código: ${eq.codigo || eq.id}`;
          const nombre = eq.descripcion || eq.modelo;

          if (cantidad > 1) {
            throw new BadRequestException({
              message: `El equipo serializado "${nombre}" (${serieInfo}) solo puede cotizarse en cantidad 1.`,
              equipoId: eq.id,
              productoId: eq.productoId || undefined,
              solicitado: cantidad,
              disponible: 1,
            });
          }
          if (serialSeen.has(eq.id)) {
            throw new BadRequestException({
              message: `El equipo serializado "${nombre}" (${serieInfo}) no puede agregarse más de una vez en la misma cotización.`,
              equipoId: eq.id,
              productoId: eq.productoId || undefined,
            });
          }
          serialSeen.add(eq.id);
        }
      }
    }

    // 2. Agrupar cantidades totales solicitadas por equipoId (solo líneas de flota propia;
    // las marcadas como requiereRentaExterna se permiten cotizar y quedan bloqueadas
    // para contrato hasta confirmar disponibilidad/subarriendo con proveedor).
    const cantidadesPorEquipo = new Map<string, number>();
    for (const item of items) {
      if (item.equipoId && !item.requiereRentaExterna) {
        const cant = Number(item.cantidad ?? 1);
        cantidadesPorEquipo.set(
          item.equipoId,
          (cantidadesPorEquipo.get(item.equipoId) || 0) + cant,
        );
      }
    }

    // 3. Formatear fechas del período
    const startStr = fechaInicio
      ? typeof fechaInicio === 'string'
        ? fechaInicio.slice(0, 10)
        : fechaInicio.toISOString().slice(0, 10)
      : null;
    const endStr = fechaFin
      ? typeof fechaFin === 'string'
        ? fechaFin.slice(0, 10)
        : fechaFin.toISOString().slice(0, 10)
      : null;

    const canCheckPeriod =
      Boolean(startStr && endStr) &&
      (Boolean(this.availabilityService) ||
        Boolean(this.prisma.reserva && this.prisma.contrato));

    let statusMap = new Map<string, any>();
    if (canCheckPeriod && startStr && endStr) {
      try {
        const availService = this.getAvailabilityService();
        const periodStatus = excludeCotizacionId
          ? await availService.getEquipmentPeriodAvailability(
              startStr,
              endStr,
              empresaId,
              undefined,
              excludeCotizacionId,
            )
          : await availService.getEquipmentPeriodAvailability(
              startStr,
              endStr,
              empresaId,
            );
        statusMap = new Map(periodStatus.map((ps) => [ps.id, ps]));
      } catch {
        // En entornos de testing unitario sin tablas de reservas
      }
    }

    for (const [eqId, cantSolicitada] of cantidadesPorEquipo.entries()) {
      const eq = await db.equipo.findFirst({
        where: { id: eqId, empresaId },
        select: {
          id: true,
          cantidadDisponible: true,
          descripcion: true,
          modelo: true,
          tipoControl: true,
          productoId: true,
          disponibleParaRenta: true,
        },
      });
      if (eq) {
        assertPromovibleParaRenta(eq);
        const nombre = eq.descripcion || eq.modelo;
        const status = statusMap.get(eqId);
        const disponible =
          status !== undefined
            ? status.cantidadDisponiblePeriodo
            : eq.cantidadDisponible;

        if (cantSolicitada > disponible) {
          const rangeText =
            startStr && endStr ? ` del ${startStr} al ${endStr}` : '';
          const motivoText = status?.motivoOcupacion
            ? ` (Reservado en: ${status.motivoOcupacion})`
            : '';
          throw new BadRequestException({
            message: `No hay suficiente stock de ${nombre}: solicitado ${cantSolicitada}, disponible ${disponible}${rangeText}.${motivoText}`,
            equipoId: eqId,
            productoId: eq.productoId || undefined,
            solicitado: cantSolicitada,
            disponible,
            motivo: status?.motivoOcupacion || undefined,
          });
        }
      }
    }

    // 4. Validar ítems agrupados por productoId
    const cantidadesPorProducto = new Map<string, number>();
    for (const item of items) {
      if (item.productoId && !item.equipoId && !item.requiereRentaExterna) {
        const cant = Number(item.cantidad ?? 1);
        cantidadesPorProducto.set(
          item.productoId,
          (cantidadesPorProducto.get(item.productoId) || 0) + cant,
        );
      }
    }

    for (const [prodId, cantSolicitada] of cantidadesPorProducto.entries()) {
      const producto = await db.producto.findFirst({
        where: { id: prodId, empresaId },
        include: { equipos: true },
      });
      if (producto) {
        const nombre = producto.nombre || producto.descripcion;
        const equiposRentables = producto.equipos.filter(
          (eq) => eq.disponibleParaRenta !== false,
        );
        let disponible = 0;
        if (statusMap.size > 0) {
          disponible = equiposRentables.reduce((sum, eq) => {
            const ps = statusMap.get(eq.id);
            return sum + (ps ? ps.cantidadDisponiblePeriodo : eq.cantidadDisponible);
          }, 0);
        } else {
          disponible = equiposRentables.reduce(
            (sum, eq) => sum + eq.cantidadDisponible,
            0,
          );
        }

        if (cantSolicitada > disponible) {
          const rangeText =
            startStr && endStr ? ` del ${startStr} al ${endStr}` : '';
          throw new BadRequestException({
            message: `No hay suficiente stock de ${nombre}: solicitado ${cantSolicitada}, disponible ${disponible}${rangeText}.`,
            productoId: prodId,
            solicitado: cantSolicitada,
            disponible,
          });
        }
      }
    }
  }

  private readonly rolesAsesor = ['COMERCIAL', 'VENTAS', 'ASESOR', 'VENDEDOR'];

  private validateRentalPeriod(start?: string | Date | null, end?: string | Date | null) {
    if (!start && !end) return;
    const from = start ? new Date(start) : null;
    const to = end ? new Date(end) : null;
    if (!from || !to || !Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from) {
      throw new BadRequestException('Selecciona un período de renta con fecha final posterior a la fecha inicial.');
    }
    const dias = (to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000);
    if (dias > LIMITS.DAYS_MAX) {
      throw new BadRequestException(
        `El período de renta no puede superar ${LIMITS.DAYS_MAX} días.`,
      );
    }
  }

  private normalizarNombre(value?: string | null): string {
    return (value || '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('es');
  }

  private async resolveAsesorId(
    db: PrismaDbClient,
    cliente: {
      id: string;
      vendedorId?: string | null;
      vendedor?: string | null;
    },
    empresaId: string,
    asesorSolicitadoId?: string,
    usuarioId?: string,
    asesorActualId?: string | null,
  ): Promise<string | undefined> {
    let vendedorAsignadoId = cliente.vendedorId || undefined;

    if (!vendedorAsignadoId && cliente.vendedor) {
      const stripAccents = (v: string) =>
        v
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const nombreVendedor = stripAccents(cliente.vendedor);
      const queryTokens = nombreVendedor.split(' ').filter((t) => t.length >= 2);
      const usuarios = await db.usuario.findMany({
        where: { empresaId },
        select: { id: true, nombre: true, apellido: true, email: true },
      });
      const candidatos = usuarios.filter((usuario) => {
        const full = stripAccents(`${usuario.nombre} ${usuario.apellido}`);
        const mail = stripAccents(usuario.email);
        if (full === nombreVendedor || mail === nombreVendedor || full.includes(nombreVendedor)) {
          return true;
        }
        const fullTokens = full.split(' ').filter((t) => t.length >= 2);
        return (
          queryTokens.length >= 2 &&
          queryTokens.every((qt) =>
            fullTokens.some((ft) => ft === qt || ft.startsWith(qt)),
          )
        );
      });
      const vendedorAsignado = candidatos.length === 1 ? candidatos[0] : undefined;

      if (vendedorAsignado) {
        vendedorAsignadoId = vendedorAsignado.id;
        await db.cliente.update({
          where: { id: cliente.id },
          data: { vendedorId: vendedorAsignado.id },
        });
      }
    }

    let effectiveAsesorId =
      asesorSolicitadoId || vendedorAsignadoId || asesorActualId || undefined;

    if (!cliente.vendedorId && !cliente.vendedor && usuarioId) {
      const creadorAsesor = await db.usuario.findFirst({
        where: {
          id: usuarioId,
          empresaId,
          roles: {
            some: {
              rol: { nombre: { in: this.rolesAsesor } },
            },
          },
        },
        select: { id: true, nombre: true, apellido: true },
      });

      if (creadorAsesor) {
        effectiveAsesorId = asesorSolicitadoId || creadorAsesor.id;
        await db.cliente.update({
          where: { id: cliente.id },
          data: {
            vendedorId: creadorAsesor.id,
            vendedor:
              `${creadorAsesor.nombre} ${creadorAsesor.apellido}`.trim(),
          },
        });
      }
    }

    if (effectiveAsesorId) {
      const asesor = await db.usuario.findFirst({
        where: { id: effectiveAsesorId, empresaId },
        select: { id: true },
      });
      if (!asesor) {
        throw new ForbiddenException(
          'El asesor no existe o no pertenece a tu empresa',
        );
      }
    }

    return effectiveAsesorId;
  }

  private quotationRatesDiffer(a: number, b: number): boolean {
    return Math.abs(Number(a) - Number(b)) > 0.0001;
  }

  private requestedQuotationUnitRate(
    item: QuotationItemDto | PublicQuotationItemDto,
  ): number | null {
    if (!('precioUnitario' in item) || item.precioUnitario === undefined || item.precioUnitario === null) {
      return null;
    }
    const requested = Number(item.precioUnitario);
    return Number.isFinite(requested) ? requested : null;
  }

  private previousSavedQuotationRate(
    previousItems: Array<{
      equipoId?: string | null;
      productoId?: string | null;
      precioUnitario?: number | Prisma.Decimal | null;
    }> | undefined,
    item: QuotationItemDto | PublicQuotationItemDto,
    index: number,
  ): number | null {
    if (!previousItems || previousItems.length === 0) return null;

    const sameCatalogRef = (
      prev: { equipoId?: string | null; productoId?: string | null },
    ) =>
      (item.equipoId && prev.equipoId === item.equipoId) ||
      (item.productoId && prev.productoId === item.productoId);

    const byIndex = previousItems[index];
    const matched =
      byIndex && sameCatalogRef(byIndex)
        ? byIndex
        : previousItems.find((prev) => sameCatalogRef(prev));
    if (!matched || matched.precioUnitario === undefined || matched.precioUnitario === null) {
      return null;
    }
    const saved = Number(matched.precioUnitario);
    return Number.isFinite(saved) ? saved : null;
  }

  private resolvePersistedCatalogRate(params: {
    officialNum: number;
    requested: number | null;
    isPublic: boolean;
    canOverrideCatalogTariff: boolean;
    previousSavedRate?: number | null;
    allowZeroCatalogManual?: boolean;
  }): number {
    const {
      officialNum,
      requested,
      isPublic,
      canOverrideCatalogTariff,
      previousSavedRate,
      allowZeroCatalogManual = false,
    } = params;

    if (
      !isPublic &&
      allowZeroCatalogManual &&
      officialNum <= 0 &&
      requested !== null &&
      requested > 0
    ) {
      return requested;
    }

    if (
      !isPublic &&
      requested !== null &&
      requested >= 0 &&
      this.quotationRatesDiffer(requested, officialNum)
    ) {
      if (canOverrideCatalogTariff) {
        return requested;
      }
      if (
        previousSavedRate !== null &&
        previousSavedRate !== undefined &&
        !this.quotationRatesDiffer(requested, previousSavedRate)
      ) {
        return previousSavedRate;
      }
    }

    return officialNum;
  }

  private async usuarioPuedeModificarTarifaCatalogo(
    db: PrismaDbClient,
    usuarioId?: string,
  ): Promise<boolean> {
    if (!usuarioId || !db.usuario?.findUnique) return false;
    const usuario = await db.usuario.findUnique({
      where: { id: usuarioId },
      include: { roles: { include: { rol: true } } },
    });
    if (!usuario) return false;
    const email = String(usuario.email || '').trim().toLowerCase();
    if (email === 'carlos.sanchez@rental.com.ni') return true;
    const rolNombres =
      usuario.roles?.map((r: { rol: { nombre: string } }) =>
        String(r.rol.nombre || '').toUpperCase(),
      ) || [];
    return (
      rolNombres.includes('ADMIN') ||
      rolNombres.includes('MODIFICAR_PRECIO_COTIZACION')
    );
  }

  private async processAndValidateQuotationItems(
    db: PrismaDbClient,
    rawItems: (QuotationItemDto | PublicQuotationItemDto)[],
    empresaId: string,
    globalDiscount: number = 0,
    isPublic: boolean = false,
    usuarioId?: string,
    previousItems?: Array<{
      equipoId?: string | null;
      productoId?: string | null;
      precioUnitario?: number | Prisma.Decimal | null;
    }>,
    aplicaIva: boolean = true,
  ): Promise<{
    processedItems: Array<{
      productoId?: string;
      equipoId?: string;
      descripcion: string;
      tipoCobro: TipoCobro;
      cantidad: number;
      dias: number;
      horas?: number;
      precioUnitario: number;
      nivelPrecio: NivelPrecio;
      descuento: number;
      subtotal: number;
      requiereRentaExterna?: boolean;
      notasRentaExterna?: string | null;
    }>;
    totals: FinancialTotalsResult;
  }> {
    if (!rawItems || rawItems.length === 0) {
      throw new BadRequestException(
        'La cotización debe contener al menos un ítem.',
      );
    }

    const processedItems: Array<{
      productoId?: string;
      equipoId?: string;
      descripcion: string;
      tipoCobro: TipoCobro;
      cantidad: number;
      dias: number;
      horas?: number;
      precioUnitario: number;
      nivelPrecio: NivelPrecio;
      descuento: number;
      subtotal: number;
      requiereRentaExterna?: boolean;
      notasRentaExterna?: string | null;
    }> = [];

    const canOverrideCatalogTariff = isPublic
      ? false
      : await this.usuarioPuedeModificarTarifaCatalogo(db, usuarioId);

    for (const [itemIndex, item] of (rawItems || []).entries()) {
      if (item.equipoId && item.productoId) {
        throw new BadRequestException(
          'Cada ítem debe referenciar un equipo o un producto, no ambos.',
        );
      }

      // Determinar Nivel de Precio (A, B o C)
      let effectiveNivelPrecio: NivelPrecio = NivelPrecio.PRECIO_A;
      const requestedTier = 'nivelPrecio' in item ? (item as any).nivelPrecio : undefined;
      if (requestedTier === NivelPrecio.PRECIO_C) {
        effectiveNivelPrecio = NivelPrecio.PRECIO_C;
      } else {
        // Regla automática estricta:
        // Si se renta más de 8 días -> Precio B con descuento por volumen
        // Si se renta 8 días o menos -> Precio A (base regular)
        const diasCount = Number(item.dias ?? 1);
        if (diasCount > 8) {
          effectiveNivelPrecio = NivelPrecio.PRECIO_B;
        } else {
          effectiveNivelPrecio = NivelPrecio.PRECIO_A;
        }
      }

      // Si se solicita Precio C, validar permiso de Gerencia o Administración
      if (effectiveNivelPrecio === NivelPrecio.PRECIO_C) {
        if (isPublic) {
          throw new ForbiddenException(
            'El Precio C (Tarifa Especial) requiere autorización y no está disponible para cotizaciones públicas.',
          );
        }
        if (usuarioId) {
          const usuario = await db.usuario.findUnique({
            where: { id: usuarioId },
            include: { roles: { include: { rol: true } } },
          });
          const rolNombres = usuario?.roles.map((r) => r.rol.nombre) || [];
          const tienePermiso = rolNombres.some((r) =>
            ['ADMIN', 'GERENTE'].includes(r),
          );
          if (!tienePermiso) {
            throw new ForbiddenException(
              'El Precio C (Tarifa Especial) requiere permiso o autorización de Gerencia o Administración.',
            );
          }
        }
      }

      let precioUnitario = 'precioUnitario' in item ? item.precioUnitario : 0;
      let descripcion = item.descripcion || '';

      if (item.equipoId) {
        const equipo = await db.equipo.findFirst({
          where: { id: item.equipoId, empresaId },
        });
        if (!equipo) {
          throw new BadRequestException(
            `El equipo ${item.equipoId} no existe o no pertenece a tu empresa.`,
          );
        }
        descripcion = item.descripcion || equipo.descripcion || equipo.modelo;
        const isHourly =
          item.tipoCobro === TipoCobro.POR_HORA || item.tipoTarifa === 'HORA';

        let officialRate: Prisma.Decimal | number | null | undefined = null;

        if (effectiveNivelPrecio === NivelPrecio.PRECIO_B) {
          officialRate = isHourly ? equipo.precioHoraB : equipo.precioDiaB;
          if (
            officialRate === undefined ||
            officialRate === null ||
            Number(officialRate) <= 0
          ) {
            const baseRate = isHourly
              ? equipo.precioRentaHora
              : equipo.precioRentaDia;
            if (baseRate && Number(baseRate) > 0) {
              officialRate = new Prisma.Decimal(
                Math.round(Number(baseRate) * 0.85 * 100) / 100,
              );
            }
          }
        } else if (effectiveNivelPrecio === NivelPrecio.PRECIO_C) {
          officialRate = isHourly ? equipo.precioHoraC : equipo.precioDiaC;
          if (
            officialRate === undefined ||
            officialRate === null ||
            Number(officialRate) <= 0
          ) {
            const baseRate = isHourly
              ? equipo.precioRentaHora
              : equipo.precioRentaDia;
            if (baseRate && Number(baseRate) > 0) {
              officialRate = new Prisma.Decimal(
                Math.round(Number(baseRate) * 0.75 * 100) / 100,
              );
            }
          }
        } else {
          // PRECIO_A
          officialRate = isHourly
            ? equipo.precioRentaHora
            : equipo.precioRentaDia;
        }

        if (
          isHourly &&
          (officialRate === undefined ||
            officialRate === null ||
            Number(officialRate) <= 0) &&
          equipo.precioRentaDia &&
          Number(equipo.precioRentaDia) > 0
        ) {
          const factor =
            effectiveNivelPrecio === NivelPrecio.PRECIO_B
              ? 0.85
              : effectiveNivelPrecio === NivelPrecio.PRECIO_C
                ? 0.75
                : 1.0;
          officialRate = new Prisma.Decimal(
            Math.round(
              ((Number(equipo.precioRentaDia) * factor) / 8) * 10000,
            ) / 10000,
          );
        }
        if (
          !isHourly &&
          (officialRate === undefined ||
            officialRate === null ||
            Number(officialRate) <= 0) &&
          equipo.precioRentaHora &&
          Number(equipo.precioRentaHora) > 0
        ) {
          const factor =
            effectiveNivelPrecio === NivelPrecio.PRECIO_B
              ? 0.85
              : effectiveNivelPrecio === NivelPrecio.PRECIO_C
                ? 0.75
                : 1.0;
          officialRate = new Prisma.Decimal(
            Math.round(Number(equipo.precioRentaHora) * 8 * factor * 100) / 100,
          );
        }

        if (officialRate === undefined || officialRate === null) {
          throw new BadRequestException(
            `El equipo ${item.equipoId} no tiene una tarifa oficial para ${isHourly ? 'hora' : 'día'}.`,
          );
        }
        const officialNum = Number(officialRate);
        const resolvedUnitRate = this.resolvePersistedCatalogRate({
          officialNum,
          requested: this.requestedQuotationUnitRate(item),
          isPublic,
          canOverrideCatalogTariff,
          previousSavedRate: this.previousSavedQuotationRate(
            previousItems,
            item,
            itemIndex,
          ),
          allowZeroCatalogManual: true,
        });
        precioUnitario = assertNonNegative(
          resolvedUnitRate,
          canOverrideCatalogTariff ? 'tarifa del equipo' : 'tarifa oficial del equipo',
        );
      } else if (item.productoId) {
        const producto = await db.producto.findFirst({
          where: { id: item.productoId, empresaId },
        });
        if (!producto) {
          throw new BadRequestException(
            `El producto ${item.productoId} no existe o no pertenece a tu empresa.`,
          );
        }
        descripcion =
          item.descripcion || producto.nombre || producto.descripcion || '';
        const isHourly =
          item.tipoCobro === TipoCobro.POR_HORA || item.tipoTarifa === 'HORA';

        let officialRate: Prisma.Decimal | number | null | undefined = null;

        if (effectiveNivelPrecio === NivelPrecio.PRECIO_B) {
          officialRate = isHourly ? producto.precioHoraB : producto.precioDiaB;
          if (
            officialRate === undefined ||
            officialRate === null ||
            Number(officialRate) <= 0
          ) {
            const baseRate = isHourly
              ? producto.precioRentaHora
              : producto.precioRentaDia;
            if (baseRate && Number(baseRate) > 0) {
              officialRate = new Prisma.Decimal(
                Math.round(Number(baseRate) * 0.85 * 100) / 100,
              );
            }
          }
        } else if (effectiveNivelPrecio === NivelPrecio.PRECIO_C) {
          officialRate = isHourly ? producto.precioHoraC : producto.precioDiaC;
          if (
            officialRate === undefined ||
            officialRate === null ||
            Number(officialRate) <= 0
          ) {
            const baseRate = isHourly
              ? producto.precioRentaHora
              : producto.precioRentaDia;
            if (baseRate && Number(baseRate) > 0) {
              officialRate = new Prisma.Decimal(
                Math.round(Number(baseRate) * 0.75 * 100) / 100,
              );
            }
          }
        } else {
          officialRate = isHourly
            ? producto.precioRentaHora
            : producto.precioRentaDia;
        }

        if (officialRate === undefined || officialRate === null) {
          throw new BadRequestException(
            `El producto ${item.productoId} no tiene una tarifa oficial para ${isHourly ? 'hora' : 'día'}.`,
          );
        }
        precioUnitario = assertNonNegative(
          this.resolvePersistedCatalogRate({
            officialNum: Number(officialRate),
            requested: this.requestedQuotationUnitRate(item),
            isPublic,
            canOverrideCatalogTariff,
            previousSavedRate: this.previousSavedQuotationRate(
              previousItems,
              item,
              itemIndex,
            ),
          }),
          canOverrideCatalogTariff ? 'tarifa del producto' : 'tarifa oficial del producto',
        );
      }

      if (isPublic && !item.equipoId && !item.productoId) {
        throw new BadRequestException(
          'Las solicitudes públicas de cotización deben especificar un equipo o producto válido del catálogo.',
        );
      }

      const calculated = calculateItemAmount({
        cantidad: item.cantidad ?? 1,
        dias: item.dias ?? 1,
        horas: item.horas,
        tipoCobro: item.tipoCobro,
        tipoTarifa: item.tipoTarifa,
        precioUnitario: precioUnitario ?? 0,
        descuento: isPublic || !('descuento' in item) ? 0 : item.descuento,
      });

      const requiereRentaExterna =
        !isPublic && 'requiereRentaExterna' in item
          ? Boolean((item as QuotationItemDto).requiereRentaExterna)
          : false;
      const notasRentaExterna =
        !isPublic && 'notasRentaExterna' in item
          ? (item as QuotationItemDto).notasRentaExterna?.trim() || null
          : null;

      processedItems.push({
        productoId: item.productoId ? item.productoId : undefined,
        equipoId: item.equipoId ? item.equipoId : undefined,
        descripcion: descripcion || 'Ítem de cotización',
        tipoCobro: calculated.tipoCobro,
        cantidad: calculated.cantidad,
        dias: calculated.dias,
        horas: calculated.horas,
        precioUnitario: calculated.precioUnitario,
        nivelPrecio: effectiveNivelPrecio,
        descuento: calculated.descuento,
        subtotal: calculated.subtotal,
        ...(requiereRentaExterna
          ? { requiereRentaExterna: true, notasRentaExterna }
          : {}),
      });
    }

    const effectiveGlobalDiscount = isPublic ? 0 : (globalDiscount || 0);
    const hasItemDiscount = processedItems.some((it) => (it.descuento || 0) > 0);
    if (hasItemDiscount && effectiveGlobalDiscount > 0) {
      throw new BadRequestException(
        'Incompatibilidad de descuentos: No se permite aplicar un descuento global si ya existen productos con descuento individual.',
      );
    }

    const ivaRate = isPublic ? DEFAULT_IVA_RATE : aplicaIva ? DEFAULT_IVA_RATE : 0;
    const totals = calculateTotals(
      processedItems,
      effectiveGlobalDiscount,
      ivaRate,
    );
    return { processedItems, totals };
  }

  async create(
    createDto: CreateQuotationDto,
    empresaId: string,
    sucursalId?: string,
    usuarioId?: string,
  ) {
    this.validateRentalPeriod(createDto.fechaInicioRenta, createDto.fechaFinRenta);
    const validez = createDto.validezDias || 15;
    const fechaVence = new Date();
    fechaVence.setDate(fechaVence.getDate() + validez);

    const cliente = await this.prisma.cliente.findFirst({
      where: { id: createDto.clienteId, empresaId },
      select: { id: true, vendedorId: true, vendedor: true },
    });
    if (!cliente) {
      throw new NotFoundException(
        'El cliente no existe o no pertenece a tu empresa',
      );
    }

    const effectiveAsesorId = await this.resolveAsesorId(
      this.prisma,
      cliente,
      empresaId,
      createDto.asesorId,
      usuarioId,
    );

    if (!createDto.items || createDto.items.length === 0) {
      throw new BadRequestException(
        'La cotización debe contener al menos un ítem.',
      );
    }

    const aplicaIva = createDto.aplicaIva ?? true;
    let processedItems: any[] = [];
    let subtotal = 0;
    let descuento = createDto.descuento
      ? assertNonNegative(createDto.descuento, 'descuento')
      : 0;
    let iva = 0;
    let total = 0;

    if (createDto.items.length > 0) {
      await this.validateQuotationAvailability(
        this.prisma,
        createDto.items,
        empresaId,
        createDto.fechaInicioRenta,
        createDto.fechaFinRenta,
      );
      const calculation = await this.processAndValidateQuotationItems(
        this.prisma,
        createDto.items,
        empresaId,
        descuento,
        false,
        usuarioId,
        undefined,
        aplicaIva,
      );
      processedItems = calculation.processedItems;
      subtotal = calculation.totals.subtotal;
      descuento = calculation.totals.descuento;
      iva = calculation.totals.iva;
      total = calculation.totals.total;
    }

    const created = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      let effectiveSucursalId = sucursalId;
      if (effectiveSucursalId) {
        await assertSucursalEnEmpresa(tx, effectiveSucursalId, empresaId);
      } else if (tx.sucursal) {
        const defaultBranch = await tx.sucursal.findFirst({
          where: { empresaId },
          orderBy: { createdAt: 'asc' },
        });
        effectiveSucursalId = defaultBranch?.id;
      }

      await this.assertPromocionEnEmpresa(tx, createDto.promocionId, empresaId);

      // Número por empresa, atómico y dentro de la misma transacción.
      const numeroCotizacion = await nextQuoteNumber(tx, empresaId, effectiveSucursalId, usuarioId);

      let resolvedVendedorId: string | null = null;
      if (effectiveAsesorId && tx.vendedor?.findFirst) {
        const vend = await tx.vendedor.findFirst({
          where: {
            empresaId,
            OR: [
              { usuarioId: effectiveAsesorId },
              { id: effectiveAsesorId },
            ],
          },
        });
        if (vend) resolvedVendedorId = vend.id;
      }

      const cotizacion = await tx.cotizacion.create({
        data: {
          empresaId,
          sucursalId: effectiveSucursalId,
          numeroCotizacion,
          clienteId: createDto.clienteId,
          proyecto: createDto.proyecto,
          atencion: createDto.atencion,
          telefono: createDto.telefono,
          email: createDto.email,
          referencia: createDto.referencia,
          asesorId: effectiveAsesorId,
          vendedorId: resolvedVendedorId,
          validezDias: validez,
          fechaVence,
          fechaInicioRenta: createDto.fechaInicioRenta
            ? new Date(createDto.fechaInicioRenta)
            : null,
          fechaFinRenta: createDto.fechaFinRenta
            ? new Date(createDto.fechaFinRenta)
            : null,
          condiciones: createDto.condiciones,
          notasRevision: createDto.notasRevision,
          subtotal,
          descuento,
          aplicaIva,
          iva,
          total,
          depositoGarantia: createDto.depositoGarantia
            ? assertNonNegative(createDto.depositoGarantia, 'depositoGarantia')
            : 0,
          promocionId: createDto.promocionId || null,
          promocionNombre: createDto.promocionNombre?.trim() || null,
          descuentoPromocional: createDto.descuentoPromocional
            ? assertNonNegative(createDto.descuentoPromocional, 'descuentoPromocional')
            : 0,
          estado: resolveInitialQuotationState(createDto.estado),
          items: {
            create: processedItems,
          },
        },
        include: {
          items: {
            include: { equipo: true },
          },
          cliente: true,
        },
      });

      if (cotizacion) {
        await recordAuditInTx(tx, {
          empresaId,
          usuarioId: usuarioId || null,
          accion: 'COTIZACION_CREADA',
          entidadTipo: 'COTIZACION',
          entidadId: cotizacion.id,
          detalles: {
            numeroCotizacion: cotizacion.numeroCotizacion,
            estado: cotizacion.estado,
            aplicaIva,
            total: cotizacion.total,
            clienteId: cotizacion.clienteId,
          },
        });
      }

      return cotizacion;
    });

    if (created && APPROVAL_PENDING_STATES.has(created.estado)) {
      void this.notifyPendingApprovalIfNeeded(
        created,
        createDto.asesorId,
        usuarioId,
      ).catch(() => undefined);
    }

    return created;
  }

  async createPublic(createDto: CreatePublicQuotationDto) {
    const validez = createDto.validezDias || 15;
    const fechaVence = new Date();
    fechaVence.setDate(fechaVence.getDate() + validez);
    let createdCotizacion: any = null;

    const publicResult = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      let empresa: { id: string } | null = null;
      if (createDto.empresaId) {
        empresa = await tx.empresa.findUnique({
          where: { id: createDto.empresaId },
        });
        if (!empresa) {
          throw new BadRequestException(
            'No fue posible registrar la solicitud de cotización.',
          );
        }
      } else {
        const empresas = await tx.empresa.findMany({ take: 2 });
        if (empresas.length === 1) {
          empresa = empresas[0];
        } else if (empresas.length === 0) {
          throw new NotFoundException(
            'No existe ninguna empresa configurada en el sistema.',
          );
        } else {
          throw new BadRequestException(
            'Debe especificar empresaId para solicitar una cotización pública.',
          );
        }
      }

      let sucursalId = createDto.sucursalId;
      if (sucursalId) {
        const sucursal = await tx.sucursal.findFirst({
          where: { id: sucursalId, empresaId: empresa.id },
        });
        if (!sucursal) {
          throw new BadRequestException(
            'La sucursal especificada no existe o no pertenece a la empresa.',
          );
        }
      } else {
        const firstSucursal = await tx.sucursal.findFirst({
          where: { empresaId: empresa.id },
        });
        sucursalId = firstSucursal?.id;
      }

      // Una solicitud anónima nunca se vincula a un cliente existente por correo:
      // hacerlo permitiría suplantar al cliente y exponer sus datos fiscales.
      // El personal concilia el prospecto con el cliente real durante la revisión.
      const cliente = await tx.cliente.create({
        data: {
          empresaId: empresa.id,
          nombre: createDto.atencion || 'Solicitante Público',
          emailFacturacion: createDto.email,
          telefono: createDto.telefono,
        },
      });

      const calculation = await this.processAndValidateQuotationItems(
        tx,
        createDto.items || [],
        empresa.id,
        0, // Sin descuentos arbitrarios en público
        true, // isPublic = true
      );

      const numeroCotizacion = await nextQuoteNumber(tx, empresa.id, sucursalId);

      const cotizacion = await tx.cotizacion.create({
        data: {
          empresaId: empresa.id,
          sucursalId,
          numeroCotizacion,
          clienteId: cliente.id,
          proyecto: createDto.proyecto,
          atencion: createDto.atencion,
          telefono: createDto.telefono,
          email: createDto.email,
          validezDias: validez,
          fechaVence,
          condiciones: createDto.condiciones,
          subtotal: calculation.totals.subtotal,
          descuento: 0,
          iva: calculation.totals.iva,
          total: calculation.totals.total,
          depositoGarantia: 0,
          estado: EstadoCotizacion.BORRADOR,
          items: {
            create: calculation.processedItems.map((item) => ({
              productoId: item.productoId,
              equipoId: item.equipoId,
              descripcion: item.descripcion,
              tipoCobro: item.tipoCobro,
              cantidad: item.cantidad,
              dias: item.dias,
              horas: item.horas,
              precioUnitario: item.precioUnitario,
              descuento: 0,
              subtotal: item.subtotal,
            })),
          },
        },
        include: {
          empresa: {
            select: {
              id: true,
              nombre: true,
              rfc: true,
              telefono: true,
              email: true,
              direccion: true,
            },
          },
          cliente: {
            select: {
              id: true,
              nombre: true,
              razonSocial: true,
              rfc: true,
              direccion: true,
              telefono: true,
              emailFacturacion: true,
            },
          },
          items: {
            select: {
              id: true,
              descripcion: true,
              tipoCobro: true,
              cantidad: true,
              dias: true,
              horas: true,
              precioUnitario: true,
              descuento: true,
              subtotal: true,
              equipo: {
                select: {
                  id: true,
                  codigo: true,
                  modelo: true,
                  descripcion: true,
                  marca: {
                    select: { id: true, nombre: true },
                  },
                  categoria: {
                    select: { id: true, nombre: true },
                  },
                },
              },
              producto: {
                select: {
                  id: true,
                  codigo: true,
                  nombre: true,
                  categoria: {
                    select: { id: true, nombre: true },
                  },
                },
              },
            },
          },
        },
      });

      await recordAuditInTx(tx, {
        empresaId: empresa.id,
        usuarioId: null,
        accion: 'COTIZACION_PUBLICA_SOLICITADA',
        entidadTipo: 'COTIZACION',
        entidadId: cotizacion.id,
        detalles: {
          numeroCotizacion: cotizacion.numeroCotizacion,
          atencion: createDto.atencion,
          email: createDto.email,
          total: cotizacion.total,
        },
      });

      createdCotizacion = cotizacion;

      return {
        numeroCotizacion: cotizacion.numeroCotizacion,
        tokenPublico: cotizacion.tokenPublico,
        fechaEmision: cotizacion.fechaEmision,
        fechaVence: cotizacion.fechaVence,
        estado: cotizacion.estado,
        proyecto: cotizacion.proyecto,
        atencion: cotizacion.atencion,
        validezDias: cotizacion.validezDias,
        condiciones: cotizacion.condiciones,
        subtotal: cotizacion.subtotal,
        descuento: cotizacion.descuento,
        aplicaIva: cotizacion.aplicaIva ?? true,
        iva: cotizacion.iva,
        total: cotizacion.total,
        empresa: cotizacion.empresa
          ? {
              nombre: cotizacion.empresa.nombre,
              rfc: cotizacion.empresa.rfc,
              telefono: cotizacion.empresa.telefono,
              email: cotizacion.empresa.email,
              direccion: cotizacion.empresa.direccion,
            }
          : null,
        // Solo se devuelven los datos que el propio solicitante envió.
        cliente: {
          nombre: createDto.atencion || 'Solicitante Público',
          emailFacturacion: createDto.email,
          telefono: createDto.telefono ?? null,
        },
        items: Array.isArray(cotizacion.items)
          ? cotizacion.items.map((item) => ({
              descripcion: item.descripcion,
              tipoCobro: item.tipoCobro,
              cantidad: item.cantidad,
              dias: toNumberHorasOrNull(item.dias),
              horas: toNumberHorasOrNull(item.horas),
              precioUnitario: item.precioUnitario,
              descuento: item.descuento,
              subtotal: item.subtotal,
              equipo: item.equipo
                ? {
                    codigo: item.equipo.codigo,
                    modelo: item.equipo.modelo,
                    descripcion: item.equipo.descripcion,
                    marca: item.equipo.marca?.nombre,
                    categoria: item.equipo.categoria?.nombre,
                  }
                : undefined,
              producto: item.producto
                ? {
                    codigo: item.producto.codigo,
                    nombre: item.producto.nombre,
                    categoria: item.producto.categoria?.nombre,
                  }
                : undefined,
            }))
          : [],
      };
    });

    if (createdCotizacion) {
      void this.notifyPendingApprovalIfNeeded(
        createdCotizacion,
        null,
        null,
        'Solicitud web (pendiente de aprobación)',
      ).catch(() => undefined);
    }

    return publicResult;
  }

  assertAdvisorOwnership(
    cotizacion: {
      asesorId?: string | null;
      cliente?: { vendedorId?: string | null } | null;
    },
    user?: {
      id?: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
    actionDescription: string = 'consultar o modificar',
  ) {
    if (!user?.id) return;
    const roles = (user.roles || []).map((r) =>
      typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '',
    );
    const isComercialOnly =
      roles.includes('COMERCIAL') &&
      !roles.includes('ADMIN') &&
      !roles.includes('GERENTE');

    if (isComercialOnly) {
      const isOwner =
        cotizacion.asesorId === user.id ||
        cotizacion.cliente?.vendedorId === user.id;
      if (!isOwner) {
        throw new ForbiddenException(
          `No tienes permisos para ${actionDescription} cotizaciones asignadas a otros asesores.`,
        );
      }
    }
  }

  async findAll(
    empresaId: string,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
    all?: boolean,
  ) {
    assertEmpresaId(empresaId);
    const whereClause: Prisma.CotizacionWhereInput = {
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    const roles = (user?.roles || []).map((r) =>
      typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '',
    );
    const isComercialOnly =
      roles.includes('COMERCIAL') &&
      !roles.includes('ADMIN') &&
      !roles.includes('GERENTE');

    // Por defecto un asesor comercial ve solo sus cotizaciones ("Mis cotizaciones"),
    // pero cualquier usuario puede activar el filtro all=true para consultar
    // todas las cotizaciones de la empresa y ver quién las creó (solo lectura para ajenas).
    if (all !== true && isComercialOnly && user?.id) {
      const advisorFilter = {
        OR: [{ asesorId: user.id }, { cliente: { vendedorId: user.id } }],
      };
      whereClause.AND = [advisorFilter];
    }

    return this.prisma.cotizacion.findMany({
      where: whereClause,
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
        items: {
          include: { equipo: true },
        },
        contratos: true,
        promocion: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(
    id: string,
    empresaId: string,
    _user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    assertEmpresaId(empresaId);
    const whereClause: Prisma.CotizacionWhereInput = {
      id,
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    const cotizacion = await this.prisma.cotizacion.findFirst({
      where: whereClause,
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
        items: {
          include: { equipo: true },
        },
        contratos: true,
        promocion: true,
      },
    });

    if (!cotizacion) {
      throw new NotFoundException(`Cotización con ID ${id} no encontrada`);
    }

    return cotizacion;
  }

  async findByNumero(
    numeroCotizacion: string,
    empresaId: string,
    _user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    assertEmpresaId(empresaId);
    const whereClause: Prisma.CotizacionWhereInput = {
      numeroCotizacion,
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    const cotizacion = await this.prisma.cotizacion.findFirst({
      where: whereClause,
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
        items: {
          include: { equipo: true },
        },
        contratos: true,
        promocion: true,
      },
    });

    if (!cotizacion) {
      throw new NotFoundException(
        `Cotización con Número ${numeroCotizacion} no encontrada`,
      );
    }

    return cotizacion;
  }

  /**
   * FLUJO PÚBLICO (sin sesión): la cotización se acota por `tokenPublico`
   * (UUID v4 no adivinable, revocable y con expiración), no por `empresaId`.
   * Por eso createPublic, findByPublicToken, acceptPublic y rejectPublic NO
   * exigen `assertEmpresaId`; todos los demás métodos autenticados sí.
   */
  async findByPublicToken(
    tokenPublico: string,
    context?: { ip?: string; userAgent?: string; requestId?: string },
  ) {
    const cotizacion = await this.prisma.cotizacion.findUnique({
      where: { tokenPublico },
      include: {
        empresa: {
          select: {
            id: true,
            nombre: true,
            rfc: true,
            telefono: true,
            email: true,
            direccion: true,
            sitioWeb: true,
            eslogan: true,
            representanteLegal: true,
            licenciaMti: true,
            notaPieDocumento: true,
          },
        },
        cliente: {
          select: {
            id: true,
            nombre: true,
            razonSocial: true,
            rfc: true,
            direccion: true,
            telefono: true,
            emailFacturacion: true,
          },
        },
        asesor: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
        items: {
          select: {
            id: true,
            descripcion: true,
            tipoCobro: true,
            cantidad: true,
            dias: true,
            horas: true,
            precioUnitario: true,
            descuento: true,
            subtotal: true,
            equipo: {
              select: {
                id: true,
                codigo: true,
                modelo: true,
                descripcion: true,
                marca: {
                  select: { id: true, nombre: true },
                },
                categoria: {
                  select: { id: true, nombre: true },
                },
              },
            },
            producto: {
              select: {
                id: true,
                codigo: true,
                nombre: true,
                categoria: {
                  select: { id: true, nombre: true },
                },
              },
            },
          },
        },
      },
    });

    if (!cotizacion) {
      throw new NotFoundException(`Cotización no encontrada o enlace inválido`);
    }

    // 1. Verificación de revocación explícita o cancelación
    if (cotizacion.tokenPublicoRevocado) {
      throw new UnauthorizedException(
        'El enlace público de esta cotización ha sido revocado',
      );
    }
    if (
      cotizacion.estado === 'CANCELADA' ||
      cotizacion.estado === 'RECHAZADA'
    ) {
      throw new UnauthorizedException(
        'El enlace público de esta cotización no está disponible',
      );
    }

    // 2. Verificación de expiración temporal por fecha de vencimiento
    const now = new Date();
    if (
      cotizacion.estado === 'VENCIDA' ||
      (cotizacion.fechaVence && now > new Date(cotizacion.fechaVence))
    ) {
      throw new UnauthorizedException(
        'El enlace público de esta cotización ha expirado',
      );
    }

    // 3. Registrar primera apertura válida (VISTA) sin degradar estados posteriores
    if (cotizacion.estado === EstadoCotizacion.ENVIADA) {
      const changed = await this.prisma.$transaction(async (tx) => {
        const result = await tx.cotizacion.updateMany({
          where: {
            id: cotizacion.id,
            estado: EstadoCotizacion.ENVIADA,
          },
          data: {
            estado: EstadoCotizacion.VISTA,
            fechaVista: now,
          },
        });
        if (result.count === 1 && cotizacion.empresaId) {
          await recordAuditInTx(tx, {
            empresaId: cotizacion.empresaId,
            accion: 'COTIZACION_VISTA',
            entidadTipo: 'COTIZACION',
            entidadId: cotizacion.id,
            detalles: {
              numeroCotizacion: cotizacion.numeroCotizacion,
              version: cotizacion.version,
            },
            ipDireccion: context?.ip || '127.0.0.1',
            userAgent: context?.userAgent || 'Public Portal',
            requestId: context?.requestId || null,
          });
        }
        return result.count === 1;
      });
      if (changed) cotizacion.estado = EstadoCotizacion.VISTA;
    }

    return {
      numeroCotizacion: cotizacion.numeroCotizacion,
      version: cotizacion.version,
      tokenPublico: cotizacion.tokenPublico,
      fechaEmision: cotizacion.fechaEmision,
      fechaVence: cotizacion.fechaVence,
      fechaInicioRenta: cotizacion.fechaInicioRenta,
      fechaFinRenta: cotizacion.fechaFinRenta,
      estado: cotizacion.estado,
      proyecto: cotizacion.proyecto,
      atencion: cotizacion.atencion,
      validezDias: cotizacion.validezDias,
      condiciones: cotizacion.condiciones,
      motivoRechazo: cotizacion.motivoRechazo,
      depositoGarantia: cotizacion.depositoGarantia,
      subtotal: cotizacion.subtotal,
      descuento: cotizacion.descuento,
      aplicaIva: cotizacion.aplicaIva ?? true,
      iva: cotizacion.iva,
      total: cotizacion.total,
      empresa: cotizacion.empresa
        ? {
            nombre: cotizacion.empresa.nombre,
            rfc: cotizacion.empresa.rfc,
            telefono: cotizacion.empresa.telefono,
            email: cotizacion.empresa.email,
            direccion: cotizacion.empresa.direccion,
            sitioWeb: cotizacion.empresa.sitioWeb ?? null,
            eslogan: cotizacion.empresa.eslogan ?? null,
            representanteLegal: cotizacion.empresa.representanteLegal ?? null,
            licenciaMti: cotizacion.empresa.licenciaMti ?? null,
            notaPieDocumento: cotizacion.empresa.notaPieDocumento ?? null,
          }
        : null,
      cliente: cotizacion.cliente
        ? {
            nombre: cotizacion.cliente.nombre,
            razonSocial: cotizacion.cliente.razonSocial,
            rfc: cotizacion.cliente.rfc,
            telefono: cotizacion.cliente.telefono,
            emailFacturacion: cotizacion.cliente.emailFacturacion,
          }
        : null,
      items: Array.isArray(cotizacion.items)
        ? cotizacion.items.map((item) => ({
            descripcion: item.descripcion,
            tipoCobro: item.tipoCobro,
            cantidad: item.cantidad,
            dias: toNumberHorasOrNull(item.dias),
            horas: toNumberHorasOrNull(item.horas),
            precioUnitario: item.precioUnitario,
            descuento: item.descuento,
            subtotal: item.subtotal,
            equipo: item.equipo
              ? {
                  codigo: item.equipo.codigo,
                  modelo: item.equipo.modelo,
                  descripcion: item.equipo.descripcion,
                  marca: item.equipo.marca?.nombre,
                  categoria: item.equipo.categoria?.nombre,
                }
              : undefined,
            producto: item.producto
              ? {
                  codigo: item.producto.codigo,
                  nombre: item.producto.nombre,
                  categoria: item.producto.categoria?.nombre,
                }
              : undefined,
          }))
        : [],
    };
  }

  async sendToClient(
    id: string,
    empresaId: string,
    usuarioId?: string,
    sendDto?: SendQuotationEmailDto,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    if (!this.outboxService) {
      throw new BadRequestException(
        'El servicio de correo no está disponible.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE id = ${id} FOR UPDATE`;
      const cotizacion = await tx.cotizacion.findFirst({
        where: { id, empresaId },
        include: { cliente: true, empresa: true },
      });
      if (!cotizacion) {
        throw new NotFoundException('Cotización no encontrada.');
      }
      this.assertAdvisorOwnership(cotizacion, user, 'enviar');
      if (
        cotizacion.estado === EstadoCotizacion.BORRADOR ||
        cotizacion.estado === EstadoCotizacion.EN_REVISION
      ) {
        throw new BadRequestException(
          `No es posible enviar la cotización al cliente mientras esté en ${
            cotizacion.estado === EstadoCotizacion.EN_REVISION
              ? 'revisión interna'
              : 'borrador'
          }. Debe ser aprobada internamente antes de enviarse al cliente.`,
        );
      }
      const estadosNoPermitidos: EstadoCotizacion[] = [
        EstadoCotizacion.ACEPTADA,
        EstadoCotizacion.CONVERTIDA_A_CONTRATO,
        EstadoCotizacion.FACTURADA,
        EstadoCotizacion.CANCELADA,
      ];
      if (estadosNoPermitidos.includes(cotizacion.estado)) {
        throw new BadRequestException(
          `No es posible enviar una cotización que ya fue ${cotizacion.estado.toLowerCase()}. Estado actual: ${cotizacion.estado}.`,
        );
      }

      const destinatario = (
        sendDto?.emailDestino ||
        cotizacion.email ||
        cotizacion.cliente.emailFacturacion ||
        ''
      ).trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinatario)) {
        throw new BadRequestException(
          'La cotización o el cliente no tienen un correo electrónico válido configurado para el envío.',
        );
      }

      const frontendUrl = (
        process.env.FRONTEND_PUBLIC_URL || 'http://localhost:5173'
      ).replace(/\/$/, '');
      // Un enlace revocado nunca se reactiva: se emite uno nuevo.
      const tokenPublico =
        cotizacion.tokenPublico && !cotizacion.tokenPublicoRevocado
          ? cotizacion.tokenPublico
          : crypto.randomUUID();
      const emailParams = {
        empresaNombre:
          cotizacion.empresa?.nombre || 'BM Construcciones',
        clienteNombre: cotizacion.cliente?.nombre || 'Cliente',
        numeroCotizacion: cotizacion.numeroCotizacion,
        version: cotizacion.version,
        fechaEmision: cotizacion.fechaEmision.toISOString().split('T')[0],
        fechaVence: cotizacion.fechaVence.toISOString().split('T')[0],
        validezDias: cotizacion.validezDias,
        total: Number(cotizacion.total),
        publicUrl: `${frontendUrl}/cotizacion/${tokenPublico}`,
      };

      const notification = await this.outboxService!.enqueueNotification(
        {
          empresaId,
          clienteId: cotizacion.clienteId,
          evento: 'COTIZACION_ENVIADA',
          destino: destinatario,
          asunto: `Cotización Formal ${cotizacion.numeroCotizacion} (v${cotizacion.version}) - ${emailParams.empresaNombre}`,
          mensaje: generateQuotationEmailHtml(emailParams),
          tokenPublico,
          claveIdempotencia: `cotizacion:${cotizacion.id}:v${cotizacion.version}:${Date.now()}`,
        },
        tx,
      );
      const updated = await tx.cotizacion.update({
        where: { id: cotizacion.id },
        data: {
          tokenPublico,
          estado: EstadoCotizacion.ENVIADA,
          fechaEnvio: new Date(),
          tokenPublicoRevocado: false,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId || null,
        accion: 'COTIZACION_ENCOLADA',
        entidadTipo: 'COTIZACION',
        entidadId: cotizacion.id,
        detalles: {
          numeroCotizacion: cotizacion.numeroCotizacion,
          version: cotizacion.version,
          notificacionId: notification.id,
        },
      });
      return { updated, destinatario };
    });

    void this.outboxService.processPending().catch(() => undefined);

    const [localPart, domain] = result.destinatario.split('@');
    const destinatarioOculto = `${localPart.slice(0, 2)}***@${domain}`;

    const frontendUrl = (process.env.FRONTEND_PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, '');
    const publicUrl = `${frontendUrl}/cotizacion/${result.updated.tokenPublico}`;
    return {
      success: true,
      message: `Cotización puesta en cola para ${destinatarioOculto}.`,
      data: result.updated,
      tokenPublico: result.updated.tokenPublico,
      publicUrl,
    };
  }

  async approveInternal(id: string, empresaId: string, usuarioId?: string) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE id = ${id} FOR UPDATE`;
      const cotizacion = await tx.cotizacion.findFirst({
        where: { id, empresaId },
        include: { cliente: true, items: true, asesor: true },
      });
      if (!cotizacion) {
        throw new NotFoundException('Cotización no encontrada.');
      }
      if (
        cotizacion.estado !== EstadoCotizacion.EN_REVISION &&
        cotizacion.estado !== EstadoCotizacion.BORRADOR &&
        cotizacion.estado !== EstadoCotizacion.PENDIENTE
      ) {
        throw new BadRequestException(
          `Solo cotizaciones en borrador, pendientes o en revisión interna pueden ser aprobadas internamente. Estado actual: ${cotizacion.estado}.`,
        );
      }
      const tokenPublico =
        cotizacion.tokenPublico && !cotizacion.tokenPublicoRevocado
          ? cotizacion.tokenPublico
          : randomUUID();
      const updated = await tx.cotizacion.update({
        where: { id: cotizacion.id },
        data: {
          estado: EstadoCotizacion.ENVIADA,
          tokenPublico,
          tokenPublicoRevocado: false,
          fechaEnvio: cotizacion.fechaEnvio || new Date(),
          notasRevision: null,
        },
        include: { cliente: true, items: true, asesor: true },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId || null,
        accion: 'COTIZACION_APROBADA_INTERNA',
        entidadTipo: 'COTIZACION',
        entidadId: cotizacion.id,
        detalles: {
          numeroCotizacion: cotizacion.numeroCotizacion,
          version: cotizacion.version,
          estado: EstadoCotizacion.ENVIADA,
        },
      });
      return updated;
    });
  }

  async acceptPublic(
    tokenPublico: string,
    context?: { ip?: string; userAgent?: string; requestId?: string },
  ) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE "token_publico" = ${tokenPublico} FOR UPDATE`;

      const cotizacion = await tx.cotizacion.findUnique({
        where: { tokenPublico },
        include: {
          cliente: true,
          empresa: true,
          items: {
            include: { equipo: true, producto: true },
          },
        },
      });

      if (!cotizacion) {
        throw new NotFoundException(
          'Cotización no encontrada o enlace inválido.',
        );
      }

      if (cotizacion.tokenPublicoRevocado) {
        throw new UnauthorizedException(
          'El enlace público de esta cotización ha sido revocado.',
        );
      }

      // Idempotencia: si ya fue aceptada, retornar información existente sin duplicar contrato
      if (
        cotizacion.estado === EstadoCotizacion.ACEPTADA ||
        cotizacion.estado === EstadoCotizacion.CONVERTIDA_A_CONTRATO
      ) {
        const existingContract = await tx.contrato.findFirst({
          where: { cotizacionId: cotizacion.id },
        });

        return {
          success: true,
          message: 'La cotización ya fue aceptada previamente.',
          idempotent: true,
          data: {
            cotizacionId: cotizacion.id,
            contratoId: existingContract?.id || null,
            codigoContrato: existingContract?.codigo || null,
            estado: cotizacion.estado,
          },
          contract: existingContract
            ? {
                id: existingContract.id,
                codigo: existingContract.codigo,
                estado: existingContract.estado,
              }
            : null,
        };
      }

      if (
        cotizacion.estado !== EstadoCotizacion.ENVIADA &&
        cotizacion.estado !== EstadoCotizacion.VISTA
      ) {
        throw new BadRequestException(
          `La cotización no puede ser aceptada en su estado actual (${cotizacion.estado}).`,
        );
      }

      const now = new Date();
      if (cotizacion.fechaVence && now > new Date(cotizacion.fechaVence)) {
        throw new UnauthorizedException('La cotización ha expirado.');
      }

      return this.executeAcceptAndCreateContract(tx, cotizacion, {
        modo: 'PUBLICO',
        ip: context?.ip,
        userAgent: context?.userAgent,
        requestId: context?.requestId,
      });
    });
  }

  async acceptOnBehalf(
    id: string,
    empresaId: string,
    usuarioId: string,
    dto?: AcceptOnBehalfDto,
    context?: { ip?: string; userAgent?: string; requestId?: string },
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    assertEmpresaId(empresaId);
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE id = ${id} FOR UPDATE`;

      const cotizacion = await tx.cotizacion.findFirst({
        where: {
          id,
          OR: [{ empresaId }, { cliente: { empresaId } }],
        },
        include: {
          cliente: true,
          empresa: true,
          items: {
            include: { equipo: true, producto: true },
          },
        },
      });

      if (!cotizacion) {
        throw new NotFoundException('Cotización no encontrada.');
      }

      this.assertAdvisorOwnership(
        cotizacion,
        user,
        'aceptar en nombre del cliente',
      );

      // Idempotencia: si ya fue aceptada, retornar información existente sin duplicar contrato
      if (
        cotizacion.estado === EstadoCotizacion.ACEPTADA ||
        cotizacion.estado === EstadoCotizacion.CONVERTIDA_A_CONTRATO
      ) {
        const existingContract = await tx.contrato.findFirst({
          where: { cotizacionId: cotizacion.id },
        });

        return {
          success: true,
          message: 'La cotización ya fue aceptada previamente.',
          idempotent: true,
          data: {
            cotizacionId: cotizacion.id,
            contratoId: existingContract?.id || null,
            codigoContrato: existingContract?.codigo || null,
            estado: cotizacion.estado,
          },
          contract: existingContract
            ? {
                id: existingContract.id,
                codigo: existingContract.codigo,
                estado: existingContract.estado,
              }
            : null,
        };
      }

      const estadosAceptables: EstadoCotizacion[] = [
        EstadoCotizacion.ENVIADA,
        EstadoCotizacion.VISTA,
      ];

      if (!estadosAceptables.includes(cotizacion.estado)) {
        throw new BadRequestException(
          `La cotización no puede ser aceptada en su estado actual (${cotizacion.estado}). Solo cotizaciones en estado ENVIADA o VISTA pueden ser aceptadas en nombre del cliente.`,
        );
      }

      const now = new Date();
      if (cotizacion.fechaVence && now > new Date(cotizacion.fechaVence)) {
        throw new BadRequestException(
          'La cotización ha expirado. Por favor actualice la fecha de vencimiento o cree una nueva versión antes de aceptarla.',
        );
      }

      return this.executeAcceptAndCreateContract(tx, cotizacion, {
        modo: 'EN_NOMBRE_DEL_CLIENTE',
        usuarioId,
        medioConfirmacion: dto?.medioConfirmacion || 'CONFIRMACION_DIRECTA',
        notas: dto?.notas,
        ip: context?.ip,
        userAgent: context?.userAgent,
        requestId: context?.requestId,
      });
    });
  }

  async confirmExternalAvailability(
    id: string,
    empresaId: string,
    usuarioId: string,
    dto?: ConfirmExternalAvailabilityDto,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    assertEmpresaId(empresaId);
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE id = ${id} FOR UPDATE`;

      const cotizacion = await tx.cotizacion.findFirst({
        where: {
          id,
          OR: [{ empresaId }, { cliente: { empresaId } }],
        },
        include: {
          cliente: true,
          items: {
            include: { equipo: true },
          },
        },
      });

      if (!cotizacion) {
        throw new NotFoundException('Cotización no encontrada.');
      }

      const roles = (user?.roles || []).map((r) =>
        typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '',
      );
      const canConfirmAny = roles.some((r) =>
        ['ADMIN', 'GERENTE', 'OPERACIONES', 'INVENTARIO'].includes(r),
      );
      if (!canConfirmAny) {
        this.assertAdvisorOwnership(
          cotizacion,
          user,
          'confirmar disponibilidad externa de',
        );
      }

      const externalItems = (cotizacion.items || []).filter(
        (it: any) => Boolean(it.requiereRentaExterna),
      );
      if (externalItems.length === 0) {
        throw new BadRequestException(
          'Esta cotización no tiene equipos pendientes de renta externa.',
        );
      }

      const targetSpecs: ConfirmExternalItemDto[] =
        dto?.items && dto.items.length > 0
          ? dto.items
          : externalItems
              .filter((it: any) => !it.disponibilidadExternaConfirmada)
              .map((it: any) => ({
                itemId: it.id,
                proveedorId: dto?.proveedorId,
                proveedorNombre: dto?.proveedorNombre,
                costoRentaExterna: dto?.costoRentaExterna,
                notas: dto?.notas,
              }));

      if (targetSpecs.length === 0) {
        return {
          success: true,
          message:
            'Todos los equipos de renta externa ya tenían disponibilidad confirmada.',
          data: cotizacion,
        };
      }

      const sucursalId = await resolveSucursalIdEnEmpresa(
        tx,
        cotizacion.sucursalId,
        empresaId,
      );
      const now = new Date();
      const confirmedItemsSummary: Array<{
        itemId: string;
        descripcion: string;
        proveedorNombre: string | null;
        equipoSustitutoId: string | null;
      }> = [];

      for (const spec of targetSpecs) {
        const line = externalItems.find((it: any) => it.id === spec.itemId);
        if (!line) {
          throw new NotFoundException(
            `La línea de cotización ${spec.itemId} no pertenece a esta cotización o no requiere renta externa.`,
          );
        }

        let proveedorId = spec.proveedorId || dto?.proveedorId || null;
        let proveedorNombre =
          spec.proveedorNombre?.trim() || dto?.proveedorNombre?.trim() || null;

        if (proveedorId && tx.proveedor?.findFirst) {
          const prov = await tx.proveedor.findFirst({
            where: { id: proveedorId, empresaId },
          });
          if (!prov) {
            throw new NotFoundException(
              'El proveedor especificado no existe en la empresa.',
            );
          }
          proveedorNombre = prov.nombre;
        }

        const costoExterno =
          spec.costoRentaExterna !== undefined
            ? spec.costoRentaExterna
            : dto?.costoRentaExterna;
        const notas = spec.notas?.trim() || dto?.notas?.trim() || null;
        let equipoSustitutoId: string | null =
          spec.equipoSustitutoId || (line as any).equipoSustitutoId || null;

        if (equipoSustitutoId) {
          const sustituto = await tx.equipo.findFirst({
            where: { id: equipoSustitutoId, empresaId },
          });
          if (!sustituto) {
            throw new NotFoundException(
              'El equipo sustituto seleccionado no existe en la empresa.',
            );
          }
          const cantReq = Number(line.cantidad || 1);
          if (
            sustituto.cantidadDisponible < cantReq ||
            (sustituto.tipoControl === TipoControlEquipo.SERIALIZADO &&
              sustituto.estado !== EstadoEquipo.DISPONIBLE)
          ) {
            throw new BadRequestException(
              `El equipo sustituto ${sustituto.descripcion || sustituto.modelo} no cuenta con suficiente existencia disponible (${sustituto.cantidadDisponible}).`,
            );
          }
          if (!proveedorNombre && sustituto.proveedorNombre) {
            proveedorNombre = sustituto.proveedorNombre;
          }
        } else if (line.equipoId) {
          const orig = await tx.equipo.findFirst({
            where: { id: line.equipoId, empresaId },
          });
          const cantReq = Number(line.cantidad || 1);
          const origDisponibleAhora =
            Boolean(orig) &&
            !spec.crearEquipoProveedor &&
            orig!.cantidadDisponible >= cantReq &&
            (orig!.tipoControl !== TipoControlEquipo.SERIALIZADO ||
              orig!.estado === EstadoEquipo.DISPONIBLE);

          if (!origDisponibleAhora) {
            if (!proveedorNombre) {
              throw new BadRequestException(
                `El equipo "${line.descripcion}" sigue sin existencia en flota propia. Indique el nombre o proveedor de la renta externa (o seleccione un equipo sustituto disponible) para confirmar disponibilidad.`,
              );
            }
            if (orig && tx.equipo?.create) {
              const shortTag = randomUUID().slice(0, 6).toUpperCase();
              const extEquipo = await tx.equipo.create({
                data: {
                  empresaId,
                  sucursalId,
                  productoId: orig.productoId,
                  categoriaId: orig.categoriaId,
                  subcategoriaId: orig.subcategoriaId,
                  marcaId: orig.marcaId,
                  codigo: `${orig.codigo || 'EXT'}-PROV-${shortTag}`,
                  modelo: orig.modelo,
                  numeroSerie: null,
                  tipoControl:
                    cantReq > 1
                      ? TipoControlEquipo.POR_CANTIDAD
                      : TipoControlEquipo.SERIALIZADO,
                  descripcion: `${orig.descripcion || orig.modelo} (Renta externa: ${proveedorNombre})`,
                  estado: EstadoEquipo.DISPONIBLE,
                  cantidadTotal: cantReq,
                  cantidadDisponible: cantReq,
                  precioRentaDia: orig.precioRentaDia,
                  precioRentaHora: orig.precioRentaHora,
                  precioDiaB: orig.precioDiaB,
                  precioDiaC: orig.precioDiaC,
                  precioHoraB: orig.precioHoraB,
                  precioHoraC: orig.precioHoraC,
                  minimoHoras: orig.minimoHoras,
                  modalidadRenta: orig.modalidadRenta,
                  origenEquipo: OrigenEquipo.PROVEEDOR,
                  proveedorId,
                  proveedorNombre,
                  precioProveedor:
                    costoExterno !== undefined ? costoExterno : null,
                  disponibleParaRenta: true,
                },
              });
              equipoSustitutoId = extEquipo.id;
            }
          }
        }

        await tx.detalleCotizacion.update({
          where: { id: line.id },
          data: {
            disponibilidadExternaConfirmada: true,
            proveedorExternoNombre:
              proveedorNombre || 'Flota propia liberada',
            costoRentaExterna:
              costoExterno !== undefined ? costoExterno : undefined,
            fechaConfirmacionDisponibilidad: now,
            confirmadoPorId: usuarioId || null,
            notasRentaExterna: notas ?? (line as any).notasRentaExterna ?? null,
            equipoSustitutoId,
          },
        });

        confirmedItemsSummary.push({
          itemId: line.id,
          descripcion: line.descripcion,
          proveedorNombre: proveedorNombre || 'Flota propia liberada',
          equipoSustitutoId,
        });
      }

      const updated = await tx.cotizacion.findUnique({
        where: { id: cotizacion.id },
        include: {
          cliente: true,
          asesor: {
            select: { id: true, nombre: true, apellido: true, email: true },
          },
          items: { include: { equipo: true } },
          contratos: true,
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId || null,
        accion: 'COTIZACION_DISPONIBILIDAD_EXTERNA_CONFIRMADA',
        entidadTipo: 'COTIZACION',
        entidadId: cotizacion.id,
        detalles: {
          numeroCotizacion: cotizacion.numeroCotizacion,
          itemsConfirmados: confirmedItemsSummary,
        },
      });

      return {
        success: true,
        message:
          'Disponibilidad confirmada. La cotización ya está lista para formalizar contrato.',
        data: updated,
      };
    });
  }

  private async executeAcceptAndCreateContract(
    tx: Prisma.TransactionClient,
    cotizacion: any,
    options: {
      modo: 'PUBLICO' | 'EN_NOMBRE_DEL_CLIENTE';
      usuarioId?: string;
      medioConfirmacion?: string;
      notas?: string;
      ip?: string;
      userAgent?: string;
      requestId?: string;
    },
  ) {
    // Bloqueo estricto: si la cotización tiene equipos en renta externa sin confirmar disponibilidad,
    // NO se puede formalizar contrato hasta confirmar existencia o subarriendo con proveedor.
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
        `No se puede generar el contrato porque hay equipos pendientes de renta externa / confirmación de disponibilidad: ${nombres}. Confirma primero que ya hay existencia o renta externa con proveedor.`,
      );
    }

    const now = new Date();
    let vendedorIdToSet = cotizacion.vendedorId;
    if (!vendedorIdToSet && cotizacion.asesorId && tx.vendedor?.findFirst) {
      const vend = await tx.vendedor.findFirst({
        where: {
          empresaId: cotizacion.empresaId,
          OR: [{ usuarioId: cotizacion.asesorId }, { id: cotizacion.asesorId }],
        },
      });
      if (vend) vendedorIdToSet = vend.id;
    }

    // Transición a ACEPTADA
    await tx.cotizacion.update({
      where: { id: cotizacion.id },
      data: {
        estado: EstadoCotizacion.ACEPTADA,
        fechaAceptacion: now,
        ...(vendedorIdToSet ? { vendedorId: vendedorIdToSet } : {}),
      },
    });

    // Creación del Contrato y Reservas
    const empId = cotizacion.empresaId;
    if (!empId) {
      throw new BadRequestException(
        'La cotización no tiene una empresa asignada.',
      );
    }
    let sucursalId = cotizacion.sucursalId;
    if (sucursalId) {
      await assertSucursalEnEmpresa(tx, sucursalId, empId);
    } else {
      const firstSuc = await tx.sucursal.findFirst({
        where: { empresaId: empId },
      });
      sucursalId = firstSuc?.id || null;
    }
    if (!sucursalId) {
      throw new BadRequestException(
        'No existe una sucursal disponible para generar el contrato.',
      );
    }

    const existingContract = await tx.contrato.findFirst({
      where: { cotizacionId: cotizacion.id },
    });
    if (existingContract) {
      return {
        success: true,
        message: 'La cotización ya tiene un contrato formalizado.',
        idempotent: true,
        data: {
          cotizacionId: cotizacion.id,
          contratoId: existingContract.id,
          codigoContrato: existingContract.codigo,
          estado: EstadoCotizacion.ACEPTADA,
        },
      };
    }

    // El UPSERT atomico de la secuencia (numbering.util) ya serializa los codigos.
    const codigoContrato = await nextContractCode(tx, undefined, empId, sucursalId);

    const fechaInicio = cotizacion.fechaInicioRenta
      ? new Date(cotizacion.fechaInicioRenta)
      : new Date();
    // HORA: dias/horas son horas totales -> horas/24 (techo); tope 3650 dias.
    const maxDias = duracionContratoDias(
      cotizacion.items,
      cotizacion.validezDias,
    );
    const fechaFin = cotizacion.fechaFinRenta
      ? new Date(cotizacion.fechaFinRenta)
      : new Date(
          fechaInicio.getTime() +
            (maxDias > 0 ? maxDias : 30) * 24 * 60 * 60 * 1000,
        );

    let contractItems: Prisma.DetalleContratoCreateWithoutContratoInput[] = [];
    const itemsWithEquipment = (cotizacion.items || [])
      .filter((item: any) => item.equipoSustitutoId || item.equipoId)
      .map((item: any) =>
        item.equipoSustitutoId
          ? { ...item, equipoId: item.equipoSustitutoId }
          : item,
      );

    if (itemsWithEquipment.length > 0) {
      contractItems = await resolveQuotationEquipment(
        tx,
        itemsWithEquipment,
        empId,
        sucursalId,
      );
    }

    const uniqueEquipoIds = [
      ...new Set(
        contractItems
          .map((item) => item.equipo?.connect?.id)
          .filter((eqId): eqId is string => Boolean(eqId)),
      ),
    ];

    const cantidadesSolicitadas = new Map<string, number>();
    let equiposById = new Map<string, Equipo>();
    if (uniqueEquipoIds.length > 0) {
      for (const eqId of uniqueEquipoIds) {
        await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${eqId} FOR UPDATE`;
      }

      const equipos = await tx.equipo.findMany({
        where: {
          id: { in: uniqueEquipoIds },
          empresaId: empId,
        },
      });
      equiposById = new Map(equipos.map((equipo) => [equipo.id, equipo]));

      for (const cItem of contractItems) {
        const eqId = cItem.equipo?.connect?.id;
        if (!eqId) continue;
        const equipo = equiposById.get(eqId);
        if (!equipo) {
          throw new NotFoundException(`El equipo ${eqId} no fue encontrado.`);
        }
        assertPromovibleParaRenta(equipo);
        const cantidad = Number(cItem.cantidad ?? 1);
        if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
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
        const solicitada = (cantidadesSolicitadas.get(eqId) ?? 0) + cantidad;
        if (equipo.cantidadDisponible < solicitada) {
          throw new BadRequestException(
            `Stock insuficiente para ${equipo.descripcion || equipo.modelo}. Disponible: ${equipo.cantidadDisponible}`,
          );
        }
        cantidadesSolicitadas.set(eqId, solicitada);
      }
    }

    let condicionesContrato =
      cotizacion.condiciones ||
      'Contrato generado por aceptación de cotización.';
    if (options.modo === 'EN_NOMBRE_DEL_CLIENTE') {
      const detalleMedio = options.medioConfirmacion
        ? ` (${options.medioConfirmacion})`
        : '';
      const detalleNotas = options.notas ? `: ${options.notas}` : '';
      condicionesContrato += `\n[Aceptada internamente en nombre del cliente${detalleMedio}${detalleNotas}]`;
    }

    const contratoCreado = await tx.contrato.create({
      data: {
        sucursalId,
        clienteId: cotizacion.clienteId,
        cotizacionId: cotizacion.id,
        codigo: codigoContrato,
        fechaInicio,
        fechaFin,
        estado: EstadoContrato.SIN_ABRIR,
        depositoGarantia: cotizacion.depositoGarantia ?? 0.0,
        condiciones: condicionesContrato,
        items: {
          create: contractItems,
        },
      },
      include: {
        items: true,
      },
    });

    // Crear reservas e impactar stock
    for (const [equipoId, cantidad] of cantidadesSolicitadas.entries()) {
      const equipo = equiposById.get(equipoId)!;
      await tx.reserva.create({
        data: {
          contratoId: contratoCreado.id,
          equipoId,
          fechaInicio,
          fechaFin,
          estado: EstadoReserva.CONFIRMADA,
        },
      });
      await tx.equipo.update({
        where: { id: equipoId },
        data:
          equipo.tipoControl === TipoControlEquipo.SERIALIZADO
            ? { estado: EstadoEquipo.RESERVADO, cantidadDisponible: 0 }
            : { cantidadDisponible: equipo.cantidadDisponible - cantidad },
      });
    }

    // Registro forense en auditoría
    if (empId) {
      await tx.auditoria.create({
        data: {
          empresaId: empId,
          usuarioId: options.usuarioId || null,
          accion: 'COTIZACION_ACEPTADA',
          entidadTipo: 'COTIZACION',
          entidadId: cotizacion.id,
          detalles: JSON.stringify({
            numeroCotizacion: cotizacion.numeroCotizacion,
            version: cotizacion.version,
            contratoId: contratoCreado?.id,
            codigoContrato: contratoCreado.codigo,
            modo: options.modo,
            aceptadaPor: options.modo === 'PUBLICO' ? 'CLIENTE' : 'BM_EN_NOMBRE',
            medioConfirmacion: options.medioConfirmacion,
            notas: options.notas,
          }),
          ipDireccion: options.ip || '127.0.0.1',
          userAgent:
            options.userAgent ||
            (options.modo === 'PUBLICO' ? 'Public Portal' : 'ERP Internal'),
          requestId: options.requestId || null,
        },
      });
    }

    return {
      success: true,
      message:
        options.modo === 'EN_NOMBRE_DEL_CLIENTE'
          ? 'Cotización aceptada en nombre del cliente y contrato generado con éxito.'
          : 'Cotización aceptada con éxito y contrato generado.',
      data: {
        cotizacionId: cotizacion.id,
        contratoId: contratoCreado.id,
        codigoContrato: contratoCreado.codigo,
        estado: EstadoCotizacion.ACEPTADA,
      },
      contract: {
        id: contratoCreado.id,
        codigo: contratoCreado.codigo,
        estado: contratoCreado.estado,
      },
    };
  }

  async rejectPublic(
    tokenPublico: string,
    motivo: string,
    context?: { ip?: string; userAgent?: string; requestId?: string },
  ) {
    if (!motivo || typeof motivo !== 'string' || motivo.trim().length < 5) {
      throw new BadRequestException(
        'El motivo de rechazo es obligatorio y debe tener al menos 5 caracteres.',
      );
    }
    const cleanMotivo = motivo.trim();

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE "token_publico" = ${tokenPublico} FOR UPDATE`;

      const cotizacion = await tx.cotizacion.findUnique({
        where: { tokenPublico },
        include: {
          items: true,
          cliente: true,
        },
      });

      if (!cotizacion) {
        throw new NotFoundException(
          'Cotización no encontrada o enlace inválido.',
        );
      }

      // Idempotencia: si ya está rechazada, devolver la siguiente versión existente
      if (cotizacion.estado === EstadoCotizacion.RECHAZADA) {
        const nextVer = await tx.cotizacion.findFirst({
          where: {
            empresaId: cotizacion.empresaId,
            numeroCotizacion: cotizacion.numeroCotizacion,
            version: cotizacion.version + 1,
          },
        });
        return {
          success: true,
          message: 'La cotización ya fue rechazada previamente.',
          idempotent: true,
          data: {
            cotizacionId: cotizacion.id,
            nuevaVersionId: nextVer?.id || null,
            nuevaVersion: cotizacion.version + 1,
          },
          nextVersion: nextVer
            ? { id: nextVer.id, version: nextVer.version }
            : null,
        };
      }

      if (cotizacion.tokenPublicoRevocado) {
        throw new UnauthorizedException(
          'El enlace público de esta cotización ha sido revocado.',
        );
      }
      if (new Date() > new Date(cotizacion.fechaVence)) {
        throw new UnauthorizedException('La cotización ha expirado.');
      }

      if (
        cotizacion.estado !== EstadoCotizacion.ENVIADA &&
        cotizacion.estado !== EstadoCotizacion.VISTA
      ) {
        throw new BadRequestException(
          `La cotización no puede ser rechazada en su estado actual (${cotizacion.estado}).`,
        );
      }

      // 1. Marcar la versión actual como RECHAZADA, revocar token y registrar motivo
      await tx.cotizacion.update({
        where: { id: cotizacion.id },
        data: {
          estado: EstadoCotizacion.RECHAZADA,
          motivoRechazo: cleanMotivo,
          tokenPublicoRevocado: true,
        },
      });

      // 2. Crear versión + 1 en estado PENDIENTE editable para "Devueltas"
      const nextVersionNumber = cotizacion.version + 1;
      const nuevaVersion = await tx.cotizacion.create({
        data: {
          empresaId: cotizacion.empresaId,
          sucursalId: cotizacion.sucursalId,
          numeroCotizacion: cotizacion.numeroCotizacion,
          version: nextVersionNumber,
          clienteId: cotizacion.clienteId,
          proyecto: cotizacion.proyecto,
          atencion: cotizacion.atencion,
          telefono: cotizacion.telefono,
          email: cotizacion.email,
          referencia: cotizacion.referencia,
          asesorId: cotizacion.asesorId,
          estado: EstadoCotizacion.PENDIENTE,
          fechaEmision: new Date(),
          fechaVence: new Date(
            Date.now() + (cotizacion.validezDias || 15) * 24 * 60 * 60 * 1000,
          ),
          validezDias: cotizacion.validezDias || 15,
          fechaInicioRenta: cotizacion.fechaInicioRenta,
          fechaFinRenta: cotizacion.fechaFinRenta,
          subtotal: cotizacion.subtotal,
          descuento: cotizacion.descuento,
          aplicaIva: cotizacion.aplicaIva ?? true,
          iva: cotizacion.iva,
          total: cotizacion.total,
          depositoGarantia: cotizacion.depositoGarantia,
          condiciones: cotizacion.condiciones,
          notasRevision: `Versión derivada del rechazo de v${cotizacion.version}: ${cleanMotivo}`,
          motivoRechazo: cleanMotivo,
          tokenPublico: randomUUID(),
          tokenPublicoRevocado: false,
          items: {
            create: (cotizacion.items || []).map((it) => ({
              productoId: it.productoId,
              equipoId: it.equipoId,
              descripcion: it.descripcion,
              tipoCobro: it.tipoCobro,
              cantidad: it.cantidad,
              dias: it.dias,
              horas: it.horas,
              precioUnitario: it.precioUnitario,
              descuento: it.descuento,
              subtotal: it.subtotal,
              ...((it as any).requiereRentaExterna
                ? {
                    requiereRentaExterna: true,
                    disponibilidadExternaConfirmada: Boolean(
                      (it as any).disponibilidadExternaConfirmada,
                    ),
                    proveedorExternoNombre:
                      (it as any).proveedorExternoNombre ?? null,
                    costoRentaExterna: (it as any).costoRentaExterna ?? null,
                    notasRentaExterna: (it as any).notasRentaExterna ?? null,
                    equipoSustitutoId: (it as any).equipoSustitutoId ?? null,
                  }
                : {}),
            })),
          },
        },
      });

      // 3. Auditoría forense dentro de la misma transacción
      if (cotizacion.empresaId) {
        await tx.auditoria.create({
          data: {
            empresaId: cotizacion.empresaId,
            accion: 'COTIZACION_RECHAZADA',
            entidadTipo: 'COTIZACION',
            entidadId: cotizacion.id,
            detalles: JSON.stringify({
              numeroCotizacion: cotizacion.numeroCotizacion,
              versionRechazada: cotizacion.version,
              nuevaVersion: nextVersionNumber,
              motivo: cleanMotivo,
            }),
            ipDireccion: context?.ip || '127.0.0.1',
            userAgent: context?.userAgent || 'Public Portal',
            requestId: context?.requestId || null,
          },
        });
      }

      return {
        success: true,
        message: `Cotización rechazada. Se ha generado la versión ${nextVersionNumber} para revisión y ajustes.`,
        data: {
          cotizacionId: cotizacion.id,
          nuevaVersionId: nuevaVersion.id,
          nuevaVersion: nextVersionNumber,
        },
        nextVersion: { id: nuevaVersion.id, version: nuevaVersion.version },
      };
    });
  }

  async cancelQuotation(
    id: string,
    empresaId: string,
    motivo: string,
    usuarioId?: string,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
    context?: { ip?: string; userAgent?: string; requestId?: string },
  ) {
    assertEmpresaId(empresaId);
    if (!motivo || typeof motivo !== 'string' || motivo.trim().length < 5) {
      throw new BadRequestException(
        'El motivo de cancelación es obligatorio y debe tener al menos 5 caracteres.',
      );
    }
    const cleanMotivo = motivo.trim();

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE id = ${id} FOR UPDATE`;

      const cotizacion = await tx.cotizacion.findFirst({
        where: {
          id,
          OR: [{ empresaId }, { cliente: { empresaId } }],
        },
        include: {
          cliente: true,
          facturas: true,
          contratos: {
            include: {
              items: true,
              despachos: true,
              facturas: true,
              reservas: {
                include: { equipo: true },
              },
            },
          },
        },
      });

      if (!cotizacion) {
        throw new NotFoundException('Cotización no encontrada.');
      }

      this.assertAdvisorOwnership(cotizacion, user, 'cancelar');

      if (cotizacion.estado === EstadoCotizacion.CANCELADA) {
        return {
          success: true,
          idempotent: true,
          message: 'La cotización ya se encontraba cancelada.',
          data: cotizacion,
          contratosCancelados: [],
        };
      }

      if (cotizacion.estado === EstadoCotizacion.FACTURADA) {
        throw new BadRequestException(
          'No se puede cancelar una cotización que ya fue facturada.',
        );
      }

      const estadosCancelables: EstadoCotizacion[] = [
        EstadoCotizacion.PENDIENTE,
        EstadoCotizacion.ENVIADA,
        EstadoCotizacion.VISTA,
        EstadoCotizacion.ACEPTADA,
        EstadoCotizacion.CONVERTIDA_A_CONTRATO,
      ];

      if (!estadosCancelables.includes(cotizacion.estado)) {
        throw new BadRequestException(
          `Solo se pueden cancelar cotizaciones después de ser aprobadas o aceptadas. Estado actual: ${cotizacion.estado}.`,
        );
      }

      // Verificar que no existan facturas activas ligadas directamente a la cotización
      const facturasActivasCot = (cotizacion.facturas || []).filter(
        (f) => f.estado !== EstadoFactura.CANCELADA,
      );
      if (facturasActivasCot.length > 0) {
        throw new BadRequestException(
          'No se puede cancelar la cotización porque ya tiene facturas emitidas activas. Anula primero las facturas en Facturación.',
        );
      }

      const contratosCancelados: string[] = [];

      // Si ya tenía contrato(s) generados, validar y cancelar atómicamente liberando equipos reservados
      for (const contrato of cotizacion.contratos || []) {
        if (contrato.estado === EstadoContrato.CANCELADO) continue;

        if (contrato.estado === EstadoContrato.FINALIZADO) {
          throw new BadRequestException(
            `No se puede cancelar la cotización porque el contrato asociado (${contrato.codigo}) ya fue finalizado.`,
          );
        }

        if (contrato.despachos && contrato.despachos.length > 0) {
          throw new BadRequestException(
            `No se puede cancelar la cotización porque el contrato asociado (${contrato.codigo}) ya tiene despachos ejecutados. Procesa primero la devolución de equipos.`,
          );
        }

        const facturasActivasCtr = (contrato.facturas || []).filter(
          (f) => f.estado !== EstadoFactura.CANCELADA,
        );
        if (facturasActivasCtr.length > 0) {
          throw new BadRequestException(
            `No se puede cancelar la cotización porque el contrato asociado (${contrato.codigo}) ya tiene facturas emitidas activas.`,
          );
        }

        const reservasActivas = (contrato.reservas || []).filter(
          (r) =>
            r.estado === EstadoReserva.CONFIRMADA ||
            r.estado === EstadoReserva.PENDIENTE,
        );

        for (const res of reservasActivas) {
          await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${res.equipoId} FOR UPDATE`;
          const equipoActual = await tx.equipo.findUnique({
            where: { id: res.equipoId },
          });

          if (equipoActual) {
            if (equipoActual.tipoControl === TipoControlEquipo.SERIALIZADO) {
              await tx.equipo.update({
                where: { id: res.equipoId },
                data: {
                  cantidadDisponible: 1,
                  estado: EstadoEquipo.DISPONIBLE,
                },
              });
            } else {
              const itemContrato = (contrato.items || []).find(
                (it) => it.equipoId === res.equipoId,
              );
              const cant = itemContrato ? Number(itemContrato.cantidad) : 1;
              const nuevaDisp = Math.min(
                equipoActual.cantidadTotal,
                equipoActual.cantidadDisponible + cant,
              );
              await tx.equipo.update({
                where: { id: res.equipoId },
                data: {
                  cantidadDisponible: nuevaDisp,
                  estado:
                    nuevaDisp > 0
                      ? EstadoEquipo.DISPONIBLE
                      : equipoActual.estado,
                },
              });
            }
          }

          await tx.reserva.update({
            where: { id: res.id },
            data: { estado: EstadoReserva.CANCELADA },
          });
        }

        if (tx.solicitudDespacho?.updateMany) {
          await tx.solicitudDespacho.updateMany({
            where: { contratoId: contrato.id, estado: 'PENDIENTE' },
            data: { estado: 'CANCELADA' },
          });
        }

        if (tx.corteFacturacion?.updateMany) {
          await tx.corteFacturacion.updateMany({
            where: {
              contratoId: contrato.id,
              estado: EstadoCorteFacturacion.PENDIENTE,
            },
            data: { estado: EstadoCorteFacturacion.ANULADO },
          });
        }

        const notaCancelacion = `[Contrato cancelado por cancelación de cotización ${cotizacion.numeroCotizacion}: ${cleanMotivo}]`;
        await tx.contrato.update({
          where: { id: contrato.id },
          data: {
            estado: EstadoContrato.CANCELADO,
            condiciones: contrato.condiciones
              ? `${contrato.condiciones}\n${notaCancelacion}`
              : notaCancelacion,
          },
        });

        contratosCancelados.push(contrato.codigo);

        await recordAuditInTx(tx, {
          empresaId,
          usuarioId: usuarioId || null,
          accion: 'CONTRATO_CANCELADO',
          entidadTipo: 'CONTRATO',
          entidadId: contrato.id,
          detalles: {
            codigo: contrato.codigo,
            origen: 'CANCELACION_COTIZACION',
            cotizacionId: cotizacion.id,
            numeroCotizacion: cotizacion.numeroCotizacion,
            motivo: cleanMotivo,
          },
        });
      }

      const updated = await tx.cotizacion.update({
        where: { id: cotizacion.id },
        data: {
          estado: EstadoCotizacion.CANCELADA,
          tokenPublicoRevocado: true,
          motivoRechazo: cleanMotivo,
          notasRevision: null,
        },
        include: {
          cliente: true,
          asesor: {
            select: { id: true, nombre: true, apellido: true, email: true },
          },
          items: { include: { equipo: true } },
          contratos: true,
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId || null,
        accion: 'COTIZACION_CANCELADA',
        entidadTipo: 'COTIZACION',
        entidadId: cotizacion.id,
        detalles: {
          numeroCotizacion: cotizacion.numeroCotizacion,
          version: cotizacion.version,
          estadoAnterior: cotizacion.estado,
          motivo: cleanMotivo,
          contratosCancelados,
          ip: context?.ip || null,
          userAgent: context?.userAgent || null,
          requestId: context?.requestId || null,
        },
      });

      const msgContrato =
        contratosCancelados.length > 0
          ? ` El contrato asociado (${contratosCancelados.join(', ')}) fue cancelado y los equipos reservados quedaron disponibles nuevamente.`
          : '';

      return {
        success: true,
        message: `Cotización ${cotizacion.numeroCotizacion} cancelada con éxito.${msgContrato}`,
        data: updated,
        contratosCancelados,
      };
    });
  }

  async revokePublicToken(
    id: string,
    empresaId: string,
    usuarioId?: string,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    const cotizacion = await this.prisma.cotizacion.findFirst({
      where: { id, empresaId },
      include: { cliente: true },
    });
    if (!cotizacion) {
      throw new NotFoundException(`Cotización con ID: ${id} no encontrada`);
    }

    this.assertAdvisorOwnership(cotizacion, user, 'revocar enlace público de');

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.cotizacion.update({
        where: { id },
        data: { tokenPublicoRevocado: true },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId || null,
        accion: 'COTIZACION_TOKEN_PUBLICO_REVOCADO',
        entidadTipo: 'COTIZACION',
        entidadId: id,
        detalles: {
          numeroCotizacion: cotizacion.numeroCotizacion,
          tokenPublicoRevocado: true,
        },
      });
    });

    return {
      success: true,
      message: 'Enlace público revocado con éxito',
    };
  }

  async rotatePublicToken(
    id: string,
    empresaId: string,
    usuarioId?: string,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    const cotizacion = await this.prisma.cotizacion.findFirst({
      where: { id, empresaId },
      include: { cliente: true },
    });
    if (!cotizacion) {
      throw new NotFoundException(`Cotización con ID: ${id} no encontrada`);
    }

    this.assertAdvisorOwnership(cotizacion, user, 'rotar enlace público de');

    const nuevoToken = crypto.randomUUID();
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.cotizacion.update({
        where: { id },
        data: {
          tokenPublico: nuevoToken,
          tokenPublicoRevocado: false,
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId || null,
        accion: 'COTIZACION_TOKEN_PUBLICO_ROTADO',
        entidadTipo: 'COTIZACION',
        entidadId: id,
        detalles: {
          numeroCotizacion: cotizacion.numeroCotizacion,
          tokenRotado: true,
        },
      });
    });

    return {
      success: true,
      message: 'Enlace público rotado con éxito',
      tokenPublico: nuevoToken,
    };
  }

  private async assertPromocionEnEmpresa(
    tx: Prisma.TransactionClient,
    promocionId: string | null | undefined,
    empresaId: string,
  ) {
    if (!promocionId || !tx.promocion?.findFirst) return;
    const promocion = await tx.promocion.findFirst({
      where: { id: promocionId, empresaId },
      select: { id: true },
    });
    if (!promocion) {
      throw new BadRequestException('La promoción indicada no existe en la empresa.');
    }
  }

  /**
   * Estados que el personal puede fijar manualmente por PATCH. ENVIADA, VISTA,
   * ACEPTADA, CONVERTIDA_A_CONTRATO, FACTURADA, VENCIDA y CANCELADA solo se
   * alcanzan mediante sus flujos dedicados (envío, enlace público, contrato,
   * facturación, vencimiento y cancelación).
   */
  private assertInternalStateTransition(
    currentEstado: EstadoCotizacion,
    targetEstado: EstadoCotizacion | undefined,
    user?: {
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    if (!targetEstado || targetEstado === currentEstado) return;

    const terminal: EstadoCotizacion[] = [
      EstadoCotizacion.ACEPTADA,
      EstadoCotizacion.CONVERTIDA_A_CONTRATO,
      EstadoCotizacion.FACTURADA,
      EstadoCotizacion.CANCELADA,
    ];
    if (terminal.includes(currentEstado)) {
      throw new BadRequestException(
        `No se puede cambiar el estado de una cotización ${currentEstado}.`,
      );
    }

    const allowedTargets: EstadoCotizacion[] = [
      EstadoCotizacion.BORRADOR,
      EstadoCotizacion.PENDIENTE,
      EstadoCotizacion.EN_REVISION,
      EstadoCotizacion.RECHAZADA,
    ];
    if (!allowedTargets.includes(targetEstado)) {
      throw new BadRequestException(
        `El estado ${targetEstado} no puede asignarse manualmente; use el flujo correspondiente.`,
      );
    }

    if (targetEstado === EstadoCotizacion.RECHAZADA) {
      const roles = (user?.roles || []).map((r) =>
        String(typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '').toUpperCase(),
      );
      if (user && !roles.includes('ADMIN') && !roles.includes('GERENTE')) {
        throw new ForbiddenException(
          'Solo Gerencia o Administración pueden devolver una cotización.',
        );
      }
    }
  }

  async update(
    id: string,
    updateDto: UpdateQuotationDto,
    empresaId: string,
    usuarioId?: string,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    if (
      updateDto.estado === EstadoCotizacion.ACEPTADA ||
      updateDto.estado === EstadoCotizacion.CONVERTIDA_A_CONTRATO
    ) {
      throw new BadRequestException(
        'La aceptación y conversión a contrato solo pueden realizarse mediante el flujo público de consentimiento del cliente.',
      );
    }
    const existing = await this.findOne(id, empresaId, user);
    let previousEstado: EstadoCotizacion | undefined;

    const updated = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Bloqueo pesimista de fila en PostgreSQL para evitar aprobaciones simultáneas
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE id = ${id} FOR UPDATE`;

      const current = await tx.cotizacion.findUnique({
        where: { id },
        include: { contratos: true, items: true, cliente: true },
      });

      if (!current) {
        throw new NotFoundException(`Cotización con ID ${id} no encontrada`);
      }
      previousEstado = current.estado;

      this.assertAdvisorOwnership(current, user, 'modificar');
      this.assertInternalStateTransition(current.estado, updateDto.estado, user);

      if (updateDto.asesorId && user?.id) {
        const roles = (user.roles || []).map((r) =>
          typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '',
        );
        const isComercialOnly =
          roles.includes('COMERCIAL') &&
          !roles.includes('ADMIN') &&
          !roles.includes('GERENTE');
        if (isComercialOnly && updateDto.asesorId !== user.id) {
          throw new ForbiddenException(
            'No tienes permisos para reasignar la cotización a otro asesor.',
          );
        }
      }

      this.validateRentalPeriod(
        updateDto.fechaInicioRenta !== undefined ? updateDto.fechaInicioRenta : current.fechaInicioRenta,
        updateDto.fechaFinRenta !== undefined ? updateDto.fechaFinRenta : current.fechaFinRenta,
      );

      const targetClienteId = updateDto.clienteId || existing.clienteId;
      const targetCliente = await tx.cliente.findFirst({
        where: { id: targetClienteId, empresaId },
        select: { id: true, vendedorId: true, vendedor: true },
      });
      if (!targetCliente) {
        throw new NotFoundException(
          'El cliente no existe o no pertenece a tu empresa',
        );
      }

      let itemUpdateData:
        | Prisma.DetalleCotizacionUpdateManyWithoutCotizacionNestedInput
        | undefined = undefined;
      let subtotal: number = Number(current.subtotal);
      let descuento: number =
        updateDto.descuento !== undefined
          ? assertNonNegative(updateDto.descuento, 'descuento')
          : Number(current.descuento || 0);
      const aplicaIva: boolean =
        updateDto.aplicaIva !== undefined
          ? updateDto.aplicaIva
          : (current.aplicaIva ?? true);
      let iva: number = Number(current.iva);
      let total: number = Number(current.total);

      if (updateDto.items) {
        const startRenta =
          updateDto.fechaInicioRenta !== undefined
            ? updateDto.fechaInicioRenta
            : current.fechaInicioRenta;
        const endRenta =
          updateDto.fechaFinRenta !== undefined
            ? updateDto.fechaFinRenta
            : current.fechaFinRenta;

        await this.validateQuotationAvailability(
          tx,
          updateDto.items,
          empresaId,
          startRenta,
          endRenta,
          id,
        );

        await tx.detalleCotizacion.deleteMany({
          where: { cotizacionId: id },
        });

        const calculation = await this.processAndValidateQuotationItems(
          tx,
          updateDto.items,
          empresaId,
          descuento,
          false,
          usuarioId,
          current.items,
          aplicaIva,
        );
        subtotal = calculation.totals.subtotal;
        descuento = calculation.totals.descuento;
        iva = calculation.totals.iva;
        total = calculation.totals.total;

        const prevByEquipo = new Map<string, any>();
        for (const prevIt of current.items || []) {
          if (prevIt.equipoId && (prevIt as any).requiereRentaExterna) {
            prevByEquipo.set(prevIt.equipoId, prevIt);
          }
        }

        itemUpdateData = {
          create: calculation.processedItems.map((item) => {
            const prevExt = item.equipoId
              ? prevByEquipo.get(item.equipoId)
              : undefined;
            const keepConfirmed =
              Boolean(item.requiereRentaExterna) &&
              Boolean(prevExt?.disponibilidadExternaConfirmada) &&
              Number(prevExt?.cantidad || 0) >= Number(item.cantidad || 0);
            return {
              equipoId: item.equipoId ? item.equipoId : undefined,
              productoId: item.productoId ? item.productoId : undefined,
              descripcion: item.descripcion,
              tipoCobro: item.tipoCobro,
              cantidad: item.cantidad,
              dias: item.dias,
              horas: item.horas,
              precioUnitario: item.precioUnitario,
              nivelPrecio: item.nivelPrecio,
              descuento: item.descuento,
              subtotal: item.subtotal,
              ...(item.requiereRentaExterna
                ? {
                    requiereRentaExterna: true,
                    notasRentaExterna: item.notasRentaExterna ?? null,
                    ...(keepConfirmed
                      ? {
                          disponibilidadExternaConfirmada: true,
                          proveedorExternoNombre:
                            prevExt.proveedorExternoNombre ?? null,
                          costoRentaExterna: prevExt.costoRentaExterna ?? null,
                          fechaConfirmacionDisponibilidad:
                            prevExt.fechaConfirmacionDisponibilidad ?? null,
                          confirmadoPorId: prevExt.confirmadoPorId ?? null,
                          equipoSustitutoId: prevExt.equipoSustitutoId ?? null,
                        }
                      : {}),
                  }
                : {}),
            };
          }),
        };
      } else if (
        updateDto.descuento !== undefined ||
        updateDto.aplicaIva !== undefined
      ) {
        const hasItemDiscount = (current.items || []).some(
          (it) => Number(it.descuento || 0) > 0,
        );
        if (hasItemDiscount && descuento > 0) {
          throw new BadRequestException(
            'Incompatibilidad de descuentos: No se permite aplicar un descuento global si ya existen productos con descuento individual.',
          );
        }
        const calcTotals = calculateTotals(
          (current.items || []).map((it) => ({
            ...it,
            subtotal: Number(it.subtotal),
          })),
          descuento,
          aplicaIva ? DEFAULT_IVA_RATE : 0,
        );
        subtotal = calcTotals.subtotal;
        descuento = calcTotals.descuento;
        iva = calcTotals.iva;
        total = calcTotals.total;
      }

      if (!updateDto.items && (updateDto.fechaInicioRenta !== undefined || updateDto.fechaFinRenta !== undefined)) {
        const startRenta =
          updateDto.fechaInicioRenta !== undefined
            ? updateDto.fechaInicioRenta
            : current.fechaInicioRenta;
        const endRenta =
          updateDto.fechaFinRenta !== undefined
            ? updateDto.fechaFinRenta
            : current.fechaFinRenta;

        await this.validateQuotationAvailability(
          tx,
          current.items,
          empresaId,
          startRenta,
          endRenta,
          id,
        );
      }

      const effectiveAsesorId = await this.resolveAsesorId(
        tx,
        targetCliente,
        empresaId,
        updateDto.asesorId,
        usuarioId,
        existing.asesorId,
      );

      if (updateDto.promocionId) {
        await this.assertPromocionEnEmpresa(tx, updateDto.promocionId, empresaId);
      }

      let resolvedVendedorId: string | null | undefined = undefined;
      const targetAsesorId = effectiveAsesorId || existing.asesorId;
      if (targetAsesorId && !existing.vendedorId && tx.vendedor?.findFirst) {
        const vend = await tx.vendedor.findFirst({
          where: {
            empresaId,
            OR: [
              { usuarioId: targetAsesorId },
              { id: targetAsesorId },
            ],
          },
        });
        if (vend) resolvedVendedorId = vend.id;
      }

      const cotizacion = await tx.cotizacion.update({
        where: { id: existing.id },
        data: {
          estado: updateDto.estado,
          clienteId: updateDto.clienteId,
          proyecto: updateDto.proyecto,
          atencion: updateDto.atencion,
          telefono: updateDto.telefono,
          email: updateDto.email,
          referencia: updateDto.referencia,
          asesorId: effectiveAsesorId,
          ...(resolvedVendedorId ? { vendedorId: resolvedVendedorId } : {}),
          validezDias: updateDto.validezDias,
          fechaInicioRenta:
            updateDto.fechaInicioRenta !== undefined
              ? updateDto.fechaInicioRenta
                ? new Date(updateDto.fechaInicioRenta)
                : null
              : current.fechaInicioRenta,
          fechaFinRenta:
            updateDto.fechaFinRenta !== undefined
              ? updateDto.fechaFinRenta
                ? new Date(updateDto.fechaFinRenta)
                : null
              : current.fechaFinRenta,
          condiciones: updateDto.condiciones,
          notasRevision: updateDto.notasRevision,
          subtotal,
          descuento,
          aplicaIva,
          iva,
          total,
          depositoGarantia:
            updateDto.depositoGarantia !== undefined
              ? assertNonNegative(
                  updateDto.depositoGarantia,
                  'depositoGarantia',
                )
              : current.depositoGarantia,
          promocionId:
            updateDto.promocionId !== undefined
              ? updateDto.promocionId || null
              : current.promocionId,
          promocionNombre:
            updateDto.promocionNombre !== undefined
              ? updateDto.promocionNombre?.trim() || null
              : current.promocionNombre,
          descuentoPromocional:
            updateDto.descuentoPromocional !== undefined
              ? assertNonNegative(
                  updateDto.descuentoPromocional,
                  'descuentoPromocional',
                )
              : current.descuentoPromocional,
          items: itemUpdateData,
        },
        include: {
          items: {
            include: { equipo: true },
          },
          cliente: true,
        },
      });

      // Auto-generación de Contrato y Solicitud de Despacho si la cotización pasa a ACEPTADA
      if (updateDto.estado === EstadoCotizacion.ACEPTADA) {
        const existingContract = tx.contrato?.findFirst
          ? await tx.contrato.findFirst({
              where: { cotizacionId: cotizacion.id },
            })
          : null;

        if (!existingContract && tx.contrato?.create) {
          // Falla cerrado: nunca se omite el filtro por empresa.
          const empId = assertEmpresaId(
            cotizacion.empresaId || empresaId || existing.empresaId,
          );
          // La sucursal debe existir y ser de la empresa: nunca se inventa un id
          // (un id inventado rompia la FK de contratos en runtime y daba un 500).
          const sucursalId = await resolveSucursalIdEnEmpresa(
            tx,
            cotizacion.sucursalId || existing.sucursalId,
            empId,
          );

          const codigoContrato = await nextContractCode(tx, undefined, empId, sucursalId);

          const fechaInicio = cotizacion.fechaInicioRenta
            ? new Date(cotizacion.fechaInicioRenta)
            : new Date();
          const maxDias = duracionContratoDias(
            cotizacion.items,
            cotizacion.validezDias,
          );
          const fechaFinMinima = new Date(
            fechaInicio.getTime() +
              (maxDias > 0 ? maxDias : 30) * 24 * 60 * 60 * 1000,
          );
          const fechaFin = cotizacion.fechaFinRenta
            ? (new Date(cotizacion.fechaFinRenta).getTime() >= fechaFinMinima.getTime()
                ? new Date(cotizacion.fechaFinRenta)
                : fechaFinMinima)
            : fechaFinMinima;
          const depositoGarantia =
            cotizacion.depositoGarantia ?? existing.depositoGarantia ?? 0.0;
          const condiciones =
            cotizacion.condiciones ||
            existing.condiciones ||
            'Contrato estándar de arrendamiento de equipos.';

          let contractItems: Prisma.DetalleContratoCreateWithoutContratoInput[] =
            [];
          const itemsWithEquipment = (cotizacion.items || []).filter(
            (item) => item.equipoId,
          );
          if (itemsWithEquipment.length > 0 && tx.equipo) {
            contractItems = await resolveQuotationEquipment(
              tx,
              itemsWithEquipment,
              empId,
              sucursalId,
            );
          }

          const uniqueEquipoIds = [
            ...new Set(
              contractItems
                .map((item) => item.equipo?.connect?.id)
                .filter((eqId): eqId is string => Boolean(eqId)),
            ),
          ];
          const cantidadesSolicitadas = new Map<string, number>();
          let equiposById = new Map<string, Equipo>();

          if (uniqueEquipoIds.length > 0 && tx.equipo) {
            for (const eqId of uniqueEquipoIds) {
              await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${eqId} FOR UPDATE`;
            }

            const equipos = await tx.equipo.findMany({
              where: {
                id: { in: uniqueEquipoIds },
                empresaId: empId,
              },
            });
            equiposById = new Map(equipos.map((eq) => [eq.id, eq]));

            for (const cItem of contractItems) {
              const equipoId = (cItem.equipo as { connect?: { id?: string } })
                ?.connect?.id;
              if (!equipoId) continue;
              const equipo = equiposById.get(equipoId);
              if (!equipo) {
                throw new NotFoundException(
                  `El equipo ${equipoId} no fue encontrado.`,
                );
              }
              assertPromovibleParaRenta(equipo);
              const cantidad = Number(cItem.cantidad ?? 1);
              if (equipo.tipoControl === TipoControlEquipo.SERIALIZADO) {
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
          }

          const contrato = await tx.contrato.create({
            data: {
              codigo: codigoContrato,
              sucursalId,
              clienteId: cotizacion.clienteId,
              cotizacionId: cotizacion.id,
              fechaInicio,
              fechaFin,
              depositoGarantia,
              condiciones,
              estado: 'ACTIVO',
              items:
                contractItems.length > 0
                  ? {
                      create: contractItems,
                    }
                  : undefined,
            },
          });

          // Reservar inventario y registrar en Reserva
          if (contractItems.length > 0 && tx.reserva?.create) {
            for (const [
              equipoId,
              cantReservada,
            ] of cantidadesSolicitadas.entries()) {
              const equipo = equiposById.get(equipoId);
              if (equipo && tx.equipo?.update) {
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
          }

          // Generar cortes de facturación proyectados
          if (tx.corteFacturacion?.create) {
            const diffMs = fechaFin.getTime() - fechaInicio.getTime();
            const diffDias = Math.max(
              1,
              Math.ceil(diffMs / (1000 * 60 * 60 * 24)),
            );
            const periodoDias = 30;
            const cantidadCortes = Math.max(
              1,
              Math.ceil(diffDias / periodoDias),
            );
            const montoPorCorte =
              Math.round(
                ((Number(cotizacion.total) || 0) / cantidadCortes) * 100,
              ) / 100;
            let inicioPeriodo = new Date(fechaInicio);

            for (let i = 1; i <= cantidadCortes; i++) {
              const finPeriodo = new Date(
                inicioPeriodo.getTime() + periodoDias * 24 * 60 * 60 * 1000,
              );
              const fechaFinReal =
                finPeriodo > fechaFin ? fechaFin : finPeriodo;
              await tx.corteFacturacion.create({
                data: {
                  contratoId: contrato.id,
                  numeroCorte: i,
                  fechaInicio: inicioPeriodo,
                  fechaFin: fechaFinReal,
                  monto: montoPorCorte,
                  estado: EstadoCorteFacturacion.PENDIENTE,
                },
              });
              inicioPeriodo = new Date(
                fechaFinReal.getTime() + 24 * 60 * 60 * 1000,
              );
            }
          }

          // Generar automáticamente Solicitud de Despacho en Módulo de Operaciones
          if (tx.solicitudDespacho?.create) {
            const countDesp = tx.solicitudDespacho.count
              ? await tx.solicitudDespacho.count(
                  { where: { empresaId: empId } },
                )
              : 0;
            const codigoDesp = await nextDispatchRequestCode(tx, empId, countDesp, contrato.sucursalId);
            await tx.solicitudDespacho.create({
              data: {
                codigo: codigoDesp,
                empresaId: empId,
                sucursalId: contrato.sucursalId,
                contratoId: contrato.id,
                solicitadoPor: 'Sistema (Cotización Aprobada)',
                fechaProgramada: contrato.fechaInicio,
                direccionEntrega:
                  cotizacion.cliente?.direccion ||
                  'Dirección Registrada del Cliente',
                comentarios: `Despacho de equipos programado automáticamente desde cotización aprobada ${cotizacion.numeroCotizacion || cotizacion.id}`,
                estado: 'PENDIENTE',
              },
            });
          }
        }
      }

      if (cotizacion) {
        const accion = updateDto.estado
          ? `COTIZACION_ESTADO_${updateDto.estado}`
          : 'COTIZACION_ACTUALIZADA';
        await recordAuditInTx(tx, {
          empresaId: cotizacion.empresaId || empresaId,
          usuarioId: usuarioId || null,
          accion,
          entidadTipo: 'COTIZACION',
          entidadId: cotizacion.id,
          detalles: {
            numeroCotizacion: cotizacion.numeroCotizacion,
            estadoAnterior: current.estado,
            nuevoEstado: updateDto.estado || current.estado,
            total: cotizacion.total,
          },
        });
      }

      return cotizacion;
    });

    if (
      updated?.estado === EstadoCotizacion.EN_REVISION &&
      previousEstado !== EstadoCotizacion.EN_REVISION
    ) {
      void this.notifyPendingApprovalIfNeeded(
        updated,
        updated.asesorId,
        usuarioId,
        'Enviada a autorización',
      ).catch(() => undefined);
    }

    return updated;
  }

  async createNewVersion(
    id: string,
    empresaId: string,
    user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    const existing = await this.findOne(id, empresaId, user);
    this.assertAdvisorOwnership(existing, user, 'crear nueva versión de');
    const validez = existing.validezDias || 15;
    const fechaVence = new Date();
    fechaVence.setDate(fechaVence.getDate() + validez);

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const newVersion = await tx.cotizacion.create({
        data: {
          empresaId: existing.empresaId || empresaId,
          sucursalId: existing.sucursalId,
          numeroCotizacion: existing.numeroCotizacion,
          version: existing.version + 1,
          clienteId: existing.clienteId,
          proyecto: existing.proyecto,
          atencion: existing.atencion,
          telefono: existing.telefono,
          email: existing.email,
          referencia: existing.referencia,
          asesorId: existing.asesorId,
          validezDias: validez,
          fechaVence,
          fechaInicioRenta: existing.fechaInicioRenta,
          fechaFinRenta: existing.fechaFinRenta,
          condiciones: existing.condiciones,
          notasRevision: null,
          subtotal: existing.subtotal,
          descuento: existing.descuento,
          aplicaIva: existing.aplicaIva ?? true,
          iva: existing.iva,
          total: existing.total,
          depositoGarantia: existing.depositoGarantia,
          estado: EstadoCotizacion.BORRADOR,
          items: {
            create: existing.items.map((item) => ({
              equipoId: item.equipoId ? item.equipoId : undefined,
              productoId: item.productoId ? item.productoId : undefined,
              descripcion: item.descripcion,
              // Sin tipoCobro/horas una linea por hora volvia a POR_DIA al versionar
              // (default del schema) y, al aceptar, se facturaba como dias.
              tipoCobro: item.tipoCobro,
              cantidad: item.cantidad,
              dias: item.dias,
              horas: item.horas,
              precioUnitario: item.precioUnitario,
              nivelPrecio: item.nivelPrecio,
              descuento: item.descuento,
              subtotal: item.subtotal,
              requiereRentaExterna: Boolean((item as any).requiereRentaExterna),
              disponibilidadExternaConfirmada: Boolean(
                (item as any).disponibilidadExternaConfirmada,
              ),
              proveedorExternoNombre:
                (item as any).proveedorExternoNombre ?? null,
              costoRentaExterna: (item as any).costoRentaExterna ?? null,
              fechaConfirmacionDisponibilidad:
                (item as any).fechaConfirmacionDisponibilidad ?? null,
              confirmadoPorId: (item as any).confirmadoPorId ?? null,
              notasRentaExterna: (item as any).notasRentaExterna ?? null,
              equipoSustitutoId: (item as any).equipoSustitutoId ?? null,
            })),
          },
        },
        include: {
          items: {
            include: { equipo: true },
          },
          cliente: true,
        },
      });

      await tx.cotizacion.update({
        where: { id: existing.id },
        data: { estado: EstadoCotizacion.CANCELADA },
      });

      await recordAuditInTx(tx, {
        // Falla cerrado: nunca se audita con empresa vacia.
        empresaId: assertEmpresaId(
          newVersion.empresaId || existing.empresaId || empresaId,
        ),
        usuarioId: null,
        accion: 'COTIZACION_NUEVA_VERSION_CREADA',
        entidadTipo: 'COTIZACION',
        entidadId: newVersion.id,
        detalles: {
          numeroCotizacion: newVersion.numeroCotizacion,
          version: newVersion.version,
          versionAnteriorId: existing.id,
        },
      });

      return newVersion;
    });
  }

  async findVersionsByNumber(
    numeroCotizacion: string,
    empresaId: string,
    _user?: {
      id: string;
      roles?: Array<string | { nombre?: string; rol?: { nombre?: string } }>;
    },
  ) {
    assertEmpresaId(empresaId);
    const whereClause: Prisma.CotizacionWhereInput = {
      numeroCotizacion,
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    return this.prisma.cotizacion.findMany({
      where: whereClause,
      include: {
        cliente: true,
        asesor: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
        items: {
          include: { equipo: true },
        },
      },
      orderBy: { version: 'desc' },
    });
  }

  async getSalesRanking(empresaId: string, mes?: string) {
    let dateRangeFilter: { gte: Date; lte: Date } | undefined;
    if (mes && /^\d{4}-\d{2}$/.test(mes.trim())) {
      const [y, m] = mes.trim().split('-').map(Number);
      dateRangeFilter = {
        gte: new Date(Date.UTC(y, m - 1, 1, 0, 0, 0)),
        lte: new Date(Date.UTC(y, m, 0, 23, 59, 59, 999)),
      };
    }

    const comercialUsers = await this.prisma.usuario.findMany({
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
    });

    // Deduplicar versiones: contar únicamente la versión más reciente por cotización original
    const latestByGroup = new Map<string, (typeof cotizacionesRaw)[number]>();
    for (const q of cotizacionesRaw) {
      const groupKey = q.numeroCotizacion || q.id;
      const prev = latestByGroup.get(groupKey);
      if (!prev || Number(q.version || 1) >= Number(prev.version || 1)) {
        latestByGroup.set(groupKey, q);
      }
    }
    const cotizaciones = Array.from(latestByGroup.values());

    // Facturas reales emitidas (no canceladas, excluyendo cargos por daños)
    const facturas = this.prisma.factura?.findMany
      ? await this.prisma.factura.findMany({
          where: {
            OR: [{ empresaId }, { cliente: { empresaId } }],
            estado: { not: 'CANCELADA' as any },
            tipoFactura: { not: 'CARGO_DANOS' as any },
            ...(dateRangeFilter ? { fechaEmision: dateRangeFilter } : {}),
          },
          include: {
            cliente: {
              include: {
                vendedorAsignado: {
                  select: { id: true, nombre: true, apellido: true, email: true },
                },
              },
            },
            vendedor: {
              include: {
                usuario: {
                  select: { id: true, nombre: true, apellido: true, email: true },
                },
              },
            },
            cotizacion: {
              select: { asesorId: true },
            },
            contrato: {
              select: { cotizacion: { select: { asesorId: true } } },
            },
          },
        })
      : [];

    const userLookup = new Map(comercialUsers.map((u) => [u.id, u]));
    const statsByAdvisor = new Map<string, AdvisorStats>();

    const ensureAdvisor = (
      id: string,
      fallbackNombre?: string,
      fallbackEmail?: string,
    ) => {
      if (!statsByAdvisor.has(id)) {
        const u = userLookup.get(id);
        statsByAdvisor.set(id, {
          asesorId: id,
          nombre: u
            ? `${u.nombre} ${u.apellido}`.trim()
            : fallbackNombre || 'Sin Asesor Asignado',
          email: u?.email || fallbackEmail || 'N/A',
          totalCotizaciones: 0,
          cotizacionesAprobadas: 0,
          cotizacionesPendientes: 0,
          cotizacionesRechazadas: 0,
          montoTotalCotizado: 0,
          montoTotalVendido: 0,
          montoFacturado: 0,
          facturasEmitidas: 0,
          ticketPromedio: 0,
          tasaConversion: 0,
          contratosGenerados: 0,
          ventasAtendidasPorApoyo: 0,
          apoyosBrindados: 0,
        });
      }
      return statsByAdvisor.get(id)!;
    };

    for (const q of cotizaciones) {
      // REGLA DE PROPIEDAD DEL CLIENTE:
      // Si el cliente tiene vendedor titular asignado, las ventas/ganancias SIEMPRE son del titular,
      // aunque otro vendedor haya atendido la cotización en su ausencia.
      const titularId = q.cliente?.vendedorId || q.asesorId || q.asesor?.id || 'sin-asignar';
      const atendioId = q.asesorId || q.asesor?.id || null;
      const titularUser = q.cliente?.vendedorAsignado || q.asesor;
      const titularNombre = titularUser
        ? `${titularUser.nombre} ${titularUser.apellido}`.trim()
        : q.cliente?.vendedor || 'Sin Asesor Asignado';
      const titularEmail = titularUser?.email || 'N/A';

      const st = ensureAdvisor(titularId, titularNombre, titularEmail);
      st.totalCotizaciones += 1;
      st.montoTotalCotizado += Number(q.total || 0);

      const isWon =
        q.estado === EstadoCotizacion.ACEPTADA ||
        q.estado === EstadoCotizacion.CONVERTIDA_A_CONTRATO ||
        q.estado === EstadoCotizacion.FACTURADA;
      const isPending =
        q.estado === EstadoCotizacion.PENDIENTE ||
        q.estado === EstadoCotizacion.BORRADOR ||
        q.estado === EstadoCotizacion.EN_REVISION ||
        q.estado === EstadoCotizacion.ENVIADA ||
        q.estado === EstadoCotizacion.VISTA;
      const isLost =
        q.estado === EstadoCotizacion.RECHAZADA ||
        q.estado === EstadoCotizacion.CANCELADA ||
        q.estado === EstadoCotizacion.VENCIDA;

      const fueApoyo = Boolean(
        q.cliente?.vendedorId && atendioId && atendioId !== q.cliente.vendedorId,
      );

      if (isWon) {
        st.cotizacionesAprobadas += 1;
        st.montoTotalVendido += Number(q.total || 0);
        st.contratosGenerados += (q.contratos || []).filter(
          (c) => c.estado !== 'CANCELADO',
        ).length;
        if (fueApoyo) {
          st.ventasAtendidasPorApoyo += 1;
        }
      } else if (isPending) {
        st.cotizacionesPendientes += 1;
      } else if (isLost) {
        st.cotizacionesRechazadas += 1;
      }

      if (fueApoyo && atendioId) {
        const apoyoSt = ensureAdvisor(
          atendioId,
          q.asesor ? `${q.asesor.nombre} ${q.asesor.apellido}`.trim() : undefined,
          q.asesor?.email,
        );
        apoyoSt.apoyosBrindados += 1;
      }
    }

    // Sumar facturación real por titular del cliente
    for (const f of facturas) {
      const titularId =
        f.cliente?.vendedorId ||
        f.vendedor?.usuarioId ||
        f.cotizacion?.asesorId ||
        f.contrato?.cotizacion?.asesorId ||
        'sin-asignar';
      const titularUser = f.cliente?.vendedorAsignado || f.vendedor?.usuario;
      const st = ensureAdvisor(
        titularId,
        titularUser
          ? `${titularUser.nombre} ${titularUser.apellido}`.trim()
          : f.cliente?.vendedor || 'Sin Asesor Asignado',
        titularUser?.email,
      );
      st.montoFacturado += Number(f.total || 0);
      st.facturasEmitidas += 1;
    }

    // Incluir también asesores comerciales puros activos aunque tengan 0 ventas en el período
    for (const u of comercialUsers) {
      if (!statsByAdvisor.has(u.id)) {
        const emailLower = (u.email || '').toLowerCase();
        const isTestUser =
          emailLower.includes('prueba') ||
          emailLower.includes('preuba') ||
          emailLower.includes('rentaaal') ||
          emailLower === 'admin@rental.com';
        if (!isTestUser) {
          ensureAdvisor(u.id);
        }
      }
    }

    const ranking = Array.from(statsByAdvisor.values()).map((advisor) => {
      const conversion =
        advisor.totalCotizaciones > 0
          ? Math.round(
              (advisor.cotizacionesAprobadas / advisor.totalCotizaciones) *
                1000,
            ) / 10
          : 0;
      const ticket =
        advisor.cotizacionesAprobadas > 0
          ? Math.round(
              (advisor.montoTotalVendido / advisor.cotizacionesAprobadas) * 100,
            ) / 100
          : 0;

      return {
        ...advisor,
        montoTotalCotizado: Math.round(advisor.montoTotalCotizado * 100) / 100,
        montoTotalVendido: Math.round(advisor.montoTotalVendido * 100) / 100,
        montoFacturado: Math.round(advisor.montoFacturado * 100) / 100,
        tasaConversion: conversion,
        ticketPromedio: ticket,
      };
    });

    ranking.sort((a, b) => {
      if (b.montoTotalVendido !== a.montoTotalVendido) {
        return b.montoTotalVendido - a.montoTotalVendido;
      }
      if (b.montoFacturado !== a.montoFacturado) {
        return b.montoFacturado - a.montoFacturado;
      }
      return b.cotizacionesAprobadas - a.cotizacionesAprobadas;
    });

    const rankedWithPosition = ranking.map((item, idx) => ({
      ...item,
      posicion: idx + 1,
    }));

    const globalTotals = {
      totalCotizaciones: cotizaciones.length,
      totalAprobadas: rankedWithPosition.reduce(
        (sum, a) => sum + a.cotizacionesAprobadas,
        0,
      ),
      totalPendientes: rankedWithPosition.reduce(
        (sum, a) => sum + a.cotizacionesPendientes,
        0,
      ),
      montoGlobalCotizado:
        Math.round(
          rankedWithPosition.reduce((sum, a) => sum + a.montoTotalCotizado, 0) *
            100,
        ) / 100,
      montoGlobalVendido:
        Math.round(
          rankedWithPosition.reduce((sum, a) => sum + a.montoTotalVendido, 0) *
            100,
        ) / 100,
      montoGlobalFacturado:
        Math.round(
          rankedWithPosition.reduce((sum, a) => sum + a.montoFacturado, 0) * 100,
        ) / 100,
      totalFacturasEmitidas: rankedWithPosition.reduce(
        (sum, a) => sum + a.facturasEmitidas,
        0,
      ),
      totalVentasPorApoyo: rankedWithPosition.reduce(
        (sum, a) => sum + a.ventasAtendidasPorApoyo,
        0,
      ),
      tasaConversionPromedio:
        cotizaciones.length > 0
          ? Math.round(
              (rankedWithPosition.reduce(
                (sum, a) => sum + a.cotizacionesAprobadas,
                0,
              ) /
                cotizaciones.length) *
                1000,
            ) / 10
          : 0,
    };

    return {
      periodo: mes || 'TODOS',
      ranking: rankedWithPosition,
      globalTotals,
    };
  }

  async seedSalesTestData(empresaId: string) {
    const sucursal = await this.prisma.sucursal.findFirst({
      where: { empresaId },
    });
    const sucursalId = sucursal?.id;

    const clientes = await this.prisma.cliente.findMany({
      where: { empresaId },
      take: 20,
    });

    if (clientes.length === 0) {
      throw new BadRequestException(
        'No hay clientes registrados en la empresa',
      );
    }

    const equipos = await this.prisma.equipo.findMany({
      where: { empresaId },
      take: 25,
    });

    if (equipos.length === 0) {
      throw new BadRequestException(
        'No hay equipos registrados en el inventario',
      );
    }

    const asesores = await this.prisma.usuario.findMany({
      where: {
        empresaId,
        roles: { some: { rol: { nombre: { in: ['COMERCIAL', 'GERENTE'] } } } },
      },
    });

    if (asesores.length === 0) {
      throw new BadRequestException('No hay usuarios con rol comercial');
    }

    const scenarios = [
      { aprobadas: 3, pendientes: 1, enRevision: 1 },
      { aprobadas: 2, pendientes: 2, enRevision: 1 },
      { aprobadas: 2, pendientes: 1, enRevision: 0 },
      { aprobadas: 1, pendientes: 2, enRevision: 1 },
      { aprobadas: 1, pendientes: 1, enRevision: 0 },
    ];

    let createdQuotesCount = 0;
    let createdContractsCount = 0;

    for (let aIdx = 0; aIdx < asesores.length; aIdx++) {
      const asesor = asesores[aIdx];
      const scenario = scenarios[aIdx % scenarios.length];

      for (let i = 0; i < scenario.aprobadas; i++) {
        try {
          const cliente = clientes[(aIdx * 4 + i) % clientes.length];
          const eq1 = equipos[(aIdx * 3 + i) % equipos.length];
          const dias = 15 + i * 7;
          const precio1 = eq1.precioRentaDia
            ? Number(eq1.precioRentaDia)
            : 1500;
          const subtotal = precio1 * dias;
          const iva = subtotal * 0.15;
          const total = subtotal + iva;

          const cot = await this.create(
            {
              clienteId: cliente.id,
              asesorId: asesor.id,
              proyecto: `Construcción y Movimiento ${cliente.nombre.substring(0, 15)}`,
              validezDias: 30,
              condiciones:
                'Pago contra entrega de equipo. Depósito de garantía en custodia.',
              subtotal,
              iva,
              total,
              depositoGarantia: 5000,
              items: [
                {
                  equipoId: eq1.id,
                  descripcion: `${eq1.descripcion || eq1.modelo} (${dias} días)`,
                  cantidad: 1,
                  dias,
                  precioUnitario: precio1,
                  subtotal,
                  tipoCobro: TipoCobro.POR_DIA,
                },
              ],
            },
            empresaId,
            sucursalId,
            asesor.id,
          );

          createdQuotesCount++;

          await this.update(
            cot.id,
            { estado: EstadoCotizacion.ACEPTADA },
            empresaId,
            asesor.id,
          );
          createdContractsCount++;
        } catch {
          // Ignorar fallo de concurrencia o duplicidad en seed
        }
      }

      for (let i = 0; i < scenario.pendientes; i++) {
        try {
          const cliente =
            clientes[(aIdx * 4 + scenario.aprobadas + i) % clientes.length];
          const eq = equipos[(aIdx * 2 + i) % equipos.length];
          const dias = 10 + i * 5;
          const precio = eq.precioRentaDia ? Number(eq.precioRentaDia) : 1200;
          const subtotal = precio * dias;
          const iva = subtotal * 0.15;
          const total = subtotal + iva;

          await this.create(
            {
              clienteId: cliente.id,
              asesorId: asesor.id,
              proyecto: `Alquiler Maquinaria Fase ${i + 1}`,
              validezDias: 15,
              subtotal,
              iva,
              total,
              items: [
                {
                  equipoId: eq.id,
                  descripcion: `${eq.descripcion || eq.modelo} (${dias} días)`,
                  cantidad: 1,
                  dias,
                  precioUnitario: precio,
                  subtotal,
                  tipoCobro: TipoCobro.POR_DIA,
                },
              ],
            },
            empresaId,
            sucursalId,
            asesor.id,
          );

          createdQuotesCount++;
        } catch {
          // Ignorar fallo de concurrencia o duplicidad en seed
        }
      }

      for (let i = 0; i < scenario.enRevision; i++) {
        try {
          const cliente = clientes[(aIdx * 3 + i) % clientes.length];
          const eq = equipos[(aIdx * 3 + i) % equipos.length];
          const dias = 7;
          const precio = eq.precioRentaDia ? Number(eq.precioRentaDia) : 1800;
          const subtotal = precio * dias;
          const iva = subtotal * 0.15;
          const total = subtotal + iva;

          const cot = await this.create(
            {
              clienteId: cliente.id,
              asesorId: asesor.id,
              proyecto: `Obra Vial Tramo ${i + 1}`,
              validezDias: 15,
              subtotal,
              iva,
              total,
              items: [
                {
                  equipoId: eq.id,
                  descripcion: `${eq.descripcion || eq.modelo}`,
                  cantidad: 1,
                  dias,
                  precioUnitario: precio,
                  subtotal,
                  tipoCobro: TipoCobro.POR_DIA,
                },
              ],
            },
            empresaId,
            sucursalId,
            asesor.id,
          );

          await this.update(
            cot.id,
            {
              estado: EstadoCotizacion.EN_REVISION,
              notasRevision:
                'Revisión técnica de tarifas solicitada por cliente.',
            },
            empresaId,
            asesor.id,
          );
          createdQuotesCount++;
        } catch {
          // Ignorar fallo de concurrencia o duplicidad en seed
        }
      }
    }

    return {
      createdQuotesCount,
      createdContractsCount,
      advisorsSeeded: asesores.length,
    };
  }
}
