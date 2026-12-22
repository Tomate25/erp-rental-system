import type { Client } from '../../clients/types/client.types';
import type { Equipment } from '../../inventory/types/inventory.types';

export type EstadoReserva = 'PENDIENTE' | 'CONFIRMADA' | 'CANCELADA';

export interface Reserva {
  id: string;
  contratoId: string;
  equipoId: string;
  fechaInicio: string;
  fechaFin: string;
  estado: EstadoReserva;
  
  equipo?: Equipment;
  contrato?: {
    codigo: string;
    cliente: Client;
  };
}

export interface EquipmentPeriodStatus {
  id: string;
  estadoEquipo?: Equipment['estado'];
  codigo?: string | null;
  descripcion: string;
  modelo: string;
  numeroSerie: string | null;
  categoriaId: string;
  categoriaNombre?: string;
  subcategoriaNombre?: string;
  productoId?: string | null;
  productoNombre?: string | null;
  marcaNombre?: string;
  tipoControl: 'SERIALIZADO' | 'POR_CANTIDAD';
  cantidadTotal: number;
  cantidadDisponibleActual: number;
  cantidadDisponiblePeriodo: number;
  isAvailable: boolean;
  statusPeriodo: 'DISPONIBLE' | 'OCUPADO' | 'PARCIAL' | 'MANTENIMIENTO';
  fechaEstimadaLiberacion: string | null;
  motivoOcupacion: string | null;
  unidadesEnUso?: number;
  unidadesEnCotizacion?: number;
  unidadesEnMantenimiento?: number;
  enMantenimientoProgramado?: boolean;
  detalleUso?: string[];
  detalleCotizaciones?: string[];
  detalleMantenimiento?: string[];
  precioRentaDia: number;
  precioRentaHora: number;
  precioDiaB?: number;
  precioDiaC?: number;
  precioHoraB?: number;
  precioHoraC?: number;
  modalidadRenta?: 'SOLO_HORA' | 'SOLO_DIA' | 'AMBAS';
  isLineaAmarilla?: boolean;
  origenEquipo?: 'PROPIO' | 'PROVEEDOR';
  proveedorNombre?: string | null;
  precioProveedor?: number | null;
  disponibleParaRenta?: boolean;
}
