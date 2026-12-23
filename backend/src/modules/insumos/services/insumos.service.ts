import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateInsumoDto } from '../dto/create-insumo.dto';
import { UpdateInsumoDto } from '../dto/update-insumo.dto';
import { AjustarStockDto } from '../dto/ajustar-stock.dto';
import { RegistrarMovimientoDto } from '../dto/registrar-movimiento.dto';
import { RegistrarSalidaMasivaDto } from '../dto/registrar-salida-masiva.dto';
import { CreateCategoriaInsumoDto } from '../dto/create-categoria-insumo.dto';
import { Prisma, TipoMovimientoInsumo } from '@prisma/client';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';
import {
  BM_CUENTAS,
  registrarAsientoAutomaticoInTx,
  resolverCuentaConsumoInsumo,
  roundUnitCost,
} from '../../accounting/utils/bm-accounting.util';
import { managuaDayRange } from '../../../common/utils/managua-day';

@Injectable()
export class InsumosService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    createDto: CreateInsumoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const nombre = createDto.nombre.trim();
    const existing = await this.prisma.insumo.findFirst({
      where: {
        empresaId,
        nombre: { equals: nombre, mode: 'insensitive' },
      },
    });

    if (existing) {
      throw new ConflictException(
        `Ya existe un insumo registrado con el nombre "${nombre}".`,
      );
    }

    if (createDto.proveedorId) {
      const prov = await this.prisma.proveedor.findFirst({
        where: { id: createDto.proveedorId, empresaId },
      });
      if (!prov) {
        throw new NotFoundException('El proveedor especificado no existe en la empresa.');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const insumo = await tx.insumo.create({
        data: {
          empresaId,
          nombre,
          codigo: createDto.codigo?.trim() || null,
          descripcion: createDto.descripcion?.trim() || null,
          categoria: createDto.categoria?.trim() || 'LUBRICANTES',
          unidadMedida: createDto.unidadMedida ?? 'UNIDAD',
          stockActual: createDto.stockActual ?? 0,
          stockMinimo: createDto.stockMinimo ?? 0,
          costoUnitario: roundUnitCost(createDto.costoUnitario ?? 0),
          costoIncluyeIva: createDto.costoIncluyeIva ?? true,
          aplicaIva: createDto.aplicaIva ?? true,
          precioVenta: createDto.precioVenta ?? null,
          proveedorId: createDto.proveedorId || null,
          activo: createDto.activo ?? true,
        },
        include: {
          proveedor: { select: { id: true, nombre: true } },
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'INSUMO_CREADO',
        entidadTipo: 'INSUMO',
        entidadId: insumo.id,
        detalles: {
          nombre: insumo.nombre,
          categoria: insumo.categoria,
          stockActual: Number(insumo.stockActual),
          costoUnitario: Number(insumo.costoUnitario),
        },
      });

      return insumo;
    });
  }

  async findAll(
    empresaId: string,
    options?: {
      categoria?: string;
      activo?: boolean;
      search?: string;
      bajoStock?: boolean;
    },
  ) {
    const where: Prisma.InsumoWhereInput = { empresaId };

    if (options?.categoria) {
      where.categoria = { equals: options.categoria, mode: 'insensitive' };
    }

    if (options?.activo !== undefined) {
      where.activo = options.activo;
    }

    if (options?.search) {
      const term = options.search.trim();
      where.OR = [
        { nombre: { contains: term, mode: 'insensitive' } },
        { codigo: { contains: term, mode: 'insensitive' } },
        { descripcion: { contains: term, mode: 'insensitive' } },
        { categoria: { contains: term, mode: 'insensitive' } },
      ];
    }

    const insumos = await this.prisma.insumo.findMany({
      where,
      include: {
        proveedor: { select: { id: true, nombre: true } },
        _count: { select: { consumos: true } },
      },
      orderBy: [{ nombre: 'asc' }],
    });

    if (options?.bajoStock) {
      return insumos.filter(
        (i) => Number(i.stockActual) <= Number(i.stockMinimo),
      );
    }

    return insumos;
  }

  async findOne(id: string, empresaId: string) {
    const insumo = await this.prisma.insumo.findFirst({
      where: { id, empresaId },
      include: {
        proveedor: { select: { id: true, nombre: true, telefono: true } },
        consumos: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            mantenimiento: {
              select: {
                id: true,
                tipo: true,
                estado: true,
                equipo: { select: { id: true, codigo: true, modelo: true } },
              },
            },
          },
        },
      },
    });

    if (!insumo) {
      throw new NotFoundException(`Insumo no encontrado.`);
    }

    return insumo;
  }

  async update(
    id: string,
    updateDto: UpdateInsumoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const insumo = await this.findOne(id, empresaId);

    if (updateDto.nombre && updateDto.nombre.trim() !== insumo.nombre) {
      const nombre = updateDto.nombre.trim();
      const existing = await this.prisma.insumo.findFirst({
        where: {
          empresaId,
          nombre: { equals: nombre, mode: 'insensitive' },
          id: { not: id },
        },
      });

      if (existing) {
        throw new ConflictException(
          `Ya existe un insumo registrado con el nombre "${nombre}".`,
        );
      }
    }

    if (updateDto.proveedorId) {
      const prov = await this.prisma.proveedor.findFirst({
        where: { id: updateDto.proveedorId, empresaId },
      });
      if (!prov) {
        throw new NotFoundException('El proveedor especificado no existe en la empresa.');
      }
    }

    // Un cambio de existencias desde la ficha NO se sobrescribe en silencio:
    // se registra como AJUSTE en el kardex (con asiento y auditoria).
    const stockPrevio = Number(insumo.stockActual);
    if (
      updateDto.stockActual !== undefined &&
      Math.abs(Number(updateDto.stockActual) - stockPrevio) > 0.004
    ) {
      await this.registrarMovimiento(
        {
          insumoId: id,
          tipo: 'AJUSTE',
          cantidad: Number(updateDto.stockActual),
          motivo: 'Ajuste de existencias desde la ficha del insumo',
        },
        empresaId,
        usuarioId,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.insumo.update({
        where: { id },
        data: {
          ...(updateDto.nombre && { nombre: updateDto.nombre.trim() }),
          ...(updateDto.codigo !== undefined && { codigo: updateDto.codigo?.trim() || null }),
          ...(updateDto.descripcion !== undefined && { descripcion: updateDto.descripcion?.trim() || null }),
          ...(updateDto.categoria?.trim() && { categoria: updateDto.categoria.trim().toUpperCase() }),
          ...(updateDto.unidadMedida && { unidadMedida: updateDto.unidadMedida }),
          ...(updateDto.stockMinimo !== undefined && { stockMinimo: updateDto.stockMinimo }),
          ...(updateDto.costoUnitario !== undefined && {
            costoUnitario: roundUnitCost(updateDto.costoUnitario),
          }),
          ...(updateDto.costoIncluyeIva !== undefined && { costoIncluyeIva: updateDto.costoIncluyeIva }),
          ...(updateDto.aplicaIva !== undefined && { aplicaIva: updateDto.aplicaIva }),
          ...(updateDto.precioVenta !== undefined && { precioVenta: updateDto.precioVenta }),
          ...(updateDto.proveedorId !== undefined && { proveedorId: updateDto.proveedorId }),
          ...(updateDto.activo !== undefined && { activo: updateDto.activo }),
        },
        include: {
          proveedor: { select: { id: true, nombre: true } },
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'INSUMO_ACTUALIZADO',
        entidadTipo: 'INSUMO',
        entidadId: id,
        detalles: {
          cambios: updateDto,
          nuevoStock: Number(updated.stockActual),
        },
      });

      return updated;
    });
  }

  /**
   * Ajuste manual de stock desde la UI de bodega. Delega en `registrarMovimiento`
   * para que TODO cambio de existencias quede en el kardex, con asiento contable
   * y bajo bloqueo de fila (antes este camino no generaba asiento y cambiaba el
   * costo unitario incluso en salidas).
   */
  async ajustarStock(
    id: string,
    dto: AjustarStockDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const tipo: 'ENTRADA' | 'SALIDA' | 'AJUSTE' =
      dto.tipoAjuste === 'AJUSTE_DIRECTO' ? 'AJUSTE' : dto.tipoAjuste;
    const { insumo } = await this.registrarMovimiento(
      {
        insumoId: id,
        tipo,
        cantidad: dto.cantidad,
        motivo: dto.motivo,
        destino: dto.destino,
        referencia: dto.referencia,
        costoUnitario: dto.costoUnitario,
      },
      empresaId,
      usuarioId,
    );
    return insumo;
  }

  async registrarMovimiento(
    dto: RegistrarMovimientoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    // Existencia/tenant antes de abrir la transacción (404 limpio)
    await this.findOne(dto.insumoId, empresaId);
    const cantidadNum = Math.round(Number(dto.cantidad) * 100) / 100;

    return this.prisma.$transaction(async (tx) => {
      // Bloqueo pesimista: serializa salidas/entradas concurrentes sobre el mismo insumo
      if (typeof (tx as any).$executeRaw === 'function') {
        await (tx as any).$executeRaw`SELECT id FROM "insumos" WHERE id = ${dto.insumoId} FOR UPDATE`;
      }
      const insumo = await tx.insumo.findFirst({
        where: { id: dto.insumoId, empresaId },
      });
      if (!insumo) throw new NotFoundException('Insumo no encontrado.');

      const stockActualNum = Number(insumo.stockActual);
      let nuevoStock = stockActualNum;

      if (dto.tipo === 'ENTRADA') {
        nuevoStock = Math.round((stockActualNum + cantidadNum) * 100) / 100;
      } else if (dto.tipo === 'SALIDA') {
        if (stockActualNum < cantidadNum) {
          throw new BadRequestException(
            `Stock insuficiente para salida. Stock actual en bodega: ${stockActualNum} ${insumo.unidadMedida}, solicitado: ${cantidadNum} ${insumo.unidadMedida}.`,
          );
        }
        nuevoStock = Math.round((stockActualNum - cantidadNum) * 100) / 100;
      } else if (dto.tipo === 'AJUSTE') {
        nuevoStock = cantidadNum;
      }

      const costoUnit = roundUnitCost(
        dto.costoUnitario !== undefined
          ? Number(dto.costoUnitario)
          : Number(insumo.costoUnitario),
      );
      // En un AJUSTE la "cantidad" es el conteo físico: el impacto monetario es la diferencia
      const cantidadValorizada =
        dto.tipo === 'AJUSTE'
          ? Math.abs(nuevoStock - stockActualNum)
          : cantidadNum;
      const costoTotal =
        Math.round(cantidadValorizada * costoUnit * 100) / 100;

      const updatedInsumo = await tx.insumo.update({
        where: { id: dto.insumoId },
        data: {
          stockActual: nuevoStock,
          ...(dto.tipo === 'ENTRADA' &&
            dto.costoUnitario !== undefined && {
              costoUnitario: costoUnit,
            }),
        },
        include: {
          proveedor: { select: { id: true, nombre: true } },
        },
      });
      const movimiento = await (tx as any).insumoMovimiento.create({
        data: {
          empresaId,
          insumoId: dto.insumoId,
          tipo: dto.tipo as TipoMovimientoInsumo,
          cantidad: cantidadNum,
          stockAnterior: stockActualNum,
          stockNuevo: nuevoStock,
          costoUnitario: costoUnit,
          costoTotal,
          motivo: dto.motivo.trim(),
          destino: dto.destino?.trim() || null,
          referencia: dto.referencia?.trim() || null,
          usuarioId: usuarioId || null,
        },
        include: {
          insumo: {
            select: {
              id: true,
              codigo: true,
              nombre: true,
              unidadMedida: true,
              categoria: true,
            },
          },
          usuario: {
            select: { id: true, nombre: true, apellido: true },
          },
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'INSUMO_MOVIMIENTO_REGISTRADO',
        entidadTipo: 'INSUMO_MOVIMIENTO',
        entidadId: movimiento?.id ?? dto.insumoId,
        detalles: {
          insumoId: dto.insumoId,
          tipo: dto.tipo,
          cantidad: cantidadNum,
          stockAnterior: stockActualNum,
          stockNuevo: nuevoStock,
          motivo: dto.motivo,
          destino: dto.destino,
          referencia: dto.referencia,
        },
      });

      // Generar asiento contable automático BM Construcciones cuando hay impacto monetario
      const deltaAjuste =
        dto.tipo === 'AJUSTE'
          ? Math.round((nuevoStock - stockActualNum) * costoUnit * 100) / 100
          : costoTotal;
      const montoAsiento = Math.abs(deltaAjuste);

      if (montoAsiento > 0) {
        const conceptoMov = `${dto.tipo} de insumo ${insumo.codigo} (${insumo.nombre}): ${dto.motivo.trim()}`;
        if (dto.tipo === 'ENTRADA') {
          await registrarAsientoAutomaticoInTx(tx, {
            empresaId,
            tipoAsiento: 'DIARIO',
            origenModulo: 'OPERACIONES',
            documentoReferencia: movimiento?.id ?? dto.insumoId,
            concepto: conceptoMov,
            creadoPorId: usuarioId,
            prefijoNumero: 'INS',
            partidas: [
              {
                cuentaCodigo: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.codigo,
                cuentaNombre: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.nombre,
                debe: montoAsiento,
                haber: 0,
                conceptoLinea: conceptoMov,
              },
              {
                cuentaCodigo: BM_CUENTAS.PROVEEDORES_OTROS.codigo,
                cuentaNombre: BM_CUENTAS.PROVEEDORES_OTROS.nombre,
                debe: 0,
                haber: montoAsiento,
                conceptoLinea: conceptoMov,
              },
            ],
          });
        } else if (dto.tipo === 'SALIDA') {
          const cuentaCosto = resolverCuentaConsumoInsumo(insumo.categoria);
          await registrarAsientoAutomaticoInTx(tx, {
            empresaId,
            tipoAsiento: 'DIARIO',
            origenModulo: 'OPERACIONES',
            documentoReferencia: movimiento?.id ?? dto.insumoId,
            concepto: conceptoMov,
            creadoPorId: usuarioId,
            prefijoNumero: 'INS',
            partidas: [
              {
                cuentaCodigo: cuentaCosto.codigo,
                cuentaNombre: cuentaCosto.nombre,
                debe: montoAsiento,
                haber: 0,
                conceptoLinea: conceptoMov,
              },
              {
                cuentaCodigo: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.codigo,
                cuentaNombre: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.nombre,
                debe: 0,
                haber: montoAsiento,
                conceptoLinea: conceptoMov,
              },
            ],
          });
        } else if (dto.tipo === 'AJUSTE') {
          const esSobrante = deltaAjuste > 0;
          await registrarAsientoAutomaticoInTx(tx, {
            empresaId,
            tipoAsiento: 'DIARIO',
            origenModulo: 'OPERACIONES',
            documentoReferencia: movimiento?.id ?? dto.insumoId,
            concepto: conceptoMov,
            creadoPorId: usuarioId,
            prefijoNumero: 'INA',
            partidas: esSobrante
              ? [
                  {
                    cuentaCodigo: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.codigo,
                    cuentaNombre: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.nombre,
                    debe: montoAsiento,
                    haber: 0,
                    conceptoLinea: conceptoMov,
                  },
                  {
                    cuentaCodigo: BM_CUENTAS.OTROS_INGRESOS.codigo,
                    cuentaNombre: BM_CUENTAS.OTROS_INGRESOS.nombre,
                    debe: 0,
                    haber: montoAsiento,
                    conceptoLinea: conceptoMov,
                  },
                ]
              : [
                  {
                    cuentaCodigo: BM_CUENTAS.COSTO_OTROS.codigo,
                    cuentaNombre: BM_CUENTAS.COSTO_OTROS.nombre,
                    debe: montoAsiento,
                    haber: 0,
                    conceptoLinea: conceptoMov,
                  },
                  {
                    cuentaCodigo: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.codigo,
                    cuentaNombre: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.nombre,
                    debe: 0,
                    haber: montoAsiento,
                    conceptoLinea: conceptoMov,
                  },
                ],
          });
        }
      }

      return {
        movimiento,
        insumo: updatedInsumo,
      };
    });
  }

  /**
   * Salida masiva atómica de múltiples insumos en una sola transacción:
   * - Consolida líneas duplicadas del mismo insumo antes de validar stock.
   * - Bloquea filas en orden determinista (FOR UPDATE) para evitar deadlocks.
   * - Genera un folio compartido (referencia) para agrupar e imprimir todo el vale junto.
   * - Emite un único asiento contable consolidado agrupado por cuenta de consumo.
   */
  async registrarSalidaMasiva(
    dto: RegistrarSalidaMasivaDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('Debe incluir al menos un insumo en la salida.');
    }

    const byId = new Map<string, number>();
    for (const rawItem of dto.items) {
      const insumoId = String(rawItem?.insumoId || '').trim();
      const qty = Math.round(Number(rawItem?.cantidad) * 100) / 100;
      if (!insumoId || !Number.isFinite(qty) || qty <= 0) {
        throw new BadRequestException(
          'Todos los insumos deben tener un identificador válido y cantidad mayor que cero.',
        );
      }
      const next = Math.round(((byId.get(insumoId) || 0) + qty) * 100) / 100;
      byId.set(insumoId, next);
    }

    const now = new Date();
    const dateStamp = [
      now.getUTCFullYear(),
      String(now.getUTCMonth() + 1).padStart(2, '0'),
      String(now.getUTCDate()).padStart(2, '0'),
    ].join('');
    const folioReferencia =
      dto.referencia?.trim() ||
      `SAL-${dateStamp}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const motivoLimpio = dto.motivo.trim();
    const destinoLimpio = dto.destino?.trim() || null;
    const equipoLimpio = dto.equipo?.trim() || null;

    const sortedIds = [...byId.keys()].sort();
    const orderedIds = [...byId.keys()];

    return this.prisma.$transaction(async (tx) => {
      // Bloqueo pesimista en orden determinista para evitar deadlocks
      if (typeof (tx as any).$executeRaw === 'function') {
        for (const insumoId of sortedIds) {
          await (tx as any).$executeRaw`SELECT id FROM "insumos" WHERE id = ${insumoId} FOR UPDATE`;
        }
      }

      const foundInsumos = new Map<string, any>();
      for (const insumoId of sortedIds) {
        const ins = await tx.insumo.findFirst({
          where: { id: insumoId, empresaId },
        });
        if (!ins) {
          throw new NotFoundException(`No se encontró el insumo ${insumoId} en la empresa.`);
        }
        foundInsumos.set(insumoId, ins);
      }

      // Validar existencias de TODOS los insumos antes de descontar ninguno
      for (const insumoId of orderedIds) {
        const ins = foundInsumos.get(insumoId)!;
        const stockActualNum = Number(ins.stockActual);
        const solicitado = byId.get(insumoId)!;
        if (stockActualNum < solicitado) {
          throw new BadRequestException(
            `Stock insuficiente para "${ins.nombre}". Stock actual en bodega: ${stockActualNum} ${ins.unidadMedida}, solicitado: ${solicitado} ${ins.unidadMedida}.`,
          );
        }
      }

      const movimientos: any[] = [];
      const updatedInsumos: any[] = [];
      const cuentasDebe = new Map<string, { codigo: string; nombre: string; monto: number }>();
      let totalCosto = 0;

      for (const insumoId of orderedIds) {
        const ins = foundInsumos.get(insumoId)!;
        const stockActualNum = Number(ins.stockActual);
        const cantidadNum = byId.get(insumoId)!;
        const nuevoStock = Math.round((stockActualNum - cantidadNum) * 100) / 100;
        const costoUnit = roundUnitCost(Number(ins.costoUnitario));
        const costoTotal = Math.round(cantidadNum * costoUnit * 100) / 100;

        const updated = await tx.insumo.update({
          where: { id: insumoId },
          data: { stockActual: nuevoStock },
          include: {
            proveedor: { select: { id: true, nombre: true } },
          },
        });
        updatedInsumos.push(updated);

        const mov = await (tx as any).insumoMovimiento.create({
          data: {
            empresaId,
            insumoId,
            tipo: 'SALIDA' as TipoMovimientoInsumo,
            cantidad: cantidadNum,
            stockAnterior: stockActualNum,
            stockNuevo: nuevoStock,
            costoUnitario: costoUnit,
            costoTotal,
            motivo: motivoLimpio,
            destino: destinoLimpio,
            referencia: folioReferencia,
            usuarioId: usuarioId || null,
          },
          include: {
            insumo: {
              select: {
                id: true,
                codigo: true,
                nombre: true,
                unidadMedida: true,
                categoria: true,
              },
            },
            usuario: {
              select: { id: true, nombre: true, apellido: true },
            },
          },
        });
        movimientos.push(mov);

        if (costoTotal > 0) {
          totalCosto = Math.round((totalCosto + costoTotal) * 100) / 100;
          const cuentaCosto = resolverCuentaConsumoInsumo(ins.categoria);
          const prev = cuentasDebe.get(cuentaCosto.codigo);
          if (prev) {
            prev.monto = Math.round((prev.monto + costoTotal) * 100) / 100;
          } else {
            cuentasDebe.set(cuentaCosto.codigo, {
              codigo: cuentaCosto.codigo,
              nombre: cuentaCosto.nombre,
              monto: costoTotal,
            });
          }
        }
      }

      if (totalCosto > 0) {
        const conceptoLote = `SALIDA masiva (${movimientos.length} insumo${movimientos.length === 1 ? '' : 's'}) ref. ${folioReferencia}: ${motivoLimpio}`;
        const partidasDebe = [...cuentasDebe.values()].map((c) => ({
          cuentaCodigo: c.codigo,
          cuentaNombre: c.nombre,
          debe: c.monto,
          haber: 0,
          conceptoLinea: conceptoLote,
        }));
        const sumaDebe = Math.round(partidasDebe.reduce((s, p) => s + p.debe, 0) * 100) / 100;

        await registrarAsientoAutomaticoInTx(tx, {
          empresaId,
          tipoAsiento: 'DIARIO',
          origenModulo: 'OPERACIONES',
          documentoReferencia: folioReferencia,
          concepto: conceptoLote,
          creadoPorId: usuarioId,
          prefijoNumero: 'INS',
          partidas: [
            ...partidasDebe,
            {
              cuentaCodigo: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.codigo,
              cuentaNombre: BM_CUENTAS.INVENTARIO_INSUMOS_TALLER.nombre,
              debe: 0,
              haber: sumaDebe,
              conceptoLinea: conceptoLote,
            },
          ],
        });
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'INSUMO_SALIDA_MASIVA_REGISTRADA',
        entidadTipo: 'INSUMO_MOVIMIENTO',
        entidadId: movimientos[0]?.id ?? folioReferencia,
        detalles: {
          referencia: folioReferencia,
          totalItems: movimientos.length,
          totalCosto,
          motivo: motivoLimpio,
          destino: destinoLimpio,
          equipo: equipoLimpio,
          items: movimientos.map((m) => ({
            insumoId: m.insumoId,
            cantidad: Number(m.cantidad),
            stockAnterior: Number(m.stockAnterior),
            stockNuevo: Number(m.stockNuevo),
            costoTotal: Number(m.costoTotal || 0),
          })),
        },
      });

      return {
        referencia: folioReferencia,
        equipo: equipoLimpio,
        totalCosto,
        movimientos,
        insumos: updatedInsumos,
      };
    });
  }

  async findMovimientos(
    empresaId: string,
    query: {
      insumoId?: string;
      tipo?: 'ENTRADA' | 'SALIDA' | 'AJUSTE';
      search?: string;
      limit?: number;
      offset?: number;
      fechaDesde?: string;
      fechaHasta?: string;
    },
  ) {
    const where: any = { empresaId };

    if (query.fechaDesde || query.fechaHasta) {
      const createdAt: { gte?: Date; lt?: Date } = {};
      if (query.fechaDesde) createdAt.gte = managuaDayRange(query.fechaDesde).gte;
      if (query.fechaHasta) createdAt.lt = managuaDayRange(query.fechaHasta).lt;
      if (createdAt.gte && createdAt.lt && createdAt.gte >= createdAt.lt) {
        throw new BadRequestException(
          'La fecha inicial no puede ser posterior a la fecha final.',
        );
      }
      where.createdAt = createdAt;
    }

    if (query.insumoId) {
      where.insumoId = query.insumoId;
    }

    if (query.tipo) {
      where.tipo = query.tipo;
    }

    if (query.search && query.search.trim()) {
      const term = query.search.trim();
      where.OR = [
        { motivo: { contains: term, mode: 'insensitive' } },
        { destino: { contains: term, mode: 'insensitive' } },
        { referencia: { contains: term, mode: 'insensitive' } },
        { insumo: { nombre: { contains: term, mode: 'insensitive' } } },
        { insumo: { codigo: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [total, items] = await Promise.all([
      (this.prisma as any).insumoMovimiento.count({ where }),
      (this.prisma as any).insumoMovimiento.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: Math.min(Math.max(Number(query.limit) || 50, 1), 500),
        skip: Math.max(Number(query.offset) || 0, 0),
        include: {
          insumo: {
            select: {
              id: true,
              codigo: true,
              nombre: true,
              unidadMedida: true,
              categoria: true,
            },
          },
          usuario: {
            select: {
              id: true,
              nombre: true,
              apellido: true,
            },
          },
        },
      }),
    ]);

    return { total, items };
  }

  async remove(id: string, empresaId: string, usuarioId?: string) {
    const insumo = await this.findOne(id, empresaId);

    const consumosCount =
      (await this.prisma.consumoInsumo.count({ where: { insumoId: id } })) +
      ((await (this.prisma as any).insumoMovimiento?.count?.({ where: { insumoId: id } })) ?? 0) +
      ((await (this.prisma as any).compraInsumoItem?.count?.({ where: { insumoId: id } })) ?? 0);

    return this.prisma.$transaction(async (tx) => {
      if (consumosCount > 0) {
        await tx.insumo.update({
          where: { id },
          data: { activo: false },
        });

        await recordAuditInTx(tx, {
          empresaId,
          usuarioId,
          accion: 'INSUMO_DESACTIVADO',
          entidadTipo: 'INSUMO',
          entidadId: id,
          detalles: {
            motivo: 'Insumo con historial de consumos; desactivado.',
          },
        });

        return {
          id,
          eliminado: false,
          activo: false,
          message:
            'El insumo tiene historial (consumos de taller, kardex o compras). Ha sido desactivado para conservar la integridad histórica.',
        };
      }

      await tx.insumo.delete({ where: { id } });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'INSUMO_ELIMINADO',
        entidadTipo: 'INSUMO',
        entidadId: id,
        detalles: { nombre: insumo.nombre },
      });

      return {
        id,
        eliminado: true,
        message: 'Insumo eliminado exitosamente del catálogo.',
      };
    });
  }

  async createCategoria(
    dto: CreateCategoriaInsumoDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const nombre = dto.nombre.trim().toUpperCase();

    const existing = await (this.prisma as any).categoriaInsumo.findFirst({
      where: {
        empresaId,
        nombre: { equals: nombre, mode: 'insensitive' },
      },
    });

    if (existing) {
      return existing;
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await (tx as any).categoriaInsumo.create({
        data: {
          empresaId,
          nombre,
          descripcion: dto.descripcion?.trim() || null,
          color: dto.color?.trim() || null,
          activo: true,
        },
      });

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'CATEGORIA_INSUMO_CREADA',
        entidadTipo: 'CATEGORIA_INSUMO',
        entidadId: created.id,
        detalles: { nombre, descripcion: dto.descripcion },
      });

      return created;
    });
  }

  async getCategorias(empresaId: string) {
    const defaultCategorias = [
      'LUBRICANTES',
      'FILTROS',
      'DESGASTE',
      'FERRETERIA',
      'COMBUSTIBLE',
      'ELECTRICO',
      'LLANTAS',
      'MANGUERAS',
      'SEGURIDAD_EPP',
      'HERRAMIENTAS',
      'OTROS',
    ];

    const [dbCategorias, insumoRecords] = await Promise.all([
      (this.prisma as any).categoriaInsumo.findMany({
        where: { empresaId, activo: true },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.insumo.findMany({
        where: { empresaId },
        select: { categoria: true },
        distinct: ['categoria'],
      }),
    ]);

    const namesSet = new Set<string>(defaultCategorias);
    for (const r of insumoRecords) {
      if (r.categoria && r.categoria.trim()) {
        namesSet.add(r.categoria.trim().toUpperCase());
      }
    }
    for (const c of dbCategorias) {
      if (c.nombre && c.nombre.trim()) {
        namesSet.add(c.nombre.trim().toUpperCase());
      }
    }

    return {
      nombres: Array.from(namesSet),
      categorias: dbCategorias,
    };
  }
}
