import { BadRequestException } from '@nestjs/common';

/**
 * Los saldos iniciales y el catálogo afectan todos los períodos; no se pueden
 * reescribir mientras exista algún cierre contable vigente.
 */
export async function assertSinCierresVigentes(
  db: any,
  empresaId: string,
): Promise<void> {
  const delegate = db?.cierreContable;
  if (!delegate?.findFirst || !empresaId) return;
  const cierre = await delegate.findFirst({
    where: { empresaId, estado: 'CERRADO' },
    select: { codigoPeriodo: true, nombrePeriodo: true },
  });
  if (cierre) {
    throw new BadRequestException(
      `Existen períodos cerrados (${cierre.nombrePeriodo}). Reabra los cierres antes de modificar saldos iniciales o el catálogo.`,
    );
  }
}

/**
 * Rechaza cualquier movimiento contable fechado dentro de un período cerrado con
 * bloqueo de movimientos. Debe llamarse en toda operación que genere o modifique
 * asientos (manuales o automáticos) o que reciba una fecha contable del usuario.
 */
export async function assertFechaContableAbierta(
  db: any,
  empresaId: string,
  fecha: Date | string | null | undefined,
): Promise<void> {
  const delegate = db?.cierreContable;
  if (!delegate?.findFirst || !empresaId) return;

  const fechaObj =
    fecha instanceof Date
      ? fecha
      : fecha
        ? new Date(String(fecha).slice(0, 10))
        : new Date();
  if (Number.isNaN(fechaObj.getTime())) return;

  const cierre = await delegate.findFirst({
    where: {
      empresaId,
      estado: 'CERRADO',
      bloquearMovimientos: true,
      fechaCorte: { gte: fechaObj },
    },
    orderBy: { fechaCorte: 'desc' },
  });

  if (cierre) {
    const corteIso = new Date(cierre.fechaCorte).toISOString().slice(0, 10);
    throw new BadRequestException(
      `El período "${cierre.nombrePeriodo}" (${cierre.codigoPeriodo}) está cerrado y bloqueado hasta ${corteIso}. Registre el movimiento con fecha posterior o solicite la reapertura del período.`,
    );
  }
}
