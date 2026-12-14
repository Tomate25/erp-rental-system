import React, { useState, useEffect } from 'react';
import { cxcApi } from '../services/cxc.api';
import type { CxcConfig, TramoConfig } from '../types/cxc.types';
import {
  Save,
  CheckCircle2,
  AlertCircle,
  Hash,
  Landmark,
  SlidersHorizontal,
  BookOpen,
  X,
  Loader2,
  RefreshCw,
} from 'lucide-react';

interface ConfiguracionTabProps {
  tipoCambioBcn: number;
  onTasaActualizada: () => void;
}

interface CxcConfigFormState {
  tramosAntiguedadJson: TramoConfig[];
  metodoAmortizacionDefault: string;
  rolAprobacionArreglo: string;
  diasGraciaAlertaMora: number;
  aplicaIvaIntereses: boolean;
  tasaIvaIntereses: number;
  aplicaIvaGastosAdmin: boolean;
  tasaIvaGastosAdmin: number;
  serieReciboPorSucursal: boolean;
  aplicaRetencionImi: boolean;
  tasaRetencionIrDefault: number;
  tasaRetencionImiDefault: number;
  comisionesSoloFacturasPagadas: boolean;
  cuentaMayorClientes: string;
  cuentaAnticiposClientes: string;
  cuentaInteresesMoratorios: string;
  cuentaGastosAdministrativos: string;
  cuentaRetencionIrFavor: string;
  cuentaRetencionImiFavor: string;
}

const normalizeConfig = (raw: any): CxcConfigFormState => ({
  tramosAntiguedadJson: Array.isArray(raw?.tramosAntiguedadJson)
    ? raw.tramosAntiguedadJson
    : [],
  metodoAmortizacionDefault: raw?.metodoAmortizacionDefault || 'CUOTA_NIVELADA',
  rolAprobacionArreglo: raw?.rolAprobacionArreglo || 'GERENTE',
  diasGraciaAlertaMora: Number(raw?.diasGraciaAlertaMora ?? 5),
  aplicaIvaIntereses: Boolean(raw?.aplicaIvaIntereses),
  tasaIvaIntereses: Number(raw?.tasaIvaIntereses ?? 15),
  aplicaIvaGastosAdmin: Boolean(raw?.aplicaIvaGastosAdmin ?? true),
  tasaIvaGastosAdmin: Number(raw?.tasaIvaGastosAdmin ?? 15),
  serieReciboPorSucursal: Boolean(raw?.serieReciboPorSucursal ?? true),
  aplicaRetencionImi: Boolean(raw?.aplicaRetencionImi ?? true),
  tasaRetencionIrDefault: Number(raw?.tasaRetencionIrDefault ?? 2),
  tasaRetencionImiDefault: Number(raw?.tasaRetencionImiDefault ?? 1),
  comisionesSoloFacturasPagadas: Boolean(raw?.comisionesSoloFacturasPagadas ?? true),
  cuentaMayorClientes: raw?.cuentaMayorClientes || '110301',
  cuentaAnticiposClientes: raw?.cuentaAnticiposClientes || '210409',
  cuentaInteresesMoratorios: raw?.cuentaInteresesMoratorios || '410401',
  cuentaGastosAdministrativos: raw?.cuentaGastosAdministrativos || '410401',
  cuentaRetencionIrFavor: raw?.cuentaRetencionIrFavor || '110703',
  cuentaRetencionImiFavor: raw?.cuentaRetencionImiFavor || '110705',
});

export const ConfiguracionTab: React.FC<ConfiguracionTabProps> = ({
  tipoCambioBcn,
  onTasaActualizada,
}) => {
  const [config, setConfig] = useState<CxcConfigFormState | null>(null);
  const [loading, setLoading] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensajeConfig, setMensajeConfig] = useState<{
    tipo: 'ok' | 'error';
    texto: string;
  } | null>(null);

  // Formulario de Tipo de Cambio BCN
  const [fechaTc, setFechaTc] = useState(() => new Date().toISOString().slice(0, 10));
  const [nuevaTasa, setNuevaTasa] = useState(() =>
    tipoCambioBcn > 0 ? tipoCambioBcn.toFixed(4) : '36.6243',
  );
  const [fuenteTc, setFuenteTc] = useState('BCN');
  const [guardandoTc, setGuardandoTc] = useState(false);
  const [mensajeTc, setMensajeTc] = useState<{
    tipo: 'ok' | 'error';
    texto: string;
  } | null>(null);

  // Sincronizar nuevaTasa cuando cambie tipoCambioBcn desde el dashboard
  useEffect(() => {
    if (Number.isFinite(tipoCambioBcn) && tipoCambioBcn > 0) {
      setNuevaTasa(tipoCambioBcn.toFixed(4));
    }
  }, [tipoCambioBcn]);

  useEffect(() => {
    cargarConfiguracion();
  }, []);

  const cargarConfiguracion = async () => {
    setLoading(true);
    setMensajeConfig(null);
    try {
      const data = await cxcApi.getConfiguracion();
      setConfig(normalizeConfig(data));
    } catch (err: any) {
      console.error('Error cargando configuración:', err);
      setMensajeConfig({
        tipo: 'error',
        texto:
          err?.response?.data?.message ||
          'No se pudo cargar la configuración del módulo CxC.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleGuardarConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setGuardando(true);
    setMensajeConfig(null);

    // Payload estrictamente whitelisted conforme a UpdateCxcConfigDto
    const payload: CxcConfigFormState = {
      tramosAntiguedadJson: config.tramosAntiguedadJson,
      metodoAmortizacionDefault: config.metodoAmortizacionDefault,
      rolAprobacionArreglo: config.rolAprobacionArreglo,
      diasGraciaAlertaMora: Math.max(0, Number(config.diasGraciaAlertaMora) || 0),
      aplicaIvaIntereses: Boolean(config.aplicaIvaIntereses),
      tasaIvaIntereses: Math.max(0, Number(config.tasaIvaIntereses) || 0),
      aplicaIvaGastosAdmin: Boolean(config.aplicaIvaGastosAdmin),
      tasaIvaGastosAdmin: Math.max(0, Number(config.tasaIvaGastosAdmin) || 0),
      serieReciboPorSucursal: Boolean(config.serieReciboPorSucursal),
      aplicaRetencionImi: Boolean(config.aplicaRetencionImi),
      tasaRetencionIrDefault: Math.max(0, Number(config.tasaRetencionIrDefault) || 0),
      tasaRetencionImiDefault: Math.max(0, Number(config.tasaRetencionImiDefault) || 0),
      comisionesSoloFacturasPagadas: Boolean(config.comisionesSoloFacturasPagadas),
      cuentaMayorClientes: config.cuentaMayorClientes.trim(),
      cuentaAnticiposClientes: config.cuentaAnticiposClientes.trim(),
      cuentaInteresesMoratorios: config.cuentaInteresesMoratorios.trim(),
      cuentaGastosAdministrativos: config.cuentaGastosAdministrativos.trim(),
      cuentaRetencionIrFavor: config.cuentaRetencionIrFavor.trim(),
      cuentaRetencionImiFavor: config.cuentaRetencionImiFavor.trim(),
    };

    try {
      const updated = await cxcApi.updateConfiguracion(payload as unknown as Partial<CxcConfig>);
      setConfig(normalizeConfig(updated));
      setMensajeConfig({
        tipo: 'ok',
        texto: 'Parámetros de negocio y cuentas contables de CxC actualizados correctamente.',
      });
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setMensajeConfig({
        tipo: 'error',
        texto: Array.isArray(msg)
          ? msg.join('. ')
          : msg || 'Error al guardar la configuración de CxC.',
      });
    } finally {
      setGuardando(false);
    }
  };

  const handleGuardarTc = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensajeTc(null);
    const tasaNum = parseFloat(nuevaTasa);
    if (!Number.isFinite(tasaNum) || tasaNum <= 0) {
      setMensajeTc({
        tipo: 'error',
        texto: 'Ingrese una tasa oficial BCN válida mayor que cero.',
      });
      return;
    }
    if (!fechaTc) {
      setMensajeTc({
        tipo: 'error',
        texto: 'Seleccione la fecha correspondiente a la tasa oficial.',
      });
      return;
    }

    setGuardandoTc(true);
    try {
      await cxcApi.setTipoCambio(fechaTc, tasaNum, fuenteTc.trim() || 'BCN');
      setMensajeTc({
        tipo: 'ok',
        texto: `Tipo de cambio BCN actualizado a C$ ${tasaNum.toFixed(4)} por 1 USD para la fecha ${fechaTc}.`,
      });
      onTasaActualizada();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setMensajeTc({
        tipo: 'error',
        texto: Array.isArray(msg)
          ? msg.join('. ')
          : msg || 'Error al registrar la tasa oficial BCN.',
      });
    } finally {
      setGuardandoTc(false);
    }
  };

  if (loading && !config) {
    return (
      <div className="w-full bg-white rounded-xl border border-[#DCE2EC] py-12 px-4 text-center text-xs text-[#686B76] flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#1D2B4E]" />
        <span>Cargando configuración del módulo CxC...</span>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4">
      {/* SECCIÓN 1: Administración de Tipo de Cambio Oficial BCN */}
      <div className="bg-white rounded-xl border border-[#DCE2EC] overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1D2B4E]">
                Tipo de Cambio Oficial BCN (Banco Central de Nicaragua)
              </h3>
              <p className="text-[11px] text-[#686B76]">
                Paridad cambiaria diaria utilizada para conversiones entre Córdobas (C$) y USD en cartera y penalidades.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FEF0C7]/70 border border-[#FDC62B]/60 text-xs">
            <span className="text-[11px] font-semibold text-[#1D2B4E]">Tasa vigente:</span>
            <span className="font-mono font-bold text-[#1D2B4E] tabular-nums">
              1 USD = C$ {Number(tipoCambioBcn || 0).toFixed(4)}
            </span>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {mensajeTc && (
            <div
              role={mensajeTc.tipo === 'error' ? 'alert' : 'status'}
              className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2.5 ${
                mensajeTc.tipo === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {mensajeTc.tipo === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
                )}
                <span className="font-medium">{mensajeTc.texto}</span>
              </div>
              <button
                type="button"
                onClick={() => setMensajeTc(null)}
                aria-label="Cerrar mensaje de tipo de cambio"
                className="p-1 rounded-lg hover:bg-black/5 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form
            onSubmit={handleGuardarTc}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label
                htmlFor="cxc-tc-fecha"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
              >
                Fecha Oficial
              </label>
              <input
                id="cxc-tc-fecha"
                type="date"
                value={fechaTc}
                onChange={(e) => setFechaTc(e.target.value)}
                required
                className="precision-input py-2 text-xs font-medium tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="cxc-tc-tasa"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
              >
                Tasa Oficial (C$ por 1 USD)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#686B76]">
                  C$
                </span>
                <input
                  id="cxc-tc-tasa"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={nuevaTasa}
                  onChange={(e) => setNuevaTasa(e.target.value)}
                  required
                  className="precision-input py-2 pl-9 pr-3 text-xs font-bold tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="cxc-tc-fuente"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76] mb-1.5"
              >
                Fuente
              </label>
              <input
                id="cxc-tc-fuente"
                type="text"
                value={fuenteTc}
                onChange={(e) => setFuenteTc(e.target.value)}
                placeholder="BCN"
                className="precision-input py-2 text-xs font-medium"
              />
            </div>

            <button
              type="submit"
              disabled={guardandoTc}
              className="btn-precision-tertiary py-2 px-4 text-xs w-full"
            >
              {guardandoTc ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Registrando...
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  Actualizar Tasa BCN
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* AVISO: Centralización de Series y Folios */}
      <div className="bg-[#EEF2F8]/80 px-4 py-3.5 rounded-xl border border-[#DCE2EC] flex items-start sm:items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-[#1D2B4E] text-[#FDC62B] flex items-center justify-center shrink-0">
          <Hash className="w-4 h-4" />
        </div>
        <div className="text-xs leading-relaxed">
          <h4 className="font-semibold text-[#1D2B4E]">
            Numeración Oficial de Recibos, Arreglos y Notas
          </h4>
          <p className="text-[#686B76] mt-0.5">
            Las series y consecutivos de <strong className="text-[#1D2B4E]">Recibos de Caja</strong>,{' '}
            <strong className="text-[#1D2B4E]">Arreglos de Pago</strong>,{' '}
            <strong className="text-[#1D2B4E]">Facturas</strong> y{' '}
            <strong className="text-[#1D2B4E]">Notas</strong> se administran centralizadamente con bloqueo atómico y control de rangos en el módulo{' '}
            <strong className="text-[#1D2B4E]">Series y Folios</strong>.
          </p>
        </div>
      </div>

      {/* SECCIÓN 2: Reglas de Negocio, Impuestos y Cuentas Contables Dinámicas */}
      {!config ? (
        <div className="bg-white rounded-xl border border-[#DCE2EC] p-6 text-center space-y-3">
          {mensajeConfig && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{mensajeConfig.texto}</span>
            </div>
          )}
          <div>
            <button
              type="button"
              onClick={cargarConfiguracion}
              className="btn-precision-outline py-2 px-4 text-xs"
            >
              Reintentar carga de parámetros
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleGuardarConfig}
          className="bg-white rounded-xl border border-[#DCE2EC] overflow-hidden"
        >
          {/* Header Sección 2 */}
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E5E8EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#1D2B4E] text-white flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1D2B4E]">
                  Reglas de Negocio, Impuestos y Catálogo Contable CxC
                </h3>
                <p className="text-[11px] text-[#686B76]">
                  Parámetros dinámicos aplicados por el motor de cartera, cobranza y asientos automáticos BM Construcciones.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={guardando}
              className="btn-precision-primary py-2 px-4 text-xs shrink-0"
            >
              {guardando ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Guardando cambios...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Guardar Parámetros
                </>
              )}
            </button>
          </div>

          <div className="p-5 space-y-6">
            {/* Feedback Inline de Configuración */}
            {mensajeConfig && (
              <div
                role={mensajeConfig.tipo === 'error' ? 'alert' : 'status'}
                className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2.5 ${
                  mensajeConfig.tipo === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {mensajeConfig.tipo === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
                  )}
                  <span className="font-medium">{mensajeConfig.texto}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMensajeConfig(null)}
                  aria-label="Cerrar mensaje de configuración"
                  className="p-1 rounded-lg hover:bg-black/5 transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Subsección 2A: Políticas de Cobranza y Arreglos */}
            <div className="space-y-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                Políticas Operativas y Cobranza
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <label className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] hover:border-[#1D2B4E]/40 transition-colors flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.comisionesSoloFacturasPagadas}
                    onChange={(e) =>
                      setConfig({ ...config, comisionesSoloFacturasPagadas: e.target.checked })
                    }
                    className="mt-0.5 w-4 h-4 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                  />
                  <div>
                    <span className="font-semibold text-[#1D2B4E] block">
                      Liquidar comisiones solo sobre facturas efectivamente cobradas
                    </span>
                    <span className="text-[11px] text-[#686B76] mt-0.5 block leading-relaxed">
                      Los asesores devengan comisión únicamente cuando el cliente cancela mediante Recibo de Caja.
                    </span>
                  </div>
                </label>

                <label className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] hover:border-[#1D2B4E]/40 transition-colors flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.serieReciboPorSucursal}
                    onChange={(e) =>
                      setConfig({ ...config, serieReciboPorSucursal: e.target.checked })
                    }
                    className="mt-0.5 w-4 h-4 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                  />
                  <div>
                    <span className="font-semibold text-[#1D2B4E] block">
                      Mantener serie de Recibos de Caja independiente por sucursal
                    </span>
                    <span className="text-[11px] text-[#686B76] mt-0.5 block leading-relaxed">
                      Asigna consecutivo según la sucursal emisora configurada en Series y Folios.
                    </span>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-1.5">
                  <label
                    htmlFor="cfg-dias-gracia"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76]"
                  >
                    Días de Gracia Alerta Mora
                  </label>
                  <input
                    id="cfg-dias-gracia"
                    type="number"
                    min="0"
                    value={config.diasGraciaAlertaMora}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        diasGraciaAlertaMora: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="precision-input py-2 px-3 text-xs font-semibold bg-white tabular-nums"
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-1.5">
                  <label
                    htmlFor="cfg-rol-aprobacion"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76]"
                  >
                    Rol Mínimo Aprobación ARR
                  </label>
                  <select
                    id="cfg-rol-aprobacion"
                    value={config.rolAprobacionArreglo}
                    onChange={(e) =>
                      setConfig({ ...config, rolAprobacionArreglo: e.target.value })
                    }
                    className="precision-input py-2 px-3 text-xs font-semibold bg-white"
                  >
                    <option value="GERENTE">Gerencia General (GERENTE)</option>
                    <option value="ADMIN">Administrador de Sistema (ADMIN)</option>
                    <option value="CONTABILIDAD">Contabilidad Principal (CONTABILIDAD)</option>
                  </select>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-1.5">
                  <label
                    htmlFor="cfg-metodo-amort"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#686B76]"
                  >
                    Amortización por Defecto
                  </label>
                  <select
                    id="cfg-metodo-amort"
                    value={config.metodoAmortizacionDefault}
                    onChange={(e) =>
                      setConfig({ ...config, metodoAmortizacionDefault: e.target.value })
                    }
                    className="precision-input py-2 px-3 text-xs font-semibold bg-white"
                  >
                    <option value="CUOTA_NIVELADA">Cuota Nivelada (Francés)</option>
                    <option value="CAPITAL_CONSTANTE">Capital Constante (Alemán)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Subsección 2B: Impuestos (IVA) y Retenciones Fiscales */}
            <div className="pt-4 border-t border-[#E5E8EE] space-y-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                Impuestos y Retenciones (DGI / Alcaldías)
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {/* IVA Intereses */}
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.aplicaIvaIntereses}
                      onChange={(e) =>
                        setConfig({ ...config, aplicaIvaIntereses: e.target.checked })
                      }
                      className="mt-0.5 w-4 h-4 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                    />
                    <div>
                      <span className="font-semibold text-[#1D2B4E] block">
                        IVA sobre intereses en arreglos
                      </span>
                      <span className="text-[11px] text-[#686B76] block mt-0.5">
                        Grava intereses moratorios generados en acuerdos.
                      </span>
                    </div>
                  </label>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E5E8EE]">
                    <label htmlFor="cfg-tasa-iva-int" className="text-[11px] text-[#686B76]">
                      Tasa IVA (%)
                    </label>
                    <input
                      id="cfg-tasa-iva-int"
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={!config.aplicaIvaIntereses}
                      value={config.tasaIvaIntereses}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          tasaIvaIntereses: Math.max(0, parseFloat(e.target.value) || 0),
                        })
                      }
                      className="precision-input py-1.5 px-2.5 text-xs font-semibold bg-white w-24 text-right tabular-nums"
                    />
                  </div>
                </div>

                {/* IVA Gastos Admin */}
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.aplicaIvaGastosAdmin}
                      onChange={(e) =>
                        setConfig({ ...config, aplicaIvaGastosAdmin: e.target.checked })
                      }
                      className="mt-0.5 w-4 h-4 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                    />
                    <div>
                      <span className="font-semibold text-[#1D2B4E] block">
                        IVA sobre gastos administrativos
                      </span>
                      <span className="text-[11px] text-[#686B76] block mt-0.5">
                        Grava honorarios de gestión y cobranza.
                      </span>
                    </div>
                  </label>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E5E8EE]">
                    <label htmlFor="cfg-tasa-iva-gastos" className="text-[11px] text-[#686B76]">
                      Tasa IVA (%)
                    </label>
                    <input
                      id="cfg-tasa-iva-gastos"
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={!config.aplicaIvaGastosAdmin}
                      value={config.tasaIvaGastosAdmin}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          tasaIvaGastosAdmin: Math.max(0, parseFloat(e.target.value) || 0),
                        })
                      }
                      className="precision-input py-1.5 px-2.5 text-xs font-semibold bg-white w-24 text-right tabular-nums"
                    />
                  </div>
                </div>

                {/* Retenciones IR / IMI */}
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.aplicaRetencionImi}
                      onChange={(e) =>
                        setConfig({ ...config, aplicaRetencionImi: e.target.checked })
                      }
                      className="mt-0.5 w-4 h-4 rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B]"
                    />
                    <div>
                      <span className="font-semibold text-[#1D2B4E] block">
                        Habilitar Retención Municipal IMI
                      </span>
                      <span className="text-[11px] text-[#686B76] block mt-0.5">
                        Imputa retención municipal en Recibos de Caja.
                      </span>
                    </div>
                  </label>
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#E5E8EE]">
                    <div>
                      <label htmlFor="cfg-tasa-ir" className="block text-[10px] text-[#686B76] mb-0.5">
                        IR Default (%)
                      </label>
                      <input
                        id="cfg-tasa-ir"
                        type="number"
                        step="0.01"
                        min="0"
                        value={config.tasaRetencionIrDefault}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            tasaRetencionIrDefault: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="precision-input py-1.5 px-2 text-xs font-semibold bg-white text-right tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="cfg-tasa-imi" className="block text-[10px] text-[#686B76] mb-0.5">
                        IMI Default (%)
                      </label>
                      <input
                        id="cfg-tasa-imi"
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={!config.aplicaRetencionImi}
                        value={config.tasaRetencionImiDefault}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            tasaRetencionImiDefault: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="precision-input py-1.5 px-2 text-xs font-semibold bg-white text-right tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Subsección 2C: Cuentas Contables Dinámicas (Catálogo BM) */}
            <div className="pt-4 border-t border-[#E5E8EE] space-y-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#1D2B4E]" />
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D2B4E]">
                    Cuentas Contables Dinámicas (Catálogo Contable BM)
                  </h4>
                  <p className="text-[11px] text-[#686B76]">
                    Códigos de cuenta utilizados automáticamente en los asientos de recibos, retenciones, anticipos y arreglos de pago.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                  <label
                    htmlFor="cta-mayor-clientes"
                    className="block text-[11px] font-semibold text-[#1D2B4E] mb-1"
                  >
                    Mayor Clientes (Control Cartera)
                  </label>
                  <input
                    id="cta-mayor-clientes"
                    type="text"
                    value={config.cuentaMayorClientes}
                    onChange={(e) =>
                      setConfig({ ...config, cuentaMayorClientes: e.target.value })
                    }
                    placeholder="110301"
                    className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                  <label
                    htmlFor="cta-anticipos"
                    className="block text-[11px] font-semibold text-[#1D2B4E] mb-1"
                  >
                    Anticipos de Clientes
                  </label>
                  <input
                    id="cta-anticipos"
                    type="text"
                    value={config.cuentaAnticiposClientes}
                    onChange={(e) =>
                      setConfig({ ...config, cuentaAnticiposClientes: e.target.value })
                    }
                    placeholder="210409"
                    className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                  <label
                    htmlFor="cta-intereses"
                    className="block text-[11px] font-semibold text-[#1D2B4E] mb-1"
                  >
                    Intereses Moratorios
                  </label>
                  <input
                    id="cta-intereses"
                    type="text"
                    value={config.cuentaInteresesMoratorios}
                    onChange={(e) =>
                      setConfig({ ...config, cuentaInteresesMoratorios: e.target.value })
                    }
                    placeholder="410401"
                    className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                  <label
                    htmlFor="cta-gastos-admin"
                    className="block text-[11px] font-semibold text-[#1D2B4E] mb-1"
                  >
                    Gastos Administrativos (ARR)
                  </label>
                  <input
                    id="cta-gastos-admin"
                    type="text"
                    value={config.cuentaGastosAdministrativos}
                    onChange={(e) =>
                      setConfig({ ...config, cuentaGastosAdministrativos: e.target.value })
                    }
                    placeholder="410401"
                    className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                  <label
                    htmlFor="cta-retencion-ir"
                    className="block text-[11px] font-semibold text-[#1D2B4E] mb-1"
                  >
                    Retención IR a Favor (DGI)
                  </label>
                  <input
                    id="cta-retencion-ir"
                    type="text"
                    value={config.cuentaRetencionIrFavor}
                    onChange={(e) =>
                      setConfig({ ...config, cuentaRetencionIrFavor: e.target.value })
                    }
                    placeholder="110703"
                    className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
                  <label
                    htmlFor="cta-retencion-imi"
                    className="block text-[11px] font-semibold text-[#1D2B4E] mb-1"
                  >
                    Retención IMI a Favor (Alcaldía)
                  </label>
                  <input
                    id="cta-retencion-imi"
                    type="text"
                    value={config.cuentaRetencionImiFavor}
                    onChange={(e) =>
                      setConfig({ ...config, cuentaRetencionImiFavor: e.target.value })
                    }
                    placeholder="110705"
                    className="precision-input py-2 px-3 text-xs font-mono font-semibold bg-white"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Footer móvil / refuerzo de guardado */}
          <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E5E8EE] flex items-center justify-end">
            <button
              type="submit"
              disabled={guardando}
              className="btn-precision-primary py-2 px-5 text-xs w-full sm:w-auto"
            >
              {guardando ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Guardando cambios...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Guardar Parámetros
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
