import { NotFoundException } from '@nestjs/common';
import { CompanyService } from './company.service';

describe('CompanyService (Información Global de Documentos)', () => {
  let service: CompanyService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      empresa: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      sucursal: {
        update: jest.fn(),
      },
      auditoria: {
        create: jest.fn(),
      },
      $transaction: jest.fn(async (cb) => cb(prisma)),
    };
    service = new CompanyService(prisma);
  });

  it('devuelve el perfil documental de la empresa y su sucursal central', async () => {
    prisma.empresa.findUnique.mockResolvedValue({
      id: 'emp-1',
      nombre: 'BM Construcciones',
      rfc: 'J0310000123456',
      email: 'ventas@bmconstrucciones.com',
      telefono: '(505) 8657-9832',
      direccion: 'Km 10.5 Carretera a Masaya, Managua',
      sitioWeb: 'www.bmconstrucciones.com',
      eslogan: 'RENTA DE EQUIPOS DE CONSTRUCCIÓN',
      representanteLegal: 'Bismarck Murillo Montes',
      licenciaMti: 'LIC. MTI 6985',
      notaPieDocumento: 'Precios sujetos a disponibilidad.',
      sucursales: [
        {
          id: 'suc-1',
          nombre: 'Sucursal Central Nicaragua',
          codigo: 'SUC-CENTRAL',
          direccion: 'Km 10.5 Carretera a Masaya, Managua',
          telefono: '(505) 8657-9832',
        },
      ],
    });

    const profile = await service.getProfile('emp-1');

    expect(profile.nombre).toBe('BM Construcciones');
    expect(profile.direccion).toBe('Km 10.5 Carretera a Masaya, Managua');
    expect(profile.sucursalCentral?.codigo).toBe('SUC-CENTRAL');
  });

  it('actualiza datos globales de la empresa, sincroniza sucursal central y registra auditoría', async () => {
    prisma.empresa.findUnique.mockResolvedValue({
      id: 'emp-1',
      nombre: 'BM Construcciones',
      rfc: 'RME260723AAA',
      email: 'contacto@rentalmachinery.com',
      telefono: '5551234567',
      direccion: 'Av. Industrial 100',
      sucursales: [
        {
          id: 'suc-1',
          nombre: 'Sucursal Central Nicaragua',
          codigo: 'SUC-CENTRAL',
          direccion: 'Av. Constituyentes 500',
          telefono: '5559876543',
        },
      ],
    });

    prisma.empresa.update.mockImplementation(async ({ data }: any) => ({
      id: 'emp-1',
      ...data,
    }));
    prisma.sucursal.update.mockImplementation(async ({ data }: any) => ({
      id: 'suc-1',
      nombre: 'Sucursal Central Nicaragua',
      codigo: 'SUC-CENTRAL',
      ...data,
    }));

    const updated = await service.updateProfile(
      'emp-1',
      {
        nombre: ' BM Construcciones S.A. ',
        rfc: ' J0310000999999 ',
        email: ' ventas@bmconstrucciones.com.ni ',
        telefono: ' (505) 8657-9832 / 8522-7626 ',
        direccion: ' Rotonda Centroamérica 2c al Sur, Managua, Nicaragua ',
        sitioWeb: '  ',
        eslogan: ' RENTA DE MAQUINARIA Y EQUIPOS ',
        representanteLegal: ' Ing. Bismarck Murillo Montes ',
        licenciaMti: ' LIC. MTI 6985 ',
        notaPieDocumento: ' Documento oficial válido por 15 días. ',
        actualizarSucursalCentral: true,
      },
      'admin-1',
    );

    expect(updated.nombre).toBe('BM Construcciones S.A.');
    expect(updated.direccion).toBe(
      'Rotonda Centroamérica 2c al Sur, Managua, Nicaragua',
    );
    expect(updated.sitioWeb).toBeNull();
    expect(prisma.sucursal.update).toHaveBeenCalledWith({
      where: { id: 'suc-1' },
      data: {
        direccion: 'Rotonda Centroamérica 2c al Sur, Managua, Nicaragua',
        telefono: '(505) 8657-9832 / 8522-7626',
      },
    });
    expect(prisma.auditoria.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accion: 'EMPRESA_DATOS_DOCUMENTO_ACTUALIZADOS',
          entidadTipo: 'EMPRESA',
          entidadId: 'emp-1',
        }),
      }),
    );
  });

  it('lanza NotFoundException si la empresa no existe', async () => {
    prisma.empresa.findUnique.mockResolvedValue(null);
    await expect(service.getProfile('emp-inexistente')).rejects.toThrow(
      NotFoundException,
    );
  });
});
