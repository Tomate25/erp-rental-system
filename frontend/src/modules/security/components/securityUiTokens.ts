export const SECURITY_INPUT_CLASS =
  'w-full px-3 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all disabled:bg-[#EEF1F5] disabled:text-[#686B76] disabled:cursor-not-allowed';

export const SECURITY_SEARCH_CLASS =
  'w-full pl-8 pr-3 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs text-[#1D2B4E] placeholder:text-[#686B76] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 transition-all';

export const SECURITY_SELECT_CLASS =
  'px-3 py-2 bg-[#F8FAFC] border border-[#DCE2EC] rounded-xl text-xs font-medium text-[#1D2B4E] focus:outline-none focus:bg-white focus:border-[#1D2B4E] focus:ring-2 focus:ring-[#FDC62B]/35 cursor-pointer disabled:opacity-50';

export const SECURITY_BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#1D2B4E] hover:bg-[#14203C] active:bg-[#0F182E] text-white text-xs font-semibold rounded-xl shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const SECURITY_BTN_OUTLINE =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-[#F4F6F9] text-[#1D2B4E] text-xs font-semibold rounded-xl border border-[#DCE2EC] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const SECURITY_BTN_GHOST =
  'inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-[#EEF2F8] text-[#1D2B4E] text-[11px] font-semibold rounded-lg border border-[#DCE2EC] transition-colors cursor-pointer disabled:opacity-50';

export const SECURITY_MODAL_OVERLAY =
  'fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1D2B4E]/55 backdrop-blur-[2px]';

export const SECURITY_TABLE_WRAP =
  'bg-white border border-[#DCE2EC] rounded-xl overflow-hidden shadow-2xs';

export const SECURITY_TH =
  'py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#686B76]';

export function userInitials(nombre?: string | null, apellido?: string | null): string {
  const first = (nombre || '').trim().charAt(0);
  const last = (apellido || '').trim().charAt(0);
  const initials = `${first}${last}`.toUpperCase();
  return initials || '?';
}

export function roleBadgeClass(roleName: string): string {
  const name = roleName.toUpperCase();
  if (name === 'ADMIN') {
    return 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E]';
  }
  if (name === 'GERENTE') {
    return 'bg-[#FEF0C7] text-[#1D2B4E] border-[#FDC62B]/60';
  }
  if (['COMERCIAL', 'VENDEDOR'].includes(name)) {
    return 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]';
  }
  if (['CONTABILIDAD', 'FACTURACION'].includes(name)) {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (['OPERACIONES', 'MANTENIMIENTO', 'BODEGA', 'LOGISTICA'].includes(name)) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (['RRHH', 'AUDITOR', 'SUPERVISOR'].includes(name)) {
    return 'bg-[#F8FAFC] text-[#4A5568] border-[#DCE2EC]';
  }
  return 'bg-white text-[#1D2B4E] border-[#DCE2EC]';
}
