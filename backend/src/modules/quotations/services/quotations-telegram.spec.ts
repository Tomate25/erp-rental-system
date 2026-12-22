import { EstadoCotizacion } from '@prisma/client';
import { QuotationsService } from './quotations.service';

describe('QuotationsService - Notificaciones Telegram en EN_REVISION', () => {
  let prisma: any;
  let telegram: { notifyQuotationPendingApproval: jest.Mock };
  let service: QuotationsService;

  beforeEach(() => {
    prisma = {
      secuenciaNumeracion: {
        upsert: jest.fn().mockResolvedValue({ ultimoValor: 10 }),
      },
      cliente: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cli-1',
          nombre: 'Constructora Demo',
          vendedorId: 'ase-1',
          vendedor: 'Carlos Sánchez',
          condicionPago: 'CONTADO',
        }),
      },
      usuario: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ase-1',
          nombre: 'Carlos',
          apellido: 'Sánchez',
        }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'ase-1',
          nombre: 'Carlos',
          apellido: 'Sánchez',
        }),
      },
      sucursal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'suc-1' }),
      },
      equipo: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'eq-1',
          modelo: 'Excavadora',
          precioRentaDia: 1000,
          precioRentaHora: null,
          tipoControl: 'SERIALIZADO',
          cantidadDisponible: 1,
          estado: 'DISPONIBLE',
          origen: 'PROPIO',
        }),
      },
      cotizacion: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      auditoria: { create: jest.fn() },
      $executeRaw: jest.fn(),
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
    };

    telegram = {
      notifyQuotationPendingApproval: jest
        .fn()
        .mockResolvedValue({ sent: 1, failed: 0 }),
    };

    service = new QuotationsService(
      prisma,
      undefined,
      undefined,
      telegram as any,
    );
  });

  it('envía aviso por Telegram cuando create() guarda la cotización en EN_REVISION', async () => {
    prisma.cotizacion.create.mockResolvedValue({
      id: 'cot-1',
      numeroCotizacion: 'COT-2026-0010',
      version: 1,
      estado: EstadoCotizacion.EN_REVISION,
      proyecto: 'Obra Norte',
      condiciones: 'CONTADO',
      notasRevision: 'Urgente',
      total: 1150,
      asesorId: 'ase-1',
      cliente: { nombre: 'Constructora Demo', condicionPago: 'CONTADO' },
      items: [{ id: 'it-1' }],
    });

    await service.create(
      {
        clienteId: 'cli-1',
        proyecto: 'Obra Norte',
        estado: EstadoCotizacion.EN_REVISION,
        items: [
          {
            equipoId: 'eq-1',
            descripcion: 'Excavadora',
            cantidad: 1,
            dias: 1,
            precioUnitario: 1000,
            subtotal: 1000,
          },
        ],
      } as any,
      'emp-1',
      'suc-1',
      'ase-1',
    );

    await new Promise((r) => setImmediate(r));
    expect(telegram.notifyQuotationPendingApproval).toHaveBeenCalledTimes(1);
    expect(telegram.notifyQuotationPendingApproval).toHaveBeenCalledWith(
      expect.objectContaining({
        numeroCotizacion: 'COT-2026-0010',
        clienteNombre: 'Constructora Demo',
        asesorNombre: 'Carlos Sánchez',
        proyecto: 'Obra Norte',
        itemsCount: 1,
        total: 1150,
      }),
    );
  });

  it('envía aviso por Telegram cuando create() guarda la cotización en BORRADOR (pendiente de aprobación)', async () => {
    prisma.cotizacion.create.mockResolvedValue({
      id: 'cot-2',
      numeroCotizacion: 'COT-2026-0011',
      version: 1,
      estado: EstadoCotizacion.BORRADOR,
      total: 1150,
      cliente: { nombre: 'Constructora Demo' },
      items: [{ id: 'it-1' }],
    });

    await service.create(
      {
        clienteId: 'cli-1',
        estado: EstadoCotizacion.BORRADOR,
        items: [
          {
            equipoId: 'eq-1',
            descripcion: 'Excavadora',
            cantidad: 1,
            dias: 1,
            precioUnitario: 1000,
            subtotal: 1000,
          },
        ],
      } as any,
      'emp-1',
      'suc-1',
      'ase-1',
    );

    await new Promise((r) => setImmediate(r));
    expect(telegram.notifyQuotationPendingApproval).toHaveBeenCalledTimes(1);
    expect(telegram.notifyQuotationPendingApproval).toHaveBeenCalledWith(
      expect.objectContaining({
        numeroCotizacion: 'COT-2026-0011',
        estadoLabel: 'Borrador (pendiente de aprobación)',
        clienteNombre: 'Constructora Demo',
        total: 1150,
      }),
    );
  });

  it('envía aviso por Telegram cuando create() guarda la cotización en PENDIENTE', async () => {
    prisma.cotizacion.create.mockResolvedValue({
      id: 'cot-2b',
      numeroCotizacion: 'COT-2026-0013',
      version: 1,
      estado: EstadoCotizacion.PENDIENTE,
      total: 2300,
      cliente: { nombre: 'Constructora Demo' },
      items: [{ id: 'it-1' }],
    });

    await service.create(
      {
        clienteId: 'cli-1',
        estado: EstadoCotizacion.PENDIENTE,
        items: [
          {
            equipoId: 'eq-1',
            descripcion: 'Excavadora',
            cantidad: 1,
            dias: 2,
            precioUnitario: 1000,
            subtotal: 2000,
          },
        ],
      } as any,
      'emp-1',
      'suc-1',
      'ase-1',
    );

    await new Promise((r) => setImmediate(r));
    expect(telegram.notifyQuotationPendingApproval).toHaveBeenCalledTimes(1);
    expect(telegram.notifyQuotationPendingApproval).toHaveBeenCalledWith(
      expect.objectContaining({
        numeroCotizacion: 'COT-2026-0013',
        estadoLabel: 'Pendiente de aprobación',
        total: 2300,
      }),
    );
  });

  it('envía aviso por Telegram al pasar de BORRADOR a EN_REVISION en update(), y NO duplica si ya estaba EN_REVISION', async () => {
    jest.spyOn(service, 'findOne').mockResolvedValue({
      id: 'cot-3',
      empresaId: 'emp-1',
      sucursalId: 'suc-1',
      asesorId: 'ase-1',
      estado: EstadoCotizacion.BORRADOR,
      items: [],
    } as any);

    prisma.cotizacion.findUnique.mockResolvedValueOnce({
      id: 'cot-3',
      empresaId: 'emp-1',
      sucursalId: 'suc-1',
      asesorId: 'ase-1',
      estado: EstadoCotizacion.BORRADOR,
      subtotal: 1000,
      descuento: 0,
      iva: 150,
      total: 1150,
      items: [],
      contratos: [],
      cliente: { nombre: 'Constructora Demo', condicionPago: 'CONTADO' },
    });

    prisma.cotizacion.update.mockResolvedValueOnce({
      id: 'cot-3',
      numeroCotizacion: 'COT-2026-0012',
      version: 2,
      estado: EstadoCotizacion.EN_REVISION,
      asesorId: 'ase-1',
      total: 1150,
      items: [],
      cliente: { nombre: 'Constructora Demo', condicionPago: 'CONTADO' },
    });

    await service.update(
      'cot-3',
      { estado: EstadoCotizacion.EN_REVISION } as any,
      'emp-1',
      'ase-1',
      { id: 'admin-1', roles: ['ADMIN'] },
    );

    await new Promise((r) => setImmediate(r));
    expect(telegram.notifyQuotationPendingApproval).toHaveBeenCalledTimes(1);

    // Segunda actualización permaneciendo en EN_REVISION -> NO debe duplicar
    prisma.cotizacion.findUnique.mockResolvedValueOnce({
      id: 'cot-3',
      empresaId: 'emp-1',
      sucursalId: 'suc-1',
      asesorId: 'ase-1',
      estado: EstadoCotizacion.EN_REVISION,
      subtotal: 1000,
      descuento: 0,
      iva: 150,
      total: 1150,
      items: [],
      contratos: [],
      cliente: { nombre: 'Constructora Demo', condicionPago: 'CONTADO' },
    });

    prisma.cotizacion.update.mockResolvedValueOnce({
      id: 'cot-3',
      numeroCotizacion: 'COT-2026-0012',
      version: 2,
      estado: EstadoCotizacion.EN_REVISION,
      asesorId: 'ase-1',
      total: 1150,
      items: [],
      cliente: { nombre: 'Constructora Demo', condicionPago: 'CONTADO' },
    });

    await service.update(
      'cot-3',
      { estado: EstadoCotizacion.EN_REVISION, notasRevision: 'Ajuste' } as any,
      'emp-1',
      'ase-1',
      { id: 'admin-1', roles: ['ADMIN'] },
    );

    await new Promise((r) => setImmediate(r));
    expect(telegram.notifyQuotationPendingApproval).toHaveBeenCalledTimes(1);
  });
});
