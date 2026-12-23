import { Spinner } from '../../../shared/components/Spinner';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '../validators/login.validator';
import type { LoginFormValues } from '../validators/login.validator';
import { loginUser } from '../services/auth.api';
import { loginErrorMessage } from '../utils/login-error';
import { setAuthSession } from '../../../shared/utils/auth-storage';
import { PwaInstallButton } from '../../../shared/components/PwaInstallButton';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  MapPin,
  FileText,
  Wrench,
  Truck,
  BarChart3,
} from 'lucide-react';

interface LoginPageProps {
  onLoginSuccess: (user: any) => void;
  sessionMessage?: string | null;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess, sessionMessage = null }) => {
  const [showPassword, setShowPassword] = useState(false);
  const [apiError, setApiError] = useState<string | null>(sessionMessage);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      rememberMe: false,
    },
  });

  const onSubmit = async (data: LoginFormValues) => {
    setIsLoading(true);
    setApiError(null);

    try {
      const rememberMe = Boolean(data.rememberMe);
      const cleanData = {
        ...data,
        email: data.email.trim().toLowerCase(),
        rememberMe,
      };
      const response = await loginUser(cleanData);
      setAuthSession(response.accessToken, response.user, rememberMe);
      onLoginSuccess(response.user);
    } catch (error: unknown) {
      setApiError(loginErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F4F6F9] text-[#1D2B4E] font-sans relative overflow-hidden">
      {/* Barra superior de identidad BM (Navy + Amarillo Maquinaria) */}
      <div
        aria-hidden="true"
        className="fixed top-0 inset-x-0 h-1.5 z-30 bg-gradient-to-r from-[#1D2B4E] via-[#FDC62B] to-[#1D2B4E]"
      />

      {/* PANEL IZQUIERDO CORPORATIVO (Desktop) */}
      <aside className="hidden lg:flex lg:w-[47%] xl:w-[45%] relative flex-col justify-between p-10 xl:p-14 bg-gradient-to-br from-[#1D2B4E] via-[#16223F] to-[#0F182E] text-white overflow-hidden">
        {/* Patrón arquitectónico sutil */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #FFFFFF 1px, transparent 1px), linear-gradient(to bottom, #FFFFFF 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />
        {/* Resplandores corporativos y silueta arquitectónica inspirada en el logo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-[#FDC62B]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-24 w-96 h-96 rounded-full bg-[#6E6E6E]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-8 bottom-16 flex items-end gap-2 opacity-[0.09]"
        >
          <div className="w-5 h-16 rounded-t bg-white" />
          <div className="w-5 h-28 rounded-t bg-[#FDC62B]" />
          <div className="w-5 h-20 rounded-t bg-white" />
          <div className="w-5 h-36 rounded-t bg-white" />
        </div>

        {/* Cabecera superior discreta */}
        <div className="relative z-10 flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-slate-300 border-b border-white/10 pb-4">
          <span className="inline-flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#FDC62B]" />
            BM Construcciones
          </span>
          <span className="text-[#FDC62B]/90">ERP</span>
        </div>

        {/* Centro equilibrado: Logo Oficial grande y protagonista + 4 áreas compactas */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center my-6 space-y-6 w-full max-w-xl mx-auto">
          {/* Tarjeta protagonista del Logo Oficial PNG Transparente con sus colores originales */}
          <div className="w-full bg-white rounded-3xl px-6 py-7 shadow-2xl shadow-black/35 ring-2 ring-[#FDC62B]/40 relative overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-[#1D2B4E] via-[#FDC62B] to-[#1D2B4E]"
            />
            <img
              src="/bm-logo.png"
              alt="BM Construcciones Nicaragua"
              className="w-full h-auto mx-auto object-contain select-none"
            />
            <div
              aria-hidden="true"
              className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-[#6E6E6E]/40 via-[#FDC62B] to-[#1D2B4E]/60"
            />
          </div>

          {/* Línea inferior con subtítulo enmarcado */}
          <div className="w-full space-y-2">
            <div className="flex items-center gap-3">
              <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#FDC62B]/70" />
              <p className="text-sm font-black uppercase tracking-[0.2em] text-[#FDC62B]">
                Sistema ERP Corporativo
              </p>
              <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#FDC62B]/70" />
            </div>
            <p className="text-xs font-medium text-slate-300">
              Renta de Maquinaria y Equipos de Construcción
            </p>
          </div>

          {/* 4 pilares visuales compactos sin texto largo */}
          <div className="grid grid-cols-2 gap-3 w-full pt-1">
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.07] border border-white/15">
              <FileText className="w-4 h-4 text-[#FDC62B] shrink-0" />
              <span className="text-xs font-bold text-white">Comercial</span>
            </div>
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.07] border border-white/15">
              <Truck className="w-4 h-4 text-[#FDC62B] shrink-0" />
              <span className="text-xs font-bold text-white">Operaciones</span>
            </div>
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.07] border border-white/15">
              <Wrench className="w-4 h-4 text-[#FDC62B] shrink-0" />
              <span className="text-xs font-bold text-white">Flota y Taller</span>
            </div>
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.07] border border-white/15">
              <BarChart3 className="w-4 h-4 text-[#FDC62B] shrink-0" />
              <span className="text-xs font-bold text-white">Finanzas</span>
            </div>
          </div>
        </div>

        {/* Pie del panel corporativo */}
        <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-400 border-t border-white/10 pt-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
            <MapPin className="w-3.5 h-3.5 text-[#FDC62B]" />
            Managua, Nicaragua
          </span>
          <span>© {new Date().getFullYear()} BM Construcciones</span>
        </div>
      </aside>

      {/* PANEL DERECHO: FORMULARIO DE ACCESO */}
      <main className="flex-1 flex flex-col items-center justify-center px-5 py-10 sm:px-10 relative">
        {/* Acentos suaves de fondo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-12 right-12 w-72 h-72 rounded-full bg-[#FDC62B]/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-10 left-10 w-72 h-72 rounded-full bg-[#1D2B4E]/8 blur-3xl"
        />

        <div className="w-full max-w-[430px] z-10">
          {/* Logo visible en móvil y tablet (PNG transparente directo sin recuadro) */}
          <div className="lg:hidden text-center mb-7">
            <img
              src="/bm-logo.png"
              alt="BM Construcciones Nicaragua"
              className="w-full max-w-[300px] h-auto mx-auto object-contain select-none mb-3"
            />
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#6E6E6E]">
              Sistema de Gestión Empresarial
            </p>
          </div>

          {/* Tarjeta principal de acceso */}
          <div className="bg-white border border-slate-200/90 rounded-3xl p-7 sm:p-9 shadow-xl shadow-[#1D2B4E]/8 relative overflow-hidden">
            {/* Línea superior de acento */}
            <div
              aria-hidden="true"
              className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#1D2B4E] via-[#FDC62B] to-[#1D2B4E]"
            />

            {/* Encabezado limpio del formulario */}
            <div className="mb-7">
              <div className="hidden lg:flex items-center justify-between mb-4">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1D2B4E]/6 text-[#1D2B4E] text-[10px] font-extrabold uppercase tracking-wider">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#D99B00]" />
                  Acceso Autorizado
                </span>
                <span className="text-[11px] font-semibold text-[#9D9B9C]">Portal ERP</span>
              </div>
              <h2 className="text-2xl font-black tracking-tight text-[#1D2B4E]">
                Iniciar Sesión
              </h2>
              <p className="text-xs text-[#6E6E6E] mt-1 font-medium">
                Ingresa tu correo y contraseña corporativa para continuar.
              </p>
            </div>

            {/* Alerta de Error */}
            {apiError && (
              <div
                role="alert"
                className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-300/80 text-[#92400E] text-xs mb-6"
              >
                <AlertTriangle
                  aria-hidden="true"
                  className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5"
                />
                <span className="font-semibold leading-relaxed">{apiError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              {/* Input Correo */}
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-[11px] font-extrabold text-[#1D2B4E] mb-1.5 uppercase tracking-wider"
                >
                  Correo Electrónico
                </label>
                <div className="relative group">
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#6E6E6E] group-focus-within:text-[#1D2B4E] transition-colors"
                  >
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    aria-invalid={errors.email ? true : undefined}
                    aria-describedby={errors.email ? 'login-email-error' : undefined}
                    {...register('email')}
                    placeholder="usuario@bmconstrucciones.com"
                    className={`w-full pl-10 pr-4 py-3 bg-[#F8FAFC] border rounded-xl text-[#1D2B4E] placeholder-[#9D9B9C] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#1D2B4E] transition-all text-sm font-medium ${
                      errors.email ? 'border-red-500 focus:ring-red-200' : 'border-slate-200'
                    }`}
                  />
                </div>
                {errors.email && (
                  <p id="login-email-error" className="text-xs text-red-600 font-semibold mt-1.5 ml-1">
                    {errors.email.message}
                  </p>
                )}
              </div>

              {/* Input Contraseña */}
              <div>
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-extrabold text-[#1D2B4E] mb-1.5 uppercase tracking-wider"
                >
                  Contraseña
                </label>
                <div className="relative group">
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#6E6E6E] group-focus-within:text-[#1D2B4E] transition-colors"
                  >
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    aria-invalid={errors.password ? true : undefined}
                    aria-describedby={errors.password ? 'login-password-error' : undefined}
                    {...register('password')}
                    placeholder="••••••••"
                    className={`w-full pl-10 pr-10 py-3 bg-[#F8FAFC] border rounded-xl text-[#1D2B4E] placeholder-[#9D9B9C] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#FDC62B]/40 focus:border-[#1D2B4E] transition-all text-sm font-medium ${
                      errors.password ? 'border-red-500 focus:ring-red-200' : 'border-slate-200'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#6E6E6E] hover:text-[#1D2B4E] transition-colors rounded-r-xl cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="w-4 h-4" />
                    ) : (
                      <Eye aria-hidden="true" className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p id="login-password-error" className="text-xs text-red-600 font-semibold mt-1.5 ml-1">
                    {errors.password.message}
                  </p>
                )}
              </div>

              {/* Recordar datos */}
              <div className="flex items-center justify-between text-xs text-[#6E6E6E] pt-0.5">
                <label
                  htmlFor="login-remember"
                  className="flex items-center gap-2 cursor-pointer font-medium select-none"
                >
                  <input
                    id="login-remember"
                    type="checkbox"
                    {...register('rememberMe')}
                    className="rounded border-slate-300 text-[#1D2B4E] focus:ring-[#FDC62B] cursor-pointer"
                  />
                  <span>Recordarme en este equipo</span>
                </label>
              </div>

              {/* Botón de Enviar (BM Navy + Acento Dorado) */}
              <button
                type="submit"
                disabled={isLoading}
                aria-busy={isLoading}
                className="w-full py-3.5 px-5 bg-[#1D2B4E] hover:bg-[#14203C] active:bg-[#0F182E] text-white font-bold rounded-xl shadow-lg shadow-[#1D2B4E]/25 flex items-center justify-center gap-2.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed group text-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#FDC62B]"
              >
                {isLoading ? (
                  <Spinner size="sm" tone="white" label="Ingresando" />
                ) : (
                  <>
                    <span>Ingresar al Sistema</span>
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#FDC62B] text-[#1D2B4E] transition-transform group-hover:translate-x-0.5">
                      <ArrowRight aria-hidden="true" className="w-3.5 h-3.5 stroke-[2.5]" />
                    </span>
                  </>
                )}
              </button>
            </form>
          </div>

          <PwaInstallButton variant="login" />

          {/* Pie de página */}
          <p className="text-center text-[11px] text-[#6E6E6E] font-medium mt-6">
            © {new Date().getFullYear()} BM Construcciones Nicaragua · Todos los derechos reservados.
          </p>
        </div>
      </main>
    </div>
  );
};
