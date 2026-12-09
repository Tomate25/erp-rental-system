import { calculateReturnOvertime } from './overtime-calculator.util';

describe('overtime-calculator.util', () => {
  it('maquinaria POR DÍA entregada con atraso de horas el mismo día (9am -> 3pm) NO genera cobro extra', () => {
    const res = calculateReturnOvertime([
      {
        equipoId: 'eq-1',
        equipoNombre: 'Compactadora C-1',
        tipoTarifa: 'DIA',
        tieneHorometro: true,
        cantidad: 1,
        precioTarifa: 1500,
        horasPactadas: 0,
        diasPactados: 2,
        horometroSalida: 100,
        horometroRetorno: 112,
        fechaInicioCobro: new Date('2026-12-09T15:00:00Z'), // 9am Managua
        fechaFinPactada: new Date('2026-12-11T15:00:00Z'), // 9am Managua
        fechaRecepcion: new Date('2026-12-11T21:00:00Z'), // 3pm Managua (mismo día)
      },
    ]);

    expect(res.totalExtra).toBe(0);
    expect(res.totalDiasExtra).toBe(0);
    expect(res.estadoSobretiempo).toBe('SIN_CARGO');
    expect(res.items[0].horasHorometro).toBe(12);
    expect(res.items[0].nota).toContain('no generan cargo extra');
  });

  it('maquinaria POR HORA con horómetro excedido cobra exactamente horas extra × tarifa hora + IVA 15%', () => {
    const res = calculateReturnOvertime(
      [
        {
          equipoId: 'eq-2',
          equipoNombre: 'Excavadora CAT 320',
          tipoTarifa: 'HORA',
          tieneHorometro: true,
          cantidad: 1,
          precioTarifa: 1000,
          horasPactadas: 8,
          diasPactados: 1,
          horometroSalida: 500,
          horometroRetorno: 511.5, // 11.5 hrs trabajadas -> 3.5 hrs extra
          fechaInicioCobro: new Date('2026-12-09T14:00:00Z'),
          fechaFinPactada: new Date('2026-12-09T22:00:00Z'),
          fechaRecepcion: new Date('2026-12-10T01:30:00Z'),
        },
      ],
      { horasPromedioJornada: 8, toleranciaAtrasoMinutos: 30, modoCalculoHorasExtra: 'HOROMETRO_O_RELOJ' },
    );

    expect(res.estadoSobretiempo).toBe('PENDIENTE');
    expect(res.totalHorasExtra).toBe(3.5);
    expect(res.subtotalExtra).toBe(3500);
    expect(res.ivaExtra).toBe(525);
    expect(res.totalExtra).toBe(4025);
    expect(res.items[0].fuenteCalculo).toBe('HOROMETRO');
  });

  it('maquinaria POR HORA sin horómetro usa reloj desde entrega en obra y respeta tolerancia de gracia', () => {
    // 8 hrs pactadas + 20 min extra (dentro de 30 min de tolerancia) => 0 cobro
    const withinGrace = calculateReturnOvertime(
      [
        {
          equipoId: 'eq-3',
          equipoNombre: 'Martillo Demoledor',
          tipoTarifa: 'HORA',
          tieneHorometro: false,
          cantidad: 1,
          precioTarifa: 300,
          horasPactadas: 8,
          diasPactados: 1,
          horometroSalida: 0,
          horometroRetorno: 0,
          fechaInicioCobro: new Date('2026-12-09T14:00:00Z'),
          fechaFinPactada: new Date('2026-12-09T22:00:00Z'),
          fechaRecepcion: new Date('2026-12-09T22:20:00Z'),
        },
      ],
      { horasPromedioJornada: 8, toleranciaAtrasoMinutos: 30, modoCalculoHorasExtra: 'HOROMETRO_O_RELOJ' },
    );
    expect(withinGrace.totalExtra).toBe(0);
    expect(withinGrace.estadoSobretiempo).toBe('SIN_CARGO');

    // 8 hrs pactadas + 6 hrs de atraso (9am -> 3pm sobre entrega pactada 9am) => 6 hrs extra
    const delayed = calculateReturnOvertime(
      [
        {
          equipoId: 'eq-3',
          equipoNombre: 'Martillo Demoledor',
          tipoTarifa: 'HORA',
          tieneHorometro: false,
          cantidad: 1,
          precioTarifa: 300,
          horasPactadas: 8,
          diasPactados: 1,
          horometroSalida: 0,
          horometroRetorno: 0,
          fechaInicioCobro: new Date('2026-12-09T07:00:00Z'),
          fechaFinPactada: new Date('2026-12-09T15:00:00Z'),
          fechaRecepcion: new Date('2026-12-09T21:00:00Z'),
        },
      ],
      { horasPromedioJornada: 8, toleranciaAtrasoMinutos: 30, modoCalculoHorasExtra: 'HOROMETRO_O_RELOJ' },
    );
    expect(delayed.totalHorasExtra).toBe(6);
    expect(delayed.subtotalExtra).toBe(1800);
    expect(delayed.ivaExtra).toBe(270);
    expect(delayed.totalExtra).toBe(2070);
    expect(delayed.items[0].fuenteCalculo).toBe('RELOJ');
  });
});
