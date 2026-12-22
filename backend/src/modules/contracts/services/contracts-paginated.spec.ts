import {
  ContractsService,
  HISTORICAL_CONTRACT_MARKER,
} from './contracts.service';

describe('ContractsService - Paginación y exclusión de contratos históricos', () => {
  let prisma: any;
  let service: ContractsService;

  const sampleContracts = [
    {
      id: 'ctr-hist-1',
      codigo: 'ACTA-22180',
      estado: 'FINALIZADO',
      condiciones: `${HISTORICAL_CONTRACT_MARKER}\nActa: 22180\nTipo: RENTA\nTotal: 5301.70`,
      cliente: { nombre: 'Constructora Prueba' },
    },
  ];

  beforeEach(() => {
    prisma = {
      contrato: {
        findMany: jest.fn().mockResolvedValue(sampleContracts),
        count: jest.fn().mockImplementation(({ where }: any) => {
          const isHistCount =
            Array.isArray(where?.AND) &&
            where.AND.length === 2 &&
            where.AND.some(
              (c: any) =>
                c?.condiciones?.contains === HISTORICAL_CONTRACT_MARKER,
            );
          return Promise.resolve(isHistCount ? 5331 : 120);
        }),
        groupBy: jest.fn().mockResolvedValue([
          { estado: 'ACTIVO', _count: { _all: 3 } },
          { estado: 'FINALIZADO', _count: { _all: 5319 } },
          { estado: 'CANCELADO', _count: { _all: 12 } },
        ]),
      },
      usuario: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'u-1', nombre: 'Arles David', apellido: 'Centeno' },
        ]),
      },
    };
    service = new ContractsService(prisma);
  });

  it('findAll excluye históricos solo cuando excludeHistorical=true', async () => {
    const admin = { id: 'admin-1', roles: ['ADMIN'] };

    await service.findAll('emp-1', admin);
    expect(prisma.contrato.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { sucursal: { empresaId: 'emp-1' } },
      }),
    );

    await service.findAll('emp-1', admin, false, { excludeHistorical: true });
    expect(prisma.contrato.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          sucursal: { empresaId: 'emp-1' },
          AND: [
            {
              NOT: {
                condiciones: { contains: HISTORICAL_CONTRACT_MARKER },
              },
            },
          ],
        },
      }),
    );
  });

  it('findPaginated aplica skip, take, estado, origen, search y calcula counts y totalPages', async () => {
    const admin = { id: 'admin-1', roles: ['ADMIN'] };
    const result = await service.findPaginated('emp-1', admin, {
      page: 2,
      limit: 24,
      estado: 'FINALIZADO',
      origen: 'HISTORICO',
      search: '22180',
    });

    expect(prisma.contrato.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 24,
        take: 24,
        where: {
          AND: [
            { sucursal: { empresaId: 'emp-1' } },
            { estado: 'FINALIZADO' },
            { condiciones: { contains: HISTORICAL_CONTRACT_MARKER } },
            {
              OR: [
                { codigo: { contains: '22180', mode: 'insensitive' } },
                { cliente: { nombre: { contains: '22180', mode: 'insensitive' } } },
                {
                  cotizacion: {
                    numeroCotizacion: { contains: '22180', mode: 'insensitive' },
                  },
                },
                { condiciones: { contains: '22180', mode: 'insensitive' } },
              ],
            },
          ],
        },
      }),
    );

    expect(result.page).toBe(2);
    expect(result.limit).toBe(24);
    expect(result.total).toBe(120);
    expect(result.totalPages).toBe(5);
    expect(result.counts).toEqual({
      ALL: 5334,
      SIN_ABRIR: 0,
      ACTIVO: 3,
      FINALIZADO: 5319,
      CANCELADO: 12,
      HISTORICO: 5331,
      OPERATIVO: 3,
    });
    expect(result.advisors).toEqual([{ id: 'u-1', nombre: 'Arles David Centeno' }]);
  });

  it('findPaginated soporta origen OPERATIVO y limita limit a máximo 100', async () => {
    const admin = { id: 'admin-1', roles: ['ADMIN'] };
    const result = await service.findPaginated('emp-1', admin, {
      page: 0,
      limit: 500,
      origen: 'OPERATIVO',
      advisorId: 'HIST:SANDRA RIVERA',
    });

    expect(result.page).toBe(1);
    expect(result.limit).toBe(100);
    expect(prisma.contrato.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 100,
        where: {
          AND: [
            { sucursal: { empresaId: 'emp-1' } },
            { NOT: { condiciones: { contains: HISTORICAL_CONTRACT_MARKER } } },
            {
              condiciones: {
                contains: 'Vendedor: SANDRA RIVERA',
                mode: 'insensitive',
              },
            },
          ],
        },
      }),
    );
  });

  it('findPaginated mantiene restricción de cartera para COMERCIAL exclusivo y no expone lista global de asesores', async () => {
    const comercial = { id: 'asesor-1', roles: ['COMERCIAL'] };
    const result = await service.findPaginated('emp-1', comercial, {
      page: 1,
      limit: 24,
    });

    expect(result.advisors).toEqual([]);
    expect(prisma.usuario.findMany).not.toHaveBeenCalled();
    expect(prisma.contrato.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          sucursal: { empresaId: 'emp-1' },
          AND: [
            {
              OR: [
                { cotizacion: { asesorId: 'asesor-1' } },
                { cliente: { vendedorId: 'asesor-1' } },
              ],
            },
          ],
        },
      }),
    );
  });
});
