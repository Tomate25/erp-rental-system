export interface FinalizeBlocker {
  code:
    | 'EQUIPOS_EN_OBRA'
    | 'RETORNO_ANTICIPADO_PENDIENTE'
    | 'EXCEDENTE_SIN_DESTINO'
    | 'CORTES_PENDIENTES';
  title: string;
  detail: string;
}

const formatCordobas = (amount: number) => {
  const val = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return `C$ ${val.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export function getContractOpsSummary(c: any) {
  const despachos = c?.despachos || [];
  const devoluciones = c?.devoluciones || [];
  const totalDespachado = despachos.reduce(
    (sum: number, d: any) => sum + (d.items || []).reduce((s: number, it: any) => s + (Number(it.cantidad) || 0), 0),
    0,
  );
  const totalRetornado = devoluciones.reduce(
    (sum: number, r: any) =>
      sum +
      (r.items || []).reduce(
        (s: number, it: any) => s + (Number(it.cantidadRetornada) || 0) + (Number(it.cantidadPerdida) || 0),
        0,
      ),
    0,
  );
  const enObra = Math.max(0, totalDespachado - totalRetornado);
  const todosDevueltos = totalDespachado > 0 && enObra === 0;
  const cortesPendientes = (c?.cortesFacturacion || []).filter((ct: any) => ct.estado === 'PENDIENTE').length;
  const liquidacion = c?.liquidacionRetorno || null;
  const liquidacionPendienteAprobacion = Boolean(liquidacion && liquidacion.estado === 'PENDIENTE_APROBACION');
  const liquidacionPendienteDestino = Boolean(
    liquidacion &&
      liquidacion.estado === 'APROBADA' &&
      Number(liquidacion.creditoCliente || 0) > 0 &&
      !liquidacion.destinoCredito,
  );
  const liquidacionPendienteCaja = liquidacionPendienteAprobacion || liquidacionPendienteDestino;
  const sustituciones = despachos.filter((d: any) => d.actaEntregaData?.tipoActa === 'SUSTITUCION');
  const listoParaCerrar =
    c?.estado === 'ACTIVO' && todosDevueltos && cortesPendientes === 0 && !liquidacionPendienteCaja;

  const blockers: FinalizeBlocker[] = [];
  if (enObra > 0) {
    blockers.push({
      code: 'EQUIPOS_EN_OBRA',
      title: 'Equipos pendientes de retorno',
      detail: `Hay ${enObra} unidad(es) aún en obra (${totalRetornado}/${totalDespachado} devueltas). Registra la devolución en Operaciones antes de cerrar el contrato.`,
    });
  }
  if (liquidacionPendienteAprobacion) {
    blockers.push({
      code: 'RETORNO_ANTICIPADO_PENDIENTE',
      title: 'Retorno anticipado pendiente de aprobación',
      detail:
        'Este contrato tiene una liquidación por retorno anticipado pendiente de aprobación en Facturación y Caja. Debes aprobarla primero para poder cerrar el contrato.',
    });
  }
  if (liquidacionPendienteDestino) {
    blockers.push({
      code: 'EXCEDENTE_SIN_DESTINO',
      title: 'Excedente de retorno anticipado sin destino definido',
      detail: `Debes elegir en Facturación y Caja si el excedente a favor del cliente (${formatCordobas(Number(liquidacion.creditoCliente || 0))}) se deja como Saldo a Favor o se devuelve como Reembolso.`,
    });
  }
  if (cortesPendientes > 0) {
    blockers.push({
      code: 'CORTES_PENDIENTES',
      title: `${cortesPendientes} corte(s) de facturación pendiente(s)`,
      detail: liquidacionPendienteAprobacion
        ? `Existen ${cortesPendientes} corte(s) en estado PENDIENTE. Al aprobar el retorno anticipado en Facturación y Caja, los cortes posteriores a la recepción se ajustan o anulan automáticamente.`
        : `Existen ${cortesPendientes} corte(s) en estado PENDIENTE. Factúralos o ajústalos antes de cerrar el contrato.`,
    });
  }

  return {
    totalDespachado,
    totalRetornado,
    enObra,
    todosDevueltos,
    cortesPendientes,
    liquidacion,
    liquidacionPendienteAprobacion,
    liquidacionPendienteDestino,
    liquidacionPendienteCaja,
    sustituciones,
    listoParaCerrar,
    blockers,
  };
}
