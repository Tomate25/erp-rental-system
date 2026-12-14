import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { cxcApi } from '../services/cxc.api';
import type {
  AntiguedadResponse,
  ClienteEstadoCuentaOption,
  MonedaTipo,
} from '../types/cxc.types';
import { CxcKpiCards } from '../components/CxcKpiCards';
import { AntiguedadTab } from '../components/AntiguedadTab';
import { EstadoCuentaTab } from '../components/EstadoCuentaTab';
import { RecibosCajaTab } from '../components/RecibosCajaTab';
import { ArreglosPagoTab } from '../components/ArreglosPagoTab';
import { NotasDebitoCreditoTab } from '../components/NotasDebitoCreditoTab';
import { ConfiguracionTab } from '../components/ConfiguracionTab';
import {
  Clock,
  FileSpreadsheet,
  Receipt,
  CalendarCheck2,
  FileDiff,
  Settings,
  RefreshCw,
  AlertCircle,
  X,
} from 'lucide-react';
import { readTabFromUrl, syncTabToUrl } from '../../../shared/utils/module-navigation';

const CXC_TABS = ['ANTIGUEDAD', 'ESTADO_CUENTA', 'RECIBOS', 'ARREGLOS', 'NOTAS', 'CONFIG'] as const;
type CxcTab = (typeof CXC_TABS)[number];

const TAB_ITEMS: Array<{
  id: CxcTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'ANTIGUEDAD', label: 'Antigüedad de Saldos', shortLabel: 'Antigüedad', icon: Clock },
  { id: 'ESTADO_CUENTA', label: 'Estado de Cuenta', shortLabel: 'Estado Cuenta', icon: FileSpreadsheet },
  { id: 'RECIBOS', label: 'Recibos de Caja (RC)', shortLabel: 'Recibos (RC)', icon: Receipt },
  { id: 'ARREGLOS', label: 'Arreglos de Pago (ARR)', shortLabel: 'Arreglos (ARR)', icon: CalendarCheck2 },
  { id: 'NOTAS', label: 'Notas Débito / Crédito', shortLabel: 'Notas ND/NC', icon: FileDiff },
  { id: 'CONFIG', label: 'Configuración & BCN', shortLabel: 'Config. BCN', icon: Settings },
];

export const CxcDashboard: React.FC = () => {
  const [activeTab, setActiveTabState] = useState<CxcTab>(() =>
    readTabFromUrl(CXC_TABS, 'ANTIGUEDAD'),
  );
  const setActiveTab = (tab: CxcTab) => {
    setActiveTabState(tab);
    syncTabToUrl(tab);
  };

  const [moneda, setMoneda] = useState<MonedaTipo>('NIO');
  const [tipoCambioBcn, setTipoCambioBcn] = useState<number>(36.6243);
  const [avisoFaltaTasaBcn, setAvisoFaltaTasaBcn] = useState<boolean>(false);
  const [antiguedadData, setAntiguedadData] = useState<AntiguedadResponse | null>(null);
  const [clientesCatalogo, setClientesCatalogo] = useState<ClienteEstadoCuentaOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [selectedClienteParaEstadoCuenta, setSelectedClienteParaEstadoCuenta] = useState<string | null>(null);

  const [filtrosAntiguedad, setFiltrosAntiguedad] = useState<{
    sucursalId?: string;
    vendedorId?: string;
    tipoCliente?: string;
    fechaCorte?: string;
    criterioFecha?: 'VENCIMIENTO' | 'EMISION';
    clienteId?: string;
  }>({});

  const cargarTipoCambio = useCallback(async () => {
    try {
      const tc = await cxcApi.getTipoCambioHoy();
      setTipoCambioBcn(tc.tasa);
    } catch (e) {
      console.error('Error cargando tipo de cambio:', e);
    }
  }, []);

  const cargarClientes = useCallback(async () => {
    try {
      const lista = await cxcApi.getClientesEstadoCuenta();
      if (Array.isArray(lista)) {
        setClientesCatalogo(lista);
      }
    } catch (e) {
      console.error('Error cargando catálogo completo de clientes CxC:', e);
    }
  }, []);

  const cargarAntiguedad = useCallback(async () => {
    setLoading(true);
    setErrorCarga(null);
    try {
      const data = await cxcApi.getAntiguedad({
        ...filtrosAntiguedad,
        monedaVisualizacion: moneda,
      });
      setAntiguedadData(data);
      if (data.parametrosActivos) {
        setTipoCambioBcn(data.parametrosActivos.tipoCambioBcn);
        setAvisoFaltaTasaBcn(data.parametrosActivos.avisoFaltaTasaBcn);
      }
    } catch (e: any) {
      console.error('Error cargando antigüedad:', e);
      setErrorCarga(
        e?.response?.data?.message ||
          e?.message ||
          'No se pudo actualizar la información de cartera de Cuentas por Cobrar.',
      );
    } finally {
      setLoading(false);
    }
  }, [filtrosAntiguedad, moneda]);

  useEffect(() => {
    cargarClientes();
  }, [cargarClientes]);

  useEffect(() => {
    cargarTipoCambio();
    cargarAntiguedad();
  }, [cargarTipoCambio, cargarAntiguedad]);

  const handleRefreshAll = useCallback(() => {
    cargarTipoCambio();
    cargarAntiguedad();
    cargarClientes();
  }, [cargarTipoCambio, cargarAntiguedad, cargarClientes]);

  const handleDataChanged = useCallback(() => {
    cargarAntiguedad();
    cargarClientes();
  }, [cargarAntiguedad, cargarClientes]);

  const handleSelectClienteEstadoCuenta = (clienteId: string) => {
    setSelectedClienteParaEstadoCuenta(clienteId);
    setActiveTab('ESTADO_CUENTA');
  };

  // Catálogo completo de clientes de la empresa (incluyendo saldo C$ 0.00 y metadatos de cartera), con fallback a clientes de antigüedad
  const clientesLista = useMemo(() => {
    if (clientesCatalogo.length > 0) {
      return clientesCatalogo.map((c) => ({
        ...c,
        rfc: c.rfc || '',
      }));
    }
    return (
      antiguedadData?.clientes.map((c) => ({
        id: c.clienteId,
        nombre: c.clienteNombre,
        rfc: c.clienteRuc || '',
        saldoPendiente: c.saldoTotalCordobas,
        totalMovimientos: c.totalDocumentos,
      })) || []
    );
  }, [clientesCatalogo, antiguedadData]);

  return (
    <div className="w-full space-y-4 font-sans">
      {/* Header corporativo compacto y alineado a la izquierda */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold tracking-tight text-[#1D2B4E]">
              Cuentas por Cobrar (CxC)
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EEF2F8] text-[#1D2B4E] border border-[#DCE2EC]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FDC62B]" />
              Cartera Independiente BM
            </span>
          </div>
          <p className="text-xs text-[#686B76] mt-0.5">
            Control integral de cartera de crédito, antigüedad de saldos, estados de cuenta, recibos de caja con retenciones y arreglos de pago.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={loading}
          className="btn-precision-outline !py-2 !px-3.5 !text-xs self-start sm:self-auto shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#1D2B4E] ${loading ? 'animate-spin' : ''}`} />
          Actualizar Datos
        </button>
      </div>

      {/* Banner de error inline */}
      {errorCarga && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-xs font-medium text-red-700"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span className="truncate">{errorCarga}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorCarga(null)}
            className="p-1 rounded-lg hover:bg-red-100 text-red-700 cursor-pointer shrink-0"
            aria-label="Cerrar aviso de error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tarjetas KPI permanentes */}
      {antiguedadData && (
        <CxcKpiCards
          kpis={antiguedadData.kpisPorTramo}
          totalCartera={antiguedadData.resumenGlobal.totalCarteraVisualizada}
          totalDocumentos={antiguedadData.resumenGlobal.totalDocumentos}
          moneda={moneda}
          onMonedaChange={setMoneda}
          tipoCambioBcn={tipoCambioBcn}
          avisoFaltaTasaBcn={avisoFaltaTasaBcn}
        />
      )}

      {/* Navegación principal BM Navy con scroll horizontal limpio en móvil */}
      <div className="bg-white rounded-xl border border-[#DCE2EC] px-2 pt-1.5 shadow-2xs overflow-x-auto">
        <nav
          className="flex items-center gap-1 min-w-max"
          aria-label="Secciones de Cuentas por Cobrar"
        >
          {TAB_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs border-b-2 transition-colors whitespace-nowrap rounded-t-lg cursor-pointer ${
                  isActive
                    ? 'border-[#1D2B4E] bg-[#F8FAFC] text-[#1D2B4E] font-semibold'
                    : 'border-transparent text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#F8FAFC]/60 font-medium'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#1D2B4E]' : 'text-[#686B76]'}`} />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Contenido de la pestaña activa */}
      {loading && !antiguedadData ? (
        <div className="bg-white rounded-xl border border-[#DCE2EC] p-12 text-center text-xs text-[#686B76] font-medium shadow-2xs">
          Cargando información de cartera...
        </div>
      ) : (
        <>
          {activeTab === 'ANTIGUEDAD' && antiguedadData && (
            <AntiguedadTab
              data={antiguedadData}
              moneda={moneda}
              filtros={filtrosAntiguedad}
              onFilterChange={setFiltrosAntiguedad}
              onSelectClienteParaEstadoCuenta={handleSelectClienteEstadoCuenta}
            />
          )}

          {activeTab === 'ESTADO_CUENTA' && (
            <EstadoCuentaTab
              clientes={clientesLista}
              clienteInicialId={selectedClienteParaEstadoCuenta}
              moneda={moneda}
            />
          )}

          {activeTab === 'RECIBOS' && (
            <RecibosCajaTab
              {...({
                clientes: clientesLista,
                moneda,
                tipoCambioBcn,
                onDataChanged: handleDataChanged,
              } as any)}
            />
          )}

          {activeTab === 'ARREGLOS' && (
            <ArreglosPagoTab
              {...({
                clientes: clientesLista,
                moneda,
                tipoCambioBcn,
                onDataChanged: handleDataChanged,
              } as any)}
            />
          )}

          {activeTab === 'NOTAS' && (
            <NotasDebitoCreditoTab
              {...({
                clientes: clientesLista,
                moneda,
                tipoCambioBcn,
                onDataChanged: handleDataChanged,
              } as any)}
            />
          )}

          {activeTab === 'CONFIG' && (
            <ConfiguracionTab
              tipoCambioBcn={tipoCambioBcn}
              onTasaActualizada={handleRefreshAll}
            />
          )}
        </>
      )}
    </div>
  );
};
