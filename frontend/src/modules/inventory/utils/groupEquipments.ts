import type { Equipment } from '../types/inventory.types';
import {
  type GroupedProduct,
  type InventorySummary,
  type ProductUnitsResponse,
  type StatusCounts,
  type UnitDetail,
  type UnitState,
  calculateOccupancy,
} from '../types/grouped-inventory.types';

function mapLegacyStateToUnitState(estado: string, cantidadDisponible?: number): UnitState {
  switch (estado) {
    case 'DISPONIBLE':
      if (cantidadDisponible === 0) return 'ALQUILADO';
      return 'DISPONIBLE';
    case 'DESPACHADO':
    case 'RENTADO':
    case 'EN_ALQUILER':
    case 'RETORNO':
      return 'ALQUILADO';
    case 'RESERVADO':
      return 'RESERVADO';
    case 'EN_MANTENIMIENTO':
    case 'FUERA_DE_SERVICIO':
    case 'MANTENIMIENTO':
      return 'EN_REPARACION';
    case 'BAJA':
      return 'BAJA';
    default:
      return 'DISPONIBLE';
  }
}

/**
 * Transforma la lista plana de Equipment[] en productos agrupados y resumen KPI
 * para permitir visualización inmediata en frontend sin depender de cambios de API.
 */
export function buildGroupedDataFromEquipments(equipments: Equipment[]): {
  summary: InventorySummary;
  products: GroupedProduct[];
  unitsMap: Record<string, ProductUnitsResponse>;
  detailsMap: Record<string, UnitDetail>;
} {
  const groupsMap = new Map<
    string,
    {
      productoId: string;
      nombre: string;
      familia: string;
      marca: string;
      tarifa: 'HORA' | 'DIA';
      tipoControl: 'SERIALIZADO' | 'POR_CANTIDAD';
      equipos: Equipment[];
    }
  >();

  const overallCounts: StatusCounts = {
    DISPONIBLE: 0,
    ALQUILADO: 0,
    RESERVADO: 0,
    EN_REPARACION: 0,
    BAJA: 0,
  };

  for (const eq of equipments) {
    const isAmarilla = Boolean(
      eq.isLineaAmarilla ||
      eq.modalidadRenta === 'SOLO_HORA' ||
      eq.categoria?.isLineaAmarilla ||
      (eq.codigo && eq.codigo.startsWith('08-'))
    );
    const tarifa: 'HORA' | 'DIA' = isAmarilla ? 'HORA' : 'DIA';
    const tipoControl: 'SERIALIZADO' | 'POR_CANTIDAD' =
      eq.tipoControl === 'POR_CANTIDAD' || (eq.cantidadTotal > 1 && !eq.numeroSerie)
        ? 'POR_CANTIDAD'
        : 'SERIALIZADO';

    const normalizedDesc = (eq.descripcion || eq.modelo || '')
      .trim()
      .replace(/[.\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .toUpperCase();
    const groupKey =
      eq.productoId ||
      eq.producto?.id ||
      `${(eq.categoria?.nombre || 'General').trim()}-${normalizedDesc}`;

    const rawNombre = eq.producto?.nombre || eq.descripcion || eq.modelo || 'Equipo sin nombre';
    const nombre = rawNombre.trim().replace(/[.\s]+$/g, '') || rawNombre;
    const familia = eq.categoria?.nombre || (isAmarilla ? 'Maquinaria Amarilla' : 'Equipo General');
    const marca = eq.marca?.nombre || 'N/D';

    if (!groupsMap.has(groupKey)) {
      groupsMap.set(groupKey, {
        productoId: groupKey,
        nombre,
        familia,
        marca,
        tarifa,
        tipoControl,
        equipos: [],
      });
    }

    groupsMap.get(groupKey)!.equipos.push(eq);
  }

  const products: GroupedProduct[] = [];
  const unitsMap: Record<string, ProductUnitsResponse> = {};
  const detailsMap: Record<string, UnitDetail> = {};

  const extractUnitPricingAndFamily = (eq: Equipment, fallbackFamilia: string) => ({
    categoriaId: eq.categoriaId,
    familia: eq.categoria?.nombre || fallbackFamilia,
    subcategoriaId: eq.subcategoriaId ?? null,
    modalidadRenta: eq.modalidadRenta,
    precioRentaDia: eq.precioRentaDia != null ? Number(eq.precioRentaDia) : 0,
    precioDiaB: eq.precioDiaB != null ? Number(eq.precioDiaB) : null,
    precioDiaC: eq.precioDiaC != null ? Number(eq.precioDiaC) : null,
    precioRentaHora: eq.precioRentaHora != null ? Number(eq.precioRentaHora) : null,
    precioHoraB: eq.precioHoraB != null ? Number(eq.precioHoraB) : null,
    precioHoraC: eq.precioHoraC != null ? Number(eq.precioHoraC) : null,
    minimoHoras: eq.minimoHoras != null ? Number(eq.minimoHoras) : null,
  });

  for (const [id, grp] of groupsMap.entries()) {
    const groupCounts: StatusCounts = {
      DISPONIBLE: 0,
      ALQUILADO: 0,
      RESERVADO: 0,
      EN_REPARACION: 0,
      BAJA: 0,
    };

    let totalGroupUnits = 0;

    if (grp.tipoControl === 'SERIALIZADO') {
      const serialUnits = grp.equipos.map((eq) => {
        let state = mapLegacyStateToUnitState(eq.estado, eq.cantidadDisponible);
        if (state === 'DISPONIBLE' && (eq.cantidadReservada || 0) > 0) {
          state = 'RESERVADO';
        }
        const firstAssignment = eq.asignacionesActivas?.[0];
        const unitWeight = eq.cantidadTotal !== undefined ? eq.cantidadTotal : 1;
        if (unitWeight > 0) {
          groupCounts[state] += unitWeight;
          overallCounts[state] += unitWeight;
          totalGroupUnits += unitWeight;
        }

        const unitMeta = extractUnitPricingAndFamily(eq, grp.familia);
        const unitCodigo = eq.codigo || 'S/C';
        const unitMarca = eq.marca?.nombre || grp.marca;
        const unitSerie = eq.numeroSerie || 'S/N';
        const unitCliente =
          state === 'ALQUILADO' ||
          (eq.estado as string) === 'DESPACHADO' ||
          (eq.estado as string) === 'RENTADO'
            ? firstAssignment?.clienteNombre || 'Cliente Activo'
            : firstAssignment?.clienteNombre || null;

        detailsMap[eq.id] = {
          id: eq.id,
          codigo: unitCodigo,
          productoNombre: grp.nombre,
          marca: unitMarca,
          modelo: eq.modelo,
          serie: unitSerie,
          estado: state,
          tipoControl: 'SERIALIZADO',
          horometro: eq.horometro,
          clienteActual: unitCliente ? { id: eq.id, nombre: unitCliente } : null,
          contratoActual: firstAssignment?.contratoNumero
            ? {
                id: eq.id,
                numero: firstAssignment.contratoNumero,
                fechaInicio: '',
                fechaDevolucionPrevista: firstAssignment.fechaDevolucion || 'Indefinido',
              }
            : null,
          historialMantenimiento: [],
          ...unitMeta,
          origenEquipo: eq.origenEquipo ?? 'PROPIO',
          proveedorNombre: eq.proveedorNombre ?? null,
          precioProveedor:
            eq.precioProveedor != null ? Number(eq.precioProveedor) : null,
          disponibleParaRenta: eq.disponibleParaRenta !== false,
        };

        return {
          id: eq.id,
          codigo: unitCodigo,
          marca: unitMarca,
          modelo: eq.modelo,
          serie: unitSerie,
          estado: state,
          clienteAsignado: unitCliente,
          contratoNumero: firstAssignment?.contratoNumero ?? null,
          fechaDevolucion: firstAssignment?.fechaDevolucion ?? null,
          horometro: eq.horometro,
          ...unitMeta,
          origenEquipo: eq.origenEquipo ?? 'PROPIO',
          proveedorNombre: eq.proveedorNombre ?? null,
          precioProveedor:
            eq.precioProveedor != null ? Number(eq.precioProveedor) : null,
          disponibleParaRenta: eq.disponibleParaRenta !== false,
        };
      });

      unitsMap[id] = {
        tipoControl: 'SERIALIZADO',
        unidades: serialUnits,
      };
    } else {
      // Por cantidad
      for (const eq of grp.equipos) {
        const tot = eq.cantidadTotal !== undefined ? eq.cantidadTotal : 1;
        let disp = eq.cantidadDisponible !== undefined ? eq.cantidadDisponible : tot;
        const state = mapLegacyStateToUnitState(eq.estado, disp);

        const hasEnrichedCounts =
          eq.cantidadReservada !== undefined ||
          eq.cantidadAlquilada !== undefined ||
          eq.cantidadEnReparacion !== undefined;

        if (hasEnrichedCounts && state !== 'BAJA') {
          const reservadas = Math.max(0, eq.cantidadReservada || 0);
          const alquiladas = Math.max(0, eq.cantidadAlquilada || 0);
          const enRep = Math.max(0, eq.cantidadEnReparacion || 0);
          const disponibles = Math.max(0, disp);

          groupCounts.DISPONIBLE += disponibles;
          groupCounts.RESERVADO += reservadas;
          groupCounts.ALQUILADO += alquiladas;
          groupCounts.EN_REPARACION += enRep;

          overallCounts.DISPONIBLE += disponibles;
          overallCounts.RESERVADO += reservadas;
          overallCounts.ALQUILADO += alquiladas;
          overallCounts.EN_REPARACION += enRep;
        } else if (state === 'EN_REPARACION') {
          const enRep = Math.max(1, tot - disp > 0 ? tot - disp : tot);
          groupCounts.EN_REPARACION += enRep;
          overallCounts.EN_REPARACION += enRep;
          const resto = Math.max(0, tot - enRep);
          groupCounts.DISPONIBLE += Math.min(disp, resto);
          overallCounts.DISPONIBLE += Math.min(disp, resto);
        } else if (state === 'BAJA') {
          groupCounts.BAJA += tot;
          overallCounts.BAJA += tot;
        } else if (state === 'RESERVADO') {
          const reservadas = Math.max(1, tot - disp > 0 ? tot - disp : tot);
          groupCounts.RESERVADO += reservadas;
          overallCounts.RESERVADO += reservadas;
          const resto = Math.max(0, tot - reservadas);
          groupCounts.DISPONIBLE += Math.min(disp, resto);
          overallCounts.DISPONIBLE += Math.min(disp, resto);
        } else {
          if (
            ((eq.estado as string) === 'DESPACHADO' ||
              (eq.estado as string) === 'RENTADO') &&
            disp === tot
          ) {
            disp = 0;
          }
          const enUso = Math.max(0, tot - disp);

          groupCounts.DISPONIBLE += disp;
          groupCounts.ALQUILADO += enUso;
          overallCounts.DISPONIBLE += disp;
          overallCounts.ALQUILADO += enUso;
        }
        totalGroupUnits += tot;
      }

      unitsMap[id] = {
        tipoControl: 'POR_CANTIDAD',
        desglose: {
          porEstado: groupCounts,
          porCliente: grp.equipos.flatMap((eq) =>
            (eq.asignacionesActivas || []).map((a) => ({
              clienteNombre: a.clienteNombre,
              contratoNumero: a.contratoNumero,
              fechaDevolucion: a.fechaDevolucion,
              cantidad: a.cantidad,
              estado: a.estado,
            })),
          ),
          lotes: grp.equipos.map((eq) => {
            const unitMeta = extractUnitPricingAndFamily(eq, grp.familia);
            const lotState = mapLegacyStateToUnitState(eq.estado, eq.cantidadDisponible);
            detailsMap[eq.id] = {
              id: eq.id,
              codigo: eq.codigo || 'S/C',
              productoNombre: grp.nombre,
              marca: eq.marca?.nombre || grp.marca,
              modelo: eq.modelo,
              serie: eq.numeroSerie || 'S/N',
              estado: lotState,
              tipoControl: 'POR_CANTIDAD',
              horometro: eq.horometro,
              clienteActual: null,
              contratoActual: null,
              historialMantenimiento: [],
              ...unitMeta,
              origenEquipo: eq.origenEquipo ?? 'PROPIO',
              proveedorNombre: eq.proveedorNombre ?? null,
              precioProveedor: eq.precioProveedor != null ? Number(eq.precioProveedor) : null,
              disponibleParaRenta: eq.disponibleParaRenta !== false,
            };
            return {
              id: eq.id,
              codigo: eq.codigo || 'S/C',
              ...unitMeta,
              origenEquipo: eq.origenEquipo ?? 'PROPIO',
              proveedorNombre: eq.proveedorNombre ?? null,
              precioProveedor: eq.precioProveedor != null ? Number(eq.precioProveedor) : null,
              disponibleParaRenta: eq.disponibleParaRenta !== false,
            };
          }),
        },
      };
    }

    const { ocupacionTotalPorcentaje, rentadoPorcentaje } = calculateOccupancy(groupCounts);

    const firstEq =
      grp.equipos.find(
        (e) =>
          Number(e.precioRentaDia ?? e.producto?.precioRentaDia ?? 0) > 0 ||
          Number(e.precioRentaHora ?? e.producto?.precioRentaHora ?? 0) > 0,
      ) || grp.equipos[0];
    const precioDiaA = Number(firstEq?.precioRentaDia ?? firstEq?.producto?.precioRentaDia ?? 0);
    const precioDiaB = firstEq?.precioDiaB !== undefined && firstEq?.precioDiaB !== null ? Number(firstEq.precioDiaB) : (firstEq?.producto?.precioDiaB !== undefined && firstEq?.producto?.precioDiaB !== null ? Number(firstEq.producto.precioDiaB) : null);
    const precioDiaC = firstEq?.precioDiaC !== undefined && firstEq?.precioDiaC !== null ? Number(firstEq.precioDiaC) : (firstEq?.producto?.precioDiaC !== undefined && firstEq?.producto?.precioDiaC !== null ? Number(firstEq.producto.precioDiaC) : null);
    const precioHoraA = firstEq?.precioRentaHora !== undefined && firstEq?.precioRentaHora !== null ? Number(firstEq.precioRentaHora) : (firstEq?.producto?.precioRentaHora !== undefined && firstEq?.producto?.precioRentaHora !== null ? Number(firstEq.producto.precioRentaHora) : null);
    const precioHoraB = firstEq?.precioHoraB !== undefined && firstEq?.precioHoraB !== null ? Number(firstEq.precioHoraB) : (firstEq?.producto?.precioHoraB !== undefined && firstEq?.producto?.precioHoraB !== null ? Number(firstEq.producto.precioHoraB) : null);
    const precioHoraC = firstEq?.precioHoraC !== undefined && firstEq?.precioHoraC !== null ? Number(firstEq.precioHoraC) : (firstEq?.producto?.precioHoraC !== undefined && firstEq?.producto?.precioHoraC !== null ? Number(firstEq.producto.precioHoraC) : null);

    products.push({
      productoId: id,
      nombre: grp.nombre,
      familia: grp.familia,
      categoriaId: firstEq?.categoriaId,
      marca: grp.marca,
      tarifa: grp.tarifa,
      modalidadRenta:
        firstEq?.modalidadRenta ?? (grp.tarifa === 'HORA' ? 'SOLO_HORA' : 'SOLO_DIA'),
      minimoHoras: firstEq?.minimoHoras != null ? Number(firstEq.minimoHoras) : null,
      tipoControl: grp.tipoControl,
      total: totalGroupUnits,
      porEstado: groupCounts,
      porcentajeRentado: rentadoPorcentaje,
      porcentajeOcupacion: ocupacionTotalPorcentaje,
      precioDiaA,
      precioDiaB,
      precioDiaC,
      precioHoraA,
      precioHoraB,
      precioHoraC,
      equipoIds: grp.equipos.map((e) => e.id),
      incluyeProveedor: grp.equipos.some((eq) => eq.origenEquipo === 'PROVEEDOR'),
      incluyePropio: grp.equipos.some((eq) => (eq.origenEquipo ?? 'PROPIO') !== 'PROVEEDOR'),
      tieneNoPromovible: grp.equipos.some((eq) => eq.disponibleParaRenta === false),
    });
  }

  // Orden inicial por total descendente
  products.sort((a, b) => b.total - a.total);

  const totalUnidades =
    overallCounts.DISPONIBLE +
    overallCounts.ALQUILADO +
    overallCounts.RESERVADO +
    overallCounts.EN_REPARACION +
    overallCounts.BAJA;

  const { ocupacionTotalPorcentaje } = calculateOccupancy(overallCounts);

  const summary: InventorySummary = {
    totalUnidades,
    porcentajeOcupacion: ocupacionTotalPorcentaje,
    unidadesDisponibles: overallCounts.DISPONIBLE,
    unidadesAlquiladas: overallCounts.ALQUILADO,
    unidadesReservadas: overallCounts.RESERVADO,
    unidadesEnReparacion: overallCounts.EN_REPARACION,
    unidadesBaja: overallCounts.BAJA,
  };

  return { summary, products, unitsMap, detailsMap };
}
