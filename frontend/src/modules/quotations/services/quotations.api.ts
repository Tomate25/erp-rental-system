import api from '../../../shared/services/api';
import type { Cotizacion, EstadoCotizacion } from '../types/quotation.types';
import axios from 'axios';

const extractArray = <T>(resData: any): T[] => {
  if (Array.isArray(resData)) return resData;
  if (resData && Array.isArray(resData.data)) return resData.data;
  return [];
};

const extractObject = <T>(resData: any): T => {
  if (resData && resData.data !== undefined && !Array.isArray(resData.data)) return resData.data;
  return resData;
};

export const getQuotations = async (params?: {
  all?: boolean;
  scope?: 'mine' | 'all';
}): Promise<Cotizacion[]> => {
  const query: Record<string, string> = {};
  if (params?.all !== undefined) query.all = String(params.all);
  if (params?.scope) query.scope = params.scope;
  const response = await api.get('/quotations', {
    params: Object.keys(query).length > 0 ? query : undefined,
  });
  return extractArray<Cotizacion>(response.data);
};

export const getQuotationById = async (id: string): Promise<Cotizacion> => {
  const response = await api.get(`/quotations/${id}`);
  return extractObject<Cotizacion>(response.data);
};

export const createQuotation = async (data: Partial<Cotizacion>): Promise<Cotizacion> => {
  const response = await api.post('/quotations', data);
  return extractObject<Cotizacion>(response.data);
};

export const updateQuotation = async (id: string, data: Partial<Cotizacion>): Promise<Cotizacion> => {
  const response = await api.patch(`/quotations/${id}`, data);
  return extractObject<Cotizacion>(response.data);
};

export const createNewVersion = async (id: string): Promise<Cotizacion> => {
  const response = await api.post(`/quotations/${id}/version`);
  return extractObject<Cotizacion>(response.data);
};

export const getQuotationVersions = async (numeroCotizacion: string): Promise<Cotizacion[]> => {
  const response = await api.get(`/quotations/number/${numeroCotizacion}`);
  return extractArray<Cotizacion>(response.data);
};

// For public request via portal (does not require auth token)
const API_URL = import.meta.env.VITE_API_URL || '/api/v1';

export const submitPublicQuotation = async (data: Partial<Cotizacion>): Promise<Cotizacion> => {
  const response = await axios.post(`${API_URL}/quotations/public-request`, data);
  return extractObject<Cotizacion>(response.data);
};

export const getPublicQuotation = async (token: string): Promise<Cotizacion> => {
  const response = await axios.get(`${API_URL}/quotations/public/${token}`);
  return extractObject<Cotizacion>(response.data);
};

export const acceptPublicQuotation = async (token: string): Promise<{ data: { estado: EstadoCotizacion; contratoId: string | null; codigoContrato: string | null }; contract?: { id: string; codigo: string; estado: string } | null; message: string }> => {
  const response = await axios.post(`${API_URL}/quotations/public/${token}/accept`);
  return response.data;
};

export const rejectPublicQuotation = async (token: string, motivo: string): Promise<{ data: { nuevaVersionId: string | null; nuevaVersion: number }; nextVersion?: { id: string; version: number } | null; message: string }> => {
  const response = await axios.post(`${API_URL}/quotations/public/${token}/reject`, { motivo });
  return response.data;
};

export const sendQuotationEmail = async (id: string, data?: { emailDestino?: string }): Promise<{ message: string; data: Cotizacion }> => {
  const response = await api.post(`/quotations/${id}/send-email`, data || {});
  return extractObject<{ message: string; data: Cotizacion }>(response.data);
};

export const acceptQuotationOnBehalf = async (
  id: string,
  data?: { medioConfirmacion?: string; notas?: string },
): Promise<{
  success: boolean;
  message: string;
  data: {
    cotizacionId: string;
    contratoId: string | null;
    codigoContrato: string | null;
    estado: EstadoCotizacion;
  };
  contract?: { id: string; codigo: string; estado: string } | null;
}> => {
  const response = await api.post(`/quotations/${id}/accept-on-behalf`, data || {});
  return response.data;
};

export const approveInternalQuotation = async (
  id: string,
): Promise<{
  success: boolean;
  message: string;
  data: Cotizacion;
}> => {
  const response = await api.post(`/quotations/${id}/approve-internal`);
  return response.data;
};

export const cancelQuotation = async (
  id: string,
  motivo: string,
): Promise<{
  success: boolean;
  message: string;
  data: Cotizacion;
  contratosCancelados?: string[];
}> => {
  const response = await api.post(`/quotations/${id}/cancel`, { motivo });
  return response.data;
};

export interface ConfirmExternalItemPayload {
  itemId: string;
  proveedorId?: string;
  proveedorNombre?: string;
  costoRentaExterna?: number;
  equipoSustitutoId?: string;
  crearEquipoProveedor?: boolean;
  notas?: string;
}

export const confirmExternalAvailability = async (
  id: string,
  data: {
    items?: ConfirmExternalItemPayload[];
    proveedorId?: string;
    proveedorNombre?: string;
    costoRentaExterna?: number;
    notas?: string;
  },
): Promise<{
  success: boolean;
  message: string;
  data: Cotizacion;
}> => {
  const response = await api.post(`/quotations/${id}/confirm-external-availability`, data);
  return response.data;
};

