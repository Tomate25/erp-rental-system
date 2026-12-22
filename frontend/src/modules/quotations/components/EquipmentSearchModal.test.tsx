import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { EquipmentSearchModal } from './EquipmentSearchModal';

describe('EquipmentSearchModal', () => {
  it('no renderiza nada cuando isOpen es false', () => {
    const html = renderToStaticMarkup(
      <EquipmentSearchModal isOpen={false} onClose={vi.fn()} onSelect={vi.fn()} />,
    );
    expect(html).toBe('');
  });

  it('renderiza todos los filtros de estado (Todos, Disponibles, En cotización, En uso, Mantenimiento, Sin stock) y el banner por defecto de 30 días sin fechas', () => {
    const html = renderToStaticMarkup(
      <EquipmentSearchModal isOpen={true} onClose={vi.fn()} onSelect={vi.fn()} />,
    );

    expect(html).toContain('Agregar Equipo o Servicio');
    expect(html).toContain(
      'Sin fechas de renta seleccionadas: mostrando disponibilidad en tiempo real de los próximos 30 días',
    );
    expect(html).toContain('Todos');
    expect(html).toContain('Disponibles');
    expect(html).toContain('En cotización');
    expect(html).toContain('En uso');
    expect(html).toContain('Mantenimiento');
    expect(html).toContain('Sin stock');
  });

  it('muestra el rango de fechas calculado cuando se indican fechaInicioRenta y fechaFinRenta', () => {
    const html = renderToStaticMarkup(
      <EquipmentSearchModal
        isOpen={true}
        onClose={vi.fn()}
        onSelect={vi.fn()}
        fechaInicioRenta="2026-12-22"
        fechaFinRenta="2027-01-21"
        excludeCotizacionId="cot-edit-1"
      />,
    );

    expect(html).toContain('Disponibilidad calculada del');
    expect(html).toContain('2026-12-22');
    expect(html).toContain('2027-01-21');
    expect(html).toContain('30 días de renta');
  });
});
