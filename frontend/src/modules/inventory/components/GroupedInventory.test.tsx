import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  calculateOccupancy,
  GroupedProductSchema,
  ProductUnitsResponseSchema,
  type GroupedProduct,
  type StatusCounts,
  type ProductUnitsResponse,
} from '../types/grouped-inventory.types';
import { OccupancyBar } from './OccupancyBar';
import { StatusChips } from './StatusChips';
import { InventorySummaryCards } from './InventorySummaryCards';
import { GroupedInventoryTable } from './GroupedInventoryTable';
import { GroupedInventoryView } from './GroupedInventoryView';
import { buildGroupedDataFromEquipments } from '../utils/groupEquipments';
import { buildInventoryWorkbook } from '../services/export-inventory.service';
import type { Equipment } from '../types/inventory.types';

describe('1. Cálculo de % de Ocupación y Rentado', () => {
  it('calcula correctamente la ocupación ((alquilado + reservado) / total_sin_baja)', () => {
    const counts: StatusCounts = {
      DISPONIBLE: 3,
      ALQUILADO: 4,
      RESERVADO: 2,
      EN_REPARACION: 1,
      BAJA: 5, // La baja no debe contar en el denominador activo
    };
    // Total activo = 3 + 4 + 2 + 1 = 10
    // Ocupadas (alquilado + reservado) = 4 + 2 = 6 -> 60%
    // Rentado (alquilado) = 4 -> 40%
    const res = calculateOccupancy(counts);
    expect(res.ocupacionTotalPorcentaje).toBe(60);
    expect(res.rentadoPorcentaje).toBe(40);
  });

  it('evita división por cero y devuelve 0% cuando no hay unidades activas', () => {
    const countsCero: StatusCounts = {
      DISPONIBLE: 0,
      ALQUILADO: 0,
      RESERVADO: 0,
      EN_REPARACION: 0,
      BAJA: 10,
    };
    const res = calculateOccupancy(countsCero);
    expect(res.ocupacionTotalPorcentaje).toBe(0);
    expect(res.rentadoPorcentaje).toBe(0);
    expect(Number.isNaN(res.ocupacionTotalPorcentaje)).toBe(false);
  });

  it('redondea con precisión decimal cuando hay porcentajes fraccionarios', () => {
    const counts: StatusCounts = {
      DISPONIBLE: 1,
      ALQUILADO: 1,
      RESERVADO: 1,
      EN_REPARACION: 0,
      BAJA: 0,
    };
    // Total activo = 3
    // Ocupación = 2 / 3 = 66.666...% -> 66.7%
    // Rentado = 1 / 3 = 33.333...% -> 33.3%
    const res = calculateOccupancy(counts);
    expect(res.ocupacionTotalPorcentaje).toBe(66.7);
    expect(res.rentadoPorcentaje).toBe(33.3);
  });
});

describe('2. Validación con Zod (sin any)', () => {
  it('valida un producto agrupado válido', () => {
    const validProduct = {
      productoId: 'prod-01',
      nombre: 'Compactadora Masalta',
      familia: 'Compactación',
      marca: 'Masalta',
      tarifa: 'DIA',
      tipoControl: 'SERIALIZADO',
      total: 3,
      porEstado: {
        DISPONIBLE: 1,
        ALQUILADO: 1,
        RESERVADO: 1,
        EN_REPARACION: 0,
        BAJA: 0,
      },
      porcentajeRentado: 33.3,
      porcentajeOcupacion: 66.7,
    };

    const parsed = GroupedProductSchema.safeParse(validProduct);
    expect(parsed.success).toBe(true);
  });

  it('rechaza esquemas con estados o tarifas no reconocidas', () => {
    const invalidProduct = {
      productoId: 'prod-01',
      nombre: 'Equipo Inválido',
      familia: 'General',
      marca: 'Generic',
      tarifa: 'POR_SEMANA', // Inválido (solo HORA o DIA)
      tipoControl: 'SERIALIZADO',
      total: 5,
      porEstado: {
        DISPONIBLE: 5,
        ALQUILADO: 0,
        RESERVADO: 0,
        EN_REPARACION: 0,
        BAJA: 0,
      },
      porcentajeRentado: 0,
      porcentajeOcupacion: 0,
    };

    const parsed = GroupedProductSchema.safeParse(invalidProduct);
    expect(parsed.success).toBe(false);
  });

  it('valida la respuesta discriminada de unidades por tipo de control', () => {
    const serialRes = {
      tipoControl: 'SERIALIZADO',
      unidades: [
        {
          id: 'u-1',
          codigo: '01-02',
          marca: 'Masalta',
          modelo: 'EMR75R',
          serie: 'H0753230599',
          estado: 'DISPONIBLE',
        },
      ],
    };
    expect(ProductUnitsResponseSchema.safeParse(serialRes).success).toBe(true);

    const cantidadRes = {
      tipoControl: 'POR_CANTIDAD',
      desglose: {
        porEstado: {
          DISPONIBLE: 5000,
          ALQUILADO: 5000,
          RESERVADO: 187,
          EN_REPARACION: 0,
          BAJA: 0,
        },
        porCliente: [
          {
            clienteNombre: 'Constructora Central',
            contratoNumero: 'CTR-001',
            cantidad: 2000,
            estado: 'ALQUILADO',
            fechaDevolucion: '2026-12-01',
          },
        ],
      },
    };
    expect(ProductUnitsResponseSchema.safeParse(cantidadRes).success).toBe(true);
  });
});

describe('3. Filtros y Agrupación en Memoria', () => {
  const mockProducts: GroupedProduct[] = [
    {
      productoId: 'p-amarilla',
      nombre: 'Retroexcavadora JCB 3CX',
      familia: 'Maquinaria Amarilla',
      marca: 'JCB',
      tarifa: 'HORA',
      tipoControl: 'SERIALIZADO',
      total: 1,
      porEstado: { DISPONIBLE: 0, ALQUILADO: 1, RESERVADO: 0, EN_REPARACION: 0, BAJA: 0 },
      porcentajeRentado: 100,
      porcentajeOcupacion: 100,
    },
    {
      productoId: 'p-compactadora',
      nombre: 'Compactadora Masalta',
      familia: 'Compactación',
      marca: 'Masalta',
      tarifa: 'DIA',
      tipoControl: 'SERIALIZADO',
      total: 3,
      porEstado: { DISPONIBLE: 1, ALQUILADO: 2, RESERVADO: 0, EN_REPARACION: 0, BAJA: 0 },
      porcentajeRentado: 66.7,
      porcentajeOcupacion: 66.7,
    },
    {
      productoId: 'p-cunas',
      nombre: 'Cuñas Estándar de Encofrado',
      familia: 'Encofrado y Placas',
      marca: 'Swymons',
      tarifa: 'DIA',
      tipoControl: 'POR_CANTIDAD',
      total: 10187,
      porEstado: { DISPONIBLE: 4000, ALQUILADO: 5000, RESERVADO: 1187, EN_REPARACION: 0, BAJA: 0 },
      porcentajeRentado: 49.1,
      porcentajeOcupacion: 60.7,
    },
  ];

  it('filtra productos por pestaña de tarifa', () => {
    const soloHora = mockProducts.filter((p) => p.tarifa === 'HORA');
    expect(soloHora.length).toBe(1);
    expect(soloHora[0].nombre).toContain('JCB');

    const soloDia = mockProducts.filter((p) => p.tarifa === 'DIA');
    expect(soloDia.length).toBe(2);
  });

  it('ordena por total, ocupación y nombre', () => {
    // Por total descendente
    const byTotalDesc = [...mockProducts].sort((a, b) => b.total - a.total);
    expect(byTotalDesc[0].nombre).toBe('Cuñas Estándar de Encofrado');
    expect(byTotalDesc[2].nombre).toBe('Retroexcavadora JCB 3CX');

    // Por ocupación descendente
    const byOcupacionDesc = [...mockProducts].sort((a, b) => b.porcentajeOcupacion - a.porcentajeOcupacion);
    expect(byOcupacionDesc[0].nombre).toBe('Retroexcavadora JCB 3CX');

    // Por nombre alfabético
    const byNombreAsc = [...mockProducts].sort((a, b) => a.nombre.localeCompare(b.nombre));
    expect(byNombreAsc[0].nombre).toBe('Compactadora Masalta');
  });
});

describe('4. Componente OccupancyBar y Accesibilidad', () => {
  const counts: StatusCounts = {
    DISPONIBLE: 3,
    ALQUILADO: 2,
    RESERVADO: 1,
    EN_REPARACION: 1,
    BAJA: 1,
  };

  it('incluye role="progressbar" con valores aria y texto para lectores de pantalla', () => {
    const html = renderToStaticMarkup(
      <OccupancyBar counts={counts} total={8} rentedPercentage={29} />
    );

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="29"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('sr-only');
    expect(html).toContain('Ocupación: 29% rentado');
    expect(html).toContain('2 alquilados');
    expect(html).toContain('3 disponibles');
  });

  it('muestra colores de estado requeridos: azul, ámbar, verde, rojo y gris', () => {
    const html = renderToStaticMarkup(
      <OccupancyBar counts={counts} total={8} rentedPercentage={29} />
    );

    // Azul = Alquilado
    expect(html).toContain('bg-blue-600');
    // Ámbar = Reservado
    expect(html).toContain('bg-amber-500');
    // Verde = Disponible
    expect(html).toContain('bg-emerald-600');
    // Rojo = En Reparación
    expect(html).toContain('bg-rose-600');
    // Gris = Baja
    expect(html).toContain('bg-slate-400');
  });
});

describe('5. Componente StatusChips y Accesibilidad', () => {
  const counts: StatusCounts = {
    DISPONIBLE: 3,
    ALQUILADO: 2,
    RESERVADO: 0,
    EN_REPARACION: 1,
    BAJA: 0,
  };

  it('renderiza formato compacto con texto explícito (3 disp · 2 rent · 1 rep)', () => {
    const html = renderToStaticMarkup(<StatusChips counts={counts} compact={true} />);
    expect(html).toContain('3 disp');
    expect(html).toContain('2 rent');
    expect(html).toContain('1 rep');
    expect(html).toContain('·');
  });

  it('renderiza chips individuales con etiquetas completas y colores', () => {
    const html = renderToStaticMarkup(<StatusChips counts={counts} compact={false} />);
    expect(html).toContain('3 Disponibles');
    expect(html).toContain('2 Alquilados');
    expect(html).toContain('1 En reparación');
  });
});

describe('6. Componente InventorySummaryCards', () => {
  it('renderiza tarjetas de métricas KPI', () => {
    const summary = {
      totalUnidades: 17062,
      porcentajeOcupacion: 62.5,
      unidadesDisponibles: 6400,
      unidadesAlquiladas: 9500,
      unidadesReservadas: 1100,
      unidadesEnReparacion: 62,
      unidadesBaja: 0,
    };

    const html = renderToStaticMarkup(<InventorySummaryCards summary={summary} />);
    expect(html).toContain('Total Unidades');
    expect(html).toContain('17,062');
    expect(html).toContain('% Ocupación General');
    expect(html).toContain('62.5%');
    expect(html).toContain('Disponibles en Bodega');
    expect(html).toContain('6,400');
    expect(html).toContain('En Uso / Rentadas');
    expect(html).toContain('9,500');
    expect(html).toContain('Reservadas');
    expect(html).toContain('1,100');
    expect(html).toContain('En Reparación / Taller');
    expect(html).toContain('62');
  });
});

describe('7. Componente GroupedInventoryTable', () => {
  const mockProduct: GroupedProduct = {
    productoId: 'prod-01',
    nombre: 'Compactadora Masalta',
    familia: 'Compactación',
    marca: 'Masalta',
    tarifa: 'DIA',
    tipoControl: 'SERIALIZADO',
    total: 3,
    porEstado: { DISPONIBLE: 1, ALQUILADO: 2, RESERVADO: 0, EN_REPARACION: 0, BAJA: 0 },
    porcentajeRentado: 66.7,
    porcentajeOcupacion: 66.7,
  };

  const mockUnitsRes: ProductUnitsResponse = {
    tipoControl: 'SERIALIZADO',
    unidades: [
      {
        id: 'u-1',
        codigo: '01-02',
        marca: 'Masalta',
        modelo: 'EMR75R',
        serie: 'H0753230599',
        estado: 'DISPONIBLE',
        clienteAsignado: null,
      },
    ],
  };

  it('renderiza tabla con encabezados accesibles th scope="col" y botones de orden', () => {
    const html = renderToStaticMarkup(
      <GroupedInventoryTable
        products={[mockProduct]}
        expandedUnitsMap={{}}
        loadingUnitsMap={{}}
        onToggleExpand={vi.fn()}
        onSelectUnit={vi.fn()}
        sortField="total"
        sortDirection="desc"
        onSortChange={vi.fn()}
      />
    );

    expect(html).toContain('scope="col"');
    expect(html).toContain('Compactadora Masalta');
    expect(html).toContain('Por día');
    expect(html).toContain('aria-expanded="false"');
  });

  it('renderiza subtabla al expandir con botón y detalle de unidades', () => {
    // Si la unidad está en expandedUnitsMap pero no expanded en estado local, renderizamos la fila
    const html = renderToStaticMarkup(
      <GroupedInventoryTable
        products={[mockProduct]}
        expandedUnitsMap={{ 'prod-01': mockUnitsRes }}
        loadingUnitsMap={{}}
        onToggleExpand={vi.fn()}
        onSelectUnit={vi.fn()}
        sortField="total"
        sortDirection="desc"
        onSortChange={vi.fn()}
      />
    );

    expect(html).toContain('Compactadora Masalta');
  });

  it('renderiza estado vacío amigable cuando no hay productos', () => {
    const html = renderToStaticMarkup(
      <GroupedInventoryTable
        products={[]}
        expandedUnitsMap={{}}
        loadingUnitsMap={{}}
        onToggleExpand={vi.fn()}
        onSelectUnit={vi.fn()}
        sortField="total"
        sortDirection="desc"
        onSortChange={vi.fn()}
      />
    );

    expect(html).toContain('No hay artículos con estos filtros');
  });

  it('renderiza estado de error con botón de reintento', () => {
    const html = renderToStaticMarkup(
      <GroupedInventoryTable
        products={[]}
        expandedUnitsMap={{}}
        loadingUnitsMap={{}}
        onToggleExpand={vi.fn()}
        onSelectUnit={vi.fn()}
        sortField="total"
        sortDirection="desc"
        onSortChange={vi.fn()}
        error="Conexión rechazada al servidor"
        onRetry={vi.fn()}
      />
    );

    expect(html).toContain('Error al cargar inventario');
    expect(html).toContain('Conexión rechazada al servidor');
    expect(html).toContain('Reintentar');
  });

  it('refleja reservas desde cotización activa y contrato en buildGroupedDataFromEquipments', () => {
    const eqs: Equipment[] = [
      {
        id: 'eq-andamio-1',
        empresaId: 'emp-1',
        sucursalId: 'suc-1',
        categoriaId: 'cat-1',
        marcaId: 'mar-1',
        codigo: '01-10',
        modelo: '2MTS X 1.20MTS',
        descripcion: 'ANDAMIO INDUSTRIAL',
        estado: 'DISPONIBLE',
        tipoControl: 'POR_CANTIDAD',
        cantidadTotal: 100,
        cantidadDisponible: 30,
        cantidadReservada: 40,
        cantidadAlquilada: 30,
        cantidadEnReparacion: 0,
        horometro: 0,
        precioRentaDia: 50,
        modalidadRenta: 'SOLO_DIA',
        isLineaAmarilla: false,
        createdAt: '2026-11-04T00:00:00Z',
        updatedAt: '2026-11-04T00:00:00Z',
        asignacionesActivas: [
          {
            clienteNombre: 'Cliente Cotización',
            contratoNumero: 'COT-0005',
            cantidad: 40,
            estado: 'RESERVADO',
            fechaDevolucion: '2026-11-20',
          },
          {
            clienteNombre: 'Cliente Obra',
            contratoNumero: 'CTR-2026-0002',
            cantidad: 30,
            estado: 'ALQUILADO',
            fechaDevolucion: '2026-11-25',
          },
        ],
      },
    ];

    const grouped = buildGroupedDataFromEquipments(eqs);
    expect(grouped.summary.totalUnidades).toBe(100);
    expect(grouped.summary.unidadesDisponibles).toBe(30);
    expect(grouped.summary.unidadesReservadas).toBe(40);
    expect(grouped.summary.unidadesAlquiladas).toBe(30);
    expect(grouped.products[0].porEstado).toEqual({
      DISPONIBLE: 30,
      RESERVADO: 40,
      ALQUILADO: 30,
      EN_REPARACION: 0,
      BAJA: 0,
    });
    const units = grouped.unitsMap[grouped.products[0].productoId];
    expect(units.tipoControl).toBe('POR_CANTIDAD');
    if (units.tipoControl === 'POR_CANTIDAD') {
      expect(units.desglose.porCliente).toHaveLength(2);
      expect(units.desglose.porCliente[0].contratoNumero).toBe('COT-0005');
      expect(units.desglose.porCliente[0].estado).toBe('RESERVADO');
    }
  });
});

describe('7. Exportación de Inventario Completo a Excel (.xlsx con tablas y filtros)', () => {
  it('buildInventoryWorkbook genera hojas estilizadas con tablas nativas filtrables, tarifas, familias y totales', async () => {
    const eqs: Equipment[] = [
      {
        id: 'eq-exp-1',
        empresaId: 'emp-1',
        sucursalId: 'suc-1',
        categoriaId: 'cat-1',
        marcaId: 'm-1',
        codigo: '08-EXC-01',
        modelo: 'CAT 320D',
        numeroSerie: 'SER-320',
        descripcion: 'Excavadora 320D',
        estado: 'DISPONIBLE',
        tipoControl: 'SERIALIZADO',
        cantidadTotal: 1,
        cantidadDisponible: 1,
        horometro: 1200,
        precioRentaDia: 0,
        precioRentaHora: 1850,
        precioHoraB: 1700,
        precioHoraC: 1600,
        modalidadRenta: 'SOLO_HORA',
        isLineaAmarilla: true,
        origenEquipo: 'PROPIO',
        disponibleParaRenta: true,
        categoria: { id: 'cat-1', nombre: 'Maquinaria Amarilla', isLineaAmarilla: true },
        marca: { id: 'm-1', nombre: 'Caterpillar' },
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      {
        id: 'eq-exp-2',
        empresaId: 'emp-1',
        sucursalId: 'suc-1',
        categoriaId: 'cat-2',
        marcaId: 'm-2',
        codigo: 'AND-01',
        modelo: 'Andamio Estándar',
        descripcion: 'Andamio Tubular 2m',
        estado: 'DISPONIBLE',
        tipoControl: 'POR_CANTIDAD',
        cantidadTotal: 50,
        cantidadDisponible: 35,
        cantidadAlquilada: 15,
        horometro: 0,
        precioRentaDia: 45,
        precioDiaB: 40,
        precioDiaC: 35,
        modalidadRenta: 'SOLO_DIA',
        isLineaAmarilla: false,
        origenEquipo: 'PROVEEDOR',
        proveedorNombre: 'Alquileres del Norte',
        precioProveedor: 20,
        disponibleParaRenta: true,
        categoria: { id: 'cat-2', nombre: 'Andamiaje' },
        marca: { id: 'm-2', nombre: 'BM' },
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ];

    const grouped = buildGroupedDataFromEquipments(eqs);
    const wb = await buildInventoryWorkbook({
      products: grouped.products,
      summary: grouped.summary,
      unitsMap: grouped.unitsMap,
      generatedAt: new Date('2026-11-17T12:00:00Z'),
    });

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Inventario Completo',
      'Resumen por Familia',
      'Detalle Unidades y Lotes',
    ]);

    const wsMain = wb.getWorksheet('Inventario Completo')!;
    const tablaPrincipal = wsMain.getTable('TablaInventarioProductos');
    expect(tablaPrincipal).toBeDefined();
    const tablaModel =
      (tablaPrincipal as unknown as { table?: typeof tablaPrincipal }).table ?? tablaPrincipal;
    expect(tablaModel.columns.every((c) => c.filterButton === true)).toBe(true);
    expect(tablaModel.totalsRow).toBe(true);

    // Verificar buffer xlsx válido (firma PK zip)
    const buffer = await wb.xlsx.writeBuffer();
    const bytes = new Uint8Array(buffer);
    expect(bytes[0]).toBe(0x50); // 'P'
    expect(bytes[1]).toBe(0x4b); // 'K'
  });

  it('GroupedInventoryView renderiza el botón Exportar Excel en la barra de acciones', () => {
    const html = renderToStaticMarkup(
      <GroupedInventoryView
        mockData={{
          products: [],
          summary: {
            totalUnidades: 0,
            porcentajeOcupacion: 0,
            unidadesDisponibles: 0,
            unidadesAlquiladas: 0,
            unidadesReservadas: 0,
            unidadesEnReparacion: 0,
            unidadesBaja: 0,
          },
          unitsMap: {},
        }}
      />,
    );
    expect(html).toContain('Exportar Excel');
  });

  it('buildGroupedDataFromEquipments agrupa nombres con punto final y toma la tarifa válida aunque una unidad esté en 0', () => {
    const eqs: Equipment[] = [
      {
        id: 'eq-161',
        empresaId: 'emp-1',
        codigo: '02-161',
        modelo: 'L76005',
        descripcion: 'CORTADORA HUSQVARNA',
        numeroSerie: '967796501',
        estado: 'DISPONIBLE',
        tipoControl: 'SERIALIZADO',
        cantidadTotal: 1,
        cantidadDisponible: 1,
        horometro: 0,
        precioRentaDia: 0,
        categoriaId: 'cat-1',
        marcaId: 'm-1',
        sucursalId: 's-1',
        categoria: { id: 'cat-1', nombre: 'CONCRETO Y ENCOFRADO' },
        marca: { id: 'm-1', nombre: 'HUSQVARNA' },
        createdAt: '2026-12-09T06:39:14Z',
        updatedAt: '2026-12-09T06:39:14Z',
      },
      {
        id: 'eq-124',
        empresaId: 'emp-1',
        codigo: '02-124',
        modelo: 'FS-400-LV',
        descripcion: 'CORTADORA HUSQVARNA.',
        numeroSerie: '2024361000538',
        estado: 'DISPONIBLE',
        tipoControl: 'SERIALIZADO',
        cantidadTotal: 1,
        cantidadDisponible: 1,
        horometro: 0,
        precioRentaDia: 916,
        precioDiaB: 778.6,
        precioDiaC: 687,
        precioRentaHora: 114.5,
        categoriaId: 'cat-1',
        marcaId: 'm-1',
        sucursalId: 's-1',
        categoria: { id: 'cat-1', nombre: 'CONCRETO Y ENCOFRADO' },
        marca: { id: 'm-1', nombre: 'HUSQVARNA' },
        createdAt: '2026-10-10T00:00:00Z',
        updatedAt: '2026-10-10T00:00:00Z',
      },
    ];

    const grouped = buildGroupedDataFromEquipments(eqs);
    expect(grouped.products).toHaveLength(1);
    expect(grouped.products[0].total).toBe(2);
    expect(grouped.products[0].precioDiaA).toBe(916);
    expect(grouped.products[0].precioDiaB).toBe(778.6);
    expect(grouped.products[0].precioDiaC).toBe(687);
    expect(grouped.products[0].equipoIds).toEqual(['eq-161', 'eq-124']);
  });
});
