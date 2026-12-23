import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { InsumoModal } from './components/InsumoModal';
import { AjustarStockModal } from './components/AjustarStockModal';
import { RegistrarMovimientoModal } from './components/RegistrarMovimientoModal';
import { KardexMovimientosTable } from './components/KardexMovimientosTable';
import { CrearCategoriaModal } from './components/CrearCategoriaModal';
import * as insumoApi from './services/insumo.api';
import api from '../../shared/services/api';
import type { Insumo } from './types/insumo.types';

const mockInsumo: Insumo = {
  id: 'ins-1',
  empresaId: 'emp-1',
  codigo: 'INS-001',
  nombre: 'Aceite 15W-40 Premium',
  descripcion: 'Aceite multigrado para motores diésel de maquinaria pesada',
  categoria: 'LUBRICANTES',
  unidadMedida: 'GALON',
  stockActual: 15,
  stockMinimo: 3,
  costoUnitario: 450,
  costoIncluyeIva: true,
  aplicaIva: true,
  precioVenta: 550,
  proveedorId: 'prov-1',
  proveedor: { id: 'prov-1', nombre: 'Distribuidora Shell' },
  activo: true,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  _count: { consumos: 5 },
};

describe('Módulo de Insumos y Bodega - Frontend Tests', () => {
  it('exporta correctamente todos los métodos del API de insumos', () => {
    expect(typeof insumoApi.getInsumos).toBe('function');
    expect(typeof insumoApi.getInsumoById).toBe('function');
    expect(typeof insumoApi.createInsumo).toBe('function');
    expect(typeof insumoApi.updateInsumo).toBe('function');
    expect(typeof insumoApi.ajustarStockInsumo).toBe('function');
    expect(typeof insumoApi.deleteInsumo).toBe('function');
    expect(typeof insumoApi.registrarMovimientoInsumo).toBe('function');
    expect(typeof insumoApi.registrarSalidaMasivaInsumos).toBe('function');
    expect(typeof insumoApi.getMovimientosInsumos).toBe('function');
    expect(typeof insumoApi.createCategoriaInsumo).toBe('function');
    expect(typeof insumoApi.getCategoriasInsumos).toBe('function');
  });

  it('getInsumos delega correctamente a api.get con parámetros de búsqueda y categoría', async () => {
    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({ data: [mockInsumo] });
    const result = await insumoApi.getInsumos({
      categoria: 'LUBRICANTES',
      activo: true,
      bajoStock: true,
    });

    expect(result).toHaveLength(1);
    expect(result[0].nombre).toBe('Aceite 15W-40 Premium');
    expect(getSpy).toHaveBeenCalledWith('/insumos', {
      params: { categoria: 'LUBRICANTES', activo: true, bajoStock: true },
    });
  });

  it('ajustarStockInsumo delega a api.patch con payload correcto', async () => {
    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({
      data: { ...mockInsumo, stockActual: 20 },
    });
    const payload = {
      cantidad: 5,
      tipoAjuste: 'ENTRADA' as const,
      motivo: 'Compra de 5 galones',
      costoUnitario: 460,
    };
    const result = await insumoApi.ajustarStockInsumo('ins-1', payload);

    expect(result.stockActual).toBe(20);
    expect(patchSpy).toHaveBeenCalledWith('/insumos/ins-1/ajustar-stock', payload);
  });

  it('InsumoModal no renderiza nada cuando isOpen es false', () => {
    const html = renderToStaticMarkup(
      <InsumoModal isOpen={false} onClose={() => undefined} onSuccess={() => undefined} />,
    );
    expect(html).toBe('');
  });

  it('InsumoModal renderiza campos de catálogo, existencia opcional y nota contable de Compras sin sección de costos/IVA', () => {
    const html = renderToStaticMarkup(
      <InsumoModal
        isOpen={true}
        onClose={() => undefined}
        onSuccess={() => undefined}
        insumoToEdit={mockInsumo}
      />,
    );
    expect(html).toContain('Editar Insumo');
    expect(html).toContain('Aceite 15W-40 Premium');
    expect(html).toContain('Control de Existencias en Bodega');
    expect(html).toContain('Stock Mínimo de Alerta');
    expect(html).toContain('Compras');
    expect(html).not.toContain('Costos &amp; Tratamiento de IVA');
    expect(html).not.toContain('Costos & Tratamiento de IVA');
    expect(html).not.toContain('Costo Unitario de Compra');

    const htmlNuevo = renderToStaticMarkup(
      <InsumoModal isOpen={true} onClose={() => undefined} onSuccess={() => undefined} />,
    );
    expect(htmlNuevo).toContain('placeholder="0"');
    expect(htmlNuevo).not.toContain('value="0"');
  });

  it('AjustarStockModal renderiza opciones de salida y conteo físico (sin entrada de compras)', () => {
    const html = renderToStaticMarkup(
      <AjustarStockModal
        isOpen={true}
        onClose={() => undefined}
        onSuccess={() => undefined}
        insumo={mockInsumo}
      />,
    );
    expect(html).toContain('Movimiento de Bodega');
    expect(html).toContain('Salida');
    expect(html).toContain('Conteo Físico');
    expect(html).not.toContain('Entrada');
  });

  it('RegistrarMovimientoModal renderiza salida manual con campos de destino y motivo', () => {
    const html = renderToStaticMarkup(
      <RegistrarMovimientoModal
        isOpen={true}
        onClose={() => undefined}
        onSuccess={() => undefined}
        insumos={[mockInsumo]}
        initialInsumo={mockInsumo}
      />,
    );
    expect(html).toContain('Salida Manual de Bodega');
    expect(html).toContain('Despacho directo de insumos sin requerir orden de mantenimiento');
    expect(html).toContain('Agregar Insumos al Despacho');
    expect(html).toContain('Enter para agregar');
    expect(html).toContain('Guardar e Imprimir');
    expect(html).toContain('Destino / Área Receptora');
    expect(html).toContain('Motivo o Justificación');
    expect(html).toContain('Confirmar Salida de Bodega');
    expect(html).not.toContain('Entrada / Compra');
  });

  it('registrarSalidaMasivaInsumos delega a api.post con múltiples insumos', async () => {
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        data: {
          referencia: 'SAL-20261223-TEST',
          totalCosto: 900,
          movimientos: [],
          insumos: [mockInsumo],
        },
      },
    });
    const payload = {
      items: [
        { insumoId: 'ins-1', cantidad: 2 },
        { insumoId: 'ins-2', cantidad: 3 },
      ],
      motivo: 'Despacho masivo de prueba',
      destino: 'Taller Central',
      equipo: 'ALLANADORA 02-116',
    };
    const res = await insumoApi.registrarSalidaMasivaInsumos(payload);
    expect(res.referencia).toBe('SAL-20261223-TEST');
    expect(postSpy).toHaveBeenCalledWith('/insumos/movimientos/salida-masiva', payload);
  });

  it('KardexMovimientosTable renderiza estructura de tabla y filtros', () => {
    const html = renderToStaticMarkup(
      <KardexMovimientosTable insumos={[mockInsumo]} />,
    );
    expect(html).toContain('Kardex de Movimientos de Bodega');
    expect(html).toContain('Detalle por Línea (Kardex)');
    expect(html).toContain('Salidas Agrupadas (Vales)');
    expect(html).toContain('Todos los Movimientos');
    expect(html).toContain('Imprimir');
    expect(html).toContain('Fecha desde');
    expect(html).toContain('Stock (Ant → Nvo)');
    expect(html).toContain('Motivo / Destino');

    const htmlAgrupado = renderToStaticMarkup(
      <KardexMovimientosTable insumos={[mockInsumo]} initialViewMode="agrupado" />,
    );
    expect(htmlAgrupado).toContain('Agrupando salidas de bodega...');
  });

  it('CrearCategoriaModal renderiza campos para creación instantánea AJAX', () => {
    const html = renderToStaticMarkup(
      <CrearCategoriaModal
        isOpen={true}
        onClose={() => undefined}
        onSuccess={() => undefined}
      />,
    );
    expect(html).toContain('Nueva Categoría de Insumos');
    expect(html).toContain('Nombre de la Categoría');
    expect(html).toContain('Guardar Categoría');
  });
});
