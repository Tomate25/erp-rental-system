import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

// Borra datos operativos de forma masiva: nunca debe ejecutarse en producción
// ni sin confirmación explícita.
if (
  process.env.NODE_ENV === 'production' ||
  /erp_prod/i.test(process.env.DATABASE_URL || '') ||
  process.env.CONFIRM_CLEAN_DATABASE !== 'SI_BORRAR_DATOS'
) {
  console.error(
    'Abortado: defina CONFIRM_CLEAN_DATABASE=SI_BORRAR_DATOS y use una base distinta de producción.',
  );
  process.exit(1);
}

const connectionString =
  process.env.DATABASE_URL ??
  (() => {
    throw new Error('DATABASE_URL no está definida');
  })();
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function cleanDatabaseForFreshProcess() {
  console.log(
    '🔄 Iniciando limpieza de base de datos para reinicio de circuito...',
  );

  try {
    // 1. Eliminar inspecciones, devoluciones y despachos
    console.log('🧹 Limpiando Inspecciones, Devoluciones y Despachos...');
    await prisma.inspeccionDano.deleteMany();
    await prisma.detalleDevolucion.deleteMany();
    await prisma.devolucion.deleteMany();
    await prisma.inspeccionSalida.deleteMany();
    await prisma.detalleDespacho.deleteMany();
    await prisma.despacho.deleteMany();
    await prisma.solicitudRetorno.deleteMany();
    await prisma.solicitudDespacho.deleteMany();

    // 2. Eliminar Mantenimientos y Lecturas de Horómetros
    console.log('🧹 Limpiando Mantenimientos y Lecturas de Horómetros...');
    await prisma.mantenimiento.deleteMany();
    await prisma.lecturaHorometro.deleteMany();

    // 3. Eliminar Financiero (Pagos, Facturas, Recibos y Cortes de Facturación)
    console.log('🧹 Limpiando Pagos, Facturas, Recibos y Cortes de Facturación...');
    await prisma.reciboCajaAplicacion.deleteMany();
    await prisma.reciboCaja.deleteMany();
    await prisma.pago.deleteMany();
    await prisma.corteFacturacion.deleteMany();
    await prisma.factura.deleteMany();
    await prisma.notaDebito.deleteMany();
    await prisma.arregloPagoCuota.deleteMany();
    await prisma.arregloPagoDocumento.deleteMany();
    await prisma.arregloPago.deleteMany();
    await prisma.anticipoCliente.deleteMany();

    // 4. Eliminar Contratos, Cotizaciones, Reservas y Solicitudes
    console.log(
      '🧹 Limpiando Contratos, Cotizaciones, Reservas y Solicitudes...',
    );
    await prisma.reserva.deleteMany();
    await prisma.detalleContrato.deleteMany();
    await prisma.contrato.deleteMany();
    await prisma.detalleCotizacion.deleteMany();
    await prisma.cotizacion.deleteMany();
    await prisma.solicitud.deleteMany();
    await prisma.notificacion.deleteMany();

    // 5. Restablecer secuencias y correlativos de documentos a 0
    console.log('🔢 Restableciendo correlativos y series a 0...');
    if ((prisma as any).serieDocumentoUso) {
      await (prisma as any).serieDocumentoUso.deleteMany();
    }
    await prisma.$executeRawUnsafe(
      `UPDATE series_documento SET numero_actual = 0`,
    );
    await prisma.$executeRawUnsafe(
      `UPDATE secuencias_numeracion SET ultimo_valor = 0`,
    );

    // 6. Restablecer Estado del Inventario (Maquinaria y Equipos a DISPONIBLE)
    console.log('🚜 Restableciendo estados de Inventario a DISPONIBLE...');
    await prisma.$executeRawUnsafe(
      `UPDATE equipos SET estado = 'DISPONIBLE', cantidad_disponible = cantidad_total, updated_at = NOW()`,
    );

    console.log('✅ Base de datos restaurada con éxito.');
    console.log(
      '📌 Preservados: Clientes, Catálogo de Inventarios (Maquinaria), Usuarios, Empresas y Sucursales.',
    );
    console.log(
      '🚀 Listo para probar el circuito desde Cotización ➔ Contrato ➔ Cortes ➔ Facturación ➔ CxC.',
    );
  } catch (error) {
    console.error('❌ Error durante la limpieza:', error);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void cleanDatabaseForFreshProcess();
