import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { lockRowForUpdate, lockRowsForUpdate } from '../../../common/utils/row-lock.util';
import { assertFechaContableAbierta } from '../../accounting/utils/periodo-contable.util';
import { TipoDocumentoSerie } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SimularArregloDto } from '../dto/simular-arreglo.dto';
import { CreateArregloPagoDto } from '../dto/create-arreglo-pago.dto';
import { TipoCambioService } from './tipo-cambio.service';
import { CxcConfiguracionService } from './cxc-configuracion.service';
import { NumberingService } from '../../numbering/services/numbering.service';

export interface CuotaSimulada {
  numeroCuota: number;
  fechaVencimiento: string;
  capital: number;
  interes: number;
  gastosAdmin: number;
  iva: number;
  totalCuota: number;
  saldoRestante: number;
}

@Injectable()
export class CxcArreglosService {
  private readonly numberingService: NumberingService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tipoCambioService: TipoCambioService,
    private readonly configService: CxcConfiguracionService,
    @Optional() numberingService?: NumberingService,
  ) {
    this.numberingService = numberingService ?? new NumberingService(prisma);
  }

  /**
   * Simula la tabla de amortización para un arreglo de pago (sin persistir en base de datos).
   */
  simularAmortizacion(dto: SimularArregloDto): {
    resumen: {
      capitalOriginal: number;
      montoGastosAdmin: number;
      montoIntereses: number;
      montoIva: number;
      granTotalArreglo: number;
      cuotaPromedio: number;
      numeroCuotas: number;
      frecuencia: string;
      metodoAmortizacion: string;
    };
    tablaAmortizacion: CuotaSimulada[];
  } {
    const capital = Number(dto.montoCapital);
    const n = dto.numeroCuotas;
    const metodo = dto.metodoAmortizacion || 'CUOTA_NIVELADA';

    // Frecuencias: SEMANAL (52/año), QUINCENAL (24/año), MENSUAL (12/año)
    const periodosAnio = dto.frecuencia === 'SEMANAL' ? 52 : dto.frecuencia === 'QUINCENAL' ? 24 : 12;
    const tasaPeriodica = (dto.tasaInteresAnual / 100) / periodosAnio;

    // Gastos administrativos distribuidos
    const gastosAdminTotal = capital * (dto.porcentajeGastosAdmin / 100);
    const gastosAdminPorCuota = Math.round((gastosAdminTotal / n) * 100) / 100;

    let cuotaNiveladaBase = 0;
    if (tasaPeriodica > 0) {
      cuotaNiveladaBase = capital * (tasaPeriodica / (1 - Math.pow(1 + tasaPeriodica, -n)));
    } else {
      cuotaNiveladaBase = capital / n;
    }

    const tabla: CuotaSimulada[] = [];
    let saldoActual = capital;
    let fechaIter = new Date(dto.fechaPrimeraCuota.slice(0, 10));

    let sumaIntereses = 0;
    let sumaGastos = 0;
    let sumaIva = 0;

    for (let i = 1; i <= n; i++) {
      let interesCuota = 0;
      let capitalCuota = 0;

      if (metodo === 'CUOTA_NIVELADA') {
        interesCuota = Math.round(saldoActual * tasaPeriodica * 100) / 100;
        capitalCuota = i === n ? saldoActual : Math.round((cuotaNiveladaBase - interesCuota) * 100) / 100;
      } else {
        // CAPITAL_CONSTANTE (Alemán)
        capitalCuota = i === n ? saldoActual : Math.round((capital / n) * 100) / 100;
        interesCuota = Math.round(saldoActual * tasaPeriodica * 100) / 100;
      }

      saldoActual = Math.max(0, Math.round((saldoActual - capitalCuota) * 100) / 100);

      // IVA sobre intereses y gastos administrativos si están parametrizados
      const ivaInteres = dto.aplicaIvaIntereses ? Math.round(interesCuota * 0.15 * 100) / 100 : 0;
      const ivaGastos = dto.aplicaIvaGastosAdmin ? Math.round(gastosAdminPorCuota * 0.15 * 100) / 100 : 0;
      const ivaCuota = ivaInteres + ivaGastos;

      const totalCuota = Math.round((capitalCuota + interesCuota + gastosAdminPorCuota + ivaCuota) * 100) / 100;

      tabla.push({
        numeroCuota: i,
        fechaVencimiento: fechaIter.toISOString().slice(0, 10),
        capital: capitalCuota,
        interes: interesCuota,
        gastosAdmin: gastosAdminPorCuota,
        iva: ivaCuota,
        totalCuota,
        saldoRestante: saldoActual,
      });

      sumaIntereses += interesCuota;
      sumaGastos += gastosAdminPorCuota;
      sumaIva += ivaCuota;

      // Avanzar fecha según frecuencia
      if (dto.frecuencia === 'SEMANAL') {
        fechaIter.setDate(fechaIter.getDate() + 7);
      } else if (dto.frecuencia === 'QUINCENAL') {
        fechaIter.setDate(fechaIter.getDate() + 15);
      } else {
        fechaIter.setMonth(fechaIter.getMonth() + 1);
      }
    }

    const granTotal = Math.round((capital + sumaIntereses + sumaGastos + sumaIva) * 100) / 100;

    return {
      resumen: {
        capitalOriginal: capital,
        montoGastosAdmin: Math.round(sumaGastos * 100) / 100,
        montoIntereses: Math.round(sumaIntereses * 100) / 100,
        montoIva: Math.round(sumaIva * 100) / 100,
        granTotalArreglo: granTotal,
        cuotaPromedio: Math.round((granTotal / n) * 100) / 100,
        numeroCuotas: n,
        frecuencia: dto.frecuencia,
        metodoAmortizacion: metodo,
      },
      tablaAmortizacion: tabla,
    };
  }

  /**
   * Genera el consecutivo único para el arreglo de pago (ej: ARR-2026-0001).
   */
  private async generarSiguienteNumeroArreglo(empresaId: string): Promise<string> {
    const anio = new Date().getFullYear();
    const prefijo = `ARR-${anio}`;
    const ultimo = await this.prisma.arregloPago.findFirst({
      where: {
        empresaId,
        numeroArreglo: { startsWith: prefijo },
      },
      orderBy: { createdAt: 'desc' },
    });

    let siguiente = 1;
    if (ultimo) {
      const match = ultimo.numeroArreglo.match(/-(\d+)$/);
      if (match) {
        siguiente = parseInt(match[1], 10) + 1;
      }
    }

    return `${prefijo}-${String(siguiente).padStart(4, '0')}`;
  }

  /**
   * Crea y solicita la formalización de un nuevo Arreglo de Pago consolidando facturas a crédito.
   */
  async solicitarArregloPago(empresaId: string, usuarioId: string, dto: CreateArregloPagoDto) {
    if (!dto.facturasIds || dto.facturasIds.length === 0) {
      throw new BadRequestException('Debe seleccionar al menos una factura para incorporar al arreglo de pago.');
    }

    const cliente = await this.prisma.cliente.findUnique({ where: { id: dto.clienteId } });
    if (!cliente || ((cliente as any).empresaId && (cliente as any).empresaId !== empresaId)) {
      throw new NotFoundException('Cliente no encontrado');
    }

    // Resolver sucursal de manera robusta (UUID, código o primera sucursal de la empresa)
    let sucursalIdResuelto = dto.sucursalId;
    if (sucursalIdResuelto) {
      const suc = await this.prisma.sucursal.findFirst({
        where: {
          empresaId,
          OR: [
            { id: sucursalIdResuelto },
            { codigo: sucursalIdResuelto },
            { nombre: { contains: sucursalIdResuelto, mode: 'insensitive' } },
          ],
        },
      });
      if (!suc) {
        throw new BadRequestException(`Sucursal "${dto.sucursalId}" no válida para la empresa.`);
      }
      sucursalIdResuelto = suc.id;
    } else {
      const primerSuc = await this.prisma.sucursal.findFirst({
        where: { empresaId },
        orderBy: { createdAt: 'asc' },
      });
      if (!primerSuc) {
        throw new BadRequestException('No hay sucursales registradas para la empresa.');
      }
      sucursalIdResuelto = primerSuc.id;
    }

    const tcInfo = await this.tipoCambioService.getTipoCambioHoy();
    const config = await this.configService.getConfiguracion(empresaId);

    // Validar facturas seleccionadas
    const facturas = await this.prisma.factura.findMany({
      where: {
        id: { in: dto.facturasIds },
        empresaId,
        clienteId: dto.clienteId,
        condicionPago: 'CREDITO',
        estado: { notIn: ['PAGADA', 'CANCELADA'] },
        estadoCxc: { in: ['PENDIENTE', 'PARCIAL'] },
        saldoPendiente: { gt: 0.01 },
      },
    });

    if (new Set(dto.facturasIds).size !== dto.facturasIds.length) {
      throw new BadRequestException('Hay facturas repetidas en la solicitud.');
    }
    if (facturas.length !== dto.facturasIds.length) {
      throw new BadRequestException('Una o más facturas seleccionadas no son válidas o ya no tienen saldo pendiente.');
    }

    // Una factura no puede estar en dos arreglos activos a la vez.
    const enOtroArreglo = await this.prisma.arregloPagoDocumento.findFirst({
      where: {
        facturaId: { in: dto.facturasIds },
        arreglo: {
          empresaId,
          estado: { in: ['BORRADOR', 'SOLICITADO', 'APROBADO', 'FORMALIZADO', 'VIGENTE', 'INCUMPLIDO'] },
        },
      },
      select: { arreglo: { select: { numeroArreglo: true } } },
    });
    if (enOtroArreglo) {
      throw new BadRequestException(
        `Una de las facturas ya está incluida en el arreglo ${enOtroArreglo.arreglo?.numeroArreglo}.`,
      );
    }

    const fechaPrimera = new Date(String(dto.fechaPrimeraCuota).slice(0, 10));
    if (Number.isNaN(fechaPrimera.getTime())) {
      throw new BadRequestException('La fecha de la primera cuota no es válida.');
    }

    const capitalTotal = facturas.reduce((sum, f) => sum + Number(f.saldoPendiente), 0);
    if (capitalTotal <= 0) {
      throw new BadRequestException('El saldo pendiente total de las facturas seleccionadas debe ser mayor a cero.');
    }

    // Correr simulación con los parámetros configurados
    const simulacion = this.simularAmortizacion({
      montoCapital: capitalTotal,
      tasaInteresAnual: dto.tasaInteresAnual,
      porcentajeGastosAdmin: dto.porcentajeGastosAdmin,
      numeroCuotas: dto.numeroCuotas,
      frecuencia: dto.frecuencia,
      fechaPrimeraCuota: dto.fechaPrimeraCuota,
      metodoAmortizacion: dto.metodoAmortizacion || config.metodoAmortizacionDefault,
      aplicaIvaIntereses: config.aplicaIvaIntereses,
      aplicaIvaGastosAdmin: config.aplicaIvaGastosAdmin,
    });

    return this.prisma.$transaction(async (tx) => {
      const numeroArreglo = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: sucursalIdResuelto,
        tipoDocumento: TipoDocumentoSerie.ARREGLO_PAGO,
        usuarioId,
      });

      // 1. Crear cabecera del Arreglo
      const arreglo = await tx.arregloPago.create({
        data: {
          empresaId,
          sucursalId: sucursalIdResuelto,
          clienteId: dto.clienteId,
          numeroArreglo,
          fechaEmision: new Date(),
          estado: 'SOLICITADO',
          moneda: 'NIO',
          tipoCambioEmision: tcInfo.tasa,
          capitalOriginal: capitalTotal,
          porcentajeGastosAdmin: dto.porcentajeGastosAdmin,
          montoGastosAdmin: simulacion.resumen.montoGastosAdmin,
          tasaInteresAnual: dto.tasaInteresAnual,
          montoTotalIntereses: simulacion.resumen.montoIntereses,
          montoTotalArreglo: simulacion.resumen.granTotalArreglo,
          saldoPendiente: simulacion.resumen.granTotalArreglo,
          numeroCuotas: dto.numeroCuotas,
          frecuencia: dto.frecuencia,
          fechaPrimeraCuota: new Date(dto.fechaPrimeraCuota.slice(0, 10)),
          metodoAmortizacion: dto.metodoAmortizacion || config.metodoAmortizacionDefault,
          penalidadIncumplimientoUsd: dto.penalidadIncumplimientoUsd || 0,
          solicitadoPorId: usuarioId,
          documentos: {
            create: facturas.map((f) => ({
              facturaId: f.id,
              saldoIncorporado: Number(f.saldoPendiente),
            })),
          },
          cuotas: {
            create: simulacion.tablaAmortizacion.map((c) => ({
              numeroCuota: c.numeroCuota,
              fechaVencimiento: new Date(c.fechaVencimiento),
              capital: c.capital,
              interes: c.interes,
              gastosAdmin: c.gastosAdmin,
              iva: c.iva,
              totalCuota: c.totalCuota,
              saldoCuota: c.totalCuota,
              estado: 'PENDIENTE',
            })),
          },
        },
        include: {
          documentos: true,
          cuotas: true,
        },
      });

      return arreglo;
    });
  }

  /**
   * Aprueba y formaliza un Arreglo de Pago.
   * Traslada las facturas originales a estado EN_ARREGLO (salen de la cartera ordinaria).
   */
  async aprobarArregloPago(empresaId: string, arregloId: string, usuarioId: string, rolesUsuario: string[]) {
    const config = await this.configService.getConfiguracion(empresaId);
    const rolRequerido = config.rolAprobacionArreglo || 'GERENTE';

    const tienePermiso = rolesUsuario.some((r) => ['ADMIN', 'SUPERADMIN', rolRequerido].includes(r));
    if (!tienePermiso) {
      throw new ForbiddenException(`Se requiere rol ${rolRequerido} o superior para autorizar y formalizar acuerdos de pago.`);
    }

    const arreglo = await this.prisma.arregloPago.findUnique({
      where: { id: arregloId },
      include: { documentos: true, cliente: true },
    });

    if (!arreglo || arreglo.empresaId !== empresaId) {
      throw new NotFoundException('Arreglo de pago no encontrado');
    }
    if (!['BORRADOR', 'SOLICITADO', 'APROBADO'].includes(arreglo.estado)) {
      throw new BadRequestException(`El arreglo no puede formalizarse desde el estado ${arreglo.estado}.`);
    }
    // Segregación de funciones: quien solicita no aprueba (salvo administrador).
    const esAdmin = rolesUsuario.some((r) => ['ADMIN', 'SUPERADMIN'].includes(String(r).toUpperCase()));
    if (!esAdmin && arreglo.solicitadoPorId && arreglo.solicitadoPorId === usuarioId) {
      throw new ForbiddenException('Quien solicitó el arreglo no puede aprobarlo.');
    }
    await assertFechaContableAbierta(this.prisma, empresaId, new Date());

    return this.prisma.$transaction(async (tx) => {
      // Reclamo atómico del estado: impide dos formalizaciones (y dos asientos) simultáneas.
      const reclamo = await tx.arregloPago.updateMany({
        where: { id: arregloId, empresaId, estado: { in: ['BORRADOR', 'SOLICITADO', 'APROBADO'] } },
        data: {
          estado: 'FORMALIZADO',
          aprobadoPorId: usuarioId,
          fechaAprobacion: new Date(),
          fechaFormalizacion: new Date(),
        },
      });
      if (reclamo.count !== 1) {
        throw new ConflictException('El arreglo ya fue formalizado o modificado por otro usuario.');
      }

      // 1. Las facturas deben seguir pendientes y con el mismo saldo incorporado.
      const facturaIds = arreglo.documentos.map((d) => d.facturaId).filter(Boolean) as string[];
      await lockRowsForUpdate(tx, 'facturas', facturaIds);
      for (const doc of arreglo.documentos) {
        if (!doc.facturaId) continue;
        const fac = await tx.factura.findFirst({
          where: { id: doc.facturaId, empresaId },
          select: { estadoCxc: true, saldoPendiente: true, folio: true },
        });
        if (
          !fac ||
          !['PENDIENTE', 'PARCIAL'].includes(String(fac.estadoCxc)) ||
          Math.abs(Number(fac.saldoPendiente) - Number(doc.saldoIncorporado)) > 0.01
        ) {
          throw new ConflictException(
            `La factura ${fac?.folio ?? doc.facturaId} cambió desde la solicitud del arreglo. Anule y vuelva a solicitarlo.`,
          );
        }
        await tx.factura.update({
          where: { id: doc.facturaId },
          data: { estadoCxc: 'EN_ARREGLO' },
        });
      }

      // 2. Formalizar arreglo
      const formalizado = await tx.arregloPago.findUniqueOrThrow({
        where: { id: arregloId },
        include: {
          documentos: true,
          cuotas: true,
          cliente: true,
        },
      });

      // 3. Asiento Contable CXC_ARREGLO por cargos de financiamiento (intereses, gastos admin e IVA)
      const montoIntereses = Math.round(Number(arreglo.montoTotalIntereses || 0) * 100) / 100;
      const montoGastos = Math.round(Number(arreglo.montoGastosAdmin || 0) * 100) / 100;
      const montoIva = Math.max(
        0,
        Math.round(
          (Number(arreglo.montoTotalArreglo || 0) -
            Number(arreglo.capitalOriginal || 0) -
            montoIntereses -
            montoGastos) *
            100,
        ) / 100,
      );
      const cargosAdicionales = Math.round((montoIntereses + montoGastos + montoIva) * 100) / 100;

      if (cargosAdicionales > 0 && tx.asientoContable?.create) {
        const numeroAsiento = await this.numberingService.next(tx, {
          empresaId,
          sucursalId: arreglo.sucursalId,
          tipoDocumento: TipoDocumentoSerie.ASIENTO,
          documentoId: arreglo.id,
          usuarioId,
        });
        const lineas: Array<{
          cuentaCodigo: string;
          cuentaNombre: string;
          debe: number;
          haber: number;
          conceptoLinea: string;
          clienteId?: string;
        }> = [
          {
            cuentaCodigo: config.cuentaMayorClientes || '110301',
            cuentaNombre: 'CUENTAS POR COBRAR CLIENTES',
            debe: cargosAdicionales,
            haber: 0,
            conceptoLinea: `Cargos por arreglo de pago ${arreglo.numeroArreglo}`,
            clienteId: arreglo.clienteId,
          },
        ];

        if (montoIntereses > 0) {
          lineas.push({
            cuentaCodigo: config.cuentaInteresesMoratorios || '410401',
            cuentaNombre: 'OTROS INGRESOS',
            debe: 0,
            haber: montoIntereses,
            conceptoLinea: `Intereses de financiamiento ${arreglo.numeroArreglo}`,
          });
        }
        if (montoGastos > 0) {
          lineas.push({
            cuentaCodigo: config.cuentaGastosAdministrativos || '410401',
            cuentaNombre: 'OTROS INGRESOS',
            debe: 0,
            haber: montoGastos,
            conceptoLinea: `Gastos administrativos ${arreglo.numeroArreglo}`,
          });
        }
        if (montoIva > 0) {
          lineas.push({
            cuentaCodigo: '210201',
            cuentaNombre: 'IVA 15% POR PAGAR',
            debe: 0,
            haber: montoIva,
            conceptoLinea: `IVA 15% cargos arreglo ${arreglo.numeroArreglo}`,
          });
        }

        await tx.asientoContable.create({
          data: {
            empresaId,
            sucursalId: arreglo.sucursalId,
            numeroAsiento,
            fecha: new Date(),
            tipoAsiento: 'CXC_ARREGLO',
            origenModulo: 'CXC',
            documentoReferencia: arreglo.numeroArreglo,
            concepto: `Formalización Arreglo de Pago ${arreglo.numeroArreglo} - ${arreglo.cliente?.nombre || 'Cliente'}`,
            totalDebe: cargosAdicionales,
            totalHaber: cargosAdicionales,
            cuadrado: true,
            estado: 'PUBLICADO',
            creadoPorId: usuarioId,
            lineas: { create: lineas },
          },
        });
      }

      return formalizado;
    });
  }

  /**
   * Aplica una penalidad por incumplimiento sobre un arreglo de pago (emitiendo Nota de Débito en C$).
   * Convierte la penalidad en USD pactada al TC BCN oficial del día.
   */
  async aplicarPenalidadArreglo(empresaId: string, arregloId: string, usuarioId: string) {
    const arreglo = await this.prisma.arregloPago.findUnique({
      where: { id: arregloId },
      include: { cliente: true },
    });

    if (!arreglo || arreglo.empresaId !== empresaId) {
      throw new NotFoundException('Arreglo no encontrado');
    }
    // La penalidad se aplica una sola vez y solo a un arreglo formalizado.
    if (!['FORMALIZADO', 'VIGENTE'].includes(arreglo.estado)) {
      throw new BadRequestException(
        arreglo.estado === 'INCUMPLIDO'
          ? 'La penalidad de este arreglo ya fue aplicada.'
          : 'Solo se puede aplicar penalidad a un arreglo formalizado o vigente.',
      );
    }
    await assertFechaContableAbierta(this.prisma, empresaId, new Date());
    const penalidadUsd = Number(arreglo.penalidadIncumplimientoUsd);
    if (penalidadUsd <= 0) {
      throw new BadRequestException('Este arreglo de pago no tiene una penalidad por incumplimiento pactada.');
    }

    const config = await this.configService.getConfiguracion(empresaId);
    const tcInfo = await this.tipoCambioService.getTipoCambioHoy();
    const tasaBcn = tcInfo.tasa;
    const montoCordobas = Math.round(penalidadUsd * tasaBcn * 100) / 100;

    return this.prisma.$transaction(async (tx) => {
      // Reclamo atómico: evita emitir dos notas de débito por la misma penalidad.
      const reclamo = await tx.arregloPago.updateMany({
        where: { id: arregloId, empresaId, estado: { in: ['FORMALIZADO', 'VIGENTE'] } },
        data: { estado: 'INCUMPLIDO' },
      });
      if (reclamo.count !== 1) {
        throw new ConflictException('La penalidad ya fue aplicada o el arreglo cambió de estado.');
      }

      const numeroNota = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: arreglo.sucursalId,
        tipoDocumento: TipoDocumentoSerie.NOTA_DEBITO,
        documentoId: arreglo.id,
        usuarioId,
      });

      // 1. Crear Nota de Débito por la penalidad
      const nota = await tx.notaDebito.create({
        data: {
          empresaId,
          sucursalId: arreglo.sucursalId,
          clienteId: arreglo.clienteId,
          tipoNota: 'DEBITO',
          numeroNota,
          fechaEmision: new Date(),
          fechaVence: new Date(Date.now() + 15 * 86400000), // 15 días de plazo
          moneda: 'NIO',
          montoMonedaOrigen: penalidadUsd,
          tipoCambioEmision: tasaBcn,
          subtotal: montoCordobas,
          iva: 0,
          total: montoCordobas,
          saldoPendiente: montoCordobas,
          condicionPago: 'CREDITO',
          estado: 'PENDIENTE',
          origen: 'PENALIDAD_ARREGLO',
          concepto: `Penalidad por incumplimiento de acuerdo ${arreglo.numeroArreglo} ($ ${penalidadUsd} USD @ TC ${tasaBcn})`,
        },
      });

      // 2. Generar Asiento Contable Automático de la Nota de Débito por Penalidad
      if (tx.asientoContable?.create) {
        const numeroAsiento = await this.numberingService.next(tx, {
          empresaId,
          sucursalId: arreglo.sucursalId,
          tipoDocumento: TipoDocumentoSerie.ASIENTO,
          documentoId: nota.id,
          usuarioId,
        });
        await tx.asientoContable.create({
          data: {
            empresaId,
            sucursalId: arreglo.sucursalId,
            numeroAsiento,
            fecha: new Date(),
            tipoAsiento: 'DIARIO',
            origenModulo: 'CXC',
            documentoReferencia: numeroNota,
            concepto: `Nota de Débito por Penalidad ${numeroNota} (${arreglo.numeroArreglo}) - ${arreglo.cliente?.nombre || 'Cliente'}`,
            totalDebe: montoCordobas,
            totalHaber: montoCordobas,
            cuadrado: true,
            estado: 'PUBLICADO',
            creadoPorId: usuarioId,
            lineas: {
              create: [
                {
                  cuentaCodigo: config.cuentaMayorClientes || '110301',
                  cuentaNombre: 'CUENTAS POR COBRAR CLIENTES',
                  debe: montoCordobas,
                  haber: 0,
                  conceptoLinea: `ND ${numeroNota} penalidad acuerdo ${arreglo.numeroArreglo}`,
                  clienteId: arreglo.clienteId,
                },
                {
                  cuentaCodigo: '410401',
                  cuentaNombre: 'OTROS INGRESOS',
                  debe: 0,
                  haber: montoCordobas,
                  conceptoLinea: `Ingreso por penalidad acuerdo ${arreglo.numeroArreglo}`,
                },
              ],
            },
          },
        });
      }

      return { nota, montoCordobas, tasaBcn, penalidadUsd };
    });
  }

  /**
   * Anula un acuerdo de pago: restaura las facturas a estado pendiente y anula las cuotas.
   */
  async anularArregloPago(empresaId: string, arregloId: string, motivo: string, usuarioId?: string) {
    const arreglo = await this.prisma.arregloPago.findUnique({
      where: { id: arregloId },
      include: {
        documentos: { include: { factura: true } },
        cuotas: true,
        cliente: true,
      },
    });

    if (!arreglo || arreglo.empresaId !== empresaId) {
      throw new NotFoundException('Arreglo no encontrado');
    }
    if (arreglo.estado === 'ANULADO') throw new BadRequestException('El acuerdo ya se encuentra anulado.');
    if (arreglo.estado === 'FINALIZADO') {
      throw new BadRequestException('No se puede anular un acuerdo ya finalizado.');
    }

    const tieneCuotasAbonadas = (arreglo.cuotas || []).some(
      (c: any) => Number(c.saldoCuota) < Number(c.totalCuota) - 0.01,
    );
    if (tieneCuotasAbonadas) {
      throw new BadRequestException(
        'No se puede anular un acuerdo de pago que ya tiene cuotas abonadas o pagadas. Anule primero los recibos de caja aplicados.',
      );
    }

    const config = await this.configService.getConfiguracion(empresaId);
    const fueFormalizado = ['FORMALIZADO', 'VIGENTE', 'INCUMPLIDO'].includes(arreglo.estado);

    if (fueFormalizado) {
      await assertFechaContableAbierta(this.prisma, empresaId, new Date());
    }

    return this.prisma.$transaction(async (tx) => {
      // Reclamo atómico y verificación de abonos dentro de la transacción: un recibo
      // aplicado en paralelo o una doble anulación no pasan.
      await lockRowForUpdate(tx, 'arreglos_pago', arregloId);
      const vigente = await tx.arregloPago.findFirst({
        where: { id: arregloId, empresaId },
        select: { estado: true, cuotas: { select: { saldoCuota: true, totalCuota: true } } },
      });
      if (!vigente || vigente.estado !== arreglo.estado) {
        throw new ConflictException('El acuerdo cambió de estado mientras se anulaba.');
      }
      if (
        (vigente.cuotas || []).some(
          (c: any) => Number(c.saldoCuota) < Number(c.totalCuota) - 0.01,
        )
      ) {
        throw new BadRequestException(
          'No se puede anular un acuerdo de pago que ya tiene cuotas abonadas o pagadas. Anule primero los recibos de caja aplicados.',
        );
      }

      const facturaIds = arreglo.documentos.map((d) => d.facturaId).filter(Boolean) as string[];
      await lockRowsForUpdate(tx, 'facturas', facturaIds);

      // Restaurar estado PENDIENTE / PARCIAL en facturas consolidadas (solo las que
      // este acuerdo puso en EN_ARREGLO).
      for (const doc of arreglo.documentos) {
        if (doc.facturaId) {
          const fac = await tx.factura.findFirst({
            where: { id: doc.facturaId, empresaId },
            select: { estadoCxc: true, saldoPendiente: true, total: true },
          });
          if (!fac || (fueFormalizado ? fac.estadoCxc !== 'EN_ARREGLO' : true)) continue;
          const esParcial =
            fac && Number(fac.saldoPendiente) < Number(fac.total) - 0.01;
          await tx.factura.update({
            where: { id: doc.facturaId },
            data: { estadoCxc: esParcial ? 'PARCIAL' : 'PENDIENTE' },
          });
        }
      }

      // Marcar cuotas como vencidas/anuladas y saldo en 0
      await tx.arregloPagoCuota.updateMany({
        where: { arregloId },
        data: { estado: 'VENCIDA', saldoCuota: 0 },
      });

      // Revertir asiento CXC_ARREGLO si se habían contabilizado cargos adicionales
      if (fueFormalizado && tx.asientoContable?.create) {
        const montoIntereses = Math.round(Number(arreglo.montoTotalIntereses || 0) * 100) / 100;
        const montoGastos = Math.round(Number(arreglo.montoGastosAdmin || 0) * 100) / 100;
        const montoIva = Math.max(
          0,
          Math.round(
            (Number(arreglo.montoTotalArreglo || 0) -
              Number(arreglo.capitalOriginal || 0) -
              montoIntereses -
              montoGastos) *
              100,
          ) / 100,
        );
        const cargosAdicionales = Math.round((montoIntereses + montoGastos + montoIva) * 100) / 100;

        if (cargosAdicionales > 0) {
          const numeroAsiento = await this.numberingService.next(tx, {
            empresaId,
            sucursalId: arreglo.sucursalId,
            tipoDocumento: TipoDocumentoSerie.ASIENTO,
            documentoId: arreglo.id,
            usuarioId,
          });
          const lineasReverso: Array<{
            cuentaCodigo: string;
            cuentaNombre: string;
            debe: number;
            haber: number;
            conceptoLinea: string;
            clienteId?: string;
          }> = [];

          if (montoIntereses > 0) {
            lineasReverso.push({
              cuentaCodigo: config.cuentaInteresesMoratorios || '410401',
              cuentaNombre: 'OTROS INGRESOS',
              debe: montoIntereses,
              haber: 0,
              conceptoLinea: `Reversión intereses arreglo ${arreglo.numeroArreglo}`,
            });
          }
          if (montoGastos > 0) {
            lineasReverso.push({
              cuentaCodigo: config.cuentaGastosAdministrativos || '410401',
              cuentaNombre: 'OTROS INGRESOS',
              debe: montoGastos,
              haber: 0,
              conceptoLinea: `Reversión gastos admin arreglo ${arreglo.numeroArreglo}`,
            });
          }
          if (montoIva > 0) {
            lineasReverso.push({
              cuentaCodigo: '210201',
              cuentaNombre: 'IVA 15% POR PAGAR',
              debe: montoIva,
              haber: 0,
              conceptoLinea: `Reversión IVA arreglo ${arreglo.numeroArreglo}`,
            });
          }
          lineasReverso.push({
            cuentaCodigo: config.cuentaMayorClientes || '110301',
            cuentaNombre: 'CUENTAS POR COBRAR CLIENTES',
            debe: 0,
            haber: cargosAdicionales,
            conceptoLinea: `Reversión cargos arreglo ${arreglo.numeroArreglo}`,
            clienteId: arreglo.clienteId,
          });

          await tx.asientoContable.create({
            data: {
              empresaId,
              sucursalId: arreglo.sucursalId,
              numeroAsiento,
              fecha: new Date(),
              tipoAsiento: 'CXC_REVERSION',
              origenModulo: 'CXC',
              documentoReferencia: arreglo.numeroArreglo,
              concepto: `Anulación Arreglo de Pago ${arreglo.numeroArreglo}: ${motivo}`,
              totalDebe: cargosAdicionales,
              totalHaber: cargosAdicionales,
              cuadrado: true,
              estado: 'PUBLICADO',
              creadoPorId: usuarioId || null,
              lineas: { create: lineasReverso },
            },
          });
        }
      }

      // Anular acuerdo
      return tx.arregloPago.update({
        where: { id: arregloId },
        data: {
          estado: 'ANULADO',
          saldoPendiente: 0,
          motivoAnulacion: motivo,
        },
      });
    });
  }

  async listarArreglos(
    empresaId: string,
    filtrosOrSucursalId?: string | { sucursalId?: string; clienteId?: string; estado?: any },
    clienteId?: string,
  ) {
    const where: any = { empresaId };
    if (typeof filtrosOrSucursalId === 'string') {
      if (filtrosOrSucursalId) where.sucursalId = filtrosOrSucursalId;
      if (clienteId) where.clienteId = clienteId;
    } else if (filtrosOrSucursalId && typeof filtrosOrSucursalId === 'object') {
      if (filtrosOrSucursalId.sucursalId) where.sucursalId = filtrosOrSucursalId.sucursalId;
      if (filtrosOrSucursalId.clienteId) where.clienteId = filtrosOrSucursalId.clienteId;
      if (filtrosOrSucursalId.estado) where.estado = filtrosOrSucursalId.estado;
    }

    return this.prisma.arregloPago.findMany({
      where,
      include: {
        cliente: true,
        sucursal: true,
        cuotas: { orderBy: { numeroCuota: 'asc' } },
        documentos: { include: { factura: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getArregloPorId(id: string) {
    const arreglo = await this.prisma.arregloPago.findUnique({
      where: { id },
      include: {
        cliente: true,
        sucursal: true,
        empresa: true,
        solicitadoPor: { select: { nombre: true, apellido: true } },
        aprobadoPor: { select: { nombre: true, apellido: true } },
        cuotas: { orderBy: { numeroCuota: 'asc' } },
        documentos: {
          include: {
            factura: true,
            notaDebito: true,
          },
        },
      },
    });

    if (!arreglo) throw new NotFoundException('Arreglo de pago no encontrado');
    return arreglo;
  }

  async obtenerArregloPorId(empresaId: string, id: string) {
    const arreglo = await this.getArregloPorId(id);
    if (arreglo.empresaId && arreglo.empresaId !== empresaId) {
      throw new NotFoundException('Arreglo de pago no encontrado');
    }
    return arreglo;
  }

  async simularArreglo(empresaId: string, dto: SimularArregloDto) {
    const config = await this.configService.getConfiguracion(empresaId);
    return this.simularAmortizacion({
      ...dto,
      aplicaIvaIntereses: dto.aplicaIvaIntereses !== undefined ? dto.aplicaIvaIntereses : config.aplicaIvaIntereses,
      aplicaIvaGastosAdmin: dto.aplicaIvaGastosAdmin !== undefined ? dto.aplicaIvaGastosAdmin : config.aplicaIvaGastosAdmin,
      metodoAmortizacion: dto.metodoAmortizacion || config.metodoAmortizacionDefault,
    });
  }

  async formalizarArreglo(empresaId: string, dto: CreateArregloPagoDto, usuarioId: string) {
    const arregloSolicitado = await this.solicitarArregloPago(empresaId, usuarioId, dto);
    return this.aprobarArregloPago(empresaId, arregloSolicitado.id, usuarioId, ['ADMIN', 'GERENTE']);
  }

  async anularArreglo(empresaId: string, id: string, motivo: string, usuarioId?: string) {
    return this.anularArregloPago(empresaId, id, motivo, usuarioId);
  }

  async aplicarPenalidadIncumplimiento(empresaId: string, id: string, usuarioId: string) {
    return this.aplicarPenalidadArreglo(empresaId, id, usuarioId);
  }
}
