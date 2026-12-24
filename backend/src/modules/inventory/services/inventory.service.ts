import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateEquipmentDto } from '../dto/create-equipment.dto';
import { UpdateEquipmentDto } from '../dto/update-equipment.dto';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { UpdatePricingDto } from '../dto/update-pricing.dto';
import {
  EstadoContrato,
  EstadoCotizacion,
  EstadoEquipo,
  Prisma,
  ModalidadRenta,
} from '@prisma/client';
import { isOcupado, isEnTaller } from '../../../common/utils/equipment-status.util';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';
import { resolveOrigenEquipo } from '../utils/origen-equipo';

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeEquipmentGroupName(value?: string | null): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .replace(/[.\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .toUpperCase()
      .replace(/\bMESCLADORA\b/g, 'MEZCLADORA')
      .replace(/\bALUMUNIO\b/g, 'ALUMINIO');
  }

  private normalizeSpecificModel(value?: string | null): string | null {
    const clean = this.normalizeEquipmentGroupName(value);
    if (!clean || clean.length < 4) return null;
    const genericModels = new Set([
      'S/M',
      'N/D',
      'STANDAR',
      'ESTANDAR',
      'STANDARD',
      'NUEVO',
      'GALVANIZADO',
      'PLEGABLE',
      'ALUMINIO',
      'DE CARGA',
      'PLATO',
      'RETRACTIL',
      'CIRCULAR',
    ]);
    if (genericModels.has(clean)) return null;
    if (/^\d+(\.\d+)?\s*(PIES|MTS|CM|LBS|KGS|"|X\d+)/.test(clean)) return null;
    return clean;
  }

  private extractEquipmentPricingFamily(
    normalizedDesc: string,
  ): string | null {
    if (!normalizedDesc) return null;
    if (
      normalizedDesc.includes('COMPRESOR') &&
      !normalizedDesc.includes('PINTAR') &&
      !normalizedDesc.includes('DISTRIBUIDOR')
    ) {
      return 'COMPRESOR_INDUSTRIAL';
    }
    if (
      normalizedDesc.includes('VIBRADOR') &&
      normalizedDesc.includes('COMBUSTION')
    ) {
      return 'VIBRADOR_COMBUSTION';
    }
    if (
      normalizedDesc.includes('VIBRADOR') &&
      normalizedDesc.includes('ELECTRICO')
    ) {
      return 'VIBRADOR_ELECTRICO';
    }
    if (
      normalizedDesc.includes('MEZCLADORA') &&
      /\b2\s*SACO/.test(normalizedDesc)
    ) {
      return 'MEZCLADORA_2_SACOS';
    }
    if (
      normalizedDesc.includes('MEZCLADORA') &&
      /\b1\s*SACO/.test(normalizedDesc)
    ) {
      return 'MEZCLADORA_1_SACO';
    }
    if (normalizedDesc.includes('ROTOMARTILLO')) {
      return 'ROTOMARTILLO';
    }
    if (
      normalizedDesc.includes('SACA NUCLEO') ||
      normalizedDesc.includes('SACANUCLEO')
    ) {
      return 'SACA_NUCLEO';
    }
    if (
      normalizedDesc.includes('RODO') &&
      normalizedDesc.includes('EMPUJE') &&
      normalizedDesc.includes('3/4')
    ) {
      return 'RODO_EMPUJE_3_4';
    }
    if (normalizedDesc.includes('BATEA') && normalizedDesc.includes('CONCRETO')) {
      return 'BATEA_CONCRETO';
    }
    return null;
  }

  private async resolveInheritedPricing(
    tx: Prisma.TransactionClient,
    params: {
      empresaId: string;
      categoriaId: string;
      productoId?: string;
      descripcion?: string;
      modelo?: string;
      precioRentaDia?: number;
      precioDiaB?: number;
      precioDiaC?: number;
      precioRentaHora?: number;
      precioHoraB?: number;
      precioHoraC?: number;
    },
  ) {
    const rawDia = Number(params.precioRentaDia || 0);
    const rawHora = Number(params.precioRentaHora || 0);

    // Si ya se proporcionó una tarifa válida, respetar los valores explícitos
    if (rawDia > 0 || rawHora > 0) {
      const derivedHora =
        params.precioRentaHora !== undefined
          ? params.precioRentaHora
          : rawDia > 0
            ? Math.round((rawDia / 8) * 10000) / 10000
            : undefined;
      return {
        precioRentaDia: params.precioRentaDia ?? 0,
        precioDiaB: params.precioDiaB,
        precioDiaC: params.precioDiaC,
        precioRentaHora: derivedHora,
        precioHoraB: params.precioHoraB,
        precioHoraC: params.precioHoraC,
      };
    }

    type TariffSource = {
      precioRentaDia?: Prisma.Decimal | number | null;
      precioDiaB?: Prisma.Decimal | number | null;
      precioDiaC?: Prisma.Decimal | number | null;
      precioRentaHora?: Prisma.Decimal | number | null;
      precioHoraB?: Prisma.Decimal | number | null;
      precioHoraC?: Prisma.Decimal | number | null;
    };

    let source: TariffSource | null = null;

    // 1. Prioridad: producto comercial vinculado
    if (params.productoId && tx.producto?.findFirst) {
      const prod = await tx.producto.findFirst({
        where: { id: params.productoId, empresaId: params.empresaId },
        select: {
          precioRentaDia: true,
          precioDiaB: true,
          precioDiaC: true,
          precioRentaHora: true,
          precioHoraB: true,
          precioHoraC: true,
        },
      });
      if (
        prod &&
        (Number(prod.precioRentaDia || 0) > 0 ||
          Number(prod.precioRentaHora || 0) > 0)
      ) {
        source = prod;
      }
    }

    // 2. Unidades hermanas del mismo producto o misma categoría (descripción exacta -> modelo específico -> familia unívoca)
    if (!source && tx.equipo?.findMany) {
      const targetKey = this.normalizeEquipmentGroupName(
        params.descripcion || params.modelo,
      );
      const targetModel = this.normalizeSpecificModel(params.modelo);
      const targetFamily = this.extractEquipmentPricingFamily(targetKey);

      if (params.productoId || targetKey || targetModel) {
        const candidates = await tx.equipo.findMany({
          where: {
            empresaId: params.empresaId,
            ...(params.productoId
              ? { productoId: params.productoId }
              : { categoriaId: params.categoriaId }),
            OR: [
              { precioRentaDia: { gt: 0 } },
              { precioRentaHora: { gt: 0 } },
            ],
          },
          select: {
            descripcion: true,
            modelo: true,
            precioRentaDia: true,
            precioDiaB: true,
            precioDiaC: true,
            precioRentaHora: true,
            precioHoraB: true,
            precioHoraC: true,
          },
          orderBy: { updatedAt: 'desc' },
        });

        if (Array.isArray(candidates) && candidates.length > 0) {
          if (params.productoId) {
            source = candidates[0];
          } else {
            // 2a. Coincidencia exacta de descripción normalizada
            source =
              candidates.find(
                (c) =>
                  this.normalizeEquipmentGroupName(c.descripcion || c.modelo) ===
                  targetKey,
              ) || null;

            // 2b. Coincidencia exacta de modelo específico en la misma categoría
            if (!source && targetModel) {
              source =
                candidates.find(
                  (c) => this.normalizeSpecificModel(c.modelo) === targetModel,
                ) || null;
            }

            // 2c. Coincidencia de familia canónica si la tarifa en la familia es unívoca
            if (!source && targetFamily) {
              const familyMatches = candidates.filter(
                (c) =>
                  this.extractEquipmentPricingFamily(
                    this.normalizeEquipmentGroupName(c.descripcion || c.modelo),
                  ) === targetFamily,
              );
              const distinctDailyRates = new Set(
                familyMatches.map((m) => Number(m.precioRentaDia || 0)),
              );
              if (familyMatches.length > 0 && distinctDailyRates.size === 1) {
                source = familyMatches[0];
              }
            }
          }
        }
      }
    }

    if (!source) {
      return {
        precioRentaDia: params.precioRentaDia ?? 0,
        precioDiaB: params.precioDiaB,
        precioDiaC: params.precioDiaC,
        precioRentaHora: params.precioRentaHora,
        precioHoraB: params.precioHoraB,
        precioHoraC: params.precioHoraC,
      };
    }

    const toOptNum = (v?: Prisma.Decimal | number | null) =>
      v !== undefined && v !== null ? Number(v) : undefined;

    const inheritedDia = Number(
      source.precioRentaDia ?? params.precioRentaDia ?? 0,
    );
    const inheritedHora =
      params.precioRentaHora ??
      toOptNum(source.precioRentaHora) ??
      (inheritedDia > 0
        ? Math.round((inheritedDia / 8) * 10000) / 10000
        : undefined);

    return {
      precioRentaDia: inheritedDia,
      precioDiaB: params.precioDiaB ?? toOptNum(source.precioDiaB),
      precioDiaC: params.precioDiaC ?? toOptNum(source.precioDiaC),
      precioRentaHora: inheritedHora,
      precioHoraB: params.precioHoraB ?? toOptNum(source.precioHoraB),
      precioHoraC: params.precioHoraC ?? toOptNum(source.precioHoraC),
    };
  }

  async create(
    createEquipmentDto: CreateEquipmentDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      codigo,
      numeroSerie,
      sucursalId,
      categoriaId,
      subcategoriaId,
      marcaId,
      cantidadTotal,
      cantidadDisponible,
    } = createEquipmentDto;

    const totalNuevo = cantidadTotal !== undefined ? cantidadTotal : 1;
    const dispNueva = cantidadDisponible !== undefined ? cantidadDisponible : totalNuevo;
    if (totalNuevo < 0 || dispNueva < 0 || dispNueva > totalNuevo) {
      throw new BadRequestException(
        'La cantidad disponible no puede ser negativa ni mayor que la cantidad total del equipo.',
      );
    }

    // 1. Validar sucursal
    const sucursalExists = await this.prisma.sucursal.findFirst({
      where: { id: sucursalId, empresaId },
    });
    if (!sucursalExists) {
      throw new BadRequestException(
        'La sucursal seleccionada no existe o no pertenece a tu empresa',
      );
    }

    // 2. Validar categoría
    const categoriaExists = await this.prisma.categoria.findUnique({
      where: { id: categoriaId },
    });
    if (!categoriaExists) {
      throw new BadRequestException('La categoría seleccionada no existe');
    }

    // 3. Validar marca
    const marcaExists = await this.prisma.marca.findUnique({
      where: { id: marcaId },
    });
    if (!marcaExists) {
      throw new BadRequestException('La marca seleccionada no existe');
    }

    // 4. Verificar duplicidad de número de serie si está provisto
    if (numeroSerie && numeroSerie.trim()) {
      const serialExists = await this.prisma.equipo.findFirst({
        where: {
          numeroSerie: {
            equals: numeroSerie.trim(),
            mode: 'insensitive',
          },
          empresaId,
        },
      });

      if (serialExists) {
        throw new ConflictException(
          `Ya existe un equipo registrado con el número de serie "${numeroSerie}"`,
        );
      }
    }

    const isLineaAmarilla =
      categoriaExists.isLineaAmarilla || (Boolean(codigo) && codigo!.startsWith('08-'));
    const effectiveModalidadRenta =
      createEquipmentDto.modalidadRenta ||
      (isLineaAmarilla ? ModalidadRenta.SOLO_HORA : ModalidadRenta.SOLO_DIA);
    const origen = resolveOrigenEquipo(createEquipmentDto);

    return this.prisma.$transaction(async (tx) => {
      const resolvedPricing = await this.resolveInheritedPricing(tx, {
        empresaId,
        categoriaId,
        productoId: createEquipmentDto.productoId,
        descripcion: createEquipmentDto.descripcion,
        modelo: createEquipmentDto.modelo,
        precioRentaDia: createEquipmentDto.precioRentaDia,
        precioDiaB: createEquipmentDto.precioDiaB,
        precioDiaC: createEquipmentDto.precioDiaC,
        precioRentaHora: createEquipmentDto.precioRentaHora,
        precioHoraB: createEquipmentDto.precioHoraB,
        precioHoraC: createEquipmentDto.precioHoraC,
      });

      const equipo = await tx.equipo.create({
        data: {
          codigo: codigo || null,
          modelo: createEquipmentDto.modelo,
          numeroSerie: numeroSerie ? numeroSerie.trim() : null,
          precioRentaDia: resolvedPricing.precioRentaDia,
          precioDiaB:
            resolvedPricing.precioDiaB !== undefined
              ? resolvedPricing.precioDiaB
              : (resolvedPricing.precioRentaDia ? Math.round(Number(resolvedPricing.precioRentaDia) * 0.85 * 100) / 100 : null),
          precioDiaC:
            resolvedPricing.precioDiaC !== undefined
              ? resolvedPricing.precioDiaC
              : (resolvedPricing.precioRentaDia ? Math.round(Number(resolvedPricing.precioRentaDia) * 0.75 * 100) / 100 : null),
          precioRentaHora:
            resolvedPricing.precioRentaHora !== undefined
              ? resolvedPricing.precioRentaHora
              : null,
          precioHoraB:
            resolvedPricing.precioHoraB !== undefined
              ? resolvedPricing.precioHoraB
              : (resolvedPricing.precioRentaHora ? Math.round(Number(resolvedPricing.precioRentaHora) * 0.85 * 100) / 100 : null),
          precioHoraC:
            resolvedPricing.precioHoraC !== undefined
              ? resolvedPricing.precioHoraC
              : (resolvedPricing.precioRentaHora ? Math.round(Number(resolvedPricing.precioRentaHora) * 0.75 * 100) / 100 : null),
          minimoHoras:
            createEquipmentDto.minimoHoras !== undefined
              ? createEquipmentDto.minimoHoras
              : 4,
          tipoControl: createEquipmentDto.tipoControl || undefined,
          modalidadRenta: effectiveModalidadRenta,
          tipoMedicionCombustible:
            createEquipmentDto.tipoMedicionCombustible ?? null,
          costoAdquisicion:
            createEquipmentDto.costoAdquisicion !== undefined
              ? createEquipmentDto.costoAdquisicion
              : null,
          fechaAdquisicion: createEquipmentDto.fechaAdquisicion
            ? new Date(createEquipmentDto.fechaAdquisicion)
            : null,
          horometro: createEquipmentDto.horometro || 0.0,
          tieneHorometro:
            createEquipmentDto.tieneHorometro !== undefined
              ? createEquipmentDto.tieneHorometro
              : isLineaAmarilla,
          origenEquipo: origen.origenEquipo,
          proveedor: origen.proveedorId
            ? { connect: { id: origen.proveedorId } }
            : undefined,
          proveedorNombre: origen.proveedorNombre,
          precioProveedor: origen.precioProveedor,
          disponibleParaRenta: origen.disponibleParaRenta,
          descripcion: createEquipmentDto.descripcion,
          estado: createEquipmentDto.estado || EstadoEquipo.DISPONIBLE,
          cantidadTotal: cantidadTotal !== undefined ? cantidadTotal : 1,
          cantidadDisponible:
            cantidadDisponible !== undefined
              ? cantidadDisponible
              : cantidadTotal !== undefined
                ? cantidadTotal
                : 1,
          empresa: { connect: { id: empresaId } },
          sucursal: { connect: { id: sucursalId } },
          producto: createEquipmentDto.productoId
            ? { connect: { id: createEquipmentDto.productoId } }
            : undefined,
          categoria: { connect: { id: categoriaId } },
          subcategoria: subcategoriaId
            ? { connect: { id: subcategoriaId } }
            : undefined,
          marca: { connect: { id: marcaId } },
        },
        include: {
          sucursal: true,
          producto: true,
          categoria: true,
          subcategoria: true,
          marca: true,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'EQUIPO_CREADO',
        entidadTipo: 'EQUIPO',
        entidadId: equipo.id,
          detalles: {
          codigo: equipo.codigo,
          modelo: equipo.modelo,
          sucursalId,
          categoriaId,
          marcaId,
          estado: equipo.estado,
          origenEquipo: equipo.origenEquipo,
          proveedorNombre: equipo.proveedorNombre,
        },
      });
      return equipo;
    });
  }

  async findAll(
    empresaId: string,
    sucursalId?: string,
    categoriaId?: string,
    subcategoriaId?: string,
    estado?: EstadoEquipo,
  ) {
    const whereClause: Prisma.EquipoWhereInput = { empresaId };

    if (sucursalId) whereClause.sucursalId = sucursalId;
    if (categoriaId) whereClause.categoriaId = categoriaId;
    if (subcategoriaId) whereClause.subcategoriaId = subcategoriaId;
    if (estado) whereClause.estado = estado;

    const equipos = await this.prisma.equipo.findMany({
      where: whereClause,
      include: {
        sucursal: { select: { id: true, nombre: true } },
        categoria: { select: { id: true, nombre: true, isLineaAmarilla: true } },
        subcategoria: { select: { id: true, nombre: true } },
        marca: { select: { id: true, nombre: true } },
        producto: { select: { id: true, nombre: true, descripcion: true } },
      },
      orderBy: [{ codigo: 'asc' }, { modelo: 'asc' }],
    });
    if (equipos.length > 0 && (this.prisma as any).contrato?.findMany) {
      try {
        return await this.enrichWithActiveCommitments(equipos, empresaId);
      } catch {
        return equipos;
      }
    }
    return equipos;
  }

  private async enrichWithActiveCommitments(equipos: any[], empresaId: string) {
    const [contratosActivos, cotizacionesActivas] = await Promise.all([
      (this.prisma as any).contrato.findMany({
        where: {
          sucursal: { empresaId },
          cliente: { empresaId },
          estado: { in: [EstadoContrato.SIN_ABRIR, EstadoContrato.ACTIVO] },
        },
        select: {
          id: true,
          codigo: true,
          estado: true,
          fechaFin: true,
          cliente: { select: { nombre: true } },
          items: { select: { equipoId: true, cantidad: true } },
          despachos: {
            select: { items: { select: { equipoId: true, cantidad: true } } },
          },
          devoluciones: {
            select: {
              items: { select: { equipoId: true, cantidadRetornada: true } },
            },
          },
        },
      }),
      (this.prisma as any).cotizacion?.findMany
        ? (this.prisma as any).cotizacion.findMany({
            where: {
              empresaId,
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
              fechaFinRenta: true,
              fechaVence: true,
              cliente: { select: { nombre: true } },
              items: { select: { equipoId: true, cantidad: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const alquiladasPorEq = new Map<string, number>();
    const reservadasCtrPorEq = new Map<string, number>();
    const reservadasCotPorEq = new Map<string, number>();
    const asignacionesPorEq = new Map<
      string,
      Array<{
        clienteNombre: string;
        contratoNumero: string;
        fechaDevolucion: string | null;
        cantidad: number;
        estado: 'ALQUILADO' | 'RESERVADO';
      }>
    >();

    for (const c of contratosActivos || []) {
      const eqIds = new Set<string>();
      for (const it of c.items || []) if (it.equipoId) eqIds.add(it.equipoId);
      for (const d of c.despachos || []) {
        for (const di of d.items || []) if (di.equipoId) eqIds.add(di.equipoId);
      }

      for (const eqId of eqIds) {
        const cantContratada = (c.items || [])
          .filter((it: any) => it.equipoId === eqId)
          .reduce((s: number, it: any) => s + (Number(it.cantidad) || 1), 0);
        const sent = (c.despachos || [])
          .flatMap((d: any) => d.items || [])
          .filter((di: any) => di.equipoId === eqId)
          .reduce((s: number, di: any) => s + (Number(di.cantidad) || 1), 0);
        const received = (c.devoluciones || [])
          .flatMap((r: any) => r.items || [])
          .filter((ri: any) => ri.equipoId === eqId)
          .reduce(
            (s: number, ri: any) => s + (Number(ri.cantidadRetornada) || 0),
            0,
          );
        const netDispatched = Math.max(0, sent - received);
        const pendingDispatch = Math.max(
          0,
          cantContratada - Math.max(sent, received),
        );
        const fechaDev = c.fechaFin
          ? new Date(c.fechaFin).toISOString().slice(0, 10)
          : null;

        if (netDispatched > 0) {
          alquiladasPorEq.set(
            eqId,
            (alquiladasPorEq.get(eqId) || 0) + netDispatched,
          );
          const list = asignacionesPorEq.get(eqId) || [];
          list.push({
            clienteNombre: c.cliente?.nombre || 'Cliente Activo',
            contratoNumero: c.codigo,
            fechaDevolucion: fechaDev,
            cantidad: netDispatched,
            estado: 'ALQUILADO',
          });
          asignacionesPorEq.set(eqId, list);
        }
        if (pendingDispatch > 0) {
          reservadasCtrPorEq.set(
            eqId,
            (reservadasCtrPorEq.get(eqId) || 0) + pendingDispatch,
          );
          const list = asignacionesPorEq.get(eqId) || [];
          list.push({
            clienteNombre: c.cliente?.nombre || 'Cliente Activo',
            contratoNumero: `${c.codigo} (Reservado)`,
            fechaDevolucion: fechaDev,
            cantidad: pendingDispatch,
            estado: 'RESERVADO',
          });
          asignacionesPorEq.set(eqId, list);
        }
      }
    }

    for (const cot of cotizacionesActivas || []) {
      const fechaDev = cot.fechaFinRenta
        ? new Date(cot.fechaFinRenta).toISOString().slice(0, 10)
        : cot.fechaVence
          ? new Date(cot.fechaVence).toISOString().slice(0, 10)
          : null;
      for (const item of cot.items || []) {
        if (!item.equipoId) continue;
        const cant = Math.max(1, Number(item.cantidad) || 1);
        reservadasCotPorEq.set(
          item.equipoId,
          (reservadasCotPorEq.get(item.equipoId) || 0) + cant,
        );
        const list = asignacionesPorEq.get(item.equipoId) || [];
        list.push({
          clienteNombre: cot.cliente?.nombre || 'Cliente en Cotización',
          contratoNumero: `${cot.numeroCotizacion || 'Cotización'} (Cotizado)`,
          fechaDevolucion: fechaDev,
          cantidad: cant,
          estado: 'RESERVADO',
        });
        asignacionesPorEq.set(item.equipoId, list);
      }
    }

    return equipos.map((eq) => {
      const tot = eq.cantidadTotal ?? 1;
      const alquiladas = alquiladasPorEq.get(eq.id) || 0;
      const resCtr = reservadasCtrPorEq.get(eq.id) || 0;
      const resCot = reservadasCotPorEq.get(eq.id) || 0;
      const dispBase = eq.cantidadDisponible ?? tot;
      const cantidadDisponible = Math.max(0, dispBase - resCot);
      const cantidadReservada = Math.min(tot, resCtr + resCot);
      const cantidadAlquilada = Math.min(
        Math.max(0, tot - cantidadReservada),
        alquiladas,
      );
      const cantidadEnReparacion = Math.max(
        0,
        tot - cantidadDisponible - cantidadReservada - cantidadAlquilada,
      );
      return {
        ...eq,
        cantidadDisponible,
        cantidadReservada,
        cantidadAlquilada,
        cantidadEnReparacion,
        asignacionesActivas: asignacionesPorEq.get(eq.id) || [],
      };
    });
  }

  private async _unusedFindAllTail(whereClause: any) {
    return this.prisma.equipo.findMany({
      where: whereClause,
      include: {
        sucursal: { select: { id: true, nombre: true } },
        categoria: { select: { id: true, nombre: true, isLineaAmarilla: true } },
        subcategoria: { select: { id: true, nombre: true } },
        marca: { select: { id: true, nombre: true } },
        producto: { select: { id: true, nombre: true, descripcion: true } },
      },
      orderBy: [{ codigo: 'asc' }, { modelo: 'asc' }],
    });
  }

  async findOne(id: string, empresaId: string) {
    const equipo = await this.prisma.equipo.findFirst({
      where: { id, empresaId },
      include: {
        sucursal: true,
        categoria: {
          include: { subcategorias: true },
        },
        subcategoria: true,
        marca: true,
      },
    });

    if (!equipo) {
      throw new NotFoundException(`No se encontró el equipo con ID: ${id}`);
    }

    return equipo;
  }

  async update(
    id: string,
    updateEquipmentDto: UpdateEquipmentDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const existente = await this.findOne(id, empresaId);

    if (
      updateEquipmentDto.estado === EstadoEquipo.BAJA &&
      (isOcupado(existente.estado) || isEnTaller(existente.estado))
    ) {
      throw new BadRequestException(
        `No se puede dar de baja un equipo que se encuentra en estado ${existente.estado}.`,
      );
    }

    // Los estados operativos (reserva, despacho, renta, retorno) solo los cambian
    // los flujos de operaciones; el formulario de inventario no puede saltárselos.
    const estadosOperativos: EstadoEquipo[] = [
      EstadoEquipo.RESERVADO,
      EstadoEquipo.RENTADO,
      EstadoEquipo.RETORNO,
      EstadoEquipo.DESPACHADO,
      EstadoEquipo.EN_ALQUILER,
      EstadoEquipo.EN_RETORNO,
    ];
    if (
      updateEquipmentDto.estado !== undefined &&
      updateEquipmentDto.estado !== existente.estado &&
      (estadosOperativos.includes(updateEquipmentDto.estado) ||
        estadosOperativos.includes(existente.estado))
    ) {
      throw new BadRequestException(
        `El estado ${existente.estado} → ${updateEquipmentDto.estado} solo puede cambiarse desde Operaciones (reserva, despacho o retorno).`,
      );
    }
    if (existente.estado === EstadoEquipo.BAJA && updateEquipmentDto.estado === undefined &&
      updateEquipmentDto.cantidadDisponible !== undefined && updateEquipmentDto.cantidadDisponible > 0) {
      throw new BadRequestException('Un equipo dado de baja no puede tener unidades disponibles.');
    }

    const {
      sucursalId,
      categoriaId,
      subcategoriaId,
      marcaId,
      numeroSerie,
      codigo,
      cantidadTotal,
    } = updateEquipmentDto;
    let { cantidadDisponible } = updateEquipmentDto;
    if (updateEquipmentDto.estado === EstadoEquipo.BAJA) {
      // Un equipo dado de baja deja de estar disponible para renta.
      cantidadDisponible = 0;
    }

    if (
      (existente.estado === EstadoEquipo.EN_MANTENIMIENTO || existente.estado === EstadoEquipo.MANTENIMIENTO) &&
      ((updateEquipmentDto.estado !== undefined && updateEquipmentDto.estado !== existente.estado) ||
        (cantidadDisponible !== undefined && cantidadDisponible > existente.cantidadDisponible))
    ) {
      throw new BadRequestException(
        'El equipo sigue en reparación. Termine la orden de mantenimiento antes de cambiar su estado o aumentar el stock disponible.',
      );
    }

    const totalEfectivo = cantidadTotal !== undefined ? cantidadTotal : existente.cantidadTotal;
    const dispEfectiva = cantidadDisponible !== undefined ? cantidadDisponible : existente.cantidadDisponible;
    if (totalEfectivo < 0 || dispEfectiva < 0 || dispEfectiva > totalEfectivo) {
      throw new BadRequestException(
        'La cantidad disponible no puede ser negativa ni mayor que la cantidad total del equipo.',
      );
    }

    if (sucursalId) {
      const sucursalExists = await this.prisma.sucursal.findFirst({
        where: { id: sucursalId, empresaId },
      });
      if (!sucursalExists) {
        throw new BadRequestException(
          'La sucursal seleccionada no pertenece a tu empresa',
        );
      }
    }

    if (categoriaId) {
      const categoriaExists = await this.prisma.categoria.findUnique({
        where: { id: categoriaId },
      });
      if (!categoriaExists) {
        throw new BadRequestException('La categoría seleccionada no existe');
      }
    }

    if (marcaId) {
      const marcaExists = await this.prisma.marca.findUnique({
        where: { id: marcaId },
      });
      if (!marcaExists) {
        throw new BadRequestException('La marca seleccionada no existe');
      }
    }

    const tocaOrigen =
      updateEquipmentDto.origenEquipo !== undefined ||
      updateEquipmentDto.proveedorId !== undefined ||
      updateEquipmentDto.proveedorNombre !== undefined ||
      updateEquipmentDto.precioProveedor !== undefined ||
      updateEquipmentDto.disponibleParaRenta !== undefined;
    const origen = tocaOrigen
      ? resolveOrigenEquipo(updateEquipmentDto, {
          origenEquipo: existente.origenEquipo,
          proveedorId: existente.proveedorId,
          proveedorNombre: existente.proveedorNombre,
          precioProveedor:
            existente.precioProveedor != null
              ? Number(existente.precioProveedor)
              : null,
          disponibleParaRenta: existente.disponibleParaRenta,
        })
      : null;

    if (numeroSerie && numeroSerie.trim()) {
      const serialExists = await this.prisma.equipo.findFirst({
        where: {
          id: { not: id },
          numeroSerie: {
            equals: numeroSerie.trim(),
            mode: 'insensitive',
          },
          empresaId,
        },
      });
      if (serialExists) {
        throw new ConflictException(
          `Ya existe otro equipo registrado con el número de serie "${numeroSerie}"`,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const equipo = await tx.equipo.update({
        where: { id },
        data: {
          codigo: codigo !== undefined ? codigo : undefined,
          modelo: updateEquipmentDto.modelo,
          numeroSerie: numeroSerie
            ? numeroSerie.trim()
            : numeroSerie === null
              ? null
              : undefined,
          precioRentaDia: updateEquipmentDto.precioRentaDia,
          precioDiaB:
            updateEquipmentDto.precioDiaB !== undefined
              ? updateEquipmentDto.precioDiaB
              : undefined,
          precioDiaC:
            updateEquipmentDto.precioDiaC !== undefined
              ? updateEquipmentDto.precioDiaC
              : undefined,
          precioRentaHora:
            updateEquipmentDto.precioRentaHora !== undefined
              ? updateEquipmentDto.precioRentaHora
              : undefined,
          precioHoraB:
            updateEquipmentDto.precioHoraB !== undefined
              ? updateEquipmentDto.precioHoraB
              : undefined,
          precioHoraC:
            updateEquipmentDto.precioHoraC !== undefined
              ? updateEquipmentDto.precioHoraC
              : undefined,
          minimoHoras:
            updateEquipmentDto.minimoHoras !== undefined
              ? updateEquipmentDto.minimoHoras === null
                ? null
                : Math.round(updateEquipmentDto.minimoHoras)
              : undefined,
          tipoControl:
            updateEquipmentDto.tipoControl !== undefined
              ? updateEquipmentDto.tipoControl
              : undefined,
          modalidadRenta: updateEquipmentDto.modalidadRenta,
          tipoMedicionCombustible:
            updateEquipmentDto.tipoMedicionCombustible !== undefined
              ? updateEquipmentDto.tipoMedicionCombustible
              : undefined,
          costoAdquisicion:
            updateEquipmentDto.costoAdquisicion !== undefined
              ? updateEquipmentDto.costoAdquisicion
              : undefined,
          fechaAdquisicion:
            updateEquipmentDto.fechaAdquisicion !== undefined
              ? updateEquipmentDto.fechaAdquisicion
                ? new Date(updateEquipmentDto.fechaAdquisicion)
                : null
              : undefined,
          horometro: updateEquipmentDto.horometro,
          tieneHorometro:
            updateEquipmentDto.tieneHorometro !== undefined
              ? updateEquipmentDto.tieneHorometro
              : undefined,
          origenEquipo: origen?.origenEquipo,
          proveedor: origen?.proveedorId
            ? { connect: { id: origen.proveedorId } }
            : origen?.origenEquipo === 'PROPIO'
              ? { disconnect: true }
              : undefined,
          proveedorNombre: origen ? origen.proveedorNombre : undefined,
          precioProveedor: origen ? origen.precioProveedor : undefined,
          disponibleParaRenta: origen?.disponibleParaRenta,
          descripcion: updateEquipmentDto.descripcion,
          estado: updateEquipmentDto.estado,
          cantidadTotal:
            cantidadTotal !== undefined ? cantidadTotal : undefined,
          cantidadDisponible:
            cantidadDisponible !== undefined ? cantidadDisponible : undefined,
          sucursal: sucursalId ? { connect: { id: sucursalId } } : undefined,
          categoria: categoriaId ? { connect: { id: categoriaId } } : undefined,
          subcategoria: subcategoriaId
            ? { connect: { id: subcategoriaId } }
            : subcategoriaId === null ||
                (categoriaId && categoriaId !== existente.categoriaId)
              ? { disconnect: true }
              : undefined,
          marca: marcaId ? { connect: { id: marcaId } } : undefined,
        },
        include: {
          sucursal: true,
          categoria: true,
          subcategoria: true,
          marca: true,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'EQUIPO_ACTUALIZADO',
        entidadTipo: 'EQUIPO',
        entidadId: id,
        detalles: {
          camposModificados: Object.keys(updateEquipmentDto),
          estadoAnterior: existente.estado,
          estadoNuevo: equipo.estado,
          sucursalAnterior: existente.sucursalId,
          sucursalNueva: equipo.sucursalId,
        },
      });
      return equipo;
    });
  }

  async remove(id: string, empresaId: string, usuarioId?: string) {
    const equipo = await this.findOne(id, empresaId);

    if (isOcupado(equipo.estado) || isEnTaller(equipo.estado)) {
      throw new BadRequestException(
        `No se puede eliminar ni dar de baja un equipo que se encuentra en estado ${equipo.estado}.`,
      );
    }

    // Cualquier historial (contratos, cotizaciones, despachos, devoluciones, taller, reservas,
    // horometro, promociones, subarriendos) impide el borrado fisico: se da de BAJA.
    // Antes solo se miraban contratos y las cotizaciones se borraban en cascada.
    const modelosConHistorial = [
      'detalleContrato',
      'detalleCotizacion',
      'detalleDespacho',
      'detalleDevolucion',
      'mantenimiento',
      'reserva',
      'lecturaHorometro',
      'promocionItem',
      'subarriendoProveedor',
    ];
    const conteos = await Promise.all(
      modelosConHistorial.map(async (modelo) => {
        const delegate = (this.prisma as any)[modelo];
        return delegate?.count ? Number(await delegate.count({ where: { equipoId: id } })) : 0;
      }),
    );
    const contratoDetalleCount = conteos.reduce((a, b) => a + b, 0);

    if (contratoDetalleCount > 0) {
      return this.prisma.$transaction(async (tx) => {
        await tx.equipo.update({
          where: { id },
          data: { estado: EstadoEquipo.BAJA, cantidadDisponible: 0 },
        });
        await recordAuditInTx(tx, {
          empresaId,
          usuarioId,
          accion: 'EQUIPO_DADO_DE_BAJA',
          entidadTipo: 'EQUIPO',
          entidadId: id,
          detalles: {
            codigo: equipo.codigo,
            modelo: equipo.modelo,
            estadoAnterior: equipo.estado,
            motivo: 'Equipo con historial operativo',
          },
        });
        return {
          success: true,
          message:
            'El equipo tiene historial (contratos, cotizaciones, despachos, taller u otros). Se ha cambiado su estado a "BAJA" para preservar el historial.',
          bajaAutomatica: true,
        };
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.equipo.delete({ where: { id } });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'EQUIPO_ELIMINADO',
        entidadTipo: 'EQUIPO',
        entidadId: id,
        detalles: {
          codigo: equipo.codigo,
          modelo: equipo.modelo,
          numeroSerie: equipo.numeroSerie,
          estado: equipo.estado,
        },
      });
      return {
        success: true,
        message: 'Equipo eliminado con éxito',
        bajaAutomatica: false,
      };
    });
  }

  // --- MÉTODOS AUXILIARES PARA EL CATÁLOGO Y TAXONOMÍA ---

  async getCategories() {
    return this.prisma.categoria.findMany({
      include: {
        subcategorias: {
          orderBy: { nombre: 'asc' },
        },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async getSubcategories(categoriaId?: string) {
    return this.prisma.subcategoria.findMany({
      where: categoriaId ? { categoriaId } : undefined,
      include: { categoria: true },
      orderBy: { nombre: 'asc' },
    });
  }

  async getBrands() {
    return this.prisma.marca.findMany({
      orderBy: { nombre: 'asc' },
    });
  }

  async createCategory(
    nombre: string,
    descripcion?: string,
    isLineaAmarilla: boolean = false,
  ) {
    const parsedName = nombre.trim();
    const exists = await this.prisma.categoria.findFirst({
      where: { nombre: { equals: parsedName, mode: 'insensitive' } },
    });
    if (exists) return exists;
    return this.prisma.categoria.create({
      data: { nombre: parsedName, descripcion, isLineaAmarilla },
    });
  }

  async createSubcategory(
    categoriaId: string,
    nombre: string,
    descripcion?: string,
  ) {
    const parsedName = nombre.trim();
    const exists = await this.prisma.subcategoria.findUnique({
      where: {
        categoriaId_nombre: {
          categoriaId,
          nombre: parsedName,
        },
      },
    });
    if (exists) return exists;
    return this.prisma.subcategoria.create({
      data: {
        categoriaId,
        nombre: parsedName,
        descripcion,
      },
    });
  }

  async removeCategory(id: string) {
    const [equiposCount, productosCount] = await Promise.all([
      this.prisma.equipo.count({ where: { categoriaId: id } }),
      (this.prisma as any).producto?.count
        ? this.prisma.producto.count({ where: { categoriaId: id } })
        : 0,
    ]);
    if (equiposCount > 0 || productosCount > 0) {
      throw new BadRequestException(
        'No se puede eliminar la categoría porque tiene equipos o productos asociados en el inventario.',
      );
    }
    await this.prisma.categoria.delete({ where: { id } });
    return { success: true, message: 'Categoría eliminada con éxito' };
  }

  async removeSubcategory(id: string) {
    const [equiposCount, productosCount] = await Promise.all([
      this.prisma.equipo.count({ where: { subcategoriaId: id } }),
      (this.prisma as any).producto?.count
        ? this.prisma.producto.count({ where: { subcategoriaId: id } })
        : 0,
    ]);
    if (equiposCount > 0 || productosCount > 0) {
      throw new BadRequestException(
        'No se puede eliminar la subcategoría porque tiene equipos o productos asociados en el inventario.',
      );
    }
    await this.prisma.subcategoria.delete({ where: { id } });
    return { success: true, message: 'Subcategoría eliminada con éxito' };
  }

  async createBrand(nombre: string) {
    const parsedName = nombre.trim();
    const exists = await this.prisma.marca.findFirst({
      where: { nombre: { equals: parsedName, mode: 'insensitive' } },
    });
    if (exists) return exists;
    return this.prisma.marca.create({ data: { nombre: parsedName } });
  }

  async removeBrand(id: string) {
    const [equiposCount, productosCount] = await Promise.all([
      this.prisma.equipo.count({ where: { marcaId: id } }),
      (this.prisma as any).producto?.count
        ? this.prisma.producto.count({ where: { marcaId: id } })
        : 0,
    ]);
    if (equiposCount > 0 || productosCount > 0) {
      throw new BadRequestException(
        'No se puede eliminar la marca porque tiene equipos o productos asociados en el inventario.',
      );
    }
    await this.prisma.marca.delete({ where: { id } });
    return { success: true, message: 'Marca eliminada con éxito' };
  }

  // --- MÉTODOS PARA EL CATÁLOGO DE PRODUCTOS COMERCIALES ---

  async createProduct(
    createProductDto: CreateProductDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const {
      nombre,
      codigo,
      descripcion,
      categoriaId,
      subcategoriaId,
      marcaId,
      tipoControl,
      modalidadRenta,
      precioRentaDia,
      precioRentaHora,
      minimoHoras,
    } = createProductDto;

    const categoria = await this.prisma.categoria.findUnique({
      where: { id: categoriaId },
    });
    if (!categoria)
      throw new BadRequestException('La categoría especificada no existe');

    const marca = await this.prisma.marca.findUnique({
      where: { id: marcaId },
    });
    if (!marca)
      throw new BadRequestException('La marca especificada no existe');

    return this.prisma.$transaction(async (tx) => {
      const producto = await tx.producto.create({
        data: {
          empresaId,
          nombre: nombre.trim(),
          codigo: codigo ? codigo.trim() : null,
          descripcion,
          categoriaId,
          subcategoriaId: subcategoriaId || null,
          marcaId,
          tipoControl: tipoControl || 'SERIALIZADO',
          modalidadRenta,
          precioRentaDia,
          precioDiaB:
            createProductDto.precioDiaB !== undefined
              ? createProductDto.precioDiaB
              : (precioRentaDia ? Math.round(Number(precioRentaDia) * 0.85 * 100) / 100 : null),
          precioDiaC:
            createProductDto.precioDiaC !== undefined
              ? createProductDto.precioDiaC
              : (precioRentaDia ? Math.round(Number(precioRentaDia) * 0.75 * 100) / 100 : null),
          precioRentaHora: precioRentaHora || null,
          precioHoraB:
            createProductDto.precioHoraB !== undefined
              ? createProductDto.precioHoraB
              : (precioRentaHora ? Math.round(Number(precioRentaHora) * 0.85 * 100) / 100 : null),
          precioHoraC:
            createProductDto.precioHoraC !== undefined
              ? createProductDto.precioHoraC
              : (precioRentaHora ? Math.round(Number(precioRentaHora) * 0.75 * 100) / 100 : null),
          minimoHoras: minimoHoras || 4,
        },
        include: {
          categoria: true,
          subcategoria: true,
          marca: true,
          equipos: true,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'PRODUCTO_CREADO',
        entidadTipo: 'PRODUCTO',
        entidadId: producto.id,
        detalles: {
          nombre: producto.nombre,
          codigo: producto.codigo,
          categoriaId,
          marcaId,
          tipoControl: producto.tipoControl,
        },
      });
      return producto;
    });
  }

  async findAllProducts(
    empresaId: string,
    categoriaId?: string,
    subcategoriaId?: string,
    marcaId?: string,
  ) {
    const whereClause: Prisma.ProductoWhereInput = { empresaId };
    if (categoriaId) whereClause.categoriaId = categoriaId;
    if (subcategoriaId) whereClause.subcategoriaId = subcategoriaId;
    if (marcaId) whereClause.marcaId = marcaId;

    return this.prisma.producto.findMany({
      where: whereClause,
      include: {
        categoria: true,
        subcategoria: true,
        marca: true,
        equipos: {
          include: { sucursal: true },
        },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async findOneProduct(id: string, empresaId: string) {
    const producto = await this.prisma.producto.findFirst({
      where: { id, empresaId },
      include: {
        categoria: true,
        subcategoria: true,
        marca: true,
        equipos: {
          include: { sucursal: true },
        },
      },
    });

    if (!producto) {
      throw new NotFoundException(
        `No se encontró el producto comercial con ID: ${id}`,
      );
    }

    return producto;
  }

  async updateProduct(
    id: string,
    updateProductDto: UpdateProductDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const existente = await this.findOneProduct(id, empresaId);

    return this.prisma.$transaction(async (tx) => {
      const producto = await tx.producto.update({
        where: { id },
        data: {
          nombre: updateProductDto.nombre
            ? updateProductDto.nombre.trim()
            : undefined,
          codigo:
            updateProductDto.codigo !== undefined
              ? updateProductDto.codigo
              : undefined,
          descripcion: updateProductDto.descripcion,
          categoriaId: updateProductDto.categoriaId,
          subcategoriaId: updateProductDto.subcategoriaId,
          marcaId: updateProductDto.marcaId,
          tipoControl: updateProductDto.tipoControl,
          modalidadRenta: updateProductDto.modalidadRenta,
          precioRentaDia: updateProductDto.precioRentaDia,
          precioDiaB: updateProductDto.precioDiaB,
          precioDiaC: updateProductDto.precioDiaC,
          precioRentaHora: updateProductDto.precioRentaHora,
          precioHoraB: updateProductDto.precioHoraB,
          precioHoraC: updateProductDto.precioHoraC,
          minimoHoras: updateProductDto.minimoHoras,
        },
        include: {
          categoria: true,
          subcategoria: true,
          marca: true,
          equipos: true,
        },
      });

      // Cascada de tarifas A, B y C a las unidades físicas asociadas
      const equiposUpdateData: any = {};
      if (updateProductDto.precioRentaDia !== undefined) equiposUpdateData.precioRentaDia = updateProductDto.precioRentaDia;
      if (updateProductDto.precioDiaB !== undefined) equiposUpdateData.precioDiaB = updateProductDto.precioDiaB;
      if (updateProductDto.precioDiaC !== undefined) equiposUpdateData.precioDiaC = updateProductDto.precioDiaC;
      if (updateProductDto.precioRentaHora !== undefined) equiposUpdateData.precioRentaHora = updateProductDto.precioRentaHora;
      if (updateProductDto.precioHoraB !== undefined) equiposUpdateData.precioHoraB = updateProductDto.precioHoraB;
      if (updateProductDto.precioHoraC !== undefined) equiposUpdateData.precioHoraC = updateProductDto.precioHoraC;

      if (Object.keys(equiposUpdateData).length > 0) {
        await tx.equipo.updateMany({
          where: { productoId: id, empresaId },
          data: equiposUpdateData,
        });
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'PRODUCTO_ACTUALIZADO',
        entidadTipo: 'PRODUCTO',
        entidadId: id,
        detalles: {
          camposModificados: Object.keys(updateProductDto),
          nombreAnterior: existente.nombre,
          nombreNuevo: producto.nombre,
          codigoAnterior: existente.codigo,
          codigoNuevo: producto.codigo,
        },
      });
      return producto;
    });
  }

  async updatePricingGroup(
    dto: UpdatePricingDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.categoriaId) {
        const categoriaExists = await tx.categoria.findUnique({
          where: { id: dto.categoriaId },
        });
        if (!categoriaExists) {
          throw new BadRequestException('La categoría seleccionada no existe');
        }
      }

      const pricingAndFamilyData: {
        precioRentaDia: number;
        precioDiaB: number | null;
        precioDiaC: number | null;
        precioRentaHora: number | null;
        precioHoraB: number | null;
        precioHoraC: number | null;
        categoriaId?: string;
        subcategoriaId?: null;
        modalidadRenta?: ModalidadRenta;
        minimoHoras?: number | null;
      } = {
        precioRentaDia: dto.precioRentaDia,
        precioDiaB: dto.precioDiaB ?? null,
        precioDiaC: dto.precioDiaC ?? null,
        precioRentaHora: dto.precioRentaHora ?? null,
        precioHoraB: dto.precioHoraB ?? null,
        precioHoraC: dto.precioHoraC ?? null,
      };

      if (dto.categoriaId !== undefined) {
        pricingAndFamilyData.categoriaId = dto.categoriaId;
        pricingAndFamilyData.subcategoriaId = null;
      }
      if (dto.modalidadRenta !== undefined) {
        pricingAndFamilyData.modalidadRenta = dto.modalidadRenta;
      }
      if (dto.minimoHoras !== undefined) {
        pricingAndFamilyData.minimoHoras = dto.minimoHoras;
      }

      // 1. Si se especificó productoId, actualizar el producto en catálogo
      if (dto.productoId) {
        const prod = await tx.producto.findFirst({
          where: { id: dto.productoId, empresaId },
        });
        if (prod) {
          await tx.producto.update({
            where: { id: dto.productoId },
            data: pricingAndFamilyData,
          });
        }
      }

      // 2. Actualizar las unidades físicas de inventario (equipos)
      const orConditions: any[] = [];
      if (dto.productoId) {
        orConditions.push({ productoId: dto.productoId, empresaId });
      }
      if (dto.equipoIds && dto.equipoIds.length > 0) {
        orConditions.push({ id: { in: dto.equipoIds }, empresaId });
      }

      let updatedEquiposCount = 0;
      if (orConditions.length > 0) {
        const res = await tx.equipo.updateMany({
          where: {
            OR: orConditions,
          },
          data: pricingAndFamilyData,
        });
        updatedEquiposCount = res.count;
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'PRECIOS_TARIFAS_ACTUALIZADOS',
        entidadTipo: 'PRODUCTO',
        entidadId: dto.productoId || dto.equipoIds?.[0] || 'VARIOS',
        detalles: {
          precioRentaDia: dto.precioRentaDia,
          precioDiaB: dto.precioDiaB,
          precioDiaC: dto.precioDiaC,
          precioRentaHora: dto.precioRentaHora,
          precioHoraB: dto.precioHoraB,
          precioHoraC: dto.precioHoraC,
          categoriaId: dto.categoriaId,
          modalidadRenta: dto.modalidadRenta,
          minimoHoras: dto.minimoHoras,
          equiposAfectados: updatedEquiposCount,
        },
      });

      return {
        success: true,
        message: 'Precios A, B y C actualizados exitosamente en inventario',
        equiposAfectados: updatedEquiposCount,
      };
    });
  }

  async removeProduct(id: string, empresaId: string, usuarioId?: string) {
    const producto = await this.findOneProduct(id, empresaId);

    const equiposAsociados = await this.prisma.equipo.count({
      where: { productoId: id },
    });

    if (equiposAsociados > 0) {
      throw new BadRequestException(
        'No se puede eliminar un producto comercial que tiene unidades físicas asociadas en inventario.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.producto.delete({ where: { id: producto.id } });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId,
        accion: 'PRODUCTO_ELIMINADO',
        entidadTipo: 'PRODUCTO',
        entidadId: id,
        detalles: {
          nombre: producto.nombre,
          codigo: producto.codigo,
          categoriaId: producto.categoriaId,
          marcaId: producto.marcaId,
        },
      });
      return {
        success: true,
        message: 'Producto comercial eliminado con éxito',
      };
    });
  }
}
