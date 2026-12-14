import React, { useState, useEffect } from 'react';
import {
  X,
  Building2,
  Phone,
  CreditCard,
  AlertCircle,
  Save,
  Plus,
} from 'lucide-react';
import type { Provider, CreateProviderPayload, TipoProveedor } from '../types/provider.types';
import { createProvider, updateProvider } from '../services/providers.api';

interface ProviderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  providerToEdit?: Provider | null;
}

const buildInitialFormData = (provider?: Provider | null): CreateProviderPayload => ({
  nombre: provider?.nombre || '',
  razonSocial: provider?.razonSocial || '',
  identificacion: provider?.identificacion || '',
  telefono: provider?.telefono || '',
  email: provider?.email || '',
  direccion: provider?.direccion || '',
  contacto: provider?.contacto || '',
  tipo: provider?.tipo || 'MAQUINARIA_EXTERNA',
  condicionPago: provider?.condicionPago || 'CONTADO',
  plazoCreditoDias: provider?.plazoCreditoDias || 0,
  notas: provider?.notas || '',
  activo: provider?.activo ?? true,
});

const inputClass =
  'w-full px-3 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs sm:text-sm text-[#1D2B4E] placeholder-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all';

const labelClass = 'block text-xs font-semibold text-[#1D2B4E] mb-1';

export const ProviderModal: React.FC<ProviderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  providerToEdit,
}) => {
  const isEditing = Boolean(providerToEdit);

  const [formData, setFormData] = useState<CreateProviderPayload>(() =>
    buildInitialFormData(providerToEdit),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFormData(buildInitialFormData(providerToEdit));
      setError(null);
    }
  }, [isOpen, providerToEdit]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, saving]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nombre.trim()) {
      setError('El nombre comercial del proveedor es requerido.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const payload: CreateProviderPayload = {
        ...formData,
        plazoCreditoDias:
          formData.condicionPago === 'CREDITO' ? Number(formData.plazoCreditoDias || 0) : 0,
      };
      if (isEditing && providerToEdit) {
        await updateProvider(providerToEdit.id, payload);
      } else {
        await createProvider(payload);
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Error al guardar el proveedor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/50 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="provider-modal-title"
    >
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#DCE2EC] shadow-xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header unificado BM */}
        <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E5E8EE] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D2B4E] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-[#FDC62B]" />
            </div>
            <div className="min-w-0">
              <h2
                id="provider-modal-title"
                className="text-sm sm:text-base font-bold text-[#1D2B4E] truncate"
              >
                {isEditing ? 'Editar Proveedor' : 'Registrar Nuevo Proveedor'}
              </h2>
              <p className="text-xs text-[#686B76] truncate">
                Gestión de proveedores de maquinaria externa, insumos y servicios de taller
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar modal"
            className="p-1.5 text-[#686B76] hover:text-[#1D2B4E] hover:bg-[#EEF2F8] rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Formulario con scroll interno */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Sección 1: Identidad Fiscal */}
            <section className="rounded-xl border border-[#E5E8EE] bg-white p-4 space-y-3.5">
              <div className="flex items-center gap-2 pb-2 border-b border-[#E5E8EE]">
                <Building2 className="w-3.5 h-3.5 text-[#1D2B4E]" />
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Identidad Fiscal
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label htmlFor="provider-nombre" className={labelClass}>
                    Nombre Comercial <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="provider-nombre"
                    type="text"
                    required
                    value={formData.nombre}
                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                    placeholder="Ej. Maquinter S.A., Ferretería Jenny, Taller El Amigo"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="provider-razon" className={labelClass}>
                    Razón Social
                  </label>
                  <input
                    id="provider-razon"
                    type="text"
                    value={formData.razonSocial || ''}
                    onChange={(e) => setFormData({ ...formData, razonSocial: e.target.value })}
                    placeholder="Ej. Maquinarias Internacionales S.A."
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="provider-ruc" className={labelClass}>
                    Identificación Fiscal (RUC o Cédula)
                  </label>
                  <input
                    id="provider-ruc"
                    type="text"
                    value={formData.identificacion || ''}
                    onChange={(e) => setFormData({ ...formData, identificacion: e.target.value })}
                    placeholder="Ej. J0310000123456"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="provider-tipo" className={labelClass}>
                    Tipo de Proveedor <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="provider-tipo"
                    value={formData.tipo}
                    onChange={(e) =>
                      setFormData({ ...formData, tipo: e.target.value as TipoProveedor })
                    }
                    className={inputClass}
                  >
                    <option value="MAQUINARIA_EXTERNA">
                      Maquinaria Externa (Subalquiler / Préstamo)
                    </option>
                    <option value="INSUMOS_Y_REPUESTOS">
                      Insumos y Repuestos (Aceites, filtros, partes)
                    </option>
                    <option value="SERVICIOS_TALLER">
                      Servicios de Taller (Torno, mecánica externa)
                    </option>
                    <option value="GENERAL">General / Varios</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Sección 2: Contacto y Ubicación */}
            <section className="rounded-xl border border-[#E5E8EE] bg-white p-4 space-y-3.5">
              <div className="flex items-center gap-2 pb-2 border-b border-[#E5E8EE]">
                <Phone className="w-3.5 h-3.5 text-[#1D2B4E]" />
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Contacto y Ubicación
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label htmlFor="provider-contacto" className={labelClass}>
                    Persona de Contacto
                  </label>
                  <input
                    id="provider-contacto"
                    type="text"
                    value={formData.contacto || ''}
                    onChange={(e) => setFormData({ ...formData, contacto: e.target.value })}
                    placeholder="Ej. Ing. Carlos Mendoza"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="provider-telefono" className={labelClass}>
                    Teléfono de Contacto
                  </label>
                  <input
                    id="provider-telefono"
                    type="text"
                    value={formData.telefono || ''}
                    onChange={(e) => setFormData({ ...formData, telefono: e.target.value })}
                    placeholder="Ej. 8888-8888 / 2222-2222"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="provider-email" className={labelClass}>
                    Correo Electrónico
                  </label>
                  <input
                    id="provider-email"
                    type="email"
                    value={formData.email || ''}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="ventas@proveedor.com"
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="provider-direccion" className={labelClass}>
                    Dirección Física
                  </label>
                  <input
                    id="provider-direccion"
                    type="text"
                    value={formData.direccion || ''}
                    onChange={(e) => setFormData({ ...formData, direccion: e.target.value })}
                    placeholder="Ej. Km 7.5 Carretera Norte, Managua"
                    className={inputClass}
                  />
                </div>
              </div>
            </section>

            {/* Sección 3: Condiciones Comerciales y Notas */}
            <section className="rounded-xl border border-[#E5E8EE] bg-white p-4 space-y-3.5">
              <div className="flex items-center gap-2 pb-2 border-b border-[#E5E8EE]">
                <CreditCard className="w-3.5 h-3.5 text-[#1D2B4E]" />
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76]">
                  Condiciones Comerciales y Notas
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="provider-condicion" className={labelClass}>
                    Condición de Pago
                  </label>
                  <select
                    id="provider-condicion"
                    value={formData.condicionPago || 'CONTADO'}
                    onChange={(e) => setFormData({ ...formData, condicionPago: e.target.value })}
                    className={inputClass}
                  >
                    <option value="CONTADO">Contado</option>
                    <option value="CREDITO">Crédito</option>
                  </select>
                </div>

                {formData.condicionPago === 'CREDITO' && (
                  <div>
                    <label htmlFor="provider-plazo" className={labelClass}>
                      Plazo de Crédito (Días)
                    </label>
                    <input
                      id="provider-plazo"
                      type="number"
                      min="0"
                      value={formData.plazoCreditoDias || 0}
                      onChange={(e) =>
                        setFormData({ ...formData, plazoCreditoDias: Number(e.target.value) })
                      }
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label htmlFor="provider-notas" className={labelClass}>
                    Notas / Observaciones
                  </label>
                  <textarea
                    id="provider-notas"
                    rows={2}
                    value={formData.notas || ''}
                    onChange={(e) => setFormData({ ...formData, notas: e.target.value })}
                    placeholder="Condiciones comerciales especiales, cuentas bancarias, horarios de entrega..."
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2 pt-1">
                  <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC] cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={Boolean(formData.activo)}
                        onChange={(e) => setFormData({ ...formData, activo: e.target.checked })}
                        className="rounded border-[#DCE2EC] text-[#1D2B4E] focus:ring-[#FDC62B] w-4 h-4"
                      />
                      <span className="text-xs font-semibold text-[#1D2B4E]">
                        Proveedor Activo en el Sistema
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        formData.activo
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-white text-[#686B76] border-[#DCE2EC]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          formData.activo ? 'bg-emerald-500' : 'bg-[#94A3B8]'
                        }`}
                        aria-hidden="true"
                      />
                      {formData.activo ? 'Activo' : 'Inactivo'}
                    </span>
                  </label>
                </div>
              </div>
            </section>
          </div>

          {/* Footer fijo */}
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E5E8EE] flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#1D2B4E] bg-white hover:bg-[#F4F6F9] border border-[#DCE2EC] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#1D2B4E] hover:bg-[#14203C] active:bg-[#0F182E] rounded-xl transition-colors shadow-xs cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isEditing ? (
                <Save className="w-4 h-4 text-[#FDC62B]" />
              ) : (
                <Plus className="w-4 h-4 text-[#FDC62B]" />
              )}
              {saving ? 'Guardando...' : isEditing ? 'Guardar Cambios' : 'Registrar Proveedor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
