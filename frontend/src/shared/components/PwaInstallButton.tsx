import React, { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { readBrowserPwaEnvironment, type PwaEnvironment } from '../utils/pwa';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallButtonProps {
  variant?: 'header' | 'login';
}

export const PwaInstallButton: React.FC<PwaInstallButtonProps> = ({
  variant = 'header',
}) => {
  const [env, setEnv] = useState<PwaEnvironment>(() =>
    readBrowserPwaEnvironment(),
  );
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosModal, setShowIosModal] = useState(false);

  useEffect(() => {
    setEnv(readBrowserPwaEnvironment());

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosModal(false);
      setEnv((prev) => ({
        ...prev,
        isStandalone: true,
        canShowIosGuide: false,
      }));
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (env.isStandalone) return null;

  const canInstall = Boolean(deferredPrompt) || env.canShowIosGuide;
  if (!canInstall) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      try {
        await deferredPrompt.userChoice;
      } finally {
        setDeferredPrompt(null);
      }
      return;
    }

    if (env.canShowIosGuide) {
      setShowIosModal(true);
    }
  };

  return (
    <>
      {variant === 'login' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="mt-4 w-full py-2.5 px-4 bg-white hover:bg-[#F8FAFC] text-[#1D2B4E] border border-[#DCE2EC] rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer print:hidden"
        >
          {env.canShowIosGuide && !deferredPrompt ? (
            <Smartphone aria-hidden="true" className="w-4 h-4 text-[#9A6F00]" />
          ) : (
            <Download aria-hidden="true" className="w-4 h-4 text-[#9A6F00]" />
          )}
          <span>Instalar App en mi Teléfono</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Instalar BM ERP como aplicación"
          aria-label="Instalar BM ERP como aplicación"
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#EEF2F8] hover:bg-[#DCE2EC] text-[#1D2B4E] border border-[#DCE2EC] text-xs font-bold transition-colors cursor-pointer print:hidden shrink-0"
        >
          <Download aria-hidden="true" className="w-3.5 h-3.5 text-[#1D2B4E]" />
          <span className="hidden md:inline">Instalar App</span>
        </button>
      )}

      {showIosModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-ios-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4 print:hidden"
          onClick={() => setShowIosModal(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-[#DCE2EC] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1D2B4E] text-white px-5 py-4 flex items-center justify-between border-b-2 border-[#FDC62B]">
              <div className="flex items-center gap-3">
                <img
                  src="/apple-touch-icon.png?v=3"
                  alt="BM ERP"
                  className="w-10 h-10 rounded-xl bg-white p-0.5 object-contain shadow-sm"
                />
                <div>
                  <h2
                    id="pwa-ios-modal-title"
                    className="text-sm font-extrabold leading-tight"
                  >
                    Instalar BM ERP en iPhone
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Acceso directo desde tu pantalla de inicio
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIosModal(false)}
                aria-label="Cerrar guía de instalación"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {env.isIosNonSafari && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                  <strong>Sugerencia:</strong> Si no ves la opción en este
                  navegador, abre{' '}
                  <span className="font-mono font-semibold">
                    https://bmconstruccionesnic.digital
                  </span>{' '}
                  directamente en <strong>Safari</strong>.
                </div>
              )}

              <ol className="space-y-3 text-xs text-[#1D2B4E]">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#FDC62B] text-[#1D2B4E] font-black flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div className="pt-0.5 leading-relaxed">
                    Toca el botón{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EEF2F8] font-bold">
                      <Share aria-hidden="true" className="w-3.5 h-3.5" />
                      Compartir
                    </span>{' '}
                    en la barra de Safari (cuadrado con flecha hacia arriba).
                  </div>
                </li>

                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#FDC62B] text-[#1D2B4E] font-black flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div className="pt-0.5 leading-relaxed">
                    Desliza hacia abajo y elige{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EEF2F8] font-bold">
                      <PlusSquare aria-hidden="true" className="w-3.5 h-3.5" />
                      Agregar a pantalla de inicio
                    </span>
                    .
                  </div>
                </li>

                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#FDC62B] text-[#1D2B4E] font-black flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div className="pt-0.5 leading-relaxed">
                    Toca <strong>&ldquo;Agregar&rdquo;</strong> en la esquina
                    superior derecha para crear el ícono <strong>BM ERP</strong>{' '}
                    en tu pantalla de inicio.
                  </div>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIosModal(false)}
                className="w-full py-2.5 px-4 bg-[#1D2B4E] hover:bg-[#14203C] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
