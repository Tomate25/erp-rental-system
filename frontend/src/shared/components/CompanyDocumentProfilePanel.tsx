import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  AlertTriangle,
  RefreshCw,
  FileText,
  MapPin,
  Phone,
  Mail,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import {
  getCompanyProfile,
  updateCompanyProfile,
  type CompanyDocumentProfile,
} from '../services/company.api';
import { serverErrorMessage } from '../utils/errors';

interface CompanyDocumentProfilePanelProps {
  readOnly?: boolean;
}

export const CompanyDocumentProfilePanel: React.FC<CompanyDocumentProfilePanelProps> = ({
  readOnly = false,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [nombre, setNombre] = useState('');
  const [rfc, setRfc] = useState('');
  const [direccion, setDireccion] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');
  const [sitioWeb, setSitioWeb] = useState('');
  const [eslogan, setEslogan] = useState('');
  const [representanteLegal, setRepresentanteLegal] = useState('');
  const [licenciaMti, setLicenciaMti] = useState('');
  const [notaPieDocumento, setNotaPieDocumento] = useState('');
  const [horasPromedioJornada, setHorasPromedioJornada] = useState<string>('8');
  const [toleranciaAtrasoMinutos, setToleranciaAtrasoMinutos] = useState<string>('30');
  const [modoCalculoHorasExtra, setModoCalculoHorasExtra] = useState<'HOROMETRO_O_RELOJ' | 'MAYOR_HOROMETRO_RELOJ' | 'SOLO_RELOJ'>('HOROMETRO_O_RELOJ');
  const [actualizarSucursalCentral, setActualizarSucursalCentral] = useState(true);
  const [sucursalInfo, setSucursalInfo] = useState<CompanyDocumentProfile['sucursalCentral']>(null);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getCompanyProfile({ force: true });
      if (data) {
        setNombre(data.nombre || '');
        setRfc(data.rfc || '');
        setDireccion(data.direccion || '');
        setTelefono(data.telefono || '');
        setEmail(data.email || '');
        setSitioWeb(data.sitioWeb || '');
        setEslogan(data.eslogan || '');
        setRepresentanteLegal(data.representanteLegal || '');
        setLicenciaMti(data.licenciaMti || '');
        setNotaPieDocumento(data.notaPieDocumento || '');
        setHorasPromedioJornada(String(data.horasPromedioJornada ?? 8));
        setToleranciaAtrasoMinutos(String(data.toleranciaAtrasoMinutos ?? 30));
        setModoCalculoHorasExtra(data.modoCalculoHorasExtra || 'HOROMETRO_O_RELOJ');
        setSucursalInfo(data.sucursalCentral ?? null);
      }
    } catch (err: unknown) {
      setError(serverErrorMessage(err, 'No se pudo cargar la información global de la empresa.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setError(null);
    setSuccessMsg(null);

    if (!nombre.trim() || !rfc.trim() || !email.trim()) {
      setError('Nombre de empresa, RUC y correo oficial son obligatorios.');
      return;
    }

    setSaving(true);
    try {
      const res = await updateCompanyProfile({
        nombre: nombre.trim(),
        rfc: rfc.trim(),
        email: email.trim(),
        direccion: direccion.trim() || null,
        telefono: telefono.trim() || null,
        sitioWeb: sitioWeb.trim() || null,
        eslogan: eslogan.trim() || null,
        representanteLegal: representanteLegal.trim() || null,
        licenciaMti: licenciaMti.trim() || null,
        notaPieDocumento: notaPieDocumento.trim() || null,
        actualizarSucursalCentral,
        horasPromedioJornada: Math.max(1, Math.min(24, Number(horasPromedioJornada) || 8)),
        toleranciaAtrasoMinutos: Math.max(0, Math.min(240, Math.round(Number(toleranciaAtrasoMinutos) || 0))),
        modoCalculoHorasExtra,
      });
      setSucursalInfo(res.data.sucursalCentral ?? null);
      setSuccessMsg(
        'Información global guardada. Todas las cotizaciones (internas y públicas), contratos, facturas, recibos, actas y estados de cuenta ahora mostrarán estos datos.',
      );
    } catch (err: unknown) {
      setError(
        serverErrorMessage(
          err,
          'No se pudo guardar la información de la empresa. Verifica que tengas rol ADMIN o GERENTE.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center flex flex-col items-center justify-center">
        <RefreshCw className="w-5 h-5 text-slate-500 animate-spin mb-2" />
        <p className="text-xs text-slate-600 font-medium">
          Cargando información global de documentos...
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 font-sans">
      {/* Formulario principal */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#1B1D22] text-white flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Información Global de Documentos
              </h3>
              <p className="text-[11px] text-slate-500">
                Un solo cambio actualiza encabezados y pies de Cotizaciones, Contratos, Facturas, Recibos, Actas y Estados de Cuenta.
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Nombre / Razón Social *
              </label>
              <input
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                disabled={readOnly || saving}
                placeholder="Ej. BM Construcciones"
                required
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                RUC / Identificación Fiscal *
              </label>
              <input
                type="text"
                value={rfc}
                onChange={(e) => setRfc(e.target.value)}
                disabled={readOnly || saving}
                placeholder="Ej. J0310000123456"
                required
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              Dirección Oficial (aparece en todos los documentos)
            </label>
            <textarea
              rows={2}
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              disabled={readOnly || saving}
              placeholder="Ej. Km 10.5 Carretera a Masaya, de la gasolinera UNO 150mts al suroeste — Managua, Nicaragua"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Teléfono(s) / PBX / Celulares
              </label>
              <input
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                disabled={readOnly || saving}
                placeholder="Ej. (505) 8657-9832 / 8522-7626"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Correo Electrónico Oficial *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={readOnly || saving}
                placeholder="Ej. ventas@bmconstrucciones.com"
                required
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Sitio Web (Opcional)
              </label>
              <input
                type="text"
                value={sitioWeb}
                onChange={(e) => setSitioWeb(e.target.value)}
                disabled={readOnly || saving}
                placeholder="Ej. www.bmconstrucciones.com"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Licencia MTI / Registro (Opcional)
              </label>
              <input
                type="text"
                value={licenciaMti}
                onChange={(e) => setLicenciaMti(e.target.value)}
                disabled={readOnly || saving}
                placeholder="Ej. LIC. MTI 6985"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Representante / Ingeniero en Actas (Opcional)
              </label>
              <input
                type="text"
                value={representanteLegal}
                onChange={(e) => setRepresentanteLegal(e.target.value)}
                disabled={readOnly || saving}
                placeholder="Ej. Bismarck Murillo Montes — INGENIERO CONTRATISTA"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Eslogan / Giro Comercial (Opcional)
              </label>
              <input
                type="text"
                value={eslogan}
                onChange={(e) => setEslogan(e.target.value)}
                disabled={readOnly || saving}
                placeholder="Ej. DISEÑO, CONSTRUCCIÓN, RENTA DE EQUIPOS MENORES"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              Nota global al pie de cotizaciones (Opcional)
            </label>
            <textarea
              rows={2}
              value={notaPieDocumento}
              onChange={(e) => setNotaPieDocumento(e.target.value)}
              disabled={readOnly || saving}
              placeholder="Ej. Todos los equipos se entregan revisados en planta. Para consultas comuníquese con nuestro departamento comercial."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-50"
            />
          </div>

          {/* Parámetros globales de control de horas y sobretiempo */}
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] space-y-3">
            <div>
              <h4 className="text-xs font-extrabold text-[#1D2B4E]">
                Política de Control de Horas y Sobretiempo (Maquinaria por Hora)
              </h4>
              <p className="text-[11px] text-[#6E6E6E] mt-0.5">
                Define el promedio de horas por jornada y la tolerancia antes de generar cargo de horas extra al retornar un equipo.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Promedio horas / jornada
                </label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  step="0.5"
                  value={horasPromedioJornada}
                  onChange={(e) => setHorasPromedioJornada(e.target.value)}
                  disabled={readOnly || saving}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-[#1D2B4E] disabled:bg-slate-50"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Tolerancia de gracia (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  step={5}
                  value={toleranciaAtrasoMinutos}
                  onChange={(e) => setToleranciaAtrasoMinutos(e.target.value)}
                  disabled={readOnly || saving}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-[#1D2B4E] disabled:bg-slate-50"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Base de cálculo (Equipos por Hora)
                </label>
                <select
                  value={modoCalculoHorasExtra}
                  onChange={(e) => setModoCalculoHorasExtra(e.target.value as any)}
                  disabled={readOnly || saving}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#1D2B4E] disabled:bg-slate-50"
                >
                  <option value="HOROMETRO_O_RELOJ">Horómetro (o reloj si no tiene)</option>
                  <option value="MAYOR_HOROMETRO_RELOJ">Mayor entre horómetro y reloj</option>
                  <option value="SOLO_RELOJ">Solo reloj (entrega obra → retorno)</option>
                </select>
              </div>
            </div>
          </div>

          {sucursalInfo && (
            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={actualizarSucursalCentral}
                onChange={(e) => setActualizarSucursalCentral(e.target.checked)}
                disabled={readOnly || saving}
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-0"
              />
              <div className="text-[11px] text-slate-700">
                <span className="font-semibold text-slate-900 block">
                  Sincronizar también en {sucursalInfo.nombre} ({sucursalInfo.codigo})
                </span>
                <span className="text-slate-500">
                  Actualiza automáticamente la dirección y teléfono de la sucursal principal.
                </span>
              </div>
            </label>
          )}
        </div>

        {!readOnly && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={loadProfile}
              disabled={saving}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 rounded-lg border border-slate-300 cursor-pointer"
            >
              Recargar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#1B1D22] hover:bg-slate-800 text-white text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Guardar Cambios Globales</span>
                </>
              )}
            </button>
          </div>
        )}
      </form>

      {/* Vista Previa en Vivo */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <FileText className="w-4 h-4 text-slate-700" />
            <div>
              <h4 className="text-xs font-bold text-slate-900">
                Vista previa en documentos oficiales
              </h4>
              <p className="text-[11px] text-slate-500">
                Así saldrá el membrete en Cotizaciones, Contratos, Facturas y Recibos.
              </p>
            </div>
          </div>

          <div className="border-2 border-slate-200 rounded-lg p-4 bg-white space-y-3 shadow-2xs">
            <div className="flex justify-between items-start border-b-2 border-slate-900 pb-3 gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-black text-slate-900 uppercase tracking-tight">
                  {nombre.trim() || 'Nombre de Empresa'}
                </p>
                {direccion.trim() && (
                  <p className="text-[11px] text-slate-600 flex items-start gap-1">
                    <MapPin className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                    <span>{direccion.trim()}</span>
                  </p>
                )}
                {(telefono.trim() || rfc.trim()) && (
                  <p className="text-[11px] text-slate-600 flex items-center gap-1 flex-wrap">
                    <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>
                      {[
                        telefono.trim() ? `Tel.: ${telefono.trim()}` : '',
                        rfc.trim() ? `RUC: ${rfc.trim()}` : '',
                      ]
                        .filter(Boolean)
                        .join(' | ')}
                    </span>
                  </p>
                )}
                {(email.trim() || sitioWeb.trim()) && (
                  <p className="text-[11px] text-slate-600 flex items-center gap-1 flex-wrap">
                    {email.trim() ? (
                      <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                    ) : (
                      <Globe className="w-3 h-3 text-slate-400 shrink-0" />
                    )}
                    <span>
                      {[email.trim(), sitioWeb.trim()].filter(Boolean).join(' | ')}
                    </span>
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <span className="inline-block px-2 py-0.5 bg-slate-900 text-white text-[9px] font-black uppercase rounded-xs">
                  COTIZACIÓN / FACTURA
                </span>
                <p className="text-xs font-mono font-black text-slate-900 mt-1">N.º 10046</p>
              </div>
            </div>

            {(eslogan.trim() || representanteLegal.trim() || licenciaMti.trim()) && (
              <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5 text-center space-y-0.5">
                <p className="text-[10px] font-bold uppercase text-slate-500">
                  Encabezado en Actas de Entrega / Recepción
                </p>
                {eslogan.trim() && (
                  <p className="text-[10px] font-bold uppercase text-slate-800">{eslogan.trim()}</p>
                )}
                {representanteLegal.trim() && (
                  <p className="text-[11px] font-semibold text-slate-900">
                    {representanteLegal.trim()}
                  </p>
                )}
                {licenciaMti.trim() && (
                  <p className="text-[10px] text-slate-600">{licenciaMti.trim()}</p>
                )}
              </div>
            )}

            {notaPieDocumento.trim() && (
              <div className="border-t border-slate-200 pt-2 text-[10px] text-slate-500 whitespace-pre-wrap">
                <span className="font-semibold text-slate-700">Pie global: </span>
                {notaPieDocumento.trim()}
              </div>
            )}
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <p className="font-semibold text-slate-900">Documentos que se actualizan automáticamente:</p>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>Cotizaciones (formato oficial imprimible y enlace público para clientes)</li>
              <li>Contratos de arrendamiento</li>
              <li>Facturas fiscales y Recibos de caja</li>
              <li>Actas de Entrega y Actas de Recepción/Retorno</li>
              <li>Estados de Cuenta (Excel y PDF)</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
