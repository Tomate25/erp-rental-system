import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { clientSchema } from '../validators/client.validator';
import type { ClientFormValues } from '../validators/client.validator';
import type { Client } from '../types/client.types';
import {
  createClient,
  updateClient,
  getClientAdvisors,
  type ClientAdvisorOption,
} from '../services/clients.api';
import { getStoredUser } from '../../../shared/utils/auth-storage';
import { AlertTriangle } from 'lucide-react';

interface ClientFormProps {
  initialData?: Client | null;
  onCancel: () => void;
  onSubmitSuccess: () => void;
}

// Máscara inteligente para Cédula y RUC de Nicaragua (Ej. 001-111286-0060S)
const formatCedulaOrRuc = (val: string): string => {
  if (!val) return '';
  // Extraer únicamente alfanuméricos en mayúsculas
  const clean = val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  
  if (clean.length < 3) {
    return clean;
  }
  if (clean.length === 3) {
    return `${clean}-`;
  }
  if (clean.length < 9) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  if (clean.length === 9) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}-`;
  }
  
  const part1 = clean.slice(0, 3);
  const part2 = clean.slice(3, 9);
  const part3 = clean.slice(9, 14); // Máximo 5 caracteres finales (4 números + 1 letra)
  return `${part1}-${part2}-${part3}`;
};

export const ClientForm: React.FC<ClientFormProps> = ({ initialData, onCancel, onSubmitSuccess }) => {
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [advisors, setAdvisors] = useState<ClientAdvisorOption[]>([]);

  const isEditMode = !!initialData;
  const currentUser = useMemo(() => getStoredUser<any>(), []);
  const currentUserFullName = useMemo(
    () => `${currentUser?.nombre || ''} ${currentUser?.apellido || ''}`.trim(),
    [currentUser],
  );
  const currentUserRoles: string[] = useMemo(
    () =>
      (currentUser?.roles || []).map((r: any) =>
        String(typeof r === 'string' ? r : r?.nombre || r?.rol?.nombre || '').toUpperCase(),
      ),
    [currentUser],
  );
  const canReassignSeller =
    currentUserRoles.includes('ADMIN') || currentUserRoles.includes('GERENTE');

  const defaultVendedorId = isEditMode
    ? initialData?.vendedorId || initialData?.vendedorAsignado?.id || ''
    : currentUser?.id || '';
  const defaultVendedorName = isEditMode
    ? initialData?.vendedor ||
      (initialData?.vendedorAsignado
        ? `${initialData.vendedorAsignado.nombre} ${initialData.vendedorAsignado.apellido}`.trim()
        : '')
    : currentUserFullName;

  useEffect(() => {
    let active = true;
    getClientAdvisors()
      .then((list) => {
        if (active) setAdvisors(list);
      })
      .catch(() => {
        // Fallback silencioso: el selector mantiene al usuario actual
      });
    return () => {
      active = false;
    };
  }, []);

  const advisorOptions = useMemo(() => {
    const map = new Map<string, ClientAdvisorOption>();
    for (const a of advisors) {
      map.set(a.id, a);
    }
    if (currentUser?.id && !map.has(currentUser.id)) {
      map.set(currentUser.id, {
        id: currentUser.id,
        nombre: currentUser.nombre || '',
        apellido: currentUser.apellido || '',
        email: currentUser.email || '',
        nombreCompleto: currentUserFullName || currentUser.email || 'Usuario actual',
      });
    }
    if (initialData?.vendedorAsignado?.id && !map.has(initialData.vendedorAsignado.id)) {
      const va = initialData.vendedorAsignado;
      map.set(va.id, {
        id: va.id,
        nombre: va.nombre || '',
        apellido: va.apellido || '',
        email: va.email || '',
        nombreCompleto: `${va.nombre || ''} ${va.apellido || ''}`.trim(),
      });
    }
    return Array.from(map.values());
  }, [advisors, currentUser, currentUserFullName, initialData]);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      numeroCliente: initialData?.numeroCliente || '',
      nombre: initialData?.nombre || '',
      cedula: initialData?.cedula || '',
      rfc: initialData?.rfc || '',
      vendedor: defaultVendedorName,
      vendedorId: defaultVendedorId,
      direccion: initialData?.direccion || '',
      emailFacturacion: initialData?.emailFacturacion || '',
      telMovistar: initialData?.telMovistar || '',
      telClaro: initialData?.telClaro || '',
      telConvencional: initialData?.telConvencional || '',
      limiteCredito: initialData?.limiteCredito || null,
      condicionPago: initialData?.condicionPago || '',
      whatsappHabilitado: initialData?.whatsappHabilitado || false,
      tipoCliente: initialData?.tipoCliente || '',
      nombreContacto: initialData?.nombreContacto || '',
      departamento: initialData?.departamento || '',
      observaciones: initialData?.observaciones || '',
    },
  });

  const selectedVendedorId = watch('vendedorId') || '';

  // Errores de campos que no muestran su mensaje junto al input (nombre y correo sí lo hacen).
  const otherErrors = Object.entries(errors)
    .filter(([field]) => field !== 'nombre' && field !== 'emailFacturacion')
    .map(([, error]) => error?.message)
    .filter((message): message is string => typeof message === 'string' && message.length > 0);

  const cedulaRegister = register('cedula');
  const rfcRegister = register('rfc');

  const onSubmit = async (data: ClientFormValues) => {
    setIsLoading(true);
    setApiError(null);

    // Mapeo seguro y flexible (campos opcionales no estrictos)
    const rawLimite = data.limiteCredito;
    const parsedLimite =
      rawLimite !== '' && rawLimite !== null && rawLimite !== undefined && !isNaN(Number(rawLimite))
        ? Number(rawLimite)
        : undefined;

    const resolvedVendedorId =
      data.vendedorId && data.vendedorId.trim() !== ''
        ? data.vendedorId.trim()
        : undefined;
    const matchedAdvisor = resolvedVendedorId
      ? advisorOptions.find((a) => a.id === resolvedVendedorId)
      : undefined;

    const payload = {
      ...data,
      vendedorId: resolvedVendedorId,
      vendedor: matchedAdvisor?.nombreCompleto || data.vendedor?.trim() || undefined,
      emailFacturacion: data.emailFacturacion === '' ? undefined : data.emailFacturacion,
      limiteCredito: parsedLimite,
    };

    try {
      if (isEditMode && initialData) {
        await updateClient(initialData.id, payload);
      } else {
        await createClient(payload);
      }
      onSubmitSuccess();
    } catch (error: any) {
      if (error.response?.data?.message) {
        const errMsg = error.response.data.message;
        setApiError(Array.isArray(errMsg) ? errMsg[0] : errMsg);
      } else {
        setApiError('Ocurrió un error al procesar el cliente. Por favor verifica los datos.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 bg-white p-6 rounded-3xl border border-[#E5E8EE] shadow-xs font-sans">
      <div className="border-b border-[#E5E8EE] pb-4 flex justify-between items-center">
        <div>
          <h3 className="text-base font-black text-[#1B1D22]">
            {isEditMode ? 'Editar Ficha de Cliente' : 'Registrar Nuevo Cliente'}
          </h3>
          <p className="text-xs text-[#747780] font-medium mt-0.5">
            Completa los datos del cliente comercial o particular.
          </p>
        </div>
      </div>

      {apiError && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-[#FDF2E9] border border-[#C55500]/20 text-[#C55500] text-xs">
          <AlertTriangle className="w-4 h-4 text-[#C55500] shrink-0 mt-0.5" />
          <span className="font-medium">{apiError}</span>
        </div>
      )}

      {otherErrors.length > 0 && (
        <div className="p-4 rounded-xl bg-[#FDF2E9] border border-[#C55500]/20 text-[#C55500] text-xs space-y-1">
          <p className="font-bold">Corrige los siguientes campos:</p>
          <ul className="list-disc pl-5 font-medium">
            {otherErrors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Grid de Formulario */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        
        {/* Nombre Comercial */}
        <div className="space-y-1.5 lg:col-span-2">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Nombre / Razón Social <span className="text-[#C55500]">*</span>
          </label>
          <input
            type="text"
            {...register('nombre')}
            placeholder="Nombre del cliente o empresa"
            className={`precision-input text-xs ${
              errors.nombre ? 'border-[#C55500] focus:ring-[#C55500]/10' : ''
            }`}
          />
          {errors.nombre && <p className="text-[10px] text-[#C55500] font-medium mt-1">{errors.nombre.message}</p>}
        </div>

        {/* Cédula con Máscara Automática (ej. 001-111286-0060S) */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Cédula de Identidad
          </label>
          <input
            type="text"
            {...cedulaRegister}
            onChange={(e) => {
              const formatted = formatCedulaOrRuc(e.target.value);
              e.target.value = formatted;
              setValue('cedula', formatted, { shouldValidate: true });
              cedulaRegister.onChange(e);
            }}
            maxLength={16}
            placeholder="Ej. 001-111286-0060S"
            className="precision-input text-xs font-mono font-bold uppercase"
          />
          <span className="text-[9px] text-[#747780] block font-medium">Auto-formato: 001-XXXXXX-XXXXXL</span>
        </div>

        {/* RUC con Máscara Automática */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            RUC Fiscal
          </label>
          <input
            type="text"
            {...rfcRegister}
            onChange={(e) => {
              const formatted = formatCedulaOrRuc(e.target.value);
              e.target.value = formatted;
              setValue('rfc', formatted, { shouldValidate: true });
              rfcRegister.onChange(e);
            }}
            maxLength={16}
            placeholder="Ej. J0310000000000 / 001-..."
            className="precision-input text-xs font-mono font-bold uppercase"
          />
        </div>

        {/* Correo */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Correo Facturación
          </label>
          <input
            type="email"
            {...register('emailFacturacion')}
            placeholder="cliente@empresa.com"
            className={`precision-input text-xs ${
              errors.emailFacturacion ? 'border-[#C55500] focus:ring-[#C55500]/10' : ''
            }`}
          />
          {errors.emailFacturacion && <p className="text-[10px] text-[#C55500] font-medium mt-1">{errors.emailFacturacion.message}</p>}
        </div>

        {/* Vendedor */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Vendedor Asignado
          </label>
          <select
            value={selectedVendedorId}
            disabled={!canReassignSeller && !isEditMode && Boolean(currentUser?.id)}
            onChange={(e) => {
              const nextId = e.target.value;
              setValue('vendedorId', nextId, { shouldDirty: true });
              const found = advisorOptions.find((a) => a.id === nextId);
              setValue('vendedor', found ? found.nombreCompleto : '', { shouldDirty: true });
            }}
            className="precision-input text-xs font-bold bg-white disabled:bg-[#F4F6F9] disabled:text-[#4A5568]"
          >
            <option value="">
              {defaultVendedorName && !selectedVendedorId
                ? `${defaultVendedorName} (sin vínculo — seleccione asesor)`
                : 'Sin asignar'}
            </option>
            {advisorOptions.map((adv) => (
              <option key={adv.id} value={adv.id}>
                {adv.nombreCompleto}
              </option>
            ))}
          </select>
          {!canReassignSeller && !isEditMode && Boolean(currentUser?.id) && (
            <p className="text-[10px] text-[#686B76]">
              Asignado automáticamente a tu cartera ("Mis clientes").
            </p>
          )}
        </div>

        {/* Dirección */}
        <div className="space-y-1.5 lg:col-span-3">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Dirección Completa
          </label>
          <textarea
            {...register('direccion')}
            rows={2}
            placeholder="Dirección fiscal o de entrega"
            className="precision-input text-xs resize-none"
          />
        </div>

        {/* Telf Movistar */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Telf. Movistar
          </label>
          <input
            type="text"
            {...register('telMovistar')}
            placeholder="8888-8888"
            className="precision-input text-xs"
          />
        </div>

        {/* Telf Claro */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Tel. Claro
          </label>
          <input
            type="text"
            {...register('telClaro')}
            placeholder="8888-8888"
            className="precision-input text-xs"
          />
        </div>

        {/* Telf Convencional */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Tel. Convencional
          </label>
          <input
            type="text"
            {...register('telConvencional')}
            placeholder="2222-2222"
            className="precision-input text-xs"
          />
        </div>

        {/* Límite de Crédito */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Límite de Crédito (C$)
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <span className="text-xs font-black text-emerald-700 select-none">C$</span>
            </div>
            <input
              type="number"
              step="any"
              {...register('limiteCredito')}
              placeholder="Ej. 50000"
              className="precision-input pl-11 text-xs font-bold text-[#C55500]"
            />
          </div>
        </div>

        {/* Condición de Pago */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Condición de Pago
          </label>
          <input
            type="text"
            {...register('condicionPago')}
            placeholder="Ej. Contado / 30 Días"
            className="precision-input text-xs font-bold"
          />
        </div>

        {/* Tipo de Cliente */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Tipo de Cliente
          </label>
          <input
            type="text"
            {...register('tipoCliente')}
            placeholder="Ej. Empresa / Persona natural"
            className="precision-input text-xs"
          />
        </div>

        {/* Nombre de Contacto */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Nombre de Contacto
          </label>
          <input
            type="text"
            {...register('nombreContacto')}
            placeholder="Persona de contacto principal"
            className="precision-input text-xs"
          />
        </div>

        {/* Departamento / Ciudad */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Departamento / Ciudad
          </label>
          <input
            type="text"
            {...register('departamento')}
            placeholder="Ej. MANAGUA / LEÓN"
            className="precision-input text-xs uppercase"
          />
        </div>

        {/* Observaciones */}
        <div className="space-y-1.5 md:col-span-2 lg:col-span-3">
          <label className="block text-[11px] font-extrabold text-[#747780] uppercase tracking-wider">
            Observaciones / Notas de Validación
          </label>
          <textarea
            {...register('observaciones')}
            rows={2}
            placeholder="Notas o historial de validación del cliente..."
            className="precision-input text-xs resize-none"
          />
        </div>
      </div>

      {/* Botones de Acción */}
      <div className="pt-6 border-t border-[#E5E8EE] flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={isLoading}
          className="btn-precision-outline"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={isLoading}
          className="btn-precision-primary min-w-[130px]"
        >
          {isLoading ? (
            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : isEditMode ? (
            'Guardar Cambios'
          ) : (
            'Registrar Cliente'
          )}
        </button>
      </div>
    </form>
  );
};
