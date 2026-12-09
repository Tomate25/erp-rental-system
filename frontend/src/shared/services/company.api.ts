import api from './api';
import { getAuthToken } from '../utils/auth-storage';

export interface CompanyDocumentProfile {
  id: string;
  nombre: string;
  rfc: string;
  email: string;
  telefono: string | null;
  direccion: string | null;
  sitioWeb: string | null;
  eslogan: string | null;
  representanteLegal: string | null;
  licenciaMti: string | null;
  notaPieDocumento: string | null;
  horasPromedioJornada?: number;
  toleranciaAtrasoMinutos?: number;
  modoCalculoHorasExtra?: 'HOROMETRO_O_RELOJ' | 'MAYOR_HOROMETRO_RELOJ' | 'SOLO_RELOJ';
  sucursalCentral?: {
    id: string;
    nombre: string;
    codigo: string;
    direccion: string;
    telefono: string | null;
  } | null;
}

export interface UpdateCompanyProfilePayload {
  nombre: string;
  rfc: string;
  email: string;
  telefono?: string | null;
  direccion?: string | null;
  sitioWeb?: string | null;
  eslogan?: string | null;
  representanteLegal?: string | null;
  licenciaMti?: string | null;
  notaPieDocumento?: string | null;
  actualizarSucursalCentral?: boolean;
  horasPromedioJornada?: number;
  toleranciaAtrasoMinutos?: number;
  modoCalculoHorasExtra?: 'HOROMETRO_O_RELOJ' | 'MAYOR_HOROMETRO_RELOJ' | 'SOLO_RELOJ';
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export const COMPANY_PROFILE_UPDATED_EVENT = 'bismark:company-profile-updated';

let cachedProfile: CompanyDocumentProfile | null = null;
let inflightRequest: Promise<CompanyDocumentProfile | null> | null = null;

export const getCachedCompanyProfile = (): CompanyDocumentProfile | null => cachedProfile;

export const clearCachedCompanyProfile = (): void => {
  cachedProfile = null;
  inflightRequest = null;
};

export const getCompanyProfile = async (
  options?: { force?: boolean },
): Promise<CompanyDocumentProfile | null> => {
  if (!options?.force && cachedProfile) {
    return cachedProfile;
  }
  if (typeof window === 'undefined' || !getAuthToken()) {
    return cachedProfile;
  }
  if (!options?.force && inflightRequest) {
    return inflightRequest;
  }

  inflightRequest = api
    .get<ApiResponse<CompanyDocumentProfile>>('/company/profile')
    .then((res) => {
      cachedProfile = res.data?.data ?? null;
      return cachedProfile;
    })
    .catch(() => cachedProfile)
    .finally(() => {
      inflightRequest = null;
    });

  return inflightRequest;
};

export const updateCompanyProfile = async (
  payload: UpdateCompanyProfilePayload,
): Promise<{ data: CompanyDocumentProfile; message: string }> => {
  const res = await api.put<ApiResponse<CompanyDocumentProfile>>(
    '/company/profile',
    payload,
  );
  const updated = res.data.data;
  cachedProfile = updated;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<CompanyDocumentProfile>(COMPANY_PROFILE_UPDATED_EVENT, {
        detail: updated,
      }),
    );
  }
  return {
    data: updated,
    message:
      res.data.message ||
      'Información global de la empresa y documentos actualizada con éxito.',
  };
};

export interface EmbeddedEmpresaLike {
  nombre?: string | null;
  rfc?: string | null;
  ruc?: string | null;
  email?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  sitioWeb?: string | null;
  eslogan?: string | null;
  representanteLegal?: string | null;
  licenciaMti?: string | null;
  notaPieDocumento?: string | null;
}

export interface ResolvedDocumentCompany {
  nombre: string;
  rfc: string;
  email: string;
  telefono: string;
  direccion: string;
  sitioWeb: string;
  eslogan: string;
  representanteLegal: string;
  licenciaMti: string;
  notaPieDocumento: string;
}

const pickText = (...values: Array<string | null | undefined>): string => {
  for (const val of values) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
};

/**
 * Resuelve los datos oficiales de encabezado/pie para cualquier documento imprimible,
 * priorizando el perfil global actualizado (cuando el usuario está autenticado) o la
 * entidad `empresa` embebida (en vistas públicas como cotización compartida).
 */
export const resolveDocumentCompany = (
  globalProfile?: CompanyDocumentProfile | null,
  embedded?: EmbeddedEmpresaLike | null,
): ResolvedDocumentCompany => ({
  nombre: pickText(globalProfile?.nombre, embedded?.nombre, 'BM Construcciones'),
  rfc: pickText(globalProfile?.rfc, embedded?.rfc, embedded?.ruc),
  email: pickText(globalProfile?.email, embedded?.email),
  telefono: pickText(globalProfile?.telefono, embedded?.telefono),
  direccion: pickText(globalProfile?.direccion, embedded?.direccion),
  sitioWeb: pickText(globalProfile?.sitioWeb, embedded?.sitioWeb),
  eslogan: pickText(
    globalProfile?.eslogan,
    embedded?.eslogan,
    'DISEÑO, CONSTRUCCIÓN, REMODELACIÓN GENERAL, RENTA DE EQUIPOS MENORES DE CONSTRUCCIÓN',
  ),
  representanteLegal: pickText(
    globalProfile?.representanteLegal,
    embedded?.representanteLegal,
  ),
  licenciaMti: pickText(globalProfile?.licenciaMti, embedded?.licenciaMti),
  notaPieDocumento: pickText(
    globalProfile?.notaPieDocumento,
    embedded?.notaPieDocumento,
  ),
});
