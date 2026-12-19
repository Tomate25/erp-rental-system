import React from 'react';
import { roleBadgeClass, userInitials } from './securityUiTokens';

export const UserAvatar: React.FC<{
  nombre?: string | null;
  apellido?: string | null;
  size?: 'sm' | 'md';
}> = ({ nombre, apellido, size = 'md' }) => {
  const dim = size === 'sm' ? 'w-7 h-7 text-[10px]' : 'w-8 h-8 text-[11px]';
  return (
    <span
      className={`${dim} rounded-lg bg-[#1D2B4E] text-[#FDC62B] font-semibold inline-flex items-center justify-center shrink-0 tracking-wide`}
      aria-hidden="true"
    >
      {userInitials(nombre, apellido)}
    </span>
  );
};

export const RoleBadge: React.FC<{ name: string }> = ({ name }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold tracking-wide ${roleBadgeClass(name)}`}
  >
    {name}
  </span>
);

export const StatusBadge: React.FC<{
  active: boolean;
  onClick?: () => void;
  title?: string;
}> = ({ active, onClick, title }) => {
  const classes = active
    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
    : 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC]';
  const content = (
    <>
      <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-600' : 'bg-slate-400'}`} />
      <span>{active ? 'Activo' : 'Inactivo'}</span>
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors hover:brightness-[0.98] ${classes}`}
      >
        {content}
      </button>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${classes}`}>
      {content}
    </span>
  );
};

export const PermissionLevelBadge: React.FC<{
  level: 'ESCRITURA' | 'LECTURA' | 'SIN_ACCESO' | 'TOTAL' | 'PERSONALIZADO' | 'ROL';
  label?: string;
}> = ({ level, label }) => {
  const styles: Record<string, string> = {
    ESCRITURA: 'bg-[#1D2B4E] text-white border-[#1D2B4E]',
    LECTURA: 'bg-[#EEF2F8] text-[#1D2B4E] border-[#DCE2EC]',
    SIN_ACCESO: 'bg-[#F8FAFC] text-[#686B76] border-[#DCE2EC]',
    TOTAL: 'bg-[#1D2B4E] text-[#FDC62B] border-[#1D2B4E]',
    PERSONALIZADO: 'bg-[#FEF0C7] text-[#1D2B4E] border-[#FDC62B]/70',
    ROL: 'bg-white text-[#4A5568] border-[#DCE2EC]',
  };
  const defaults: Record<string, string> = {
    ESCRITURA: 'ESCRITURA',
    LECTURA: 'LECTURA',
    SIN_ACCESO: 'SIN ACCESO',
    TOTAL: 'ACCESO TOTAL',
    PERSONALIZADO: 'PERSONALIZADO',
    ROL: 'SEGÚN ROL',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold tracking-wide ${styles[level]}`}
    >
      {label || defaults[level]}
    </span>
  );
};

export const SecurityKpiCard: React.FC<{
  label: string;
  value: string | number;
  hint: string;
  icon: React.ReactNode;
}> = ({ label, value, hint, icon }) => (
  <div className="bg-white border border-[#DCE2EC] rounded-xl px-4 py-3 shadow-2xs flex items-start justify-between gap-2.5">
    <div className="min-w-0 space-y-0.5">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686B76] block truncate">
        {label}
      </span>
      <p className="text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums">{value}</p>
      <span className="text-[11px] text-[#686B76] block truncate">{hint}</span>
    </div>
    <div className="w-8 h-8 rounded-lg bg-[#EEF2F8] text-[#1D2B4E] flex items-center justify-center shrink-0">
      {icon}
    </div>
  </div>
);
