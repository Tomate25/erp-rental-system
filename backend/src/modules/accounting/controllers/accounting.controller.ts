import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AccountingService } from '../services/accounting.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles, StrictRoles } from '../../auth/decorators/roles.decorator';
import { GetUser } from '../../auth/decorators/get-user.decorator';
import {
  AnularAsientoDto,
  CrearAsientoManualDto,
  CrearCierreContableDto,
  GuardarSaldosInicialesDto,
  ImportarExcelContableDto,
  ReabrirCierreContableDto,
  RecerrarCierreContableDto,
} from '../dto/accounting.dto';

@Controller('accounting')
export class AccountingController {
  constructor(private readonly accountingService: AccountingService) {}

  // --- CATÁLOGO OFICIAL DE CUENTAS BM CONSTRUCCIONES (119 Cuentas Detalle / 163 Nodos) ---
  // Catálogo de la empresa autenticada (nunca se acepta empresaId desde la URL)
  @Get('catalogo')
  @UseGuards(JwtAuthGuard)
  async getCatalogoCuentas(
    @GetUser('empresaId') empresaId: string,
    @Query('nivel') nivel?: string,
    @Query('q') q?: string,
  ) {
    const data = await this.accountingService.getCatalogoCuentas(
      nivel ? Number(nivel) : undefined,
      q,
      empresaId,
    );
    return {
      success: true,
      data,
    };
  }

  // --- DATOS Y SALDOS INICIALES + IMPORTACIÓN DE EXCEL BM ---
  @Get('saldos-iniciales')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async getSaldosIniciales(@GetUser('empresaId') empresaId: string) {
    const data = await this.accountingService.getSaldosIniciales(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Put('saldos-iniciales')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD')
  async guardarSaldosIniciales(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() dto: GuardarSaldosInicialesDto,
  ) {
    const data = await this.accountingService.guardarSaldosIniciales(
      empresaId,
      dto,
      usuarioId,
    );
    return {
      success: true,
      data,
    };
  }

  @Post('saldos-iniciales/importar')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD')
  async importarExcelContable(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() dto: ImportarExcelContableDto,
  ) {
    const data = await this.accountingService.importarCatalogoYSaldos(
      empresaId,
      dto,
      usuarioId,
    );
    return {
      success: true,
      data,
    };
  }

  @Post('saldos-iniciales/restaurar-oficial')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD')
  async restaurarSaldosOficialesBm(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.accountingService.cargarSaldosOficialesBm(
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      data,
    };
  }

  // --- BALANZA DE COMPROBACIÓN (TRIAL BALANCE) ---
  @Get('balanza-comprobacion')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async getBalanzaComprobacion(
    @GetUser('empresaId') empresaId: string,
    @Query('sucursalId') sucursalId?: string,
  ) {
    const data = await this.accountingService.getBalanzaComprobacion(
      empresaId,
      sucursalId,
    );
    return {
      success: true,
      data,
    };
  }

  // --- LIBRO DIARIO DE PÓLIZAS AUTOMÁTICAS ---
  @Get('libro-diario')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async getLibroDiario(
    @GetUser('empresaId') empresaId: string,
    @Query('limit') limit?: string,
  ) {
    const data = await this.accountingService.getLibroDiario(
      empresaId,
      limit ? Number(limit) : 50,
    );
    return {
      success: true,
      data,
    };
  }

  // --- EXPORTACIÓN A QUICKBOOKS (IIF DESKTOP / CSV ONLINE) ---
  @Get('quickbooks-export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async exportQuickBooks(
    @GetUser('empresaId') empresaId: string,
    @Query('formato') formato: 'IIF' | 'CSV' = 'IIF',
  ) {
    const data = await this.accountingService.exportQuickBooks(
      empresaId,
      formato === 'CSV' ? 'CSV' : 'IIF',
    );
    return {
      success: true,
      data,
    };
  }

  // --- REPORTES FINANCIEROS Y OPERATIVOS EXISTENTES ---
  @Get('cxc')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async getCuentasPorCobrar(@GetUser('empresaId') empresaId: string) {
    const data = await this.accountingService.getCuentasPorCobrar(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Get('cxp')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async getCuentasPorPagar(@GetUser('empresaId') empresaId: string) {
    const data = await this.accountingService.getCuentasPorPagar(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Get('estado-resultados')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async getEstadoResultados(@GetUser('empresaId') empresaId: string) {
    const data = await this.accountingService.getEstadoResultados(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Get('balance-general')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async getBalanceGeneral(@GetUser('empresaId') empresaId: string) {
    const data = await this.accountingService.getBalanceGeneral(empresaId);
    return {
      success: true,
      data,
    };
  }

  // --- APARTADO BANCARIO Y CAJA (SALDOS EN TIEMPO REAL) ---
  @Get('bancos')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async getCuentasBancarias(
    @GetUser('empresaId') empresaId: string,
    @Query('sucursalId') sucursalId?: string,
  ) {
    const data = await this.accountingService.getCuentasBancarias(
      empresaId,
      sucursalId,
    );
    return {
      success: true,
      data,
    };
  }

  // --- COMPROBANTES Y ASIENTOS CONTABLES (MANUALES Y OPERATIVOS) ---
  @Get('asientos')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async listarAsientos(
    @GetUser('empresaId') empresaId: string,
    @Query('origenModulo') origenModulo?: string,
    @Query('tipoAsiento') tipoAsiento?: string,
    @Query('limit') limit?: string,
  ) {
    const data = await this.accountingService.listarAsientos(empresaId, {
      origenModulo,
      tipoAsiento,
      limit: limit ? Number(limit) : 100,
    });
    return {
      success: true,
      data,
    };
  }

  @Post('asientos')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD')
  async crearAsientoManual(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() dto: CrearAsientoManualDto,
  ) {
    const data = await this.accountingService.crearAsientoManual(
      empresaId,
      dto,
      usuarioId,
    );
    return {
      success: true,
      data,
    };
  }

  @Post('asientos/:id/anular')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD')
  @StrictRoles()
  async anularAsientoManual(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Param('id') id: string,
    @Body() dto: AnularAsientoDto,
  ) {
    const data = await this.accountingService.anularAsientoManual(
      empresaId,
      id,
      usuarioId,
      dto?.motivo,
    );
    return {
      success: true,
      data,
    };
  }

  // --- CIERRES CONTABLES E HISTÓRICO CONGELADO (BALANZA, P&L, BALANCE GENERAL) ---
  @Get('cierres')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async listarCierresContables(@GetUser('empresaId') empresaId: string) {
    const data = await this.accountingService.listarCierresContables(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Get('cierres/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'FACTURACION')
  async obtenerCierreContable(
    @GetUser('empresaId') empresaId: string,
    @Param('id') id: string,
  ) {
    const data = await this.accountingService.obtenerCierreContable(
      empresaId,
      id,
    );
    return {
      success: true,
      data,
    };
  }

  @Post('cierres')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD')
  @StrictRoles()
  async crearCierreContable(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @GetUser('nombre') usuarioNombre: string,
    @Body() dto: CrearCierreContableDto,
  ) {
    const data = await this.accountingService.crearCierreContable(
      empresaId,
      dto,
      { id: usuarioId, nombre: usuarioNombre },
    );
    return {
      success: true,
      data,
    };
  }

  @Post('cierres/:id/reabrir')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE')
  @StrictRoles()
  async reabrirCierreContable(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Param('id') id: string,
    @Body() dto: ReabrirCierreContableDto,
  ) {
    const data = await this.accountingService.reabrirCierreContable(
      empresaId,
      id,
      usuarioId,
      dto.motivo,
    );
    return {
      success: true,
      data,
    };
  }

  @Post('cierres/:id/recerrar')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD')
  @StrictRoles()
  async recerrarCierreContable(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @GetUser('nombre') usuarioNombre: string,
    @Param('id') id: string,
    @Body() dto: RecerrarCierreContableDto,
  ) {
    const data = await this.accountingService.recerrarCierreContable(
      empresaId,
      id,
      dto,
      { id: usuarioId, nombre: usuarioNombre },
    );
    return {
      success: true,
      data,
    };
  }
}
