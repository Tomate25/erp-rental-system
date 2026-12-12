import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { InTransitDispatchesSection, getTransitTiming } from './InTransitDispatchesSection';

describe('InTransitDispatchesSection', () => {
  const now = Date.now();
  const minutesAgo = (mins: number) => new Date(now - mins * 60 * 1000).toISOString();
  const hoursAgo = (hours: number) => new Date(now - hours * 60 * 60 * 1000).toISOString();

  const mockDispatches: any[] = [
    {
      id: 'desp-recent',
      codigo: 'ACT-2026-0101',
      fechaDespacho: minutesAgo(45),
      estadoEntrega: 'EN_TRANSITO',
      fechaEntregaObra: null,
      contrato: {
        id: 'ctr-1',
        codigo: 'CTR-2026-0011',
        cliente: {
          nombre: 'Constructora Norte S.A.',
          direccion: 'Km 12 Carretera a Masaya, Managua',
        },
      },
      actaEntregaData: {
        conductor: 'Carlos Méndez',
        placaVehiculo: 'M 245-890',
        recibidoPor: 'Ing. Roberto Silva',
      },
      items: [
        {
          id: 'it-1',
          equipoId: 'eq-1',
          cantidad: 1,
          numeroSerie: 'SN-EXC-9001',
          equipo: {
            codigo: 'EQ-010',
            descripcion: 'MINI EXCAVADORA',
            modelo: 'CAT 303.5E',
          },
        },
      ],
    },
    {
      id: 'desp-delayed',
      codigo: 'ACT-2026-0102',
      fechaDespacho: hoursAgo(6),
      estadoEntrega: 'EN_TRANSITO',
      fechaEntregaObra: null,
      contrato: {
        id: 'ctr-2',
        codigo: 'CTR-2026-0012',
        cliente: {
          nombre: 'Desarrollos del Pacífico',
          direccion: 'Rotonda Jean Paul Genie 300m sur',
        },
      },
      actaEntregaData: {
        conductor: 'José López',
        placaVehiculo: 'M 118-321',
      },
      items: [
        {
          id: 'it-2',
          equipoId: 'eq-2',
          cantidad: 12,
          equipo: {
            codigo: 'EQ-045',
            descripcion: 'ANDAMIO ESTANDAR',
            modelo: '1.50M X 1.70M',
          },
        },
      ],
    },
  ];

  it('renderiza múltiples despachos en tránsito con actas, contratos, clientes, equipos y botones de acción', () => {
    const html = renderToStaticMarkup(
      <InTransitDispatchesSection
        dispatches={mockDispatches}
        onConfirmDelivery={vi.fn()}
        onPrintActa={vi.fn()}
      />,
    );

    expect(html).toContain('ACT-2026-0101');
    expect(html).toContain('CTR-2026-0011');
    expect(html).toContain('Constructora Norte S.A.');
    expect(html).toContain('[EQ-010] MINI EXCAVADORA · CAT 303.5E');
    expect(html).toContain('S/N: SN-EXC-9001');
    expect(html).toContain('Carlos Méndez · M 245-890');
    expect(html).toContain('Receptor: Ing. Roberto Silva');

    expect(html).toContain('ACT-2026-0102');
    expect(html).toContain('CTR-2026-0012');
    expect(html).toContain('Desarrollos del Pacífico');
    expect(html).toContain('12x');
    expect(html).toContain('[EQ-045] ANDAMIO ESTANDAR · 1.50M X 1.70M');

    expect(html).toContain('Ver Acta');
    expect(html).toContain('Confirmar en obra');
    expect(html).toContain('Todos (2)');
    expect(html).toContain('Con retraso (&gt; 4h) (1)');
    expect(html).toContain('Recientes (&lt; 4h) (1)');
    expect(html).toContain('En ruta');
    expect(html).toContain('Sin confirmar &gt; 4h');
  });

  it('renderiza el estado vacío cuando no hay despachos en tránsito', () => {
    const html = renderToStaticMarkup(
      <InTransitDispatchesSection
        dispatches={[]}
        onConfirmDelivery={vi.fn()}
        onPrintActa={vi.fn()}
      />,
    );

    expect(html).toContain('No hay despachos en tránsito');
    expect(html).not.toContain('Confirmar en obra');
  });

  it('muestra la alerta crítica de tiempo transcurrido para un despacho con más de 24h en tránsito', () => {
    const criticalDispatch = {
      id: 'desp-critical',
      codigo: 'ACT-2026-0088',
      fechaDespacho: hoursAgo(52),
      estadoEntrega: 'EN_TRANSITO',
      fechaEntregaObra: null,
      contrato: {
        id: 'ctr-crit',
        codigo: 'CTR-2026-0005',
        cliente: {
          nombre: 'Ingeniería Vial Nicaragua',
        },
      },
      items: [
        {
          id: 'it-crit',
          equipoId: 'eq-crit',
          cantidad: 1,
          equipo: {
            codigo: 'EQ-200',
            descripcion: 'RODO COMPACTADOR',
            modelo: 'BOMAG BW120',
          },
        },
      ],
    };

    const html = renderToStaticMarkup(
      <InTransitDispatchesSection
        dispatches={[criticalDispatch]}
        onConfirmDelivery={vi.fn()}
        onPrintActa={vi.fn()}
      />,
    );

    expect(html).toContain('ACT-2026-0088');
    expect(html).toContain('Alerta &gt; 24h · Cobro pausado');
    expect(html).toContain('Hace 2d 4h');
    expect(html).toContain('border-l-red-500');
  });

  it('deshabilita el botón Confirmar en obra cuando canWrite es false', () => {
    const html = renderToStaticMarkup(
      <InTransitDispatchesSection
        dispatches={[mockDispatches[0]]}
        onConfirmDelivery={vi.fn()}
        onPrintActa={vi.fn()}
        canWrite={false}
      />,
    );

    expect(html).toContain('disabled=""');
  });

  it('calcula correctamente los umbrales de tiempo transcurrido con getTransitTiming', () => {
    const baseNow = new Date('2026-10-15T12:00:00.000Z').getTime();

    const recent = getTransitTiming('2026-10-15T11:15:00.000Z', baseNow);
    expect(recent.severity).toBe('recent');
    expect(recent.elapsedLabel).toBe('Hace 45 min');
    expect(recent.statusLabel).toBe('En ruta');

    const delayed = getTransitTiming('2026-10-15T06:40:00.000Z', baseNow);
    expect(delayed.severity).toBe('delayed');
    expect(delayed.elapsedLabel).toBe('Hace 5h 20m');
    expect(delayed.statusLabel).toBe('Sin confirmar > 4h');

    const critical = getTransitTiming('2026-10-13T08:00:00.000Z', baseNow);
    expect(critical.severity).toBe('critical');
    expect(critical.elapsedLabel).toBe('Hace 2d 4h');
    expect(critical.statusLabel).toBe('Alerta > 24h · Cobro pausado');
  });
});
