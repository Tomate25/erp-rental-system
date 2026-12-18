import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import api from '../../shared/services/api';
import * as purchasesApi from './services/purchases.api';
import { CompraInsumoModal } from './components/CompraInsumoModal';
import { SubarriendoModal } from './components/SubarriendoModal';
import { PagoCompraModal } from './components/PagoCompraModal';
import { CompraTransaccionPrintView } from './components/CompraTransaccionPrintView';
import { PurchasesPage } from './pages/PurchasesPage';
import type { Provider } from '../providers/types/provider.types';
import type { Insumo } from '../insumos/types/insumo.types';
import type { EquipoExternoInventario } from './types/purchases.types';

const mockProvider: Provider = {
  id: 'prov-1',
  empresaId: 'emp-1',
  nombre: 'Proveedora Industrial S.A.',
  tipo: 'MAQUINARIA_EXTERNA',
  condicionPago: 'CREDITO',
  plazoCreditoDias: 30,
  activo: true,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
};

const mockInsumo: Insumo = {
  id: 'ins-1',
  empresaId: 'emp-1',
  codigo: 'INS-001',
  nombre: 'Aceite 15W-40',
  categoria: 'LUBRICANTES',
  unidadMedida: 'GALON',
  stockActual: 10,
  stockMinimo: 2,
  costoUnitario: 450,
  costoIncluyeIva: true,
  aplicaIva: true,
  activo: true,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
};

const mockEquipoExterno: EquipoExternoInventario = {
  id: 'eq-1',
  codigo: 'EXT-01',
  modelo: 'Excavadora CAT 320D',
  numeroSerie: 'CAT320-99',
  estado: 'DISPONIBLE',
  origenEquipo: 'PROVEEDOR',
  proveedorId: 'prov-1',
  proveedorNombre: 'Proveedora Industrial S.A.',
  precioProveedor: 2500,
  disponibleParaRenta: true,
};

describe('Módulo de Compras y Maquinaria Externa - Frontend Tests', () => {
  it('exporta y delega métodos de purchases.api correctamente', async () => {
    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [] } });
    await purchasesApi.getComprasInsumos({ estado: 'RECIBIDA' });
    expect(getSpy).toHaveBeenCalledWith('/purchases/insumos', {
      params: { estado: 'RECIBIDA' },
    });

    await purchasesApi.getMaquinariaExterna({ estado: 'ACTIVO' });
    expect(getSpy).toHaveBeenCalledWith('/purchases/maquinaria-externa', {
      params: { estado: 'ACTIVO' },
    });
  });

  it('CompraInsumoModal renderiza formulario multi-línea de compra de insumos', () => {
    const html = renderToStaticMarkup(
      <CompraInsumoModal
        isOpen={true}
        onClose={() => undefined}
        onSuccess={() => undefined}
        providers={[mockProvider]}
        insumos={[mockInsumo]}
      />,
    );
    expect(html).toContain('Nueva Compra de Insumos y Repuestos');
    expect(html).toContain('Detalle de Insumos a Comprar');
    expect(html).toContain('IVA Acreditable (15%)');
    expect(html).toContain('TOTAL COMPRA:');
    expect(html).toContain('Total del documento');
    expect(html).toContain('value="517.50"');
    expect(html).toContain('Confirmar Compra e Ingresar a Bodega');
    expect(html).not.toContain('Forma y Cuenta de Pago');
    expect(html).not.toContain('Saldo disponible');
    expect(html).toContain('Nombre del proveedor');
    expect(html).toContain('Buscar proveedor');
    expect(html).toContain('Otro / Manual');
    expect(html).toContain('Buscar por nombre, RUC o identificación');
    expect(html).toContain('Buscar insumo o repuesto, línea 1');
    expect(html).toContain('Código, referencia, nombre o categoría');
    expect(html).toContain('[INS-001] Aceite 15W-40');
    expect(html).not.toContain('-- Otro / Manual --');
    expect(html).toContain('Diferencia');
    expect(html).toContain('compra-total-documento');
    expect(html).toContain('step="0.00001"');
    expect(html).toContain('placeholder="0.00000"');
    expect(html).not.toContain('disabled=""');
  });

  it('SubarriendoModal renderiza campos de período de maquinaria externa', () => {
    const html = renderToStaticMarkup(
      <SubarriendoModal
        isOpen={true}
        onClose={() => undefined}
        onSuccess={() => undefined}
        equipos={[mockEquipoExterno]}
        providers={[mockProvider]}
        initialEquipo={mockEquipoExterno}
      />,
    );
    expect(html).toContain('Registrar Período de Maquinaria Externa (Proveedor)');
    expect(html).toContain('Elegir del Inventario (1)');
    expect(html).toContain('+ Registrar Máquina Nueva');
    expect(html).toContain('Modalidad de Cobro del Proveedor');
    expect(html).toContain('Fecha Fin / Devolución Estimada');
    expect(html).toContain('Costo Estimado del Período al Proveedor:');
  });

  it('PagoCompraModal renderiza saldo pendiente y confirmación a cuenta 210101', () => {
    const html = renderToStaticMarkup(
      <PagoCompraModal
        isOpen={true}
        onClose={() => undefined}
        title="Pagar Compra OC-2026-00001"
        subtitle="Proveedora Industrial S.A."
        saldoPendiente={1500}
        onSubmitPago={async () => undefined}
      />,
    );
    expect(html).toContain('Pagar Compra OC-2026-00001');
    expect(html).toContain('Saldo Pendiente Actual:');
    expect(html).toContain('Confirmar Pago (210101)');
  });

  it('PurchasesPage renderiza pestañas de Maquinaria de Proveedores y Compras de Insumos', () => {
    const html = renderToStaticMarkup(<PurchasesPage />);
    expect(html).toContain('Compras y Subarriendo de Maquinaria');
    expect(html).toContain('Maquinaria de Proveedores');
    expect(html).toContain('Compras de Insumos');
  });

  it('CompraTransaccionPrintView renderiza el formato oficial Transacción de Inventario Bodega sin desfase de fecha', () => {
    const html = renderToStaticMarkup(
      <CompraTransaccionPrintView
        compra={{
          id: 'cmp-1',
          codigo: 'OC-2026-00001',
          proveedorNombre: 'COMERCIAL INDUSTRIAL',
          numeroFactura: '00170773',
          fechaCompra: '2026-12-15T00:00:00.000Z',
          condicionPago: 'CONTADO',
          plazoCreditoDias: 0,
          metodoPago: 'EFECTIVO',
          aplicaIva: true,
          subtotal: 3156.28,
          ivaTotal: 473.44,
          total: 3629.72,
          estado: 'RECIBIDA',
          estadoPago: 'PAGADO',
          montoPagado: 3629.72,
          notas: 'PARA ALLANADORA 02-116',
          sucursal: { id: 'suc-1', nombre: 'BODEGA 10 1/5' },
          items: [
            {
              id: 'it-1',
              insumoId: 'ins-1',
              cantidad: 4,
              costoUnitario: 789.07,
              incluyeIva: true,
              ivaMonto: 473.44,
              subtotal: 3156.28,
              total: 3629.72,
              insumo: {
                id: 'ins-1',
                codigo: 'ASP-71',
                nombre: 'ASPAS DE ALLANADORA RTI',
                unidadMedida: 'UNIDAD',
                categoria: 'REPUESTOS',
              },
            },
          ],
        }}
        onBack={() => undefined}
      />,
    );

    expect(html).toContain('Transacción de Inventario Bodega');
    expect(html).toContain('OC-2026-00001');
    expect(html).toContain('00170773');
    expect(html).toContain('15/12/2026');
    expect(html).toContain('PARA ALLANADORA 02-116');
    expect(html).toContain('BODEGA 10 1/5');
    expect(html).toContain('ASPAS DE ALLANADORA RTI');
    expect(html).toContain('ENTREGADO POR');
    expect(html).toContain('AUTORIZADO POR');
    expect(html).toContain('FIRMA CONDUCTOR');
    expect(html).toContain('RECIBIDO POR');
    expect(html).toContain('REVISIÓN DE SALIDA');
  });

  it('la impresión conserva los 5 decimales del costo unitario y deja el total en centavos', () => {
    const html = renderToStaticMarkup(
      <CompraTransaccionPrintView
        compra={{
          id: 'cmp-5',
          codigo: 'OC-2026-00009',
          proveedorNombre: 'LUBRICANTES',
          numeroFactura: 'FAC-5DEC',
          fechaCompra: '2026-12-18T00:00:00.000Z',
          condicionPago: 'CREDITO',
          plazoCreditoDias: 30,
          metodoPago: 'TRANSFERENCIA',
          aplicaIva: true,
          subtotal: 37.04,
          ivaTotal: 5.56,
          total: 42.6,
          estado: 'RECIBIDA',
          estadoPago: 'PENDIENTE',
          montoPagado: 0,
          notas: '',
          items: [
            {
              id: 'it-5',
              insumoId: 'ins-1',
              cantidad: 3,
              costoUnitario: 12.34567,
              incluyeIva: true,
              ivaMonto: 5.56,
              subtotal: 37.04,
              total: 42.6,
              insumo: {
                id: 'ins-1',
                codigo: 'ACE-1',
                nombre: 'Aceite 15W-40',
                unidadMedida: 'GALON',
                categoria: 'LUBRICANTES',
              },
            },
          ],
        }}
        onBack={() => undefined}
      />,
    );

    expect(html).toContain('12.34567');
    expect(html).toContain('37.04');
    expect(html).toContain('42.60');
  });
});
