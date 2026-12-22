import { describe, expect, it } from 'vitest';
import {
  FUEL_PRESETS,
  getDispatchFuelReading,
  isPresetFuelValue,
  resolveFuelConfig,
} from './fuelMeasurement';

describe('fuelMeasurement utils', () => {
  it('resuelve escalas explícitas BARRAS, PORCENTAJE y PULGADAS', () => {
    expect(resolveFuelConfig({ tipoMedicionCombustible: 'BARRAS', tieneHorometro: true })).toEqual({
      requiereCombustible: true,
      unidad: 'BARRAS',
      tieneMotor: true,
      tieneHorometro: true,
    });
    expect(resolveFuelConfig({ tipoMedicionCombustible: 'PORCENTAJE', tieneHorometro: true })).toEqual({
      requiereCombustible: true,
      unidad: 'PORCENTAJE',
      tieneMotor: true,
      tieneHorometro: true,
    });
    expect(resolveFuelConfig({ tipoMedicionCombustible: 'PULGADAS', tieneHorometro: true })).toEqual({
      requiereCombustible: true,
      unidad: 'PULGADAS',
      tieneMotor: true,
      tieneHorometro: true,
    });
  });

  it('usa PORCENTAJE por defecto si tiene motor/horómetro pero tipoMedicionCombustible es null', () => {
    expect(resolveFuelConfig({ tipoMedicionCombustible: null, tieneHorometro: true })).toEqual({
      requiereCombustible: true,
      unidad: 'PORCENTAJE',
      tieneMotor: true,
      tieneHorometro: true,
    });
    expect(resolveFuelConfig({ tipoMedicionCombustible: null, tieneHorometro: false, horometro: 120 })).toEqual({
      requiereCombustible: true,
      unidad: 'PORCENTAJE',
      tieneMotor: true,
      tieneHorometro: true,
    });
    expect(
      resolveFuelConfig({
        tipoMedicionCombustible: null,
        tieneHorometro: false,
        categoria: { isLineaAmarilla: true },
      }),
    ).toEqual({
      requiereCombustible: true,
      unidad: 'PORCENTAJE',
      tieneMotor: true,
      tieneHorometro: true,
    });
  });

  it('permite equipos a combustión sin horómetro con combustible requerido', () => {
    expect(resolveFuelConfig({ tipoMedicionCombustible: 'PULGADAS', tieneHorometro: false })).toEqual({
      requiereCombustible: true,
      unidad: 'PULGADAS',
      tieneMotor: true,
      tieneHorometro: false,
    });
  });

  it('no exige combustible para NO_APLICA ni equipos sin motor', () => {
    expect(resolveFuelConfig({ tipoMedicionCombustible: 'NO_APLICA', tieneHorometro: false })).toEqual({
      requiereCombustible: false,
      unidad: null,
      tieneMotor: false,
      tieneHorometro: false,
    });
    expect(resolveFuelConfig({ tipoMedicionCombustible: 'NO_APLICA', tieneHorometro: true })).toEqual({
      requiereCombustible: false,
      unidad: null,
      tieneMotor: true,
      tieneHorometro: true,
    });
    expect(resolveFuelConfig({ tipoMedicionCombustible: null, tieneHorometro: false })).toEqual({
      requiereCombustible: false,
      unidad: null,
      tieneMotor: false,
      tieneHorometro: false,
    });
    expect(resolveFuelConfig(null)).toEqual({
      requiereCombustible: false,
      unidad: null,
      tieneMotor: false,
      tieneHorometro: false,
    });
  });

  it('extrae la lectura previa de despacho e ignora N/A', () => {
    const despachos = [
      {
        items: [
          {
            equipoId: 'eq-na',
            inspeccionesSalida: [{ combustible: 'N/A' }],
          },
          {
            equipoId: 'eq-barras',
            inspeccionesSalida: [{ combustible: '8 BARRAS' }],
          },
        ],
      },
      {
        items: [
          {
            equipo: { id: 'eq-nested' },
            inspeccionesSalida: [{ combustible: '12 PULGADAS' }],
          },
        ],
      },
    ];
    expect(getDispatchFuelReading(despachos, 'eq-na')).toBeNull();
    expect(getDispatchFuelReading(despachos, 'eq-barras')).toBe('8 BARRAS');
    expect(getDispatchFuelReading(despachos, 'eq-nested')).toBe('12 PULGADAS');
    expect(getDispatchFuelReading(despachos, 'eq-missing')).toBeNull();
  });

  it('detecta valores preset y personalizados', () => {
    expect(isPresetFuelValue('BARRAS', FUEL_PRESETS.BARRAS[0])).toBe(true);
    expect(isPresetFuelValue('BARRAS', '7 BARRAS')).toBe(false);
    expect(isPresetFuelValue(null, '8 BARRAS')).toBe(false);
  });
});
