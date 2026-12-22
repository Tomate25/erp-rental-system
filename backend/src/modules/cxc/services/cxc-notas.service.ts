import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateNotaDto } from '../dto/create-nota.dto';
import { TipoCambioService } from './tipo-cambio.service';
import { CxcConfiguracionService } from './cxc-configuracion.service';
import { EstadoNotaCxc, OrigenNotaCxc, TipoNotaCxc, TipoDocumentoSerie } from '@prisma/client';
import { NumberingService } from '../../numbering/services/numbering.service';
import { lockRowForUpdate } from '../../../common/utils/row-lock.util';
import { assertFechaContableAbierta } from '../../accounting/utils/periodo-contable.util';

@Injectable()
export class CxcNotasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tipoCambioService: TipoCambioService,
    private readonly configService: CxcConfiguracionService,
    private readonly numberingService: NumberingService,
  ) {}

  async crearNota(empresaId: string, dto: CreateNotaDto, usuarioId?: string) {
    const config = await this.configService.obtenerConfiguracion(empresaId);
    const tasaBcn = await this.tipoCambioService.obtenerTasaDelDia(new Date());

    const cliente = await this.prisma.cliente.findUnique({
      where: { id: dto.clienteId },
    });
    if (!cliente || cliente.empresaId !== empresaId) {
      throw new NotFoundException(`Cliente con ID ${dto.clienteId} no encontrado`);
    }

    const subtotal = Number(dto.subtotal);
    const iva = Number(dto.iva || 0);
    const total = Number(dto.total);

    if (subtotal <= 0 || total <= 0) {
      throw new BadRequestException('El subtotal y el total de la nota deben ser mayores a cero');
    }
    if (Math.abs(subtotal + iva - total) > 0.05) {
      throw new BadRequestException('El total de la nota no coincide con la suma de subtotal + IVA');
    }
    const ivaEsperado = Math.round(subtotal * 0.15 * 100) / 100;
    if (iva !== 0 && Math.abs(iva - ivaEsperado) > 0.05) {
      throw new BadRequestException(
        `El IVA de la nota debe ser 0 o el 15% del subtotal (C$ ${ivaEsperado.toFixed(2)}).`,
      );
    }

    const tipoNota = dto.tipoNota || TipoNotaCxc.DEBITO;

    // Una nota de crédito siempre reduce una factura concreta: sin referencia
    // nacería pagada y condonaría cartera sin control.
    if (tipoNota === TipoNotaCxc.CREDITO && !dto.facturaReferenciaId) {
      throw new BadRequestException(
        'La nota de crédito debe indicar la factura de referencia a la que se aplica.',
      );
    }

    if (dto.facturaReferenciaId) {
      const facRef = await this.prisma.factura.findFirst({
        where: { id: dto.facturaReferenciaId, empresaId, clienteId: dto.clienteId },
        select: { id: true },
      });
      if (!facRef) {
        throw new NotFoundException('La factura de referencia no existe o no pertenece al cliente.');
      }
    }
    if (dto.devolucionId) {
      const dev = await this.prisma.devolucion.findFirst({
        where: { id: dto.devolucionId, sucursal: { empresaId } },
        select: { id: true },
      });
      if (!dev) {
        throw new NotFoundException('La devolución de referencia no existe en la empresa.');
      }
    }

    const condicionPago = dto.condicionPago || 'CREDITO';
    const esContado = condicionPago === 'CONTADO';
    const esCreditoNota = tipoNota === TipoNotaCxc.CREDITO;
    // Las Notas de Crédito aplican de inmediato contra cartera (no quedan como saldo por cobrar)
    const saldoPendiente = esContado || esCreditoNota ? 0 : total;
    const estado = esContado || esCreditoNota ? EstadoNotaCxc.PAGADA : EstadoNotaCxc.PENDIENTE;

    const fechaVence = dto.fechaVence ? new Date(dto.fechaVence) : new Date();

    // Resolver sucursal de manera robusta (UUID o código)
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

    return this.prisma.$transaction(async (tx) => {
      await assertFechaContableAbierta(tx, empresaId, new Date());

      const docTipo =
        tipoNota === TipoNotaCxc.DEBITO
          ? TipoDocumentoSerie.NOTA_DEBITO
          : TipoDocumentoSerie.NOTA_CREDITO;

      const numeroNota = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: sucursalIdResuelto,
        tipoDocumento: docTipo,
        usuarioId,
      });

      const nota = await tx.notaDebito.create({
        data: {
          empresaId,
          sucursalId: sucursalIdResuelto,
          clienteId: dto.clienteId,
          tipoNota,
          numeroNota,
          fechaEmision: new Date(),
          fechaVence,
          moneda: dto.moneda || 'NIO',
          montoMonedaOrigen: total,
          tipoCambioEmision: tasaBcn,
          subtotal,
          iva,
          total,
          saldoPendiente,
          condicionPago,
          estado,
          origen: dto.origen,
          concepto: dto.concepto,
          devolucionId: dto.devolucionId || null,
          facturaReferenciaId: dto.facturaReferenciaId || null,
        },
        include: {
          cliente: { select: { id: true, nombre: true, rfc: true } },
          sucursal: { select: { id: true, nombre: true } },
        },
      });

      // Si es Nota de Crédito con factura de referencia, validar y aplicar reducción de saldo
      if (tipoNota === TipoNotaCxc.CREDITO && dto.facturaReferenciaId) {
        await lockRowForUpdate(tx, 'facturas', dto.facturaReferenciaId);
        const fac = await tx.factura.findUnique({ where: { id: dto.facturaReferenciaId } });
        if (
          !fac ||
          fac.empresaId !== empresaId ||
          fac.clienteId !== dto.clienteId
        ) {
          throw new NotFoundException('La factura de referencia no existe o no pertenece al cliente.');
        }
        if (fac.estado === 'CANCELADA') {
          throw new BadRequestException(`La factura ${fac.folio} está cancelada.`);
        }
        const saldoPrevio = Number(fac.saldoPendiente);
        if (total > saldoPrevio + 0.01) {
          throw new BadRequestException(
            `El monto de la Nota de Crédito (C$ ${total.toFixed(2)}) excede el saldo pendiente de la factura ${fac.folio} (C$ ${saldoPrevio.toFixed(2)}).`,
          );
        }
        const nuevoSaldo = Math.max(0, Math.round((saldoPrevio - total) * 100) / 100);
        await tx.factura.update({
          where: { id: fac.id },
          data: {
            saldoPendiente: nuevoSaldo,
            estadoCxc: nuevoSaldo <= 0.01 ? 'PAGADA' : 'PARCIAL',
            ...(nuevoSaldo <= 0.01 ? { estado: 'PAGADA' } : {}),
          },
        });
      }

      // Generar Asiento Contable Automático
      const numeroAsiento = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: sucursalIdResuelto,
        tipoDocumento: TipoDocumentoSerie.ASIENTO,
        documentoId: nota.id,
        usuarioId,
      });
      const lineas: Array<{
        cuentaCodigo: string;
        cuentaNombre: string;
        debe: number;
        haber: number;
        conceptoLinea: string;
        clienteId?: string;
      }> = [];

      if (tipoNota === TipoNotaCxc.DEBITO) {
        if (condicionPago === 'CREDITO') {
          // Cargo: 110301 CUENTAS POR COBRAR CLIENTES
          lineas.push({
            cuentaCodigo: config.cuentaMayorClientes || '110301',
            cuentaNombre: 'CUENTAS POR COBRAR CLIENTES',
            debe: total,
            haber: 0,
            conceptoLinea: `ND ${numeroNota} a favor de cartera – ${cliente.nombre}`,
            clienteId: cliente.id,
          });
        } else {
          // Cargo: CAJA GENERAL
          lineas.push({
            cuentaCodigo: '110101',
            cuentaNombre: 'CAJA GENERAL',
            debe: total,
            haber: 0,
            conceptoLinea: `Cobro contado ND ${numeroNota} – ${cliente.nombre}`,
          });
        }

        // Abono: Cuenta de Ingreso según origen
        let cuentaIngreso = '410401';
        let nombreIngreso = 'OTROS INGRESOS';
        if (dto.origen === OrigenNotaCxc.INTERES_MORA) {
          cuentaIngreso = config.cuentaInteresesMoratorios || '410401';
          nombreIngreso = 'OTROS INGRESOS';
        } else if (dto.origen === OrigenNotaCxc.AJUSTE) {
          cuentaIngreso = config.cuentaGastosAdministrativos || '410401';
          nombreIngreso = 'OTROS INGRESOS';
        } else if (dto.origen === OrigenNotaCxc.PENALIDAD_ARREGLO) {
          cuentaIngreso = '410401';
          nombreIngreso = 'OTROS INGRESOS';
        }

        lineas.push({
          cuentaCodigo: cuentaIngreso,
          cuentaNombre: nombreIngreso,
          debe: 0,
          haber: subtotal,
          conceptoLinea: `${dto.concepto} (ND ${numeroNota})`,
        });

        if (iva > 0) {
          lineas.push({
            cuentaCodigo: '210201',
            cuentaNombre: 'IVA 15% POR PAGAR',
            debe: 0,
            haber: iva,
            conceptoLinea: `IVA 15% ND ${numeroNota}`,
          });
        }
      } else {
        // NOTA DE CRÉDITO
        lineas.push({
          cuentaCodigo: '410103',
          cuentaNombre: 'DESCUENTOS Y DEVOLUCIONES SOBRE VENTAS',
          debe: subtotal,
          haber: 0,
          conceptoLinea: `Descuento/Ajuste NC ${numeroNota}`,
        });

        if (iva > 0) {
          lineas.push({
            cuentaCodigo: '210201',
            cuentaNombre: 'IVA 15% POR PAGAR',
            debe: iva,
            haber: 0,
            conceptoLinea: `IVA 15% ajuste NC ${numeroNota}`,
          });
        }

        lineas.push({
          cuentaCodigo: config.cuentaMayorClientes || '110301',
          cuentaNombre: 'CUENTAS POR COBRAR CLIENTES',
          debe: 0,
          haber: total,
          conceptoLinea: `Abono a cartera por NC ${numeroNota} – ${cliente.nombre}`,
          clienteId: cliente.id,
        });
      }

      await tx.asientoContable.create({
        data: {
          empresaId,
          sucursalId: sucursalIdResuelto,
          numeroAsiento,
          fecha: new Date(),
          tipoAsiento: 'DIARIO',
          origenModulo: 'CXC',
          documentoReferencia: numeroNota,
          concepto: `${tipoNota === TipoNotaCxc.DEBITO ? 'Nota de Débito' : 'Nota de Crédito'} ${numeroNota}: ${dto.concepto}`,
          totalDebe: total,
          totalHaber: total,
          cuadrado: true,
          estado: 'PUBLICADO',
          creadoPorId: usuarioId || null,
          lineas: {
            create: lineas.map((l) => ({
              cuentaCodigo: l.cuentaCodigo,
              cuentaNombre: l.cuentaNombre,
              debe: l.debe,
              haber: l.haber,
              conceptoLinea: l.conceptoLinea,
              clienteId: l.clienteId || null,
            })),
          },
        },
      });

      return nota;
    });
  }

  async listarNotas(
    empresaId: string,
    filtros: {
      clienteId?: string;
      tipoNota?: TipoNotaCxc;
      estado?: EstadoNotaCxc;
      sucursalId?: string;
    },
  ) {
    const where: any = { empresaId };
    if (filtros.clienteId) where.clienteId = filtros.clienteId;
    if (filtros.tipoNota) where.tipoNota = filtros.tipoNota;
    if (filtros.estado) where.estado = filtros.estado;
    if (filtros.sucursalId) where.sucursalId = filtros.sucursalId;

    return this.prisma.notaDebito.findMany({
      where,
      orderBy: { fechaEmision: 'desc' },
      include: {
        cliente: { select: { id: true, nombre: true, rfc: true, tipoCliente: true } },
        sucursal: { select: { id: true, nombre: true } },
        facturaReferencia: { select: { id: true, folio: true, total: true } },
      },
    });
  }

  async obtenerNotaPorId(empresaId: string, id: string) {
    const nota = await this.prisma.notaDebito.findFirst({
      where: { id, empresaId },
      include: {
        cliente: true,
        sucursal: true,
        facturaReferencia: true,
        devolucion: true,
        reciboAplicaciones: {
          include: {
            reciboCaja: true,
          },
        },
        arregloDocumentos: {
          include: {
            arreglo: true,
          },
        },
      },
    });
    if (!nota) {
      throw new NotFoundException(`Nota con ID ${id} no encontrada`);
    }
    return nota;
  }

  async anularNota(empresaId: string, id: string, motivo: string, usuarioId?: string) {
    const config = await this.configService.obtenerConfiguracion(empresaId);

    return this.prisma.$transaction(async (tx) => {
      // Bloqueo y relectura: dos anulaciones simultáneas no pueden restaurar el saldo dos veces.
      await lockRowForUpdate(tx, 'notas_debito', id);
      const nota = await tx.notaDebito.findFirst({
        where: { id, empresaId },
        include: {
          reciboAplicaciones: {
            include: {
              reciboCaja: { select: { estado: true } },
            },
          },
          arregloDocumentos: {
            include: {
              arreglo: true,
            },
          },
          cliente: true,
        },
      });

      if (!nota) {
        throw new NotFoundException(`Nota con ID ${id} no encontrada`);
      }
      if (nota.estado === EstadoNotaCxc.ANULADA) {
        throw new BadRequestException('La nota ya se encuentra anulada');
      }
      const recibosActivos = (nota.reciboAplicaciones || []).filter(
        (r: any) => !r.reciboCaja || r.reciboCaja.estado !== 'ANULADO',
      );
      if (recibosActivos.length > 0) {
        throw new BadRequestException('No se puede anular una nota que tiene abonos o pagos aplicados mediante Recibos de Caja');
      }
      const arreglosActivos = (nota.arregloDocumentos || []).filter((a) => a.arreglo.estado !== 'ANULADO');
      if (arreglosActivos.length > 0) {
        throw new BadRequestException('No se puede anular una nota que está incorporada en un Arreglo de Pago activo');
      }

      await assertFechaContableAbierta(tx, empresaId, new Date());

      const notaActualizada = await tx.notaDebito.update({
        where: { id },
        data: {
          estado: EstadoNotaCxc.ANULADA,
          saldoPendiente: 0,
        },
      });

      // Si fue una NC que redujo saldo de una factura, restaurar el saldo de la factura
      if (nota.tipoNota === TipoNotaCxc.CREDITO && nota.facturaReferenciaId) {
        await lockRowForUpdate(tx, 'facturas', nota.facturaReferenciaId);
        const fac = await tx.factura.findUnique({ where: { id: nota.facturaReferenciaId } });
        if (fac?.estado === 'CANCELADA') {
          throw new BadRequestException(
            `La factura ${fac.folio} está cancelada; no se puede reabrir su saldo.`,
          );
        }
        if (fac) {
          const nuevoSaldo = Math.min(
            Number(fac.total),
            Math.round((Number(fac.saldoPendiente) + Number(nota.total)) * 100) / 100,
          );
          await tx.factura.update({
            where: { id: fac.id },
            data: {
              saldoPendiente: nuevoSaldo,
              estadoCxc: nuevoSaldo >= Number(fac.total) - 0.01 ? 'PENDIENTE' : 'PARCIAL',
              estado: 'PENDIENTE',
            },
          });
        }
      }

      // Asiento contable de reversión
      const numeroAsiento = await this.numberingService.next(tx, {
        empresaId,
        sucursalId: nota.sucursalId,
        tipoDocumento: TipoDocumentoSerie.ASIENTO,
        documentoId: nota.id,
        usuarioId,
      });
      const total = Number(nota.total);
      const subtotal = Number(nota.subtotal);
      const iva = Number(nota.iva);

      const lineas: Array<{
        cuentaCodigo: string;
        cuentaNombre: string;
        debe: number;
        haber: number;
        conceptoLinea: string;
        clienteId?: string;
      }> = [];

      if (nota.tipoNota === TipoNotaCxc.DEBITO) {
        let cuentaIngreso = '410401';
        let nombreIngreso = 'OTROS INGRESOS';
        if (nota.origen === OrigenNotaCxc.INTERES_MORA) {
          cuentaIngreso = config.cuentaInteresesMoratorios || '410401';
          nombreIngreso = 'OTROS INGRESOS';
        } else if (nota.origen === OrigenNotaCxc.AJUSTE) {
          cuentaIngreso = config.cuentaGastosAdministrativos || '410401';
          nombreIngreso = 'OTROS INGRESOS';
        }

        lineas.push({
          cuentaCodigo: cuentaIngreso,
          cuentaNombre: nombreIngreso,
          debe: subtotal,
          haber: 0,
          conceptoLinea: `Reversión por anulación ${nota.numeroNota}`,
        });

        if (iva > 0) {
          lineas.push({
            cuentaCodigo: '210201',
            cuentaNombre: 'IVA 15% POR PAGAR',
            debe: iva,
            haber: 0,
            conceptoLinea: `Reversión IVA ${nota.numeroNota}`,
          });
        }

        if (nota.condicionPago === 'CONTADO') {
          lineas.push({
            cuentaCodigo: '110101',
            cuentaNombre: 'CAJA GENERAL',
            debe: 0,
            haber: total,
            conceptoLinea: `Reversión cobro contado ND ${nota.numeroNota} – ${nota.cliente.nombre}`,
          });
        } else {
          lineas.push({
            cuentaCodigo: config.cuentaMayorClientes || '110301',
            cuentaNombre: 'CUENTAS POR COBRAR CLIENTES',
            debe: 0,
            haber: total,
            conceptoLinea: `Reversión ND ${nota.numeroNota} – ${nota.cliente.nombre}`,
            clienteId: nota.cliente.id,
          });
        }
      } else {
        // Reversión NC
        lineas.push({
          cuentaCodigo: config.cuentaMayorClientes || '110301',
          cuentaNombre: 'CUENTAS POR COBRAR CLIENTES',
          debe: total,
          haber: 0,
          conceptoLinea: `Reversión NC ${nota.numeroNota} – ${nota.cliente.nombre}`,
          clienteId: nota.cliente.id,
        });

        lineas.push({
          cuentaCodigo: '410103',
          cuentaNombre: 'DESCUENTOS Y DEVOLUCIONES SOBRE VENTAS',
          debe: 0,
          haber: subtotal,
          conceptoLinea: `Reversión ajuste NC ${nota.numeroNota}`,
        });

        if (iva > 0) {
          lineas.push({
            cuentaCodigo: '210201',
            cuentaNombre: 'IVA 15% POR PAGAR',
            debe: 0,
            haber: iva,
            conceptoLinea: `Reversión IVA NC ${nota.numeroNota}`,
          });
        }
      }

      await tx.asientoContable.create({
        data: {
          empresaId,
          sucursalId: nota.sucursalId,
          numeroAsiento,
          fecha: new Date(),
          tipoAsiento: 'CXC_REVERSION',
          origenModulo: 'CXC',
          documentoReferencia: nota.numeroNota,
          concepto: `Anulación de Nota ${nota.numeroNota}: ${motivo}`,
          totalDebe: total,
          totalHaber: total,
          cuadrado: true,
          estado: 'PUBLICADO',
          creadoPorId: usuarioId || null,
          lineas: {
            create: lineas.map((l) => ({
              cuentaCodigo: l.cuentaCodigo,
              cuentaNombre: l.cuentaNombre,
              debe: l.debe,
              haber: l.haber,
              conceptoLinea: l.conceptoLinea,
              clienteId: l.clienteId || null,
            })),
          },
        },
      });

      return notaActualizada;
    });
  }

  private async generarSiguienteNumeroNota(empresaId: string, prefijo: string): Promise<string> {
    const ult = await this.prisma.notaDebito.findFirst({
      where: {
        empresaId,
        numeroNota: { startsWith: `${prefijo}-` },
      },
      orderBy: { createdAt: 'desc' },
      select: { numeroNota: true },
    });

    let correlativo = 1;
    if (ult?.numeroNota) {
      const match = ult.numeroNota.match(new RegExp(`^${prefijo}-(\\d+)`));
      if (match) correlativo = parseInt(match[1], 10) + 1;
    }
    return `${prefijo}-${String(correlativo).padStart(6, '0')}`;
  }

  private async generarSiguienteNumeroAsiento(empresaId: string, tx: any): Promise<string> {
    const year = new Date().getFullYear();
    const prefijo = `AS-${year}-`;
    const ult = await tx.asientoContable.findFirst({
      where: { empresaId, numeroAsiento: { startsWith: prefijo } },
      orderBy: { createdAt: 'desc' },
      select: { numeroAsiento: true },
    });
    let correlativo = 1;
    if (ult?.numeroAsiento) {
      const match = ult.numeroAsiento.match(new RegExp(`^${prefijo}(\\d+)`));
      if (match) correlativo = parseInt(match[1], 10) + 1;
    }
    return `${prefijo}${String(correlativo).padStart(6, '0')}`;
  }
}
