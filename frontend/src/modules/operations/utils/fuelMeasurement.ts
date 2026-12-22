export type FuelUnit = 'BARRAS' | 'PORCENTAJE' | 'PULGADAS';

export const CUSTOM_FUEL_VALUE = '__CUSTOM__';

export const FUEL_PRESETS: Record<FuelUnit, readonly string[]> = {
  BARRAS: [
    '10 BARRAS (LLENO)',
    '8 BARRAS',
    '6 BARRAS',
    '4 BARRAS',
    '2 BARRAS',
    '1 BARRA (RESERVA)',
    '0 BARRAS (VACÍO)',
  ],
  PORCENTAJE: [
    '100% (LLENO)',
    '75% (3/4)',
    '50% (1/2)',
    '25% (1/4)',
    '10% (RESERVA)',
    '0% (VACÍO)',
  ],
  PULGADAS: [
    '14 PULGADAS (LLENO)',
    '12 PULGADAS',
    '10 PULGADAS',
    '8 PULGADAS',
    '6 PULGADAS',
    '4 PULGADAS',
    '2 PULGADAS',
    '0 PULGADAS (VACÍO)',
  ],
};

export const FUEL_UNIT_META: Record<
  FuelUnit,
  { label: string; badge: string; helper: string; placeholder: string }
> = {
  BARRAS: {
    label: 'Barras (Panel)',
    badge: 'Panel: Barras',
    helper: 'Mapeo: Backhoe, Minicargador, Rodo 3TM.',
    placeholder: 'Ej. 7 BARRAS',
  },
  PORCENTAJE: {
    label: 'Porcentaje %',
    badge: 'Porcentaje %',
    helper: 'Mapeo: Generadores Grandes, Compresores, Motores.',
    placeholder: 'Ej. 60%',
  },
  PULGADAS: {
    label: 'Pulgadas (Regla)',
    badge: 'Regla: Pulgadas',
    helper: 'Mapeo: Compactadoras, Torres, Rodos Menores, Mezcladoras, Bombas.',
    placeholder: 'Ej. 7.5 PULGADAS',
  },
};

export interface FuelEquipmentLike {
  tipoMedicionCombustible?: string | null;
  tieneHorometro?: boolean | null;
  horometro?: number | null;
  categoria?: { isLineaAmarilla?: boolean | null } | null;
}

export interface ResolvedFuelConfig {
  requiereCombustible: boolean;
  unidad: FuelUnit | null;
  tieneMotor: boolean;
  tieneHorometro: boolean;
}

export function resolveFuelConfig(equipo?: FuelEquipmentLike | null): ResolvedFuelConfig {
  const raw = equipo?.tipoMedicionCombustible;
  const hasHorometroOrHeavy = Boolean(
    equipo?.tieneHorometro ||
      (equipo?.horometro || 0) > 0 ||
      equipo?.categoria?.isLineaAmarilla,
  );

  if (raw === 'BARRAS' || raw === 'PORCENTAJE' || raw === 'PULGADAS') {
    return {
      requiereCombustible: true,
      unidad: raw,
      tieneMotor: true,
      tieneHorometro: hasHorometroOrHeavy,
    };
  }

  if (raw === 'NO_APLICA') {
    return {
      requiereCombustible: false,
      unidad: null,
      tieneMotor: hasHorometroOrHeavy,
      tieneHorometro: hasHorometroOrHeavy,
    };
  }

  if (hasHorometroOrHeavy) {
    return {
      requiereCombustible: true,
      unidad: 'PORCENTAJE',
      tieneMotor: true,
      tieneHorometro: true,
    };
  }

  return {
    requiereCombustible: false,
    unidad: null,
    tieneMotor: false,
    tieneHorometro: false,
  };
}

export function getDispatchFuelReading(
  despachos: any[] | undefined,
  equipoId: string,
): string | null {
  for (const d of despachos || []) {
    for (const di of d?.items || []) {
      const matches = di?.equipoId === equipoId || di?.equipo?.id === equipoId;
      if (!matches) continue;
      const reading = di?.inspeccionesSalida?.[0]?.combustible;
      if (typeof reading === 'string') {
        const trimmed = reading.trim();
        if (trimmed && trimmed.toUpperCase() !== 'N/A') {
          return trimmed;
        }
      }
    }
  }
  return null;
}

export function isPresetFuelValue(unit: FuelUnit | null, value: string): boolean {
  return Boolean(unit && FUEL_PRESETS[unit].includes(value));
}
