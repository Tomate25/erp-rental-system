import { EstadoCotizacion } from '@prisma/client';
import { QuotationsService } from './quotations.service';

describe('QuotationsService — permiso para modificar tarifa de catálogo en EN_REVISION', () => {
  function setup(usuario: { id: string; email: string; roles: Array<{ rol: { nombre: string } }> }) {
    const db: any = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue(usuario),
      },
      equipo: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'eq-1',
          empresaId: 'emp-1',
          codigo: '03-12',
          modelo: 'CTIC6000',
          descripcion: 'TORRE DE ILUMINACION',
          precioRentaDia: 1282,
          precioDiaB: 1282,
          precioDiaC: 1282,
          precioRentaHora: 0,
          precioHoraB: 0,
          precioHoraC: 0,
        }),
      },
      cotizacion: {
        findUnique: jest.fn(),
      },
    };
    const service = new QuotationsService(db);
    return { service, db };
  }

  it('permite a ADMIN y carlos.sanchez@rental.com.ni modificar precioUnitario de catálogo', async () => {
    const admin = setup({
      id: 'u-admin',
      email: 'admin@rental.com',
      roles: [{ rol: { nombre: 'ADMIN' } }],
    });
    const carlos = setup({
      id: 'u-carlos',
      email: 'carlos.sanchez@rental.com.ni',
      roles: [{ rol: { nombre: 'COMERCIAL' } }],
    });

    await expect(
      (admin.service as any).usuarioPuedeModificarTarifaCatalogo(admin.db, 'u-admin'),
    ).resolves.toBe(true);
    await expect(
      (carlos.service as any).usuarioPuedeModificarTarifaCatalogo(carlos.db, 'u-carlos'),
    ).resolves.toBe(true);
  });

  it('niega override de tarifa de catálogo a un usuario COMERCIAL distinto', async () => {
    const yessel = setup({
      id: 'u-yessel',
      email: 'yessel.cerpas@rental.com.ni',
      roles: [{ rol: { nombre: 'COMERCIAL' } }],
    });

    await expect(
      (yessel.service as any).usuarioPuedeModificarTarifaCatalogo(yessel.db, 'u-yessel'),
    ).resolves.toBe(false);
  });

  it('permite guardar tarifa ajustada en EN_REVISION para carlos.sanchez@rental.com.ni manteniendo tarifa oficial para otros', async () => {
    const carlos = setup({
      id: 'u-carlos',
      email: 'carlos.sanchez@rental.com.ni',
      roles: [{ rol: { nombre: 'COMERCIAL' } }],
    });
    const resCarlos = await (carlos.service as any).processAndValidateQuotationItems(
      carlos.db,
      [
        {
          equipoId: 'eq-1',
          descripcion: 'TORRE DE ILUMINACION',
          tipoCobro: 'POR_DIA',
          cantidad: 1,
          dias: 1,
          precioUnitario: 1100,
          nivelPrecio: 'PRECIO_A',
          descuento: 0,
        },
      ],
      'emp-1',
      0,
      false,
      'u-carlos',
      [{ equipoId: 'eq-1', precioUnitario: 1282 }],
      true,
    );
    expect(resCarlos.processedItems[0].precioUnitario).toBe(1100);
    expect(resCarlos.totals.total).toBe(1265);

    const yessel = setup({
      id: 'u-yessel',
      email: 'yessel.cerpas@rental.com.ni',
      roles: [{ rol: { nombre: 'COMERCIAL' } }],
    });
    const resYessel = await (yessel.service as any).processAndValidateQuotationItems(
      yessel.db,
      [
        {
          equipoId: 'eq-1',
          descripcion: 'TORRE DE ILUMINACION',
          tipoCobro: 'POR_DIA',
          cantidad: 1,
          dias: 1,
          precioUnitario: 1100,
          nivelPrecio: 'PRECIO_A',
          descuento: 0,
        },
      ],
      'emp-1',
      0,
      false,
      'u-yessel',
      [{ equipoId: 'eq-1', precioUnitario: 1282 }],
      true,
    );
    expect(resYessel.processedItems[0].precioUnitario).toBe(1282);
    expect(EstadoCotizacion.EN_REVISION).toBe('EN_REVISION');
  });
});
