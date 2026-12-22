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
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles, StrictRoles } from '../../auth/decorators/roles.decorator';
import { GetUser } from '../../auth/decorators/get-user.decorator';
import { PayrollService } from '../services/payroll.service';
import {
  CreateEmpleadoDto,
  UpdateEmpleadoDto,
  CreatePeriodoNominaDto,
  CreateNovedadNominaDto,
  CalcularPlanillaDto,
  CalcularLiquidacionDto,
  DevolverPlanillaDto,
  AnularPlanillaDto,
  FiltroHistorialPlanillasDto,
  UpdateParametrosNominaDto,
} from '../dto/payroll.dto';

@Controller('payroll')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'RRHH')
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Post('seed-defaults')
  async seedDefaults(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    return this.payrollService.seedDefaultParameters(empresaId, usuarioId);
  }

  @Get('parameters')
  async getParameters(@GetUser('empresaId') empresaId: string) {
    return this.payrollService.getParametros(empresaId);
  }

  @Put('parameters')
  async updateParameters(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() dto: UpdateParametrosNominaDto,
  ) {
    return this.payrollService.updateParametros(empresaId, dto, usuarioId);
  }

  @Post('parameters/reset')
  async resetParameters(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    return this.payrollService.resetParametros(empresaId, usuarioId);
  }

  @Get('employees')
  async listEmployees(
    @GetUser('empresaId') empresaId: string,
    @Query('estado') estado?: any,
    @Query('sucursalId') sucursalId?: string,
  ) {
    return this.payrollService.listEmpleados(empresaId, { estado, sucursalId });
  }

  @Post('employees')
  async createEmployee(
    @GetUser('empresaId') empresaId: string,
    @Body() dto: CreateEmpleadoDto,
  ) {
    return this.payrollService.createEmpleado(empresaId, dto);
  }

  @Put('employees/:id')
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD', 'RRHH')
  async updateEmployee(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Param('id') id: string,
    @Body() dto: UpdateEmpleadoDto,
  ) {
    return this.payrollService.updateEmpleado(empresaId, id, dto, usuarioId);
  }

  @Get('employees/:id/historial-pagos')
  async getHistorialPagosEmpleado(
    @GetUser('empresaId') empresaId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.getHistorialPagosEmpleado(empresaId, id);
  }

  @Get('employees/:id')
  async getEmployee(
    @GetUser('empresaId') empresaId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.getEmpleado(empresaId, id);
  }

  @Get('periods')
  async listPeriods(@GetUser('empresaId') empresaId: string) {
    return this.payrollService.listPeriodos(empresaId);
  }

  @Post('periods')
  async createPeriod(
    @GetUser('empresaId') empresaId: string,
    @Body() dto: CreatePeriodoNominaDto,
  ) {
    return this.payrollService.createPeriodo(empresaId, dto);
  }

  @Post('novedades')
  async createNovedad(
    @GetUser('empresaId') empresaId: string,
    @Body() dto: CreateNovedadNominaDto,
  ) {
    return this.payrollService.createNovedad(empresaId, dto);
  }

  @Get('planillas/historial')
  async getHistorialPlanillas(
    @GetUser('empresaId') empresaId: string,
    @Query() filtros: FiltroHistorialPlanillasDto,
  ) {
    return this.payrollService.getHistorialPlanillas(empresaId, filtros);
  }

  @Get('planillas/:id/bitacora')
  async getBitacoraPlanilla(
    @GetUser('empresaId') empresaId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.getBitacoraPlanilla(empresaId, id);
  }

  @Get('planillas/:id')
  async getPlanillaDetalle(
    @GetUser('empresaId') empresaId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.getPlanillaDetalle(empresaId, id);
  }

  @Post('planillas/calcular')
  async calcularPlanilla(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() dto: CalcularPlanillaDto,
  ) {
    return this.payrollService.calcularPlanilla(empresaId, dto, usuarioId);
  }

  @Post('planillas/:id/revisar')
  async revisarPlanilla(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.revisarPlanilla(empresaId, id, usuarioId);
  }

  @Post('planillas/:id/devolver')
  async devolverPlanilla(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Param('id') id: string,
    @Body() dto: DevolverPlanillaDto,
  ) {
    return this.payrollService.devolverPlanilla(empresaId, id, usuarioId, dto.motivo);
  }

  @Post('planillas/:id/aprobar')
  @Roles('ADMIN', 'GERENTE')
  @StrictRoles()
  async aprobarPlanilla(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.aprobarPlanilla(empresaId, id, usuarioId);
  }

  @Post('planillas/:id/pagar')
  @Roles('ADMIN', 'GERENTE', 'CONTABILIDAD')
  @StrictRoles()
  async marcarPagada(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.marcarPagada(empresaId, id, usuarioId);
  }

  @Post('planillas/:id/anular')
  @Roles('ADMIN', 'GERENTE')
  @StrictRoles()
  async anularPlanilla(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Param('id') id: string,
    @Body() dto: AnularPlanillaDto,
  ) {
    return this.payrollService.anularPlanilla(empresaId, id, usuarioId, dto.motivo);
  }

  @Post('liquidaciones')
  async liquidacionFinal(
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() dto: CalcularLiquidacionDto,
  ) {
    return this.payrollService.liquidacionFinal(empresaId, dto, usuarioId);
  }

  @Get('colilla/:planillaEmpleadoId')
  async getColilla(
    @GetUser('empresaId') empresaId: string,
    @Param('planillaEmpleadoId') planillaEmpleadoId: string,
  ) {
    return this.payrollService.getColilla(empresaId, planillaEmpleadoId);
  }
}
