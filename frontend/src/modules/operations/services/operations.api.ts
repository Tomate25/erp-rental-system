import api from '../../../shared/services/api';

const extractArray = <T>(resData: any): T[] => {
  if (Array.isArray(resData)) return resData;
  if (resData && Array.isArray(resData.data)) return resData.data;
  return [];
};

const extractObject = <T>(resData: any): T => {
  if (resData && resData.data !== undefined && !Array.isArray(resData.data)) return resData.data;
  return resData;
};

export interface ContractItem {
  id: string;
  equipoId: string;
  equipo?: {
    id: string;
    modelo: string;
    descripcion?: string;
    numeroSerie?: string;
    codigo?: string;
    tipoControl: 'SERIALIZADO' | 'POR_CANTIDAD';
    cantidadTotal: number;
    cantidadDisponible: number;
    horometro: number;
    tipoMedicionCombustible?: 'BARRAS' | 'PORCENTAJE' | 'PULGADAS' | null;
    tieneHorometro?: boolean;
    modalidadRenta?: 'SOLO_DIA' | 'SOLO_HORA' | 'DIA_Y_HORA';
    categoria?: { nombre: string };
    subcategoria?: { nombre: string };
    marca?: { nombre: string };
  };
  tipoControl: 'SERIALIZADO' | 'POR_CANTIDAD';
  cantidad: number;
  precioRenta: number;
  dias?: number | null;
  horasPorDia?: number | null;
  horasPactadas?: number | null;
  tipoTarifa?: 'DIA' | 'HORA' | null;
  horometroInicial: number;
}

export interface CorteFacturacion {
  id: string;
  contratoId: string;
  numeroCorte: number;
  fechaInicio: string;
  fechaFin: string;
  monto: number;
  estado: 'PENDIENTE' | 'FACTURADO' | 'ANULADO';
  createdAt: string;
  updatedAt: string;
  facturas?: any[];
}

export interface ContractExtensionRecord {
  id: string;
  fechaRegistro: string;
  fechaFinAnterior: string | null;
  fechaFinNueva: string | null;
  diasAdicionales: number;
  montoAdicional: number;
  tarifaDiaria?: number | null;
  motivo?: string | null;
  cortesCreados?: Array<{
    id: string;
    numeroCorte: number;
    fechaInicio: string;
    fechaFin: string;
    monto: number;
  }>;
  reservasActualizadas?: number;
  solicitudesRetornoActualizadas?: number;
}

export interface ExtendContractPayload {
  nuevaFechaFin: string;
  periodoDias?: number;
  cantidadCortes?: number;
  motivo?: string;
  horasPorDiaPorItem?: HorasPorDiaItem[];
  extenderCortePendiente?: boolean;
}

export interface ContractRescheduleRecord {
  id: string;
  fechaRegistro: string;
  fechaInicioAnterior: string | null;
  fechaFinAnterior: string | null;
  fechaInicioNueva: string | null;
  fechaFinNueva: string | null;
  diasAnteriores: number;
  diasNuevos: number;
  desplazamientoDias: number;
  conCortesFacturados: boolean;
  motivo?: string | null;
  reservasActualizadas?: number;
  solicitudesDespachoActualizadas?: number;
  solicitudesRetornoActualizadas?: number;
}

export interface RescheduleContractDatesPayload {
  fechaInicio: string;
  fechaFin: string;
  motivo?: string;
}

export interface Contract {
  id: string;
  codigo: string;
  clienteId: string;
  cliente?: {
    nombre: string;
    razonSocial?: string;
    emailFacturacion?: string;
    telefono?: string;
    rfc?: string;
    cedula?: string;
    condicionPago?: string | null;
  };
  cotizacionId?: string;
  cotizacion?: {
    numeroCotizacion: string;
    subtotal?: number;
    iva?: number;
    descuento?: number;
    total: number;
    depositoGarantia?: number;
    condiciones?: string | null;
    fechaInicioRenta?: string | null;
    fechaFinRenta?: string | null;
    items?: Array<{

      precioUnitario: number;
      cantidad: number;
      dias?: number | null;
      horas?: number | null;
      tipoCobro?: string | null;
    }>;
    asesorId?: string | null;
    asesor?: {
      id?: string;
      nombre: string;
      apellido: string;
      email?: string;
    };
  };
  fechaInicio: string;
  fechaFin: string;
  fechaFinPactada?: string | null;
  fechaCierreReal?: string | null;
  tipoCierre?: 'NORMAL' | 'ANTICIPADO' | null;
  estado: 'SIN_ABRIR' | 'ACTIVO' | 'FINALIZADO' | 'CANCELADO' | 'EN_DISPUTA';
  depositoGarantia: number;
  condiciones: string;
  items: ContractItem[];
  cortesFacturacion?: CorteFacturacion[];
  despachos?: any[];
  devoluciones?: any[];
  ampliaciones?: ContractExtensionRecord[];
  reprogramaciones?: ContractRescheduleRecord[];
  createdAt: string;
}

export interface CreateContractFromQuotationPayload {
  cotizacionId: string;
  fechaInicio: string;
  fechaFin: string;
  periodoDiasCorte?: number;
  depositoGarantia?: number;
  condiciones?: string;
}

export interface SolicitudDespacho {
  id: string;
  codigo: string;
  empresaId: string;
  sucursalId: string;
  contratoId: string;
  solicitadoPor?: string;
  fechaProgramada: string;
  direccionEntrega?: string;
  estado: 'PENDIENTE' | 'APROBADA' | 'EN_PROCESO' | 'COMPLETADA' | 'RECHAZADA' | 'CANCELADA';
  comentarios?: string;
  createdAt: string;
  contrato?: Contract;
}

export interface SolicitudRetorno {
  id: string;
  codigo: string;
  empresaId: string;
  sucursalId: string;
  contratoId: string;
  solicitadoPor?: string;
  fechaProgramada: string;
  lugarRecoleccion?: string;
  estado: 'PENDIENTE' | 'APROBADA' | 'EN_PROCESO' | 'COMPLETADA' | 'RECHAZADA' | 'CANCELADA';
  comentarios?: string;
  createdAt: string;
  contrato?: Contract;
}

export interface CreateDespachoPayload {
  contratoId: string;
  solicitudDespachoId?: string;
  operadorNombre?: string;
  vehiculoEnvio?: string;
  comentarios?: string;
  entregadoEnObra?: boolean;
  fechaEntregaObra?: string;
  actaEntregaData?: {
    fecha: string;
    hora: string;
    ampm: 'AM' | 'PM';
    entregadoPor: string;
    recibidoPor: string;
    cedula: string;
    contratoNo: string;
    fechaInicioPactada?: string;
    fechaFinPactada?: string;
    observaciones: string;
    items: Array<{
      itemNum: string | number;
      cant: number;
      descripcion: string;
      horas: string;
      combustible: string;
    }>;
  };
  items: {
    equipoId: string;
    numeroSerie?: string;
    cantidad?: number;
    horometroInicial?: number;
    estadoSalida?: string;
    checklistOk?: boolean;
    observaciones?: string;
    inspeccionSalida?: {
      combustible?: string;
      aceiteOk?: boolean;
      llantasOk?: boolean;
      hidraulicoOk?: boolean;
      motorOk?: boolean;
      fugasDetectadas?: boolean;
      observaciones?: string;
    };
  }[];
}

export interface CreateRetornoPayload {
  contratoId: string;
  actaRetornoData?: Record<string, unknown>;
  entregadoPor?: string;
  cedulaEntregante?: string;
  solicitudRetornoId?: string;
  recibidoPor: string;
  items: {
    equipoId: string;
    numeroSerie?: string;
    cantidadRetornada?: number;
    cantidadDañada?: number;
    cantidadPerdida?: number;
    horometroFinal?: number;
    daniosDetectados?: boolean;
    descripcionDanios?: string;
    combustibleRetorno?: string;
    inspeccionEstado?: {
      funcionamiento: 'FUNCIONA' | 'NO_FUNCIONA' | 'NO_VERIFICADO';
      estadoFisico: 'BUENO' | 'DESGASTE_NORMAL' | 'DANADO';
      accesoriosCompletos: boolean;
      observaciones?: string;
      fotosUrls?: string[];
    };
    danios?: {
      componente: string;
      tipoDano: string;
      severidad?: 'BAJA' | 'MEDIA' | 'ALTA' | 'PERDIDA_TOTAL';
      cobrable?: boolean;
      costoEstimado?: number;
      observaciones?: string;
    }[];
  }[];
}

export interface ContractsPaginatedCounts {
  ALL: number;
  SIN_ABRIR: number;
  ACTIVO: number;
  FINALIZADO: number;
  CANCELADO: number;
  HISTORICO: number;
  OPERATIVO: number;
}

export interface ContractsPaginatedQuery {
  page?: number;
  limit?: number;
  estado?: string;
  origen?: string;
  search?: string;
  advisorId?: string;
  all?: boolean;
}

export interface ContractsPaginatedResponse {
  items: Contract[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: ContractsPaginatedCounts;
  advisors: { id: string; nombre: string }[];
}

export const getContracts = async (params?: { excludeHistorical?: boolean }): Promise<Contract[]> => {
  const response = await api.get('/contracts', {
    params: params?.excludeHistorical ? { excludeHistorical: 'true' } : undefined,
  });
  return extractArray<Contract>(response.data);
};

export const getContractsPaginated = async (
  query: ContractsPaginatedQuery = {},
): Promise<ContractsPaginatedResponse> => {
  const params: Record<string, string | number> = {};
  if (query.page) params.page = query.page;
  if (query.limit) params.limit = query.limit;
  if (query.estado && query.estado !== 'ALL') params.estado = query.estado;
  if (query.origen && query.origen !== 'ALL') params.origen = query.origen;
  if (query.search && query.search.trim()) params.search = query.search.trim();
  if (query.advisorId && query.advisorId !== 'ALL') params.advisorId = query.advisorId;
  if (query.all) params.all = 'true';
  const response = await api.get('/contracts/paginated', { params });
  return extractObject<ContractsPaginatedResponse>(response.data);
};

export const getContractById = async (id: string): Promise<Contract> => {
  const response = await api.get(`/contracts/${id}`);
  return extractObject<Contract>(response.data);
};

export const createContractFromQuotation = async (payload: CreateContractFromQuotationPayload): Promise<Contract> => {
  const response = await api.post('/contracts/from-quotation', payload);
  return extractObject<Contract>(response.data);
};

export const createDirectContract = async (payload: {
  clienteId: string;
  fechaInicio: string;
  fechaFin: string;
  depositoGarantia?: number;
  periodoDiasCorte?: number;
  condiciones?: string;
  items: {
    equipoId?: string;
    productoId?: string;
    descripcion?: string;
    cantidad?: number;
    dias?: number;
    horasPorDia?: number;
    tipoTarifa?: 'DIA' | 'HORA';
    precioRenta: number;
    horometroInicial?: number;
  }[];
}): Promise<Contract> => {
  const response = await api.post('/contracts/direct', payload);
  return extractObject<Contract>(response.data);
};

export interface HorasPorDiaItem {
  detalleContratoId: string;
  horasPorDia: number;
}

export const generateCortes = async (
  contratoId: string,
  periodoDias: number = 30,
  cantidadCortes?: number,
  horasPorDiaPorItem?: HorasPorDiaItem[],
): Promise<CorteFacturacion[]> => {
  const response = await api.post(`/contracts/${contratoId}/generate-cortes`, {
    periodoDias,
    cantidadCortes,
    horasPorDiaPorItem,
  });
  return extractArray<CorteFacturacion>(response.data);
};

export const openContract = async (
  contratoId: string,
  periodoDias: number = 30,
  cantidadCortes?: number,
  fechaInicio?: string,
  fechaFin?: string,
  horasPorDiaPorItem?: HorasPorDiaItem[],
  condiciones?: string,
  depositoGarantia?: number,
): Promise<Contract> => {
  const response = await api.post(`/contracts/${contratoId}/abrir`, {
    periodoDias,
    cantidadCortes,
    fechaInicio,
    fechaFin,
    horasPorDiaPorItem,
    condiciones,
    depositoGarantia,
  });
  return extractObject<Contract>(response.data);
};


export const finalizeContract = async (contratoId: string): Promise<Contract> => {
  const response = await api.post(`/contracts/${contratoId}/finalizar`);
  return extractObject<Contract>(response.data);
};

export const extendContract = async (
  contratoId: string,
  payload: ExtendContractPayload,
): Promise<Contract & { ampliacionResumen?: any }> => {
  const response = await api.post(`/contracts/${contratoId}/ampliar`, payload);
  return extractObject<Contract & { ampliacionResumen?: any }>(response.data);
};

export const rescheduleContractDates = async (
  contratoId: string,
  payload: RescheduleContractDatesPayload,
): Promise<Contract> => {
  const response = await api.patch(`/contracts/${contratoId}/fechas`, payload);
  return extractObject<Contract>(response.data);
};

export const getCortes = async (contratoId: string): Promise<CorteFacturacion[]> => {
  const response = await api.get(`/contracts/${contratoId}/cortes`);
  return extractArray<CorteFacturacion>(response.data);
};

export interface ConsolidateCortesResult {
  corteConsolidado: CorteFacturacion;
  cortesAbsorbidos: Array<{
    id: string;
    numeroCorte: number;
    fechaInicio: string;
    fechaFin: string;
    monto: number;
  }>;
  totalCortesUnificados: number;
}

export const consolidateContractCortes = async (
  contratoId: string,
  corteIds?: string[],
): Promise<ConsolidateCortesResult> => {
  const response = await api.post(`/contracts/${contratoId}/cortes/consolidar`, {
    ...(corteIds && corteIds.length > 0 ? { corteIds } : {}),
  });
  return extractObject<ConsolidateCortesResult>(response.data);
};

export const createManualCorte = async (contratoId: string, fechaCorte: string, monto?: number): Promise<CorteFacturacion> => {
  const response = await api.post(`/contracts/${contratoId}/manual-corte`, { fechaCorte, monto });
  return extractObject<CorteFacturacion>(response.data);
};

export const updateCorte = async (
  contratoId: string,
  corteId: string,
  payload: { fechaInicio?: string; fechaFin?: string; monto?: number },
): Promise<CorteFacturacion> => {
  const response = await api.patch(`/contracts/${contratoId}/cortes/${corteId}`, payload);
  return extractObject<CorteFacturacion>(response.data);
};

export const deleteCorte = async (
  contratoId: string,
  corteId: string,
): Promise<{ success: boolean; message: string }> => {
  const response = await api.delete(`/contracts/${contratoId}/cortes/${corteId}`);
  return response.data;
};

// --- SOLICITUDES OPERATIVAS ---

export const getSolicitudesDespacho = async (estado?: string): Promise<SolicitudDespacho[]> => {
  const response = await api.get('/operations/solicitudes-despacho', { params: { estado } });
  return extractArray<SolicitudDespacho>(response.data);
};

export const createSolicitudDespacho = async (payload: {
  contratoId: string;
  solicitadoPor?: string;
  fechaProgramada: string;
  direccionEntrega?: string;
  comentarios?: string;
}): Promise<SolicitudDespacho> => {
  const response = await api.post('/operations/solicitudes-despacho', payload);
  return extractObject<SolicitudDespacho>(response.data);
};

export const updateEstadoSolicitudDespacho = async (id: string, estado: string, comentarios?: string): Promise<SolicitudDespacho> => {
  const response = await api.patch(`/operations/solicitudes-despacho/${id}/status`, { estado, comentarios });
  return extractObject<SolicitudDespacho>(response.data);
};

export const scheduleSolicitudDespacho = async (id: string, fechaProgramada: string): Promise<SolicitudDespacho> => {
  const response = await api.patch(`/operations/solicitudes-despacho/${id}/schedule`, { fechaProgramada });
  return extractObject<SolicitudDespacho>(response.data);
};

export const getSolicitudesRetorno = async (estado?: string): Promise<SolicitudRetorno[]> => {
  const response = await api.get('/operations/solicitudes-retorno', { params: { estado } });
  return extractArray<SolicitudRetorno>(response.data);
};

export const createSolicitudRetorno = async (payload: {
  contratoId: string;
  solicitadoPor?: string;
  fechaProgramada: string;
  lugarRecoleccion?: string;
  comentarios?: string;
}): Promise<SolicitudRetorno> => {
  const response = await api.post('/operations/solicitudes-retorno', payload);
  return extractObject<SolicitudRetorno>(response.data);
};

export const updateEstadoSolicitudRetorno = async (id: string, estado: string, comentarios?: string): Promise<SolicitudRetorno> => {
  const response = await api.patch(`/operations/solicitudes-retorno/${id}/status`, { estado, comentarios });
  return extractObject<SolicitudRetorno>(response.data);
};

// --- EJECUCIÓN OPERATIVA ---

export const getDespachos = async (): Promise<any[]> => {
  const response = await api.get('/operations/despachos');
  return extractArray<any>(response.data);
};

export const createDespacho = async (payload: CreateDespachoPayload): Promise<any> => {
  const response = await api.post('/operations/despachos', payload);
  return extractObject<any>(response.data);
};

export const getRetornos = async (): Promise<any[]> => {
  const response = await api.get('/operations/retornos');
  return extractArray<any>(response.data).map((retorno) => ({
    ...retorno,
    liquidacionRetorno: retorno.liquidacionRetorno ?? retorno.liquidacionCierre ?? null,
  }));
};

export const createRetorno = async (payload: CreateRetornoPayload): Promise<any> => {
  const response = await api.post('/operations/retornos', payload);
  return extractObject<any>(response.data);
};

export type DestinoCreditoRetorno = 'REEMBOLSO' | 'SALDO_FAVOR';

export interface ResolucionCreditoRetorno {
  destinoCredito: DestinoCreditoRetorno;
  monto: number;
  fechaProcesamiento: string;
  procesadoPorId?: string | null;
  observaciones?: string | null;
  notaCreditoId?: string;
  numeroNotaCredito?: string;
  metodoReembolso?: 'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE';
  bancoCuentaCodigo?: string;
  bancoCuentaNombre?: string;
  referenciaReembolso?: string | null;
  numeroAsiento?: string;
}

export interface LiquidacionRetorno {
  id: string;
  contratoId?: string;
  devolucionCierreId?: string;
  estado: 'PENDIENTE_APROBACION' | 'APROBADA' | 'ANULADA';
  fechaInicioCobro: string;
  fechaRecepcion: string;
  fechaFinPactada: string;
  diasPactados: number;
  diasCobrados: number;
  diasAnticipados: number;
  montoPactado: number;
  montoDevengado: number;
  montoFacturado: number;
  creditoCliente: number;
  requiereNotaCredito: boolean;
  destinoCredito?: DestinoCreditoRetorno | null;
  aprobadoPor?: string | null;
  aprobadoAt?: string | null;
  createdAt?: string;
  detalle?: {
    politica?: string;
    resolucionCredito?: ResolucionCreditoRetorno;
    [key: string]: unknown;
  } | null;
  contrato?: Contract & {
    sucursal?: { id: string; nombre: string; codigo?: string };
    cortesFacturacion?: any[];
  };
  devolucionCierre?: {
    id: string;
    codigo?: string | null;
    fechaDevolucion: string;
    recibidoPor?: string;
    actaRetornoData?: Record<string, any> | null;
    items?: any[];
  };
}

export interface DestinoCreditoPayload {
  destinoCredito: DestinoCreditoRetorno;
  metodoReembolso?: 'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE';
  bancoCuentaCodigo?: string;
  referenciaReembolso?: string;
  observaciones?: string;
}

export const getReturnSettlements = async (): Promise<LiquidacionRetorno[]> => {
  const response = await api.get('/operations/retornos/liquidaciones');
  return extractArray<LiquidacionRetorno>(response.data);
};

export const getLiquidacionRetorno = async (retornoId: string): Promise<LiquidacionRetorno> => {
  const response = await api.get(`/operations/retornos/${retornoId}/liquidacion`);
  return extractObject<LiquidacionRetorno>(response.data);
};

export const aprobarLiquidacionRetorno = async (retornoId: string): Promise<LiquidacionRetorno> => {
  const response = await api.post(`/operations/retornos/${retornoId}/liquidacion/aprobar`);
  return extractObject<LiquidacionRetorno>(response.data);
};

export const actualizarDestinoCreditoRetorno = async (
  retornoId: string,
  destinoOrPayload: DestinoCreditoRetorno | DestinoCreditoPayload,
): Promise<LiquidacionRetorno> => {
  const body =
    typeof destinoOrPayload === 'string'
      ? { destinoCredito: destinoOrPayload }
      : destinoOrPayload;
  const response = await api.patch(`/operations/retornos/${retornoId}/liquidacion/destino-credito`, body);
  return extractObject<LiquidacionRetorno>(response.data);
};

export interface SwapEquipmentPayload {
  contratoId: string;
  equipoActualId: string;
  equipoNuevoId: string;
  motivo: string;
  horometroFinalActual?: number;
  combustibleRetornoActual?: string;
  observaciones?: string;
  responsableEntrega?: string;
  responsableRecepcion?: string;
  cedulaReceptor?: string;
}

export const getCompatibleReplacements = async (
  contratoId: string,
  equipoId: string,
): Promise<{
  contrato: any;
  equipoActual: any;
  reemplazosDisponibles: any[];
}> => {
  const response = await api.get(
    `/operations/contracts/${contratoId}/compatible-replacements?equipoId=${equipoId}`,
  );
  return extractObject<any>(response.data);
};

export const swapEquipment = async (
  payload: SwapEquipmentPayload,
): Promise<any> => {
  const response = await api.post('/operations/swap-equipment', payload);
  return extractObject<any>(response.data);
};

export interface ConfirmarEntregaObraPayload {
  fechaEntregaObra?: string;
  recibidoPor?: string;
  observaciones?: string;
  horometrosEntrega?: Array<{ equipoId: string; horometroEntrega: number }>;
}

export const confirmarEntregaEnObra = async (
  despachoId: string,
  payload: ConfirmarEntregaObraPayload,
): Promise<any> => {
  const response = await api.patch(`/operations/despachos/${despachoId}/confirmar-entrega`, payload);
  return extractObject<any>(response.data);
};

export interface OvertimeItemSummary {
  equipoId: string;
  equipoNombre: string;
  tipoTarifa: 'DIA' | 'HORA';
  cantidad: number;
  horometroSalida: number;
  horometroRetorno: number;
  horasHorometro: number;
  horasRelojEnObra: number;
  diasEnObra: number;
  horasPromedioPorDia: number;
  horasPromedioJornadaConfig: number;
  horasPactadas: number;
  horasUsadasBase: number;
  fuenteCalculo: 'HOROMETRO' | 'RELOJ' | 'DIA_CALENDARIO';
  toleranciaMinutos: number;
  horasExtra: number;
  diasExtra: number;
  tarifaAplicada: number;
  subtotalExtra: number;
  ivaExtra: number;
  totalExtra: number;
  nota: string;
}

export interface ReturnOvertimeSummary {
  politica: {
    horasPromedioJornada: number;
    toleranciaAtrasoMinutos: number;
    modoCalculoHorasExtra: string;
  };
  fechaInicioCobro: string;
  fechaRecepcion: string;
  totalHorasUsadas: number;
  promedioHorasDiaGlobal: number;
  totalHorasExtra: number;
  totalDiasExtra: number;
  subtotalExtra: number;
  ivaExtra: number;
  totalExtra: number;
  estadoSobretiempo: 'SIN_CARGO' | 'PENDIENTE' | 'FACTURADO' | 'EXONERADO';
  facturaId?: string | null;
  numeroFactura?: string | null;
  motivoExoneracion?: string | null;
  items: OvertimeItemSummary[];
}

export interface OvertimeReturnRecord {
  id: string;
  codigo?: string | null;
  contratoId: string;
  fechaDevolucion: string;
  recibidoPor?: string;
  contrato?: Contract;
  controlHoras: ReturnOvertimeSummary;
}

export const getOvertimeReturns = async (): Promise<OvertimeReturnRecord[]> => {
  const response = await api.get('/operations/retornos/sobretiempo');
  return extractArray<OvertimeReturnRecord>(response.data);
};

export const facturarSobretiempoRetorno = async (
  retornoId: string,
  payload: {
    subtotalAjustado?: number;
    condicionPago?: 'CONTADO' | 'CREDITO';
    metodoPago?: 'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE';
    bancoCuentaCodigo?: string;
    referenciaPago?: string;
    observaciones?: string;
  },
): Promise<any> => {
  const response = await api.post(`/operations/retornos/${retornoId}/sobretiempo/facturar`, payload);
  return extractObject<any>(response.data);
};

export const exonerarSobretiempoRetorno = async (
  retornoId: string,
  motivo: string,
): Promise<any> => {
  const response = await api.post(`/operations/retornos/${retornoId}/sobretiempo/exonerar`, { motivo });
  return extractObject<any>(response.data);
};

export const getCanVoidOperationActas = async (): Promise<boolean> => {
  const response = await api.get('/operations/actas/permiso-anulacion');
  const data = extractObject<{ canVoidActas?: boolean }>(response.data);
  return Boolean(data?.canVoidActas);
};

export const voidDespachoActa = async (
  despachoId: string,
  motivo: string,
): Promise<any> => {
  const response = await api.post(`/operations/despachos/${despachoId}/anular`, { motivo });
  return extractObject<any>(response.data);
};

export const voidRetornoActa = async (
  retornoId: string,
  motivo: string,
): Promise<any> => {
  const response = await api.post(`/operations/retornos/${retornoId}/anular`, { motivo });
  return extractObject<any>(response.data);
};

