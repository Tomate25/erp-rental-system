export interface MaintenanceExpense {
  tipo: 'REPUESTO' | 'MANO_OBRA' | 'TERCERO';
  descripcion: string;
  monto: number;
  aplicaIva?: 'INCLUIDO' | 'EXENTO' | 'MAS_IVA';
  comprobanteUrl?: string | null;
  cobrableCliente?: boolean;
  insumoId?: string | null;
  cantidad?: number | null;
}

export interface Maintenance {
  id: string;
  codigo?: string | null;
  equipoId: string;
  detalleDevolucionId?: string | null;
  cobrableCliente?: boolean;
  tipo: 'PREVENTIVO' | 'CORRECTIVO';
  estado: 'PROGRAMADO' | 'EN_PROCESO' | 'COMPLETADO' | 'CANCELADO';
  fechaProgramacion: string;
  fechaEjecucion?: string | null;
  horometroServicio: number;
  descripcion: string;
  costo: number;
  gastos?: MaintenanceExpense[] | null;
  insumosUtilizados?: string | null;
  createdAt: string;
  updatedAt: string;
  equipo?: {
    id: string;
    modelo: string;
    descripcion?: string | null;
    numeroSerie?: string | null;
    codigo?: string | null;
    estado?: string;
    horometro?: number;
    sucursal?: { id: string; nombre: string } | null;
    categoria?: { nombre: string };
    subcategoria?: { nombre: string } | null;
    marca?: { nombre: string };
  };
}

