import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import api from '../../../shared/services/api';
import { getStoredUser, updateStoredUser } from '../../../shared/utils/auth-storage';
import { changePasswordSchema } from '../validators/change-password.validator';
import type { ChangePasswordFormValues } from '../validators/change-password.validator';
import { Lock, Eye, EyeOff, ShieldAlert, Check } from 'lucide-react';
import { SECURITY_BTN_PRIMARY, SECURITY_INPUT_CLASS } from '../components/securityUiTokens';

interface ForceChangePasswordPageProps {
  onSuccess: () => void;
}

export const ForceChangePasswordPage: React.FC<ForceChangePasswordPageProps> = ({ onSuccess }) => {
  const [showPassword, setShowPassword] = useState(false);
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
  });

  const onSubmit = async (data: ChangePasswordFormValues) => {
    setIsLoading(true);
    setApiError(null);
    try {
      await api.post('/users/change-password', {
        oldPassword: data.oldPassword,
        newPassword: data.password,
      });

      const user = getStoredUser() ?? {};
      updateStoredUser({ ...user, requiereCambioPassword: false });

      onSuccess();
    } catch (err: any) {
      setApiError(err.response?.data?.message || 'Error al intentar actualizar la contraseña. Reintenta.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] relative overflow-hidden px-4">
      <div className="w-full max-w-md z-10 space-y-6">
        <div className="text-center">
          <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-[#1D2B4E] text-[#FDC62B] mb-3 shadow-2xs">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[#1D2B4E]">
            Cambio Obligatorio de Contraseña
          </h1>
          <p className="text-xs text-[#686B76] max-w-xs mx-auto mt-1 leading-relaxed">
            Iniciaste sesión con una contraseña temporal de administrador. Por seguridad, debes actualizarla para poder entrar al sistema.
          </p>
        </div>

        <div className="bg-white border border-[#DCE2EC] rounded-2xl p-8 shadow-2xs space-y-6">
          {apiError && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px]">
              <ShieldAlert className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span>{apiError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                Contraseña Actual
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#686B76]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showOldPassword ? 'text' : 'password'}
                  {...register('oldPassword')}
                  placeholder="Contraseña temporal o actual"
                  className={`${SECURITY_INPUT_CLASS} pl-9 pr-10 ${
                    errors.oldPassword ? 'border-red-300' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowOldPassword(!showOldPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#686B76] hover:text-[#1D2B4E] transition-colors"
                >
                  {showOldPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.oldPassword && <p className="text-[10px] text-red-600 mt-1">{errors.oldPassword.message}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                Nueva Contraseña
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#686B76]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  {...register('password')}
                  placeholder="8+ caracteres, mayúscula, número y símbolo"
                  className={`${SECURITY_INPUT_CLASS} pl-9 pr-10 ${
                    errors.password ? 'border-red-300' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#686B76] hover:text-[#1D2B4E] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.password && <p className="text-[10px] text-red-600 mt-1">{errors.password.message}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[#686B76] uppercase tracking-wider">
                Confirmar Nueva Contraseña
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#686B76]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  {...register('confirmPassword')}
                  placeholder="Repite la contraseña"
                  className={`${SECURITY_INPUT_CLASS} pl-9 pr-10 ${
                    errors.confirmPassword ? 'border-red-300' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#686B76] hover:text-[#1D2B4E] transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.confirmPassword && <p className="text-[10px] text-red-600 mt-1">{errors.confirmPassword.message}</p>}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className={`${SECURITY_BTN_PRIMARY} w-full py-2.5`}
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Establecer Contraseña</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
