import { horasPorDiaSugeridas, resolverHorasPactadas } from './hourly-package';

describe('paquete de horas cotizadas', () => {
  it('5 horas en un día se cobran como 5 horas, no como una jornada de 8', () => {
    expect(horasPorDiaSugeridas(5, 1)).toBe(5);
    expect(resolverHorasPactadas(5, 5, 1)).toBe(5);
  });

  it('conserva las 5 horas exactas cuando la sugerencia por día se redondea', () => {
    expect(horasPorDiaSugeridas(5, 30)).toBe(0.17);
    expect(resolverHorasPactadas(0.17, 5, 30)).toBe(5);
  });

  it('si el usuario cambia las horas por día, el paquete se recalcula', () => {
    expect(resolverHorasPactadas(8, 5, 1)).toBe(8);
    expect(resolverHorasPactadas(8, 5, 3)).toBe(24);
  });

  it('un paquete mayor a 24 horas en un día no se recorta a 24 si no lo editaron', () => {
    expect(horasPorDiaSugeridas(40, 1)).toBe(24);
    expect(resolverHorasPactadas(24, 40, 1)).toBe(40);
  });

  it('sin horas previas usa horas/día por la duración', () => {
    expect(resolverHorasPactadas(8, 0, 4)).toBe(32);
  });
});
