import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CxcKpiCards } from './components/CxcKpiCards';
import { EstadoCuentaTab } from './components/EstadoCuentaTab';
import { cxcApi } from './services/cxc.api';
import {
  buildAntiguedadCarteraWorkbook,
  buildTodosEstadosCuentaWorkbook,
} from './services/export-estado-cuenta.service';
import { CxcClientPicker } from './components/CxcClientPicker';
import type { AntiguedadResponse, KpiTramoItem, TodosEstadosCuentaResponse } from './types/cxc.types';

describe('CxC Frontend Module - Unit Tests', () => {
  const mockKpis: KpiTramoItem[] = [
    { tramoId: 'corriente', nombre: 'Corriente', min: 0, max: 0, montoCordobas: 50000, montoVisualizado: 50000, porcentaje: 50, cantidadDocumentos: 5 },
    { tramoId: '1_30', nombre: '1-30 días', min: 1, max: 30, montoCordobas: 25000, montoVisualizado: 25000, porcentaje: 25, cantidadDocumentos: 2 },
    { tramoId: '31_60', nombre: '31-60 días', min: 31, max: 60, montoCordobas: 15000, montoVisualizado: 15000, porcentaje: 15, cantidadDocumentos: 1 },
    { tramoId: '61_90', nombre: '61-90 días', min: 61, max: 90, montoCordobas: 5000, montoVisualizado: 5000, porcentaje: 5, cantidadDocumentos: 1 },
    { tramoId: '90_mas', nombre: 'Más de 90 días', min: 91, max: 99999, montoCordobas: 5000, montoVisualizado: 5000, porcentaje: 5, cantidadDocumentos: 1 },
  ];

  it('1. exporta correctamente las funciones del cliente cxcApi', () => {
    expect(typeof cxcApi.getAntiguedad).toBe('function');
    expect(typeof cxcApi.getEstadoCuenta).toBe('function');
    expect(typeof cxcApi.getClientesEstadoCuenta).toBe('function');
    expect(typeof cxcApi.getTodosEstadosCuenta).toBe('function');
    expect(typeof cxcApi.getTipoCambioHoy).toBe('function');
    expect(typeof cxcApi.setTipoCambio).toBe('function');
    expect(typeof cxcApi.getRecibos).toBe('function');
    expect(typeof cxcApi.crearRecibo).toBe('function');
    expect(typeof cxcApi.anularRecibo).toBe('function');
    expect(typeof cxcApi.simularArreglo).toBe('function');
    expect(typeof cxcApi.getArreglos).toBe('function');
    expect(typeof cxcApi.formalizarArreglo).toBe('function');
    expect(typeof cxcApi.anularArreglo).toBe('function');
    expect(typeof cxcApi.getNotas).toBe('function');
    expect(typeof cxcApi.crearNota).toBe('function');
    expect(typeof cxcApi.anularNota).toBe('function');
  });

  it('2. renderiza CxcKpiCards con tasa oficial BCN y tarjetas de tramos en Córdobas', () => {
    const html = renderToStaticMarkup(
      <CxcKpiCards
        kpis={mockKpis}
        totalCartera={100000}
        totalDocumentos={10}
        moneda="NIO"
        onMonedaChange={vi.fn()}
        tipoCambioBcn={36.6243}
      />
    );

    expect(html).toContain('TC Oficial BCN:');
    expect(html).toContain('36.6243 NIO');
    expect(html).toContain('Corriente');
    expect(html).toContain('1-30 días');
    expect(html).toContain('31-60 días');
    expect(html).toContain('61-90 días');
    expect(html).toContain('Más de 90 días');
    expect(html).toContain('Total Cartera');
    expect(html).toContain('C$ 100,000.00');
    expect(html).toContain('10 documentos');
    expect(html).toContain('C$ Córdobas');
    expect(html).toContain('$ Dólares (USD)');
  });

  it('3. renderiza CxcKpiCards con formato en Dólares ($)', () => {
    const html = renderToStaticMarkup(
      <CxcKpiCards
        kpis={mockKpis.map((k) => ({
          ...k,
          montoVisualizado: Math.round((k.montoCordobas / 36.6243) * 100) / 100,
        }))}
        totalCartera={2730.43}
        totalDocumentos={10}
        moneda="USD"
        onMonedaChange={vi.fn()}
        tipoCambioBcn={36.6243}
      />
    );

    expect(html).toContain('$ 2,730.43');
    expect(html).toContain('$ 1,365.21');
  });

  it('4. renderiza EstadoCuentaTab con botones de descarga masiva de todos los estados de cuenta', () => {
    const html = renderToStaticMarkup(
      <EstadoCuentaTab
        clientes={[{ id: 'cli-1', nombre: 'Constructora Norte', rfc: 'J03100001' }]}
        moneda="NIO"
      />,
    );

    expect(html).toContain('Descargar Todos los Estados de Cuenta (Excel)');
    expect(html).toContain('Descargar Todos (PDF / Imprimir)');
    expect(html).toContain('Solo clientes con movimientos / saldo');
  });

  it('5. genera libro Excel consolidado multihoja con todos los estados de cuenta', async () => {
    const payload: TodosEstadosCuentaResponse = {
      empresa: { nombre: 'BM Construcciones', rfc: 'RUC-BM' },
      fechaGeneracion: '2026-12-09T00:00:00.000Z',
      monedaVisualizacion: 'NIO',
      tipoCambioBcn: 36.6243,
      resumenGlobal: {
        totalClientes: 2,
        clientesConMovimientos: 1,
        clientesConSaldo: 1,
        totalCargos: 1500,
        totalAbonos: 500,
        saldoTotal: 1000,
      },
      estadosCuenta: [
        {
          cliente: {
            id: 'cli-1',
            nombre: 'Cliente Activo S.A.',
            rfc: 'J0310001',
            diasCredito: 30,
            esRetenedor: false,
          },
          empresa: { nombre: 'BM Construcciones', rfc: 'RUC-BM' },
          resumen: {
            saldoActualCordobas: 1000,
            saldoActualVisualizado: 1000,
            totalCargos: 1500,
            totalAbonos: 500,
            monedaVisualizacion: 'NIO',
            tipoCambioBcn: 36.6243,
          },
          movimientos: [
            {
              id: 'm1',
              fecha: '2026-11-10',
              tipoMovimiento: 'FACTURA',
              numeroDocumento: 'FAC-001',
              concepto: 'Factura a Crédito FAC-001',
              moneda: 'NIO',
              montoOriginal: 1500,
              tipoCambio: 1,
              cargo: 1500,
              abono: 0,
              retenciones: 0,
              saldoAcumulado: 1500,
              estado: 'EMITIDA',
            },
          ],
        },
        {
          cliente: {
            id: 'cli-2',
            nombre: 'Cliente Sin Movimientos',
            rfc: 'J0310002',
            diasCredito: 15,
            esRetenedor: false,
          },
          empresa: { nombre: 'BM Construcciones', rfc: 'RUC-BM' },
          resumen: {
            saldoActualCordobas: 0,
            saldoActualVisualizado: 0,
            totalCargos: 0,
            totalAbonos: 0,
            monedaVisualizacion: 'NIO',
            tipoCambioBcn: 36.6243,
          },
          movimientos: [],
        },
      ],
    };

    const wb = await buildTodosEstadosCuentaWorkbook(payload);
    const sheetNames = wb.worksheets.map((ws) => ws.name);
    expect(sheetNames).toContain('Resumen Estados Cuenta');
    expect(sheetNames).toContain('Detalle Movimientos');
    expect(sheetNames).toContain('Cliente Activo S.A.');
  });

  it('6. genera libro Excel (.xlsx) de Antigüedad de Cartera con 3 hojas y auto-filtros', async () => {
    const mockAntiguedad: AntiguedadResponse = {
      parametrosActivos: {
        empresaId: 'emp-1',
        sucursalId: 'TODAS',
        vendedorId: 'TODOS',
        tipoCliente: 'TODOS',
        monedaOriginal: 'TODAS',
        monedaVisualizacion: 'NIO',
        fechaCorte: '2026-12-12',
        criterioFecha: 'VENCIMIENTO',
        tipoCambioBcn: 36.6243,
        avisoFaltaTasaBcn: false,
      },
      resumenGlobal: {
        totalCarteraCordobas: 15000,
        totalCarteraVisualizada: 15000,
        totalClientes: 1,
        totalDocumentos: 1,
      },
      tramosDefinidos: [
        { id: 'corriente', nombre: 'Corriente', min: 0, max: 0 },
        { id: '1_30', nombre: '1-30 días', min: 1, max: 30 },
      ],
      kpisPorTramo: mockKpis.slice(0, 2),
      clientes: [
        {
          clienteId: 'cli-1',
          clienteNombre: 'Constructora BM S.A.',
          clienteRuc: 'J03100001',
          totalDocumentos: 1,
          saldoTotalCordobas: 15000,
          saldoTotalVisualizado: 15000,
          tramos: { corriente: 0, '1_30': 15000 },
          porcentajeTotal: 100,
          documentos: [
            {
              id: 'fac-1',
              tipoDocumento: 'FACTURA',
              folio: 'FAC-001',
              clienteId: 'cli-1',
              clienteNombre: 'Constructora BM S.A.',
              clienteRuc: 'J03100001',
              fechaEmision: '2026-11-10',
              fechaVence: '2026-11-25',
              monedaOriginal: 'NIO',
              montoOriginal: 15000,
              tipoCambioEmision: 1,
              saldoPendienteCordobas: 15000,
              saldoPendienteVisualizado: 15000,
              diasMora: 17,
              tramoId: '1_30',
              tramoNombre: '1-30 días',
              estado: 'PENDIENTE',
            },
          ],
        },
      ],
    };

    const wb = await buildAntiguedadCarteraWorkbook({
      data: mockAntiguedad,
      clientes: mockAntiguedad.clientes,
      documentos: mockAntiguedad.clientes[0].documentos,
      moneda: 'NIO',
    });

    const names = wb.worksheets.map((w) => w.name);
    expect(names).toEqual(['Cartera por Cliente', 'Detalle Documentos', 'Resumen por Tramo']);
    expect(wb.getWorksheet('Cartera por Cliente')?.autoFilter).toBeDefined();
    expect(wb.getWorksheet('Detalle Documentos')?.autoFilter).toBeDefined();
    expect(wb.getWorksheet('Resumen por Tramo')?.autoFilter).toBeDefined();
  });

  it('7. renderiza CxcClientPicker como botón buscador AJAX interactivo en lugar de select nativo', () => {
    const html = renderToStaticMarkup(
      <CxcClientPicker
        clientes={[{ id: 'cli-1', nombre: 'Constructora Norte', rfc: 'J03100001', saldoPendiente: 5000 }]}
        value="cli-1"
        onChange={() => undefined}
      />,
    );
    expect(html).not.toContain('<select');
    expect(html).toContain('Constructora Norte');
    expect(html).toContain('J03100001');
    expect(html).toContain('Cambiar');
  });
});
