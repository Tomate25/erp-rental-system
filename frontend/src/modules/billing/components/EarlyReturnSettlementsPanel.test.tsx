import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { EarlyReturnSettlementsPanel } from './EarlyReturnSettlementsPanel';

vi.mock('../../../shared/hooks/useCompanyProfile', () => ({
  useCompanyProfile: () => ({
    nombre: 'BM CONSTRUCCIONES S.A.',
    rfc: 'J0310000000000',
    direccion: 'Managua',
  }),
}));

describe('EarlyReturnSettlementsPanel', () => {
  it('muestra botones de aprobación y decisión de excedente (Saldo a Favor / Reembolso) según estado', () => {
    const html = renderToStaticMarkup(
      <EarlyReturnSettlementsPanel
        canManage={true}
        onRefresh={() => undefined}
        settlements={[
          {
            id: 'liq-1',
            contratoId: 'ctr-1',
            devolucionCierreId: 'dev-1',
            estado: 'PENDIENTE_APROBACION',
            fechaInicioCobro: '2026-12-01T12:00:00Z',
            fechaRecepcion: '2026-12-05T12:00:00Z',
            fechaFinPactada: '2026-12-11T12:00:00Z',
            diasPactados: 10,
            diasCobrados: 4,
            diasAnticipados: 6,
            montoPactado: 10000,
            montoDevengado: 4000,
            montoFacturado: 10000,
            creditoCliente: 6000,
            requiereNotaCredito: true,
            destinoCredito: null,
            contrato: { id: 'ctr-1', codigo: 'CTR-2026-0001', cliente: { nombre: 'Cliente Alfa' } } as any,
          },
          {
            id: 'liq-2',
            contratoId: 'ctr-2',
            devolucionCierreId: 'dev-2',
            estado: 'APROBADA',
            fechaInicioCobro: '2026-12-01T12:00:00Z',
            fechaRecepcion: '2026-12-06T12:00:00Z',
            fechaFinPactada: '2026-12-11T12:00:00Z',
            diasPactados: 10,
            diasCobrados: 5,
            diasAnticipados: 5,
            montoPactado: 8000,
            montoDevengado: 4000,
            montoFacturado: 8000,
            creditoCliente: 4000,
            requiereNotaCredito: true,
            destinoCredito: null,
            contrato: { id: 'ctr-2', codigo: 'CTR-2026-0002', cliente: { nombre: 'Cliente Beta' } } as any,
          },
        ]}
      />,
    );

    expect(html).toContain('CTR-2026-0001');
    expect(html).toContain('Aprobar liquidación anticipada');
    expect(html).toContain('CTR-2026-0002');
    expect(html).toContain('Dejar como Saldo a Favor (NC CxC)');
    expect(html).toContain('Devolver Dinero (Reembolso)');
  });
});
