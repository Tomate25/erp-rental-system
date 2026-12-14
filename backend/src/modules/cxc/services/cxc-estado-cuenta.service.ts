import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { TipoCambioService } from './tipo-cambio.service';

export interface MovimientoEstadoCuenta {
  id: string;
  fecha: Date;
  tipoMovimiento: 'FACTURA' | 'NOTA_DEBITO' | 'RECIBO_CAJA' | 'ANTICIPO' | 'ARREGLO_PAGO';
  numeroDocumento: string;
  concepto: string;
  moneda: string;
  montoOriginal: number;
  tipoCambio: number;
  cargo: number;      // Aumento de deuda (Factura, Nota Débito) en moneda visualizada
  abono: number;      // Disminución de deuda (Recibo Caja, Retenciones) en moneda visualizada
  retenciones: number;
  saldoAcumulado: number;
  estado: string;
}

export interface EstadoCuentaClienteResult {
  cliente: {
    id: string;
    nombre: string;
    razonSocial: string | null;
    rfc: string;
    limiteCredito: number | null;
    diasCredito: number;
    esRetenedor: boolean;
    direccion: string | null;
    telefono: string | null;
    email: string | null;
  };
  empresa: {
    nombre: string;
    rfc: string;
    direccion: string | null;
    telefono: string | null;
  };
  resumen: {
    saldoActualCordobas: number;
    saldoActualVisualizado: number;
    totalCargos: number;
    totalAbonos: number;
    monedaVisualizacion: 'NIO' | 'USD';
    tipoCambioBcn: number;
  };
  movimientos: MovimientoEstadoCuenta[];
}

@Injectable()
export class CxcEstadoCuentaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tipoCambioService: TipoCambioService,
  ) {}

  private round2(val: number): number {
    return Math.round((Number(val) || 0) * 100) / 100;
  }

  private convertAmount(
    amountCordobas: number,
    monedaVisualizacion: 'NIO' | 'USD',
    tasaBcn: number,
  ): number {
    if (monedaVisualizacion === 'USD' && tasaBcn > 0) {
      return this.round2(amountCordobas / tasaBcn);
    }
    return this.round2(amountCordobas);
  }

  private buildEstadoCuenta(params: {
    cliente: any;
    empresa: any;
    facturas: any[];
    notasDebito: any[];
    recibos: any[];
    tasaBcn: number;
    monedaVisualizacion: 'NIO' | 'USD';
    fechaDesde?: string;
    fechaHasta?: string;
  }): EstadoCuentaClienteResult {
    const {
      cliente,
      empresa,
      facturas,
      notasDebito,
      recibos,
      tasaBcn,
      monedaVisualizacion,
      fechaDesde,
      fechaHasta,
    } = params;

    const movimientosRaw: Array<{
      id: string;
      fecha: Date;
      tipoMovimiento: 'FACTURA' | 'NOTA_DEBITO' | 'RECIBO_CAJA' | 'ANTICIPO' | 'ARREGLO_PAGO';
      numeroDocumento: string;
      concepto: string;
      moneda: string;
      montoOriginal: number;
      tipoCambio: number;
      cargo: number;
      abono: number;
      retenciones: number;
      estado: string;
    }> = [];

    facturas.forEach((f) => {
      const totalC$ = Number(f.total);
      const isMantenimiento =
        f.tipoFactura === 'CARGO_DANOS' || Boolean(f.devolucionId);
      const isContado = String(f.condicionPago || '').toUpperCase() === 'CONTADO';
      movimientosRaw.push({
        id: f.id,
        fecha: f.fechaEmision,
        tipoMovimiento: 'FACTURA',
        numeroDocumento: f.folio,
        concepto: isMantenimiento
          ? `Factura por Mantenimiento y Taller ${f.folio}`
          : isContado
            ? `Factura de Contado ${f.folio}`
            : `Factura a Crédito ${f.folio}`,
        moneda: f.moneda || 'NIO',
        montoOriginal: Number(f.montoMonedaOrigen) || totalC$,
        tipoCambio: Number(f.tipoCambioEmision) || 1.0,
        cargo: totalC$,
        abono: 0,
        retenciones: 0,
        estado: f.estadoCxc || f.estado || 'EMITIDA',
      });

      (f.pagos || []).forEach((p: any) => {
        const montoPago = Number(p.monto);
        movimientosRaw.push({
          id: p.id,
          fecha: p.fechaPago,
          tipoMovimiento: 'RECIBO_CAJA',
          numeroDocumento: p.referencia || `PAGO-${f.folio}`,
          concepto: isMantenimiento
            ? `Cobro Mantenimiento Factura ${f.folio} (${p.metodo})`
            : `Abono/Pago Factura ${f.folio} (${p.metodo})`,
          moneda: f.moneda || 'NIO',
          montoOriginal: montoPago,
          tipoCambio: Number(f.tipoCambioEmision) || 1.0,
          cargo: 0,
          abono: montoPago,
          retenciones: 0,
          estado: 'PAGADA',
        });
      });

      // Si factura de CONTADO tiene retención aplicada, acreditarla para no dejar saldo ficticio
      const retencionFac = Number(f.retencionIva || 0);
      if (isContado && retencionFac > 0) {
        movimientosRaw.push({
          id: `${f.id}-ret`,
          fecha: f.fechaEmision,
          tipoMovimiento: 'RECIBO_CAJA',
          numeroDocumento: `RET-${f.folio}`,
          concepto: `Retención fiscal aplicada en Factura de Contado ${f.folio}`,
          moneda: f.moneda || 'NIO',
          montoOriginal: retencionFac,
          tipoCambio: Number(f.tipoCambioEmision) || 1.0,
          cargo: 0,
          abono: retencionFac,
          retenciones: retencionFac,
          estado: 'PAGADA',
        });
      }
    });

    notasDebito.forEach((nd) => {
      const totalC$ = Number(nd.total);
      const isCredito = String(nd.tipoNota || '').toUpperCase() === 'CREDITO';
      const isContadoNd = !isCredito && String(nd.condicionPago || '').toUpperCase() === 'CONTADO';
      movimientosRaw.push({
        id: nd.id,
        fecha: nd.fechaEmision,
        tipoMovimiento: 'NOTA_DEBITO',
        numeroDocumento: nd.numeroNota,
        concepto: `${isCredito ? 'Nota de Crédito' : 'Nota de Débito'} ${nd.numeroNota}: ${nd.concepto}`,
        moneda: nd.moneda || 'NIO',
        montoOriginal: Number(nd.montoMonedaOrigen) || totalC$,
        tipoCambio: Number(nd.tipoCambioEmision) || 1.0,
        cargo: isCredito ? 0 : totalC$,
        abono: isCredito ? totalC$ : 0,
        retenciones: 0,
        estado: nd.estado,
      });

      // Una Nota de Débito de CONTADO se cobra inmediatamente en caja (no queda pendiente en cartera)
      if (isContadoNd) {
        movimientosRaw.push({
          id: `${nd.id}-contado`,
          fecha: nd.fechaEmision,
          tipoMovimiento: 'RECIBO_CAJA',
          numeroDocumento: `CAJA-${nd.numeroNota}`,
          concepto: `Cobro de Contado Nota de Débito ${nd.numeroNota}`,
          moneda: nd.moneda || 'NIO',
          montoOriginal: Number(nd.montoMonedaOrigen) || totalC$,
          tipoCambio: Number(nd.tipoCambioEmision) || 1.0,
          cargo: 0,
          abono: totalC$,
          retenciones: 0,
          estado: 'PAGADA',
        });
      }
    });

    recibos.forEach((rc) => {
      const retTotal =
        Number(rc.montoRetencionIr || 0) +
        Number(rc.montoRetencionImi || 0) +
        Number(rc.otrasRetenciones || 0);
      const abonoTotal = Number(rc.totalLiquidado || 0);
      movimientosRaw.push({
        id: rc.id,
        fecha: new Date(rc.fechaRecibo),
        tipoMovimiento: 'RECIBO_CAJA',
        numeroDocumento: rc.numeroRecibo,
        concepto: `Recibo de Caja ${rc.numeroRecibo}: ${rc.concepto}`,
        moneda: rc.moneda || 'NIO',
        montoOriginal: abonoTotal,
        tipoCambio: Number(rc.tipoCambioBcn) || 1.0,
        cargo: 0,
        abono: abonoTotal,
        retenciones: retTotal,
        estado: rc.estado,
      });
    });

    movimientosRaw.sort(
      (a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime(),
    );

    let saldoAcumuladoC$ = 0;
    const movimientos: MovimientoEstadoCuenta[] = [];

    for (const mov of movimientosRaw) {
      saldoAcumuladoC$ += mov.cargo - mov.abono;

      const fechaIso = new Date(mov.fecha).toISOString().slice(0, 10);
      if (fechaDesde && fechaIso < fechaDesde) continue;
      if (fechaHasta && fechaIso > fechaHasta) continue;

      movimientos.push({
        id: mov.id,
        fecha: mov.fecha,
        tipoMovimiento: mov.tipoMovimiento,
        numeroDocumento: mov.numeroDocumento,
        concepto: mov.concepto,
        moneda: mov.moneda,
        montoOriginal: mov.montoOriginal,
        tipoCambio: mov.tipoCambio,
        cargo: this.convertAmount(mov.cargo, monedaVisualizacion, tasaBcn),
        abono: this.convertAmount(mov.abono, monedaVisualizacion, tasaBcn),
        retenciones: this.convertAmount(mov.retenciones, monedaVisualizacion, tasaBcn),
        saldoAcumulado: this.convertAmount(saldoAcumuladoC$, monedaVisualizacion, tasaBcn),
        estado: mov.estado,
      });
    }

    const totalCargosC$ = movimientosRaw.reduce((s, m) => s + m.cargo, 0);
    const totalAbonosC$ = movimientosRaw.reduce((s, m) => s + m.abono, 0);
    const saldoActualC$ = Math.max(0, totalCargosC$ - totalAbonosC$);

    return {
      cliente: {
        id: cliente.id,
        nombre: cliente.nombre,
        razonSocial: cliente.razonSocial ?? null,
        rfc: cliente.rfc || cliente.cedula || 'Sin RUC',
        limiteCredito: cliente.limiteCredito ? Number(cliente.limiteCredito) : null,
        diasCredito: cliente.diasCreditoPactados || 30,
        esRetenedor: Boolean(cliente.esRetenedor),
        direccion: cliente.direccion ?? null,
        telefono: cliente.telefono || cliente.telClaro || cliente.telMovistar || null,
        email: cliente.emailFacturacion ?? null,
      },
      empresa: {
        nombre: empresa?.nombre || 'BM Construcciones',
        rfc: empresa?.rfc || '',
        direccion: empresa?.direccion ?? null,
        telefono: empresa?.telefono ?? null,
      },
      resumen: {
        saldoActualCordobas: this.round2(saldoActualC$),
        saldoActualVisualizado: this.convertAmount(saldoActualC$, monedaVisualizacion, tasaBcn),
        totalCargos: this.convertAmount(totalCargosC$, monedaVisualizacion, tasaBcn),
        totalAbonos: this.convertAmount(totalAbonosC$, monedaVisualizacion, tasaBcn),
        monedaVisualizacion,
        tipoCambioBcn: tasaBcn,
      },
      movimientos,
    };
  }

  async getEstadoCuentaCliente(
    empresaId: string,
    clienteId: string,
    fechaDesde?: string,
    fechaHasta?: string,
    monedaVisualizacion: 'NIO' | 'USD' = 'NIO',
  ): Promise<EstadoCuentaClienteResult> {
    const cliente = this.prisma.cliente.findFirst
      ? await this.prisma.cliente.findFirst({
          where: { id: clienteId, empresaId },
          include: { empresa: true },
        })
      : await this.prisma.cliente.findUnique({
          where: { id: clienteId },
          include: { empresa: true },
        });

    if (!cliente) {
      throw new NotFoundException('Cliente no encontrado');
    }

    const tcInfo = await this.tipoCambioService.getTipoCambioHoy();
    const tasaBcn = tcInfo.tasa;

    const [facturas, notasDebito, recibos] = await Promise.all([
      this.prisma.factura.findMany({
        where: {
          empresaId,
          clienteId,
          estado: { not: 'CANCELADA' },
          estadoCxc: { not: 'ANULADA' },
        },
        include: { pagos: true },
        orderBy: { fechaEmision: 'asc' },
      }),
      this.prisma.notaDebito.findMany({
        where: {
          empresaId,
          clienteId,
          estado: { not: 'ANULADA' },
        },
        orderBy: { fechaEmision: 'asc' },
      }),
      this.prisma.reciboCaja.findMany({
        where: {
          empresaId,
          clienteId,
          estado: 'EMITIDO',
        },
        include: { aplicaciones: true },
        orderBy: { fechaRecibo: 'asc' },
      }),
    ]);

    return this.buildEstadoCuenta({
      cliente,
      empresa: cliente.empresa,
      facturas,
      notasDebito,
      recibos,
      tasaBcn,
      monedaVisualizacion,
      fechaDesde,
      fechaHasta,
    });
  }

  async obtenerEstadoCuenta(
    empresaId: string,
    clienteId: string,
    monedaVisualizacion: 'NIO' | 'USD' = 'NIO',
    fechaDesde?: string,
    fechaHasta?: string,
  ): Promise<EstadoCuentaClienteResult> {
    return this.getEstadoCuentaCliente(
      empresaId,
      clienteId,
      fechaDesde,
      fechaHasta,
      monedaVisualizacion,
    );
  }

  async listarClientesEstadoCuenta(empresaId: string) {
    const [clientes, facturas, notas, recibos] = await Promise.all([
      this.prisma.cliente.findMany({
        where: { empresaId },
        select: {
          id: true,
          nombre: true,
          rfc: true,
          cedula: true,
          condicionPago: true,
        },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.factura.findMany({
        where: {
          cliente: { empresaId },
          estado: { not: 'CANCELADA' },
          estadoCxc: { not: 'ANULADA' },
        },
        select: {
          clienteId: true,
          total: true,
          pagos: { select: { monto: true } },
        },
      }),
      this.prisma.notaDebito.findMany({
        where: { empresaId, estado: { not: 'ANULADA' } },
        select: { clienteId: true, total: true, tipoNota: true, condicionPago: true },
      }),
      this.prisma.reciboCaja.findMany({
        where: { empresaId, estado: 'EMITIDO' },
        select: { clienteId: true, totalLiquidado: true },
      }),
    ]);

    const stats = new Map<string, { movimientos: number; cargos: number; abonos: number }>();
    const touch = (id: string) => {
      if (!stats.has(id)) stats.set(id, { movimientos: 0, cargos: 0, abonos: 0 });
      return stats.get(id)!;
    };

    for (const f of facturas) {
      const s = touch(f.clienteId);
      s.movimientos += 1 + (f.pagos?.length || 0);
      s.cargos += Number(f.total || 0);
      for (const p of f.pagos || []) {
        s.abonos += Number(p.monto || 0);
      }
    }
    for (const nd of notas) {
      const s = touch(nd.clienteId);
      s.movimientos += 1;
      if (String(nd.tipoNota || '').toUpperCase() === 'CREDITO') {
        s.abonos += Number(nd.total || 0);
      } else {
        s.cargos += Number(nd.total || 0);
        if (String((nd as any).condicionPago || '').toUpperCase() === 'CONTADO') {
          s.abonos += Number(nd.total || 0);
        }
      }
    }
    for (const rc of recibos) {
      const s = touch(rc.clienteId);
      s.movimientos += 1;
      s.abonos += Number(rc.totalLiquidado || 0);
    }

    return clientes
      .map((c) => {
        const st = stats.get(c.id);
        const saldo = st ? Math.max(0, this.round2(st.cargos - st.abonos)) : 0;
        return {
          id: c.id,
          nombre: c.nombre,
          rfc: c.rfc || c.cedula || 'Sin RUC',
          condicionPago: c.condicionPago || null,
          totalMovimientos: st?.movimientos || 0,
          saldoPendiente: saldo,
        };
      })
      .sort((a, b) => {
        if (b.totalMovimientos !== a.totalMovimientos) {
          return b.totalMovimientos - a.totalMovimientos;
        }
        return a.nombre.localeCompare(b.nombre, 'es');
      });
  }

  async obtenerTodosEstadosCuenta(
    empresaId: string,
    monedaVisualizacion: 'NIO' | 'USD' = 'NIO',
    fechaDesde?: string,
    fechaHasta?: string,
    soloConMovimientos: boolean = false,
  ) {
    const tcInfo = await this.tipoCambioService.getTipoCambioHoy();
    const tasaBcn = tcInfo.tasa;

    const [empresa, clientes, facturas, notasDebito, recibos] = await Promise.all([
      this.prisma.empresa.findUnique({ where: { id: empresaId } }),
      this.prisma.cliente.findMany({
        where: { empresaId },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.factura.findMany({
        where: {
          cliente: { empresaId },
          estado: { not: 'CANCELADA' },
          estadoCxc: { not: 'ANULADA' },
        },
        include: { pagos: true },
        orderBy: { fechaEmision: 'asc' },
      }),
      this.prisma.notaDebito.findMany({
        where: {
          empresaId,
          estado: { not: 'ANULADA' },
        },
        orderBy: { fechaEmision: 'asc' },
      }),
      this.prisma.reciboCaja.findMany({
        where: {
          empresaId,
          estado: 'EMITIDO',
        },
        include: { aplicaciones: true },
        orderBy: { fechaRecibo: 'asc' },
      }),
    ]);

    const facturasByCliente = new Map<string, any[]>();
    for (const f of facturas) {
      const list = facturasByCliente.get(f.clienteId) || [];
      list.push(f);
      facturasByCliente.set(f.clienteId, list);
    }

    const notasByCliente = new Map<string, any[]>();
    for (const nd of notasDebito) {
      const list = notasByCliente.get(nd.clienteId) || [];
      list.push(nd);
      notasByCliente.set(nd.clienteId, list);
    }

    const recibosByCliente = new Map<string, any[]>();
    for (const rc of recibos) {
      const list = recibosByCliente.get(rc.clienteId) || [];
      list.push(rc);
      recibosByCliente.set(rc.clienteId, list);
    }

    const todos: EstadoCuentaClienteResult[] = [];
    for (const cliente of clientes) {
      const estado = this.buildEstadoCuenta({
        cliente,
        empresa,
        facturas: facturasByCliente.get(cliente.id) || [],
        notasDebito: notasByCliente.get(cliente.id) || [],
        recibos: recibosByCliente.get(cliente.id) || [],
        tasaBcn,
        monedaVisualizacion,
        fechaDesde,
        fechaHasta,
      });

      if (
        soloConMovimientos &&
        estado.movimientos.length === 0 &&
        estado.resumen.saldoActualCordobas <= 0
      ) {
        continue;
      }
      todos.push(estado);
    }

    // Ordenar primero clientes con saldo o movimientos, luego alfabéticamente
    todos.sort((a, b) => {
      if (b.resumen.saldoActualCordobas !== a.resumen.saldoActualCordobas) {
        return b.resumen.saldoActualCordobas - a.resumen.saldoActualCordobas;
      }
      if (b.movimientos.length !== a.movimientos.length) {
        return b.movimientos.length - a.movimientos.length;
      }
      return a.cliente.nombre.localeCompare(b.cliente.nombre, 'es');
    });

    const totalCargos = this.round2(
      todos.reduce((s, e) => s + e.resumen.totalCargos, 0),
    );
    const totalAbonos = this.round2(
      todos.reduce((s, e) => s + e.resumen.totalAbonos, 0),
    );
    const saldoTotal = this.round2(
      todos.reduce((s, e) => s + e.resumen.saldoActualVisualizado, 0),
    );

    return {
      empresa: {
        nombre: empresa?.nombre || 'BM Construcciones',
        rfc: empresa?.rfc || '',
        direccion: empresa?.direccion ?? null,
        telefono: empresa?.telefono ?? null,
      },
      fechaGeneracion: new Date().toISOString(),
      monedaVisualizacion,
      tipoCambioBcn: tasaBcn,
      fechaDesde: fechaDesde || null,
      fechaHasta: fechaHasta || null,
      resumenGlobal: {
        totalClientes: todos.length,
        clientesConMovimientos: todos.filter((e) => e.movimientos.length > 0).length,
        clientesConSaldo: todos.filter((e) => e.resumen.saldoActualCordobas > 0).length,
        totalCargos,
        totalAbonos,
        saldoTotal,
      },
      estadosCuenta: todos,
    };
  }
}
