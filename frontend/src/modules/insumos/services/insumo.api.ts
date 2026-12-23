import api from '../../../shared/services/api';
import type {
  Insumo,
  CreateInsumoPayload,
  UpdateInsumoPayload,
  AjustarStockPayload,
  CategoriaInsumo,
  RegistrarMovimientoPayload,
  RegistrarSalidaMasivaPayload,
  RegistrarSalidaMasivaResponse,
  InsumoMovimiento,
  TipoMovimientoInsumo,
  MovimientosListResponse,
  CreateCategoriaInsumoPayload,
  CategoriaInsumoRecord,
} from '../types/insumo.types';

const extractArray = <T>(resData: any): T[] => {
  if (Array.isArray(resData)) return resData;
  if (resData && Array.isArray(resData.data)) return resData.data;
  return [];
};

const extractObject = <T>(resData: any): T => {
  if (resData && resData.data !== undefined && !Array.isArray(resData.data)) return resData.data;
  return resData;
};

export const getInsumos = async (params?: {
  categoria?: CategoriaInsumo;
  activo?: boolean;
  search?: string;
  bajoStock?: boolean;
}): Promise<Insumo[]> => {
  const response = await api.get('/insumos', { params });
  return extractArray<Insumo>(response.data);
};

export const getInsumoById = async (id: string): Promise<Insumo> => {
  const response = await api.get(`/insumos/${id}`);
  return extractObject<Insumo>(response.data);
};

export const createInsumo = async (data: CreateInsumoPayload): Promise<Insumo> => {
  const response = await api.post('/insumos', data);
  return extractObject<Insumo>(response.data);
};

export const updateInsumo = async (
  id: string,
  data: UpdateInsumoPayload,
): Promise<Insumo> => {
  const response = await api.put(`/insumos/${id}`, data);
  return extractObject<Insumo>(response.data);
};

export const ajustarStockInsumo = async (
  id: string,
  data: AjustarStockPayload,
): Promise<Insumo> => {
  const response = await api.patch(`/insumos/${id}/ajustar-stock`, data);
  return extractObject<Insumo>(response.data);
};

export const deleteInsumo = async (
  id: string,
): Promise<{ success: boolean; message: string; eliminado?: boolean; activo?: boolean }> => {
  const response = await api.delete(`/insumos/${id}`);
  return response.data;
};

export const registrarMovimientoInsumo = async (
  data: RegistrarMovimientoPayload,
): Promise<{ movimiento: InsumoMovimiento; insumo: Insumo }> => {
  const response = await api.post('/insumos/movimientos', data);
  return extractObject<{ movimiento: InsumoMovimiento; insumo: Insumo }>(response.data);
};

export const registrarSalidaMasivaInsumos = async (
  data: RegistrarSalidaMasivaPayload,
): Promise<RegistrarSalidaMasivaResponse> => {
  const response = await api.post('/insumos/movimientos/salida-masiva', data);
  return extractObject<RegistrarSalidaMasivaResponse>(response.data);
};

export const getMovimientosInsumos = async (params?: {
  insumoId?: string;
  tipo?: TipoMovimientoInsumo;
  search?: string;
  limit?: number;
  offset?: number;
  fechaDesde?: string;
  fechaHasta?: string;
}): Promise<MovimientosListResponse> => {
  const response = await api.get('/insumos/movimientos', { params });
  return extractObject<MovimientosListResponse>(response.data);
};

/** Recorre el kardex completo de un filtro. La impresión de un rango no puede quedarse en la primera página. */
export const getAllMovimientosInsumos = async (params?: {
  insumoId?: string;
  tipo?: TipoMovimientoInsumo;
  search?: string;
  fechaDesde?: string;
  fechaHasta?: string;
}): Promise<InsumoMovimiento[]> => {
  const limit = 500;
  const items: InsumoMovimiento[] = [];
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;
  while (offset < total && offset < 10000) {
    const page = await getMovimientosInsumos({ ...params, limit, offset });
    const batch = page.items || [];
    total = page.total || 0;
    items.push(...batch);
    if (batch.length === 0) break;
    offset += batch.length;
  }
  return items;
};

export const getCategoriasInsumos = async (): Promise<string[]> => {
  const response = await api.get('/insumos/categorias');
  const d = response.data;
  if (d && Array.isArray(d.data?.nombres)) return d.data.nombres;
  if (d && Array.isArray(d.nombres)) return d.nombres;
  if (Array.isArray(d)) return d;
  if (d && Array.isArray(d.data)) return d.data;
  return [];
};

export const createCategoriaInsumo = async (
  data: CreateCategoriaInsumoPayload,
): Promise<CategoriaInsumoRecord> => {
  const response = await api.post('/insumos/categorias', data);
  return extractObject<CategoriaInsumoRecord>(response.data);
};
