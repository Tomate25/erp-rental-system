import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Eye, EyeOff, KeyRound, Lock, X } from 'lucide-react';
import type { UserDetail } from '../types/security.types';
import {
  adminChangePasswordSchema,
  type AdminChangePasswordFormValues,
} from '../validators/admin-change-password.validator';
import { adminChangeUserPassword } from '../services/security.api';
import { UserAvatar } from './securityUi';
import {
  SECURITY_BTN_OUTLINE,
  SECURITY_BTN_PRIMARY,
  SECURITY_INPUT_CLASS,
  SECURITY_MODAL_OVERLAY,
} from './securityUiTokens';

interface AdminChangePasswordModalProps {
  user: UserDetail;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const AdminChangePasswordModal: React.FC<AdminChangePasswordModalProps> = ({
  user,
  onClose,
  onSuccess,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AdminChangePasswordFormValues>({
    resolver: zodResolver(adminChangePasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = async (data: AdminChangePasswordFormValues) => {
    setIsSaving(true);
    setApiError(null);
    try {
      const result = await adminChangeUserPassword(user.id, {
        newPassword: data.password,
        confirmPassword: data.confirmPassword,
      });
      onSuccess(
        result.message ||
          `La contraseña de ${user.nombre} ${user.apellido} se actualizó correctamente.`,
      );
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      setApiError(
        Array.isArray(message)
          ? message.join(' ')
          : message || 'No se pudo actualizar la contraseña. Reintenta.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={SECURITY_MODAL_OVERLAY}>
      <div className="bg-white border border-[#DCE2EC] rounded-t-2xl sm:rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
        <div className="bg-[#1D2B4E] text-white px-5 py-3.5 border-b-2 border-[#FDC62B] flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-white/10 text-[#FDC62B] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold">Cambiar contraseña</h3>
              <p className="text-[11px] text-white/75 mt-0.5 truncate">
                {user.nombre} {user.apellido} · {user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE2EC]">
            <UserAvatar nombre={user.nombre} apellido={user.apellido} size="sm" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1D2B4E] truncate">
                {user.nombre} {user.apellido}
              </p>
              <p className="text-[11px] font-mono text-[#686B76] truncate">{user.email}</p>
            </div>
          </div>

          <p className="text-[11px] text-[#686B76] leading-relaxed">
            La nueva contraseña debe tener al menos 8 caracteres, con mayúscula, minúscula, número y
            símbolo. Al guardar, la sesión activa de este usuario se cerrará.
          </p>

          {apiError && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px]">
              {apiError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-new-password"
                className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider"
              >
                Nueva contraseña
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#686B76]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="admin-new-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  {...register('password')}
                  placeholder="8+ caracteres, mayúscula, número y símbolo"
                  className={`${SECURITY_INPUT_CLASS} pl-9 pr-10 ${
                    errors.password ? 'border-red-300' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="text-[10px] text-red-600">{errors.password.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-confirm-password"
                className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider"
              >
                Confirmar contraseña
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#686B76]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="admin-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  {...register('confirmPassword')}
                  placeholder="Repite la nueva contraseña"
                  className={`${SECURITY_INPUT_CLASS} pl-9 pr-10 ${
                    errors.confirmPassword ? 'border-red-300' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#686B76] hover:text-[#1D2B4E] cursor-pointer"
                  aria-label={
                    showConfirmPassword
                      ? 'Ocultar confirmación de contraseña'
                      : 'Mostrar confirmación de contraseña'
                  }
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.confirmPassword && (
                <p className="text-[10px] text-red-600">{errors.confirmPassword.message}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className={SECURITY_BTN_OUTLINE}>
                Cancelar
              </button>
              <button type="submit" disabled={isSaving} className={SECURITY_BTN_PRIMARY}>
                {isSaving ? (
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Guardar contraseña</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
