import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  TipoFactura,
  CondicionPagoFactura,
  EstadoCotizacion,
  EstadoCorteFacturacion,
  EstadoFactura,
  EstadoCxcFactura,
  EstadoMantenimiento,
  MetodoPago,
  TipoDocumentoSerie,
  Prisma,
} from '@prisma/client';
import { resolveQuotationEquipment } from '../contracts/utils/resolve-quotation-equipment';
import { NumberingService } from '../numbering/services/numbering.service';
import {
  roundMoney,
  assertNonNegative,
  assertPositive,
  DEFAULT_IVA_RATE,
} from '../../common/utils/financial-calculator';
import {
  assertMoneyWithinLimit,
  toNumberHoras,
  type DecimalLike,
} from '../../common/utils/decimal.util';
import { recordAuditInTx } from '../auditoria/utils/audit-tx.util';
import { plannedCutUnits, rentalCutUsage, rentalCalendarDay } from './daily-usage';
import { assertEmpresaId, assertSucursalEnEmpresa } from '../../common/utils/tenant.util';
import { nextContractCode, nextDispatchRequestCode } from '../../common/utils/numbering.util';
import { formatEquipmentFullName } from '../../common/utils/equipment-description.util';

/**
 * Retencion de IVA del payload: 0 si no viene; si viene debe ser un importe
 * finito, no negativo y dentro del tope Decimal(12,2). Antes `x ? ... : 0`
 * trataba NaN como "sin retencion" y la factura se guardaba sin validarla.
 */
export function normalizarRetencionIva(valor: unknown): number {
  if (valor === undefined || valor === null) return 0;
  return roundMoney(
    assertMoneyWithinLimit(
      assertNonNegative(valor, 'retencionIva'),
      'importe de la retencion de IVA',
    ),
  );
}

/**
 * La retencion de IVA no puede superar el IVA del documento. Ambos importes se
 * comparan en Decimal y redondeados a 2 decimales (half-up), con tolerancia
 * 0.00: una retencion igual al IVA es valida, un centavo mas no.
 */
export function assertRetencionNoSuperaIva(
  retencionIva: number,
  ivaDocumento: DecimalLike,
): void {
  const retencion = new Prisma.Decimal(retencionIva).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  const iva = new Prisma.Decimal(toNumberHoras(ivaDocumento, 0));
  if (retencion.gt(iva)) {
    throw new BadRequestException(
      `La retencion de IVA (${retencion.toFixed(2)}) no puede superar el IVA del documento (${iva.toFixed(2)}).`,
    );
  }
}

export interface CreateInvoicePayload {
  sucursalId?: string;
  tipoFactura?: TipoFactura;
  condicionPago?: CondicionPagoFactura;
  plazoCreditoDias?: number;
  retencionIva?: number;
  estado?: EstadoFactura;
}

export interface RegisterPaymentPayload {
  monto: number;
  metodo?: MetodoPago;
  referencia?: string;
  banco?: string;
  comprobanteUrl?: string;
}

@Injectable()
export class BillingService {
  private readonly numberingService: NumberingService;

  constructor(
    private prisma: PrismaService,
    numberingService?: NumberingService,
  ) {
    this.numberingService = numberingService ?? new NumberingService(prisma);
  }

  async getPendingQuotations(empresaId: string) {
    assertEmpresaId(empresaId);
    const whereClause: Prisma.CotizacionWhereInput = {
      estado: EstadoCotizacion.ACEPTADA,
      contratos: { none: {} },
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    return this.prisma.cotizacion.findMany({
      where: whereClause,
      include: {
        cliente: true,
      },
    });
  }

  async getPendingCortes(empresaId: string) {
    assertEmpresaId(empresaId);
    return this.prisma.corteFacturacion.findMany({
      where: {
        estado: EstadoCorteFacturacion.PENDIENTE,
        contrato: {
          sucursal: { empresaId },
        },
      },
      include: {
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
  }

  async getContractCortes(empresaId: string) {
    assertEmpresaId(empresaId);
    const cortes = await this.prisma.corteFacturacion.findMany({
      where: {
        estado: { not: EstadoCorteFacturacion.ANULADO },
        contrato: { sucursal: { empresaId } },
      },
      include: {
        facturas: { select: { id: true, folio: true, estado: true, total: true } },
        contrato: { include: {
          cliente: true,
          cotizacion: { include: { items: { include: { equipo: true } } } },
          items: { include: { equipo: true } },
          despachos: { include: { items: true } },
          devoluciones: { include: { items: true } },
        } },
      },
      orderBy: [{ contratoId: 'asc' }, { numeroCorte: 'asc' }],
    });
    const previousBilled = new Map<string, boolean>();
    const previousPeriodEnd = new Map<string, Date>();
    return cortes.map((corte) => {
      const priorComplete = previousBilled.get(corte.contratoId) ?? true;
      const activeFacturas = (corte.facturas || []).filter(
        (f) => f.estado !== EstadoFactura.CANCELADA,
      );
      const billed =
        corte.estado === EstadoCorteFacturacion.FACTURADO ||
        activeFacturas.length > 0;
      previousBilled.set(corte.contratoId, priorComplete && billed);
      previousPeriodEnd.set(corte.contratoId, corte.fechaFin);
      const usage = rentalCutUsage(corte.contrato, corte.fechaInicio, corte.fechaFin);
      const actualMonto = usage?.total ?? null;
      const activeFactura = activeFacturas[0] ?? null;
      const finalMonto = billed
        ? activeFactura?.total !== undefined && activeFactura?.total !== null
          ? Number(activeFactura.total)
          : Number(corte.monto)
        : actualMonto !== null && actualMonto > 0
          ? actualMonto
          : Number(corte.monto);
      const available = !billed && corte.estado === EstadoCorteFacturacion.PENDIENTE && priorComplete;
      const reason = billed ? 'Facturado'
        : !priorComplete ? 'Primero facture el corte anterior'
        : null;
      return {
        id: corte.id, contratoId: corte.contratoId, numeroCorte: corte.numeroCorte,
        fechaInicio: corte.fechaInicio, fechaFin: corte.fechaFin,
        monto: finalMonto,
        detalleProyectado: usage?.lines ?? [],
        fechaDisponible: corte.fechaInicio,
        estado: corte.estado, disponibleParaFacturar: available, motivoBloqueo: reason,
        factura: activeFactura,
        contrato: {
          id: corte.contrato.id,
          codigo: corte.contrato.codigo,
          condiciones: corte.contrato.condiciones ?? null,
          cotizacion: corte.contrato.cotizacion
            ? { condiciones: corte.contrato.cotizacion.condiciones ?? null }
            : null,
          cliente: {
            id: corte.contrato.cliente.id,
            nombre: corte.contrato.cliente.nombre,
            condicionPago: corte.contrato.cliente.condicionPago ?? null,
            diasCreditoPactados: corte.contrato.cliente.diasCreditoPactados ?? null,
          },
        },
      };
    });
  }

  async getDamageReturns(empresaId: string) {
    assertEmpresaId(empresaId);
    return this.prisma.devolucion.findMany({
      where: {
        sucursal: { empresaId },
        items: { some: { daniosDetectados: true } },
      },
      include: {
        contrato: { include: { cliente: true } },
        facturaCargo: true,
        items: { include: {
          equipo: true,
          inspeccionesDanio: true,
          reparaciones: true,
        } },
      },
      orderBy: { fechaDevolucion: 'desc' },
    });
  }

  async invoiceDamageReturn(
    devolucionId: string,
    empresaId: string,
    usuarioId?: string,
  ) {
    assertEmpresaId(empresaId);
    return this.prisma.$transaction(async (tx) => {
      // Bloqueo acotado a la empresa (via sucursal), mismo patron que finalizeContract.
      await tx.$executeRaw`SELECT d.id FROM "devoluciones" d JOIN "sucursales" s ON s.id = d.sucursal_id WHERE d.id = ${devolucionId} AND s.empresa_id = ${empresaId} FOR UPDATE OF d`;
      const retorno = await tx.devolucion.findFirst({
        where: { id: devolucionId, sucursal: { empresaId } },
        include: {
          contrato: { include: { cliente: true, sucursal: true } },
          facturaCargo: true,
          items: { include: {
            equipo: true,
            inspeccionesDanio: true,
            reparaciones: true,
          } },
        },
      });
      if (!retorno) throw new NotFoundException('Retorno no encontrado');
      if (retorno.facturaCargo) throw new ConflictException('Este retorno ya tiene una factura por daños.');

      const reparaciones = retorno.items.flatMap((item) =>
        item.reparaciones.filter((reparacion) => reparacion.cobrableCliente).map((reparacion) => ({ item, reparacion })),
      );
      if (!reparaciones.length) {
        throw new BadRequestException('No hay reparaciones atribuidas al cliente para facturar.');
      }
      const conceptos: Array<Record<string, unknown>> = [];
      for (const { item, reparacion } of reparaciones) {
        if (!item.inspeccionesDanio.some((inspeccion) => inspeccion.cobrable)) {
          throw new BadRequestException('Falta una inspección cobrable que respalde la reparación.');
        }
        if (reparacion.estado !== EstadoMantenimiento.COMPLETADO) {
          throw new BadRequestException('Termine la reparación antes de emitir el cargo al cliente.');
        }
        const gastos = Array.isArray(reparacion.gastos)
          ? reparacion.gastos as Record<string, unknown>[] : [];
        if (gastos.some((gasto) =>
          !String(gasto.descripcion || '').trim() ||
          !Number.isFinite(Number(gasto.monto)) || Number(gasto.monto) <= 0)) {
          throw new BadRequestException('El desglose de reparación contiene conceptos inválidos.');
        }
        const suma = roundMoney(
          gastos.reduce((total, gasto) => {
            const m = Number(gasto.monto);
            const aplicaIva = gasto.aplicaIva as string | undefined;
            if (aplicaIva === 'MAS_IVA') {
              const sub = roundMoney(m);
              const iv = roundMoney(sub * DEFAULT_IVA_RATE);
              return total + sub + iv;
            }
            return total + m;
          }, 0),
        );
        if (!gastos.length || suma <= 0 || suma !== roundMoney(Number(reparacion.costo))) {
          throw new BadRequestException('La reparación necesita gastos reales desglosados que coincidan con su costo.');
        }
        for (const gasto of gastos) {
          const line = gasto;
          if (line.cobrableCliente === false) continue;
          const monto = Number(line.monto);
          const aplicaIva = (line.aplicaIva as string) || 'INCLUIDO';
          let lineSubtotal = 0;
          let lineIva = 0;
          let lineTotal = 0;

          if (aplicaIva === 'EXENTO') {
            lineSubtotal = roundMoney(monto);
            lineIva = 0;
            lineTotal = roundMoney(monto);
          } else if (aplicaIva === 'MAS_IVA') {
            lineSubtotal = roundMoney(monto);
            lineIva = roundMoney(lineSubtotal * DEFAULT_IVA_RATE);
            lineTotal = roundMoney(lineSubtotal + lineIva);
          } else {
            // 'INCLUIDO'
            lineTotal = roundMoney(monto);
            lineSubtotal = roundMoney(lineTotal / (1 + DEFAULT_IVA_RATE));
            lineIva = roundMoney(lineTotal - lineSubtotal);
          }

          conceptos.push({
            mantenimientoId: reparacion.id,
            equipoId: item.equipoId,
            equipo: formatEquipmentFullName(item.equipo, { includeCode: true }),
            tipo: line.tipo,
            descripcion: line.descripcion,
            monto: lineTotal,
            subtotal: lineSubtotal,
            iva: lineIva,
            aplicaIva,
            comprobanteUrl: line.comprobanteUrl || null,
          });
        }
      }
      if (!conceptos.length) {
        throw new BadRequestException('No hay gastos de reparación cobrables al cliente.');
      }
      const subtotal = roundMoney(conceptos.reduce((sum, concepto) => sum + Number(concepto.subtotal || 0), 0));
      const iva = roundMoney(conceptos.reduce((sum, concepto) => sum + Number(concepto.iva || 0), 0));
      const total = roundMoney(conceptos.reduce((sum, concepto) => sum + Number(concepto.monto || 0), 0));
      const diasCredito =
        Number((retorno.contrato?.cliente as any)?.diasCreditoPactados) > 0
          ? Number((retorno.contrato?.cliente as any)?.diasCreditoPactados)
          : 30;
      const factura = await tx.factura.create({
        data: {
          folio: await this.numberingService.next(tx, {
            empresaId,
            sucursalId: retorno.contrato?.sucursalId || retorno.sucursalId,
            tipoDocumento: TipoDocumentoSerie.FACTURA,
            documentoId: devolucionId,
            usuarioId,
          }),
          empresaId,
          sucursalId: retorno.sucursalId,
          clienteId: retorno.contrato.clienteId,
          contratoId: retorno.contratoId,
          devolucionId,
          detalleCargo: conceptos as Prisma.InputJsonValue,
          tipoFactura: TipoFactura.CARGO_DANOS,
          condicionPago: CondicionPagoFactura.CREDITO,
          plazoCreditoDias: diasCredito,
          fechaVence: new Date(Date.now() + diasCredito * 86400000),
          subtotal,
          iva,
          total,
          saldoPendiente: total,
          estadoCxc: EstadoCxcFactura.PENDIENTE,
          estado: EstadoFactura.PENDIENTE,
        },
        include: { cliente: true, empresa: true, contrato: true, devolucion: true },
      });
      await recordAuditInTx(tx, {
        empresaId, usuarioId, accion: 'FACTURA_DANOS_CREADA',
        entidadTipo: 'FACTURA', entidadId: factura.id,
        detalles: { devolucionId, contratoId: retorno.contratoId, total, reparaciones: reparaciones.map(({ reparacion }) => reparacion.id) },
      });
      return factura;
    });
  }

  // 1. Facturar una Cotización Comercial directa (Solo si NO ha sido convertida a Contrato)
  async invoiceQuotation(
    id: string,
    payload: CreateInvoicePayload,
    empresaId: string,
    usuarioId?: string,
  ) {
    assertEmpresaId(empresaId);
    const whereClause: Prisma.CotizacionWhereInput = {
      id,
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    const cotizacion = await this.prisma.cotizacion.findFirst({
      where: whereClause,
      include: {
        items: { include: { equipo: true } },
        cliente: true,
        facturas: true,
      },
    });

    if (!cotizacion) throw new NotFoundException('Cotización no encontrada');

    // Bloqueo de Doble Cobro: Si la cotización fue convertida a Contrato, se rechaza la facturación directa
    if (cotizacion.estado === EstadoCotizacion.CONVERTIDA_A_CONTRATO) {
      throw new ConflictException(
        'No se puede facturar directamente esta cotización porque ya ha sido convertida en un Contrato. Utilice los cortes de facturación del contrato.',
      );
    }

    const activeCotizacionFacturas = (cotizacion.facturas || []).filter(
      (f) => f.estado !== EstadoFactura.CANCELADA,
    );
    if (
      cotizacion.estado === EstadoCotizacion.FACTURADA ||
      activeCotizacionFacturas.length > 0
    ) {
      throw new ConflictException(
        'Esta cotización ya fue facturada previamente.',
      );
    }

    if (cotizacion.estado !== EstadoCotizacion.ACEPTADA) {
      throw new BadRequestException(
        `Solo se pueden facturar cotizaciones en estado ACEPTADA. Estado actual: ${cotizacion.estado}`,
      );
    }

    let sucursalId = payload.sucursalId || cotizacion.sucursalId;
    if (sucursalId) {
      // La sucursal del body (o de la cotizacion) debe ser de la empresa del token.
      await assertSucursalEnEmpresa(this.prisma, sucursalId, empresaId);
    } else {
      const firstSucursal = await this.prisma.sucursal.findFirst({
        where: { empresaId },
      });
      if (!firstSucursal)
        throw new BadRequestException('No hay sucursales configuradas');
      sucursalId = firstSucursal.id;
    }

    const retencionIva = normalizarRetencionIva(payload.retencionIva);
    assertRetencionNoSuperaIva(retencionIva, cotizacion.iva);
    // El folio oficial se obtiene de la serie activa dentro de la transacción atómica
    const empId =
      cotizacion.empresaId || empresaId || cotizacion.cliente?.empresaId || '';

    return this.prisma.$transaction(async (tx) => {
      // Bloqueo pesimista de fila en PostgreSQL para serializar solicitudes de facturación concurrentes
      await tx.$executeRaw`SELECT id FROM "cotizaciones" WHERE id = ${id} FOR UPDATE`;

      const existingInvoice = await tx.factura.findFirst({
        where: {
          cotizacionId: cotizacion.id,
          estado: { not: EstadoFactura.CANCELADA },
        },
      });
      if (existingInvoice) {
        throw new ConflictException(
          `Esta cotización ya fue facturada previamente (Folio: ${existingInvoice.folio}).`,
        );
      }

      const existingContract = await tx.contrato.findFirst({
        where: { cotizacionId: cotizacion.id },
      });
      const contractItems =
        !existingContract && cotizacion.items.length > 0
          ? await resolveQuotationEquipment(
              tx,
              cotizacion.items,
              empId,
              sucursalId,
            )
          : [];

      const condicion =
        (payload.condicionPago as CondicionPagoFactura) ||
        CondicionPagoFactura.CONTADO;
      const esCredito = condicion === CondicionPagoFactura.CREDITO;
      const estaPagada = payload.estado === 'PAGADA';
      const saldoPendiente = esCredito ? (estaPagada ? 0 : cotizacion.total) : 0;
      const estadoCxc = esCredito
        ? (estaPagada ? EstadoCxcFactura.PAGADA : EstadoCxcFactura.PENDIENTE)
        : EstadoCxcFactura.NO_APLICA;

      let resolvedVendedorId: string | null | undefined = undefined;
      const titularClienteUserId = (cotizacion.cliente as any)?.vendedorId;
      if (tx.vendedor?.findFirst) {
        if (titularClienteUserId) {
          const vendTitular = await tx.vendedor.findFirst({
            where: {
              empresaId: empId,
              OR: [
                { usuarioId: titularClienteUserId },
                { id: titularClienteUserId },
              ],
            },
          });
          if (vendTitular) resolvedVendedorId = vendTitular.id;
        }
        if (!resolvedVendedorId && cotizacion.vendedorId) {
          resolvedVendedorId = cotizacion.vendedorId;
        }
        if (!resolvedVendedorId && cotizacion.asesorId) {
          const vendAsesor = await tx.vendedor.findFirst({
            where: {
              empresaId: empId,
              OR: [
                { usuarioId: cotizacion.asesorId },
                { id: cotizacion.asesorId },
              ],
            },
          });
          if (vendAsesor) resolvedVendedorId = vendAsesor.id;
        }
      } else {
        resolvedVendedorId = cotizacion.vendedorId;
      }

      const folio = await this.numberingService.next(tx, {
        empresaId: empId,
        sucursalId,
        tipoDocumento: TipoDocumentoSerie.FACTURA,
        documentoId: cotizacion.id,
        usuarioId,
      });

      // Conservar la cotización de origen y vincular su contrato operativo si ya existe.
      const factura = await tx.factura.create({
        data: {
          folio,
          empresaId: empId,
          sucursalId,
          clienteId: cotizacion.clienteId,
          cotizacionId: cotizacion.id,
          contratoId: existingContract?.id,
          vendedorId: resolvedVendedorId,
          tipoFactura:
            (payload.tipoFactura as TipoFactura) || TipoFactura.ESTANDAR,
          condicionPago: condicion,
          plazoCreditoDias: esCredito ? (payload.plazoCreditoDias ?? 0) : 0,
          retencionIva,
          subtotal: cotizacion.subtotal,
          iva: cotizacion.iva,
          total: cotizacion.total,
          saldoPendiente,
          estadoCxc,
          estado:
            payload.estado === 'PAGADA'
              ? EstadoFactura.PAGADA
              : EstadoFactura.PENDIENTE,
          fechaVence: new Date(
            Date.now() + (esCredito ? (payload.plazoCreditoDias || 0) : 0) * 24 * 60 * 60 * 1000,
          ),
        },
        include: { cliente: true, empresa: true, cotizacion: { include: { items: { include: { equipo: true } } } } },
      });

      // Actualizar estado de la cotización origen a FACTURADA
      await tx.cotizacion.update({
        where: { id: cotizacion.id },
        data: { estado: EstadoCotizacion.FACTURADA },
      });

      // Si la cotización facturada posee ítems de maquinaria, generar automáticamente el contrato operativo para Operaciones
      if (
        !existingContract &&
        cotizacion.items &&
        cotizacion.items.length > 0
      ) {
        const codigoContrato = await nextContractCode(tx, undefined, empId, sucursalId, usuarioId);

        const fechaInicioContrato =
          (cotizacion as any).fechaInicioRenta
            ? new Date((cotizacion as any).fechaInicioRenta)
            : new Date();
        const fechaFinContrato =
          (cotizacion as any).fechaFinRenta
            ? new Date((cotizacion as any).fechaFinRenta)
            : new Date(
                fechaInicioContrato.getTime() +
                  (cotizacion.validezDias || 30) * 24 * 60 * 60 * 1000,
              );

        const contrato = await tx.contrato.create({
          data: {
            codigo: codigoContrato,
            sucursalId,
            clienteId: cotizacion.clienteId,
            cotizacionId: cotizacion.id,
            fechaInicio: fechaInicioContrato,
            fechaFin: fechaFinContrato,
            depositoGarantia: cotizacion.depositoGarantia || 0.0,
            condiciones:
              cotizacion.condiciones ||
              'Contrato generado automáticamente por facturación de cotización.',
            estado: 'ACTIVO',
            items: {
              create: contractItems,
            },
          },
        });

        const countDesp = await tx.solicitudDespacho.count();
        const codigoDesp = await nextDispatchRequestCode(tx, empId, countDesp, sucursalId, usuarioId);
        await tx.solicitudDespacho.create({
          data: {
            codigo: codigoDesp,
            empresaId: empId,
            sucursalId,
            contratoId: contrato.id,
            solicitadoPor: 'Sistema (Facturación Directa de Cotización)',
            fechaProgramada: new Date(),
            direccionEntrega:
              cotizacion.cliente?.direccion ||
              'Dirección Registrada del Cliente',
            comentarios: `Despacho de equipos generado por facturación de cotización ${cotizacion.numeroCotizacion}`,
            estado: 'PENDIENTE',
          },
        });
      }

      await recordAuditInTx(tx, {
        empresaId: empId,
        usuarioId,
        accion: 'FACTURA_CREADA',
        entidadTipo: 'FACTURA',
        entidadId: factura.id,
        detalles: {
          folio: factura.folio,
          clienteId: factura.clienteId,
          total: Number(factura.total),
          estado: factura.estado,
        },
      });

      return factura;
    });
  }

  // 2. Facturar un Corte de Facturación de Contrato (Ciclo de Cobro a Largo Plazo)
  async invoiceCorte(
    corteId: string,
    payload: CreateInvoicePayload,
    empresaId: string,
    usuarioId?: string,
  ) {
    assertEmpresaId(empresaId);
    const corte = await this.prisma.corteFacturacion.findFirst({
      where: {
        id: corteId,
        contrato: {
          sucursal: { empresaId },
        },
      },
      include: {
        contrato: {
          include: {
            cliente: true, sucursal: true, cotizacion: { include: { items: { include: { equipo: true } } } }, items: { include: { equipo: true } },
            despachos: { include: { items: true } },
            devoluciones: { include: { items: true } },
          },
        },
        facturas: true,
      },
    });

    if (!corte) {
      throw new NotFoundException(
        `No se encontró el corte de facturación con ID: ${corteId}`,
      );
    }

    const activeCorteFacturas = (corte.facturas || []).filter(
      (f) => f.estado !== EstadoFactura.CANCELADA,
    );
    if (
      corte.estado === EstadoCorteFacturacion.FACTURADO ||
      activeCorteFacturas.length > 0
    ) {
      throw new ConflictException(
        `El corte de facturación #${corte.numeroCorte} del contrato ya ha sido facturado previamente.`,
      );
    }

    if (corte.estado !== EstadoCorteFacturacion.PENDIENTE) {
      throw new BadRequestException(
        `Solo se pueden facturar cortes en estado PENDIENTE. Estado actual: ${corte.estado}`,
      );
    }

    const contrato = corte.contrato;
    const codigoContrato = (contrato.codigo || '').startsWith('CTR-')
      ? contrato.codigo
      : `CTR-${(contrato.codigo || '').replace(/^(CRT|CNT)-/, '')}`;
    // El folio oficial se obtiene de la serie activa dentro de la transacción atómica
    const retencionIva = normalizarRetencionIva(payload.retencionIva);

    return this.prisma.$transaction(async (tx) => {
      for (const equipoId of [...new Set((corte.contrato.items || []).map((item) => item.equipoId))].sort()) {
        await tx.$executeRaw`SELECT id FROM "equipos" WHERE id = ${equipoId} FOR UPDATE`;
      }
      await tx.$executeRaw`SELECT id FROM "cortes_facturacion" WHERE id = ${corteId} FOR UPDATE`;
      // Leer el uso físico dentro de la transacción para no emitir un importe
      // calculado con un estado de despacho/devolución desactualizado.
      const currentCorte = tx.corteFacturacion.findFirst
        ? await tx.corteFacturacion.findFirst({
            where: { id: corteId, contrato: { sucursal: { empresaId } } },
            include: {
              facturas: true,
              contrato: { include: {
                cliente: true, sucursal: true, cotizacion: { include: { items: { include: { equipo: true } } } }, items: { include: { equipo: true } },
                despachos: { include: { items: true } },
                devoluciones: { include: { items: true } },
              } },
            },
          })
        : corte;
      const currentActiveFacturas = (currentCorte?.facturas || []).filter(
        (f) => f.estado !== EstadoFactura.CANCELADA,
      );
      if (
        !currentCorte ||
        currentCorte.estado !== EstadoCorteFacturacion.PENDIENTE ||
        currentActiveFacturas.length > 0
      ) {
        throw new ConflictException('El corte ya no está pendiente o fue facturado previamente.');
      }
      const previousCortes = await tx.corteFacturacion.findMany({
        where: {
          contratoId: currentCorte.contratoId,
          numeroCorte: { lt: currentCorte.numeroCorte },
          estado: { not: EstadoCorteFacturacion.ANULADO },
        },
        select: { estado: true, fechaFin: true },
      });
      if (previousCortes?.some((previous) => previous.estado !== EstadoCorteFacturacion.FACTURADO)) {
        throw new BadRequestException('Primero debe facturarse el corte anterior de este contrato.');
      }
      const usage = rentalCutUsage(
        currentCorte.contrato,
        currentCorte.fechaInicio,
        currentCorte.fechaFin,
      );
      const actualMonto = usage?.total ?? null;
      if (actualMonto !== null && tx.factura.findFirst) {
        const overlappingInvoice = await tx.factura.findFirst({
          where: {
            contratoId: currentCorte.contratoId,
            corteId: { not: corteId },
            estado: { not: EstadoFactura.CANCELADA },
            corte: {
              fechaInicio: { lt: currentCorte.fechaFin },
              fechaFin: { gt: currentCorte.fechaInicio },
            },
          },
          select: { id: true },
        });
        if (overlappingInvoice) {
          throw new ConflictException('Ya existe una factura de renta diaria para un período superpuesto.');
        }
      }
      const corteMonto = (actualMonto !== null && actualMonto > 0) ? actualMonto : Number(currentCorte.monto);
      const contratoAplicaIva =
        (currentCorte.contrato as any)?.cotizacion?.aplicaIva !== false;
      const subtotal = contratoAplicaIva
        ? roundMoney(corteMonto / (1 + DEFAULT_IVA_RATE))
        : roundMoney(corteMonto);
      const iva = contratoAplicaIva ? roundMoney(corteMonto - subtotal) : 0;
      assertRetencionNoSuperaIva(retencionIva, iva);
      if (actualMonto !== null && actualMonto > 0 && roundMoney(Number(currentCorte.monto)) !== corteMonto) {
        await tx.corteFacturacion.update({ where: { id: corteId }, data: { monto: corteMonto } });
      }
      const condicion =
        (payload.condicionPago as CondicionPagoFactura) ||
        CondicionPagoFactura.CONTADO;
      const totalFactura = roundMoney(corteMonto);
      const esCredito = condicion === CondicionPagoFactura.CREDITO;
      const estaPagada = payload.estado === 'PAGADA';
      const saldoPendiente = esCredito ? (estaPagada ? 0 : totalFactura) : 0;
      const estadoCxc = esCredito
        ? (estaPagada ? EstadoCxcFactura.PAGADA : EstadoCxcFactura.PENDIENTE)
        : EstadoCxcFactura.NO_APLICA;

      let resolvedVendedorId: string | null | undefined = undefined;
      const titularClienteUserId = (contrato.cliente as any)?.vendedorId;
      if (tx.vendedor?.findFirst) {
        const targetEmpresa = contrato.sucursal.empresaId || empresaId;
        if (titularClienteUserId) {
          const vendTitular = await tx.vendedor.findFirst({
            where: {
              empresaId: targetEmpresa,
              OR: [
                { usuarioId: titularClienteUserId },
                { id: titularClienteUserId },
              ],
            },
          });
          if (vendTitular) resolvedVendedorId = vendTitular.id;
        }
        if (!resolvedVendedorId && contrato.cotizacion?.vendedorId) {
          resolvedVendedorId = contrato.cotizacion.vendedorId;
        }
        if (!resolvedVendedorId && contrato.cotizacion?.asesorId) {
          const vendAsesor = await tx.vendedor.findFirst({
            where: {
              empresaId: targetEmpresa,
              OR: [
                { usuarioId: contrato.cotizacion.asesorId },
                { id: contrato.cotizacion.asesorId },
              ],
            },
          });
          if (vendAsesor) resolvedVendedorId = vendAsesor.id;
        }
      } else {
        resolvedVendedorId = contrato.cotizacion?.vendedorId;
      }

      const folio = await this.numberingService.next(tx, {
        empresaId: contrato.sucursal?.empresaId || empresaId,
        sucursalId: contrato.sucursalId,
        tipoDocumento: TipoDocumentoSerie.FACTURA,
        documentoId: corte.id,
        usuarioId,
      });

      let resolvedDetalleCorte =
        usage?.lines?.some((l) => Number(l.importe) > 0)
          ? usage.lines
          : undefined;

      if (!resolvedDetalleCorte && currentCorte.contrato?.items?.length) {
        const startD = new Date(currentCorte.fechaInicio);
        const endD = new Date(currentCorte.fechaFin);
        const diasCorte = Math.max(
          1,
          Math.round(
            (rentalCalendarDay(endD) - rentalCalendarDay(startD)) / 86400000,
          ),
        );
        const contratoInicio = currentCorte.contrato.fechaInicio
          ? new Date(currentCorte.contrato.fechaInicio)
          : null;
        const contratoFin = currentCorte.contrato.fechaFin
          ? new Date(currentCorte.contrato.fechaFin)
          : null;
        const contractDays =
          contratoInicio && contratoFin
            ? Math.max(
                0,
                Math.round(
                  (rentalCalendarDay(contratoFin) - rentalCalendarDay(contratoInicio)) /
                    86400000,
                ),
              )
            : 0;
        const lineWeight = (it: (typeof currentCorte.contrato.items)[number]) => {
          const qty = Number(it.cantidad) || 1;
          const rate = Number(it.precioRenta) || 0;
          const units = plannedCutUnits(it, diasCorte, contractDays);
          return qty * rate * units;
        };
        const totalBaseContrato = currentCorte.contrato.items.reduce(
          (sum, it) => sum + lineWeight(it),
          0,
        );

        let allocatedCents = 0;
        const totalSubtotalCents = Math.round(subtotal * 100);

        resolvedDetalleCorte = currentCorte.contrato.items.map((it, idx) => {
          const isLast = idx === currentCorte.contrato.items.length - 1;
          const itemBase = lineWeight(it);
          const ratio =
            totalBaseContrato > 0
              ? itemBase / totalBaseContrato
              : 1 / currentCorte.contrato.items.length;
          const lineCents = isLast
            ? totalSubtotalCents - allocatedCents
            : Math.round(totalSubtotalCents * ratio);
          allocatedCents += lineCents;

          const eq = it.equipo;
          const desc = formatEquipmentFullName(eq, {
            fallback: (it as any).descripcion || 'Equipo de renta',
            includeCode: true,
          });
          const qty = Number(it.cantidad) || 1;
          const unitsPerEquipment = plannedCutUnits(it, diasCorte, contractDays);

          return {
            equipoId: it.equipoId,
            descripcion: desc,
            codigo: eq?.codigo || undefined,
            numeroSerie: eq?.numeroSerie || undefined,
            cantidad: qty,
            unidad: (it.tipoTarifa === 'HORA' ? 'HORA' : 'DIA') as
              | 'HORA'
              | 'DIA',
            unidades: unitsPerEquipment * qty,
            tarifa: Number(it.precioRenta) || 0,
            importe: lineCents / 100,
          };
        });
      }

      // Crear la Factura con origen corteId (Patrón XOR)
      const factura = await tx.factura.create({
        data: {
          folio,
          empresaId: contrato.sucursal.empresaId || empresaId,
          sucursalId: contrato.sucursalId,
          clienteId: contrato.clienteId,
          contratoId: contrato.id,
          vendedorId: resolvedVendedorId,
          corteId: corte.id,
          corteNumero: corte.numeroCorte,
          detalleCorte: resolvedDetalleCorte ?? usage?.lines ?? undefined,
          tipoFactura:
            (payload.tipoFactura as TipoFactura) || TipoFactura.ESTANDAR,
          condicionPago: condicion,
          plazoCreditoDias: esCredito ? (payload.plazoCreditoDias ?? 0) : 0,
          retencionIva,
          subtotal,
          iva,
          total: totalFactura,
          saldoPendiente,
          estadoCxc,
          estado:
            payload.estado === 'PAGADA'
              ? EstadoFactura.PAGADA
              : EstadoFactura.PENDIENTE,
          fechaVence: new Date(
            Date.now() + (esCredito ? (payload.plazoCreditoDias || 0) : 0) * 24 * 60 * 60 * 1000,
          ),
        },
        include: {
          cliente: true,
          empresa: true,
          contrato: {
            include: {
              items: {
                include: {
                  equipo: true,
                },
              },
              cotizacion: {
                include: {
                  items: true,
                },
              },
            },
          },
          corte: true,
        },
      });

      // Actualizar estado del corte a FACTURADO
      await tx.corteFacturacion.update({
        where: { id: corte.id },
        data: { estado: EstadoCorteFacturacion.FACTURADO },
      });

      await recordAuditInTx(tx, {
        empresaId: contrato.sucursal.empresaId,
        usuarioId,
        accion: 'FACTURA_CORTE_CREADA',
        entidadTipo: 'FACTURA',
        entidadId: factura.id,
        detalles: {
          folio: factura.folio,
          contratoId: contrato.id,
          corteId: corte.id,
          total: Number(factura.total),
          estado: factura.estado,
        },
      });

      return factura;
    });
  }

  async getInvoices(empresaId: string) {
    assertEmpresaId(empresaId);
    const whereClause: Prisma.FacturaWhereInput = {
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    const facturas = await this.prisma.factura.findMany({
      where: whereClause,
      include: {
        cliente: true,
        contrato: {
          include: {
            items: {
              include: {
                equipo: true,
              },
            },
            cotizacion: {
              include: {
                items: true,
              },
            },
          },
        },
        empresa: true,
        cotizacion: { include: { items: { include: { equipo: true } } } },
        corte: true,
        devolucion: true,
        pagos: true,
        reciboAplicaciones: {
          include: {
            reciboCaja: {
              select: { estado: true },
            },
          },
        },
      },
      orderBy: {
        fechaEmision: 'desc',
      },
    });

    return facturas.map((factura) => {
      const { totalPagado, saldoPendiente } = this.computeInvoiceSettlement(factura);
      return {
        ...factura,
        totalPagado,
        saldoPendiente,
      };
    });
  }

  /**
   * Calcula total cobrado/acreditado y saldo pendiente real de una factura,
   * reconciliando pagos directos de Caja (`pagos`), Recibos de Caja CxC vigentes
   * (`reciboAplicaciones` no anulados) y Notas de Crédito aplicadas en `saldoPendiente`
   * (solo para facturas a CRÉDITO, pues CONTADO nace con saldoPendiente=0 en BD).
   */
  private computeInvoiceSettlement(factura: {
    total: unknown;
    estado?: unknown;
    estadoCxc?: unknown;
    condicionPago?: unknown;
    saldoPendiente?: unknown;
    pagos?: Array<{ monto: unknown }>;
    reciboAplicaciones?: Array<{
      montoCapitalAplicado?: unknown;
      reciboCaja?: { estado?: string | null } | null;
    }>;
  }): { totalPagado: number; saldoPendiente: number } {
    const total = roundMoney(Number(factura.total || 0));
    if (
      factura.estado === EstadoFactura.CANCELADA ||
      factura.estadoCxc === EstadoCxcFactura.ANULADA
    ) {
      return { totalPagado: 0, saldoPendiente: 0 };
    }
    if (
      factura.estado === EstadoFactura.PAGADA ||
      factura.estadoCxc === EstadoCxcFactura.PAGADA
    ) {
      return { totalPagado: total, saldoPendiente: 0 };
    }

    const pagadoDirecto = roundMoney(
      (factura.pagos || []).reduce(
        (acc, p) => acc + roundMoney(Number(p.monto || 0)),
        0,
      ),
    );
    const pagadoRecibosCxc = roundMoney(
      (factura.reciboAplicaciones || [])
        .filter((app) => app.reciboCaja?.estado !== 'ANULADO')
        .reduce(
          (acc, app) => acc + roundMoney(Number(app.montoCapitalAplicado || 0)),
          0,
        ),
    );

    const cobradoSumado = roundMoney(pagadoDirecto + pagadoRecibosCxc);
    let totalPagado = Math.min(total, cobradoSumado);

    // En facturas a CRÉDITO, el saldoPendiente en BD refleja también Notas de Crédito CxC
    if (
      factura.condicionPago === CondicionPagoFactura.CREDITO &&
      factura.saldoPendiente !== undefined &&
      factura.saldoPendiente !== null
    ) {
      const saldoBd = roundMoney(Math.max(0, Number(factura.saldoPendiente)));
      const cobradoPorSaldoBd = roundMoney(Math.max(0, total - saldoBd));
      totalPagado = Math.min(total, Math.max(totalPagado, cobradoPorSaldoBd));
    }

    const saldoPendiente = roundMoney(Math.max(0, total - totalPagado));
    return { totalPagado, saldoPendiente };
  }

  async registerPayment(
    id: string,
    payload: RegisterPaymentPayload,
    empresaId: string,
    usuarioId?: string,
  ) {
    assertEmpresaId(empresaId);
    const monto = roundMoney(assertPositive(Number(payload.monto), 'monto'));

    const whereClause: Prisma.FacturaWhereInput = {
      id,
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    return this.prisma.$transaction(async (tx) => {
      // Bloqueo pesimista de fila en PostgreSQL para serializar pagos concurrentes
      await tx.$executeRaw`SELECT id FROM "facturas" WHERE id = ${id} FOR UPDATE`;

      const factura = await tx.factura.findFirst({
        where: whereClause,
        include: {
          pagos: true,
          reciboAplicaciones: {
            include: {
              reciboCaja: { select: { estado: true } },
            },
          },
        },
      });
      if (!factura) throw new NotFoundException('Factura no encontrada');

      if (
        factura.estado === EstadoFactura.CANCELADA ||
        factura.estadoCxc === EstadoCxcFactura.ANULADA
      ) {
        throw new BadRequestException(
          'No se puede registrar un pago sobre una factura anulada o cancelada.',
        );
      }

      if (factura.estado === EstadoFactura.PAGADA) {
        throw new BadRequestException(
          'Esta factura ya se encuentra totalmente pagada.',
        );
      }

      const {
        totalPagado: totalPagadoPreviamente,
        saldoPendiente,
      } = this.computeInvoiceSettlement(factura);

      if (saldoPendiente <= 0.009) {
        throw new BadRequestException(
          'Esta factura ya se encuentra totalmente pagada o acreditada en CxC.',
        );
      }

      if (monto > roundMoney(saldoPendiente + 0.009)) {
        throw new BadRequestException(
          `El monto ingresado (C$ ${monto}) supera el saldo pendiente de la factura (C$ ${saldoPendiente}).`,
        );
      }

      const numeroRecibo = await this.numberingService.next(tx, {
        empresaId: factura.empresaId || empresaId,
        sucursalId: factura.sucursalId ?? null,
        tipoDocumento: TipoDocumentoSerie.RECIBO_CAJA,
        documentoId: factura.id,
        usuarioId,
      });

      const pago = await tx.pago.create({
        data: {
          facturaId: factura.id,
          numeroRecibo,
          monto,
          metodo: payload.metodo || MetodoPago.TRANSFERENCIA,
          referencia: payload.referencia || `PAGO-${factura.folio}`,
          banco: payload.banco?.trim() || null,
          comprobanteUrl: payload.comprobanteUrl || null,
        },
      });

      const nuevoTotalPagado = roundMoney(totalPagadoPreviamente + monto);
      const nuevoSaldo = roundMoney(
        Math.max(0, Number(factura.total) - nuevoTotalPagado),
      );
      const nuevoEstado =
        nuevoSaldo <= 0.01
          ? EstadoFactura.PAGADA
          : EstadoFactura.PAGADA_PARCIAL;

      const nuevoEstadoCxc =
        factura.condicionPago === CondicionPagoFactura.CREDITO
          ? nuevoSaldo <= 0.01
            ? EstadoCxcFactura.PAGADA
            : EstadoCxcFactura.PARCIAL
          : EstadoCxcFactura.NO_APLICA;

      const updatedFactura = await tx.factura.update({
        where: { id: factura.id },
        data: {
          estado: nuevoEstado,
          saldoPendiente: nuevoSaldo,
          estadoCxc: nuevoEstadoCxc,
          fechaUltimoPago: new Date(),
        },
        include: {
          cliente: true,
          contrato: {
            include: {
              items: {
                include: {
                  equipo: true,
                },
              },
              cotizacion: {
                include: {
                  items: true,
                },
              },
            },
          },
          empresa: true,
          cotizacion: { include: { items: { include: { equipo: true } } } },
          corte: true,
          pagos: true,
        },
      });

      await recordAuditInTx(tx, {
        empresaId: factura.empresaId || empresaId || '',
        usuarioId,
        accion: 'PAGO_REGISTRADO',
        entidadTipo: 'PAGO',
        entidadId: pago.id,
        detalles: {
          facturaId: factura.id,
          folio: factura.folio,
          numeroRecibo: pago.numeroRecibo ?? numeroRecibo,
          monto,
          metodo: pago.metodo,
          nuevoEstado,
          saldoPendiente: nuevoSaldo,
        },
      });

      return {
        factura: updatedFactura,
        pago,
        saldoPendiente: nuevoSaldo,
        totalPagado: nuevoTotalPagado,
      };
    });
  }

  async markAsPaid(id: string, empresaId: string, usuarioId?: string) {
    assertEmpresaId(empresaId);
    const whereClause: Prisma.FacturaWhereInput = {
      id,
      OR: [{ empresaId }, { cliente: { empresaId } }],
    };

    return this.prisma.$transaction(async (tx) => {
      // Bloqueo pesimista de fila en PostgreSQL para serializar operaciones concurrentes
      await tx.$executeRaw`SELECT id FROM "facturas" WHERE id = ${id} FOR UPDATE`;

      const factura = await tx.factura.findFirst({
        where: whereClause,
        include: {
          pagos: true,
          reciboAplicaciones: {
            include: {
              reciboCaja: { select: { estado: true } },
            },
          },
        },
      });
      if (!factura) throw new NotFoundException('Factura no encontrada');

      if (
        factura.estado === EstadoFactura.CANCELADA ||
        factura.estadoCxc === EstadoCxcFactura.ANULADA
      ) {
        throw new BadRequestException(
          'No se puede marcar como pagada una factura anulada o cancelada.',
        );
      }

      if (factura.estado === EstadoFactura.PAGADA) {
        throw new BadRequestException(
          'Esta factura ya se encuentra marcada como pagada.',
        );
      }

      const { saldoPendiente } = this.computeInvoiceSettlement(factura);

      let numeroReciboAuto: string | null = null;
      if (saldoPendiente > 0) {
        numeroReciboAuto = await this.numberingService.next(tx, {
          empresaId: factura.empresaId || empresaId,
          sucursalId: factura.sucursalId ?? null,
          tipoDocumento: TipoDocumentoSerie.RECIBO_CAJA,
          documentoId: factura.id,
          usuarioId,
        });
        await tx.pago.create({
          data: {
            facturaId: factura.id,
            numeroRecibo: numeroReciboAuto,
            monto: saldoPendiente,
            metodo: MetodoPago.TRANSFERENCIA,
            referencia: `PAGO-AUTO-${factura.folio}`,
          },
        });
      }

      const nuevoEstadoCxc =
        factura.condicionPago === CondicionPagoFactura.CREDITO
          ? EstadoCxcFactura.PAGADA
          : EstadoCxcFactura.NO_APLICA;

      const updatedFactura = await tx.factura.update({
        where: { id: factura.id },
        data: {
          estado: EstadoFactura.PAGADA,
          saldoPendiente: 0,
          estadoCxc: nuevoEstadoCxc,
          fechaUltimoPago: new Date(),
        },
        include: {
          cliente: true,
          contrato: {
            include: {
              items: {
                include: {
                  equipo: true,
                },
              },
              cotizacion: {
                include: {
                  items: true,
                },
              },
            },
          },
          empresa: true,
          cotizacion: { include: { items: { include: { equipo: true } } } },
          corte: true,
          pagos: true,
        },
      });

      await recordAuditInTx(tx, {
        empresaId: factura.empresaId || empresaId || '',
        usuarioId,
        accion: 'FACTURA_PAGADA',
        entidadTipo: 'FACTURA',
        entidadId: factura.id,
        detalles: {
          folio: factura.folio,
          numeroRecibo: numeroReciboAuto,
          saldoLiquidado: saldoPendiente,
          estado: EstadoFactura.PAGADA,
        },
      });

      return updatedFactura;
    });
  }
}
