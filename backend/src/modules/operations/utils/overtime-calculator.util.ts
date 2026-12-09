import { rentalCalendarDay } from '../../billing/daily-usage';

export type ModoCalculoHorasExtra =
  | 'HOROMETRO_O_RELOJ'
  | 'MAYOR_HOROMETRO_RELOJ'
  | 'SOLO_RELOJ';

export interface OvertimePolicy {
  horasPromedioJornada: number;
  toleranciaAtrasoMinutos: number;
  modoCalculoHorasExtra: ModoCalculoHorasExtra;
}

export interface OvertimeItemInput {
  equipoId: string;
  equipoNombre: string;
  tipoTarifa: 'DIA' | 'HORA';
  tieneHorometro: boolean;
  cantidad: number;
  precioTarifa: number;
  horasPactadas: number;
  diasPactados: number;
  horometroSalida: number;
  horometroRetorno: number;
  fechaInicioCobro: Date;
  fechaFinPactada: Date;
  fechaRecepcion: Date;
}

export interface OvertimeItemSummary {
  equipoId: string;
  equipoNombre: string;
  tipoTarifa: 'DIA' | 'HORA';
  cantidad: number;
  horometroSalida: number;
  horometroRetorno: number;
  horasHorometro: number;
  horasRelojEnObra: number;
  diasEnObra: number;
  horasPromedioPorDia: number;
  horasPromedioJornadaConfig: number;
  horasPactadas: number;
  horasUsadasBase: number;
  fuenteCalculo: 'HOROMETRO' | 'RELOJ' | 'DIA_CALENDARIO';
  toleranciaMinutos: number;
  horasExtra: number;
  diasExtra: number;
  tarifaAplicada: number;
  subtotalExtra: number;
  ivaExtra: number;
  totalExtra: number;
  nota: string;
}

export interface ReturnOvertimeSummary {
  politica: OvertimePolicy;
  fechaInicioCobro: string;
  fechaRecepcion: string;
  totalHorasUsadas: number;
  promedioHorasDiaGlobal: number;
  totalHorasExtra: number;
  totalDiasExtra: number;
  subtotalExtra: number;
  ivaExtra: number;
  totalExtra: number;
  estadoSobretiempo: 'SIN_CARGO' | 'PENDIENTE' | 'FACTURADO' | 'EXONERADO';
  facturaId?: string | null;
  numeroFactura?: string | null;
  motivoExoneracion?: string | null;
  items: OvertimeItemSummary[];
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function normalizeOvertimePolicy(raw?: Partial<OvertimePolicy> | null): OvertimePolicy {
  const horasPromedio = Number(raw?.horasPromedioJornada);
  const tolerancia = Number(raw?.toleranciaAtrasoMinutos);
  const modo = raw?.modoCalculoHorasExtra;
  return {
    horasPromedioJornada: Number.isFinite(horasPromedio) && horasPromedio > 0 ? round2(horasPromedio) : 8,
    toleranciaAtrasoMinutos: Number.isFinite(tolerancia) && tolerancia >= 0 ? Math.round(tolerancia) : 30,
    modoCalculoHorasExtra:
      modo === 'MAYOR_HOROMETRO_RELOJ' || modo === 'SOLO_RELOJ'
        ? modo
        : 'HOROMETRO_O_RELOJ',
  };
}

export function calculateReturnOvertime(
  items: OvertimeItemInput[],
  rawPolicy?: Partial<OvertimePolicy> | null,
): ReturnOvertimeSummary {
  const policy = normalizeOvertimePolicy(rawPolicy);
  const toleranciaHoras = policy.toleranciaAtrasoMinutos / 60;

  const computedItems: OvertimeItemSummary[] = items.map((item) => {
    const qty = Math.max(1, Number(item.cantidad) || 1);
    const msEnObra = Math.max(0, item.fechaRecepcion.getTime() - item.fechaInicioCobro.getTime());
    const horasRelojEnObra = round2(msEnObra / 3_600_000);
    const diasEnObra = Math.max(1, round2(horasRelojEnObra / 24));
    const horasHorometro = item.tieneHorometro
      ? round2(Math.max(0, (Number(item.horometroRetorno) || 0) - (Number(item.horometroSalida) || 0)))
      : 0;

    if (item.tipoTarifa === 'HORA') {
      let horasUsadasBase = horasRelojEnObra;
      let fuenteCalculo: 'HOROMETRO' | 'RELOJ' = 'RELOJ';

      if (policy.modoCalculoHorasExtra === 'HOROMETRO_O_RELOJ') {
        if (item.tieneHorometro && horasHorometro > 0) {
          horasUsadasBase = horasHorometro;
          fuenteCalculo = 'HOROMETRO';
        }
      } else if (policy.modoCalculoHorasExtra === 'MAYOR_HOROMETRO_RELOJ') {
        if (item.tieneHorometro && horasHorometro >= horasRelojEnObra) {
          horasUsadasBase = horasHorometro;
          fuenteCalculo = 'HOROMETRO';
        }
      }

      const horasPactadas = Math.max(0, Number(item.horasPactadas) || 0);
      const excesoBruto = horasUsadasBase - horasPactadas;
      const horasExtra =
        horasPactadas > 0 && excesoBruto > toleranciaHoras
          ? round2(excesoBruto)
          : 0;

      const tarifa = Math.max(0, Number(item.precioTarifa) || 0);
      const subtotalExtra = round2(horasExtra * tarifa * qty);
      const ivaExtra = round2(subtotalExtra * 0.15);
      const totalExtra = round2(subtotalExtra + ivaExtra);
      const horasPromedioPorDia = round2(horasUsadasBase / diasEnObra);

      const nota =
        horasExtra > 0
          ? `Excedió ${horasExtra} hr(s) sobre las ${horasPactadas} hrs pactadas (base: ${fuenteCalculo === 'HOROMETRO' ? 'horómetro' : 'reloj en obra'}, tolerancia ${policy.toleranciaAtrasoMinutos} min).`
          : `Dentro de las ${horasPactadas} hrs pactadas (tolerancia ${policy.toleranciaAtrasoMinutos} min).`;

      return {
        equipoId: item.equipoId,
        equipoNombre: item.equipoNombre,
        tipoTarifa: 'HORA',
        cantidad: qty,
        horometroSalida: round2(Number(item.horometroSalida) || 0),
        horometroRetorno: round2(Number(item.horometroRetorno) || 0),
        horasHorometro,
        horasRelojEnObra,
        diasEnObra,
        horasPromedioPorDia,
        horasPromedioJornadaConfig: policy.horasPromedioJornada,
        horasPactadas,
        horasUsadasBase,
        fuenteCalculo,
        toleranciaMinutos: policy.toleranciaAtrasoMinutos,
        horasExtra,
        diasExtra: 0,
        tarifaAplicada: tarifa,
        subtotalExtra,
        ivaExtra,
        totalExtra,
        nota,
      };
    }

    // Maquinaria POR DÍA: atraso de horas en el MISMO día calendario NO genera recargo.
    const plannedEndDay = rentalCalendarDay(item.fechaFinPactada);
    const receiptDay = rentalCalendarDay(item.fechaRecepcion);
    const diasExtra =
      receiptDay > plannedEndDay
        ? Math.max(0, Math.round((receiptDay - plannedEndDay) / 86_400_000))
        : 0;
    const tarifaDia = Math.max(0, Number(item.precioTarifa) || 0);
    const subtotalExtra = round2(diasExtra * tarifaDia * qty);
    const ivaExtra = round2(subtotalExtra * 0.15);
    const totalExtra = round2(subtotalExtra + ivaExtra);
    const horasReferencia = item.tieneHorometro && horasHorometro > 0 ? horasHorometro : horasRelojEnObra;
    const horasPromedioPorDia = round2(horasReferencia / diasEnObra);

    const nota =
      diasExtra > 0
        ? `Retorno tardío de ${diasExtra} día(s) posterior a la fecha pactada.`
        : 'Tarifa por día: entrega dentro de fecha pactada (atrasos de horas el mismo día no generan cargo extra).';

    return {
      equipoId: item.equipoId,
      equipoNombre: item.equipoNombre,
      tipoTarifa: 'DIA',
      cantidad: qty,
      horometroSalida: round2(Number(item.horometroSalida) || 0),
      horometroRetorno: round2(Number(item.horometroRetorno) || 0),
      horasHorometro,
      horasRelojEnObra,
      diasEnObra,
      horasPromedioPorDia,
      horasPromedioJornadaConfig: policy.horasPromedioJornada,
      horasPactadas: round2((Number(item.diasPactados) || 1) * policy.horasPromedioJornada),
      horasUsadasBase: horasReferencia,
      fuenteCalculo: 'DIA_CALENDARIO',
      toleranciaMinutos: policy.toleranciaAtrasoMinutos,
      horasExtra: 0,
      diasExtra,
      tarifaAplicada: tarifaDia,
      subtotalExtra,
      ivaExtra,
      totalExtra,
      nota,
    };
  });

  const totalHorasUsadas = round2(
    computedItems.reduce((sum, it) => sum + it.horasUsadasBase, 0),
  );
  const promedioHorasDiaGlobal =
    computedItems.length > 0
      ? round2(
          computedItems.reduce((sum, it) => sum + it.horasPromedioPorDia, 0) /
            computedItems.length,
        )
      : 0;
  const totalHorasExtra = round2(
    computedItems.reduce((sum, it) => sum + it.horasExtra, 0),
  );
  const totalDiasExtra = computedItems.reduce((sum, it) => sum + it.diasExtra, 0);
  const subtotalExtra = round2(
    computedItems.reduce((sum, it) => sum + it.subtotalExtra, 0),
  );
  const ivaExtra = round2(computedItems.reduce((sum, it) => sum + it.ivaExtra, 0));
  const totalExtra = round2(subtotalExtra + ivaExtra);

  const firstStart = items[0]?.fechaInicioCobro ?? new Date();
  const lastReceipt = items[0]?.fechaRecepcion ?? new Date();

  return {
    politica: policy,
    fechaInicioCobro: firstStart.toISOString(),
    fechaRecepcion: lastReceipt.toISOString(),
    totalHorasUsadas,
    promedioHorasDiaGlobal,
    totalHorasExtra,
    totalDiasExtra,
    subtotalExtra,
    ivaExtra,
    totalExtra,
    estadoSobretiempo: totalExtra > 0 ? 'PENDIENTE' : 'SIN_CARGO',
    items: computedItems,
  };
}
