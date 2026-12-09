import { describe, expect, it } from 'vitest';
import { resolveDocumentCompany } from './company.api';

describe('resolveDocumentCompany (Información global de documentos)', () => {
  it('prioriza el perfil global actualizado sobre la empresa embebida', () => {
    const resolved = resolveDocumentCompany(
      {
        id: 'emp-1',
        nombre: 'BM Construcciones S.A.',
        rfc: 'J0310000123456',
        email: 'ventas@bmconstrucciones.com.ni',
        telefono: '(505) 8657-9832',
        direccion: 'Km 10.5 Carretera a Masaya, 150m al SO, Managua',
        sitioWeb: 'www.bmconstrucciones.com',
        eslogan: 'RENTA DE MAQUINARIA Y CONSTRUCCIÓN',
        representanteLegal: 'Ing. Bismarck Murillo Montes',
        licenciaMti: 'LIC. MTI 6985',
        notaPieDocumento: 'Precios en córdobas más IVA.',
      },
      {
        nombre: 'BM Viejo',
        rfc: 'RME260723AAA',
        direccion: 'Av. Industrial 100',
        telefono: '5551234567',
        email: 'viejo@ejemplo.com',
      },
    );

    expect(resolved.nombre).toBe('BM Construcciones S.A.');
    expect(resolved.rfc).toBe('J0310000123456');
    expect(resolved.direccion).toBe('Km 10.5 Carretera a Masaya, 150m al SO, Managua');
    expect(resolved.telefono).toBe('(505) 8657-9832');
    expect(resolved.email).toBe('ventas@bmconstrucciones.com.ni');
    expect(resolved.notaPieDocumento).toBe('Precios en córdobas más IVA.');
  });

  it('usa rfc de la empresa embebida en vistas públicas sin sesión', () => {
    const resolved = resolveDocumentCompany(null, {
      nombre: 'BM Construcciones',
      rfc: 'J0310000999999',
      direccion: 'Managua, Nicaragua',
      telefono: '(505) 2255-8800',
      email: 'info@bmconstrucciones.com',
    });

    expect(resolved.rfc).toBe('J0310000999999');
    expect(resolved.direccion).toBe('Managua, Nicaragua');
  });
});
