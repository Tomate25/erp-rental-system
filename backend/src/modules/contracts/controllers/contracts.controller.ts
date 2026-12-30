import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  ForbiddenException,
} from '@nestjs/common';
import { ContractsService } from '../services/contracts.service';
import {
  CreateContractFromQuotationDto,
  CreateDirectContractDto,
} from '../dto/create-contract.dto';
import {
  GenerateCortesDto,
  CreateManualCorteDto,
  UpdateCorteDto,
  ExtendContractDto,
  ConsolidateCortesDto,
  RescheduleContractDatesDto,
} from '../dto/create-corte.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { GetUser } from '../../auth/decorators/get-user.decorator';

@Controller('contracts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ContractsController {
  constructor(private readonly contractsService: ContractsService) {}

  @Post('direct')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async createDirect(
    @Body() dto: CreateDirectContractDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.createDirect(
      dto,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message: `Contrato directo ${data.codigo} generado exitosamente`,
      data,
    };
  }

  @Post('from-quotation')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async createFromQuotation(
    @Body() dto: CreateContractFromQuotationDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.createFromQuotation(
      dto,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message: `Contrato ${data.codigo} generado exitosamente a partir de la cotización Aprobada`,
      data,
    };
  }

  @Post(':id/generate-cortes')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async generateCortes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GenerateCortesDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.generateCortes(
      id,
      dto?.periodoDias || 30,
      empresaId,
      usuarioId,
      dto?.cantidadCortes,
    );
    return {
      success: true,
      message: 'Plan de cortes de facturación proyectado exitosamente',
      data,
    };
  }

  @Post(':id/abrir')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async openContract(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GenerateCortesDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.openContract(
      id,
      dto?.periodoDias || 30,
      empresaId,
      usuarioId,
      dto?.cantidadCortes,
      dto?.fechaInicio,
      dto?.fechaFin,
      dto?.horasPorDiaPorItem,
      dto?.condiciones,
      dto?.depositoGarantia,
    );

    return {
      success: true,
      message: `Contrato ${data.codigo} abierto exitosamente y cortes de facturación configurados`,
      data,
    };
  }

  @Post(':id/ampliar')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async extendContract(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExtendContractDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.extendContract(
      id,
      dto,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message: `Contrato ${data.codigo} ampliado exitosamente hasta ${new Date(data.fechaFin).toISOString().slice(0, 10)}`,
      data,
    };
  }

  @Patch(':id/fechas')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async rescheduleContractDates(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleContractDatesDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.rescheduleContractDates(
      id,
      dto,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message: `Fechas del contrato ${data.codigo} actualizadas (${new Date(data.fechaInicio).toISOString().slice(0, 10)} → ${new Date(data.fechaFin).toISOString().slice(0, 10)})`,
      data,
    };
  }

  @Post(':id/finalizar')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async finalizeContract(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.finalizeContract(
      id,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message: `Contrato ${data.codigo} finalizado exitosamente`,
      data,
    };
  }

  @Post(':id/manual-corte')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async createManualCorte(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateManualCorteDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.createManualCorte(
      id,
      dto.fechaCorte,
      dto.monto,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message: 'Corte de facturación personalizado creado exitosamente',
      data,
    };
  }

  @Get(':id/cortes')
  @Roles(
    'ADMIN',
    'GERENTE',
    'COMERCIAL',
    'OPERACIONES',
    'FACTURACION',
    'CONTABILIDAD',
    'LOGISTICA',
    'BODEGA',
    'SUPERVISOR',
  )
  async getCortes(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
  ) {
    const data = await this.contractsService.getCortes(id, empresaId);
    return {
      success: true,
      data,
    };
  }

  @Post(':id/cortes/consolidar')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL', 'FACTURACION')
  async consolidatePendingCortes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConsolidateCortesDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.consolidatePendingCortes(
      id,
      dto?.corteIds,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message: `${data.totalCortesUnificados} cortes pendientes consolidados en 1 solo corte listo para facturar`,
      data,
    };
  }

  @Patch(':id/cortes/:corteId')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async updateCorte(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('corteId', ParseUUIDPipe) corteId: string,
    @Body() dto: UpdateCorteDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @GetUser('roles') roles?: string[],
  ) {
    // Cambiar el monto a facturar es una decisión de gerencia, no comercial.
    if (dto.monto !== undefined) {
      const r = (roles || []).map((x) => String(x).toUpperCase());
      if (!r.some((x) => ['ADMIN', 'GERENTE'].includes(x))) {
        throw new ForbiddenException(
          'Solo Gerencia o Administración pueden modificar el monto de un corte.',
        );
      }
    }
    const data = await this.contractsService.updateCorte(
      id,
      corteId,
      dto,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message: 'Corte de facturación actualizado exitosamente',
      data,
    };
  }

  @Delete(':id/cortes/:corteId')
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async deleteCorte(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('corteId', ParseUUIDPipe) corteId: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.contractsService.deleteCorte(
      id,
      corteId,
      empresaId,
      usuarioId,
    );
    return data;
  }

  @Get()
  @Roles(
    'ADMIN',
    'GERENTE',
    'COMERCIAL',
    'OPERACIONES',
    'FACTURACION',
    'CONTABILIDAD',
    'INVENTARIO',
    'MANTENIMIENTO',
    'LOGISTICA',
    'BODEGA',
    'SUPERVISOR',
  )
  async findAll(
    @GetUser('empresaId') empresaId: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
      permisosModulosPersonalizados?: boolean;
      permisosModulos?: Record<string, string> | null;
    },
    @Query('all') all?: string,
    @Query('excludeHistorical') excludeHistorical?: string,
  ) {
    const exclude = excludeHistorical === 'true';
    const data = exclude
      ? await this.contractsService.findAll(empresaId, user, all === 'true', {
          excludeHistorical: true,
        })
      : user !== undefined || all !== undefined
        ? await this.contractsService.findAll(empresaId, user, all === 'true')
        : await this.contractsService.findAll(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Get('paginated')
  @Roles(
    'ADMIN',
    'GERENTE',
    'COMERCIAL',
    'OPERACIONES',
    'FACTURACION',
    'CONTABILIDAD',
    'INVENTARIO',
    'MANTENIMIENTO',
    'LOGISTICA',
    'BODEGA',
    'SUPERVISOR',
  )
  async findPaginated(
    @GetUser('empresaId') empresaId: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
      permisosModulosPersonalizados?: boolean;
      permisosModulos?: Record<string, string> | null;
    },
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('estado') estado?: string,
    @Query('origen') origen?: string,
    @Query('search') search?: string,
    @Query('advisorId') advisorId?: string,
    @Query('all') all?: string,
  ) {
    const data = await this.contractsService.findPaginated(empresaId, user, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      estado,
      origen,
      search,
      advisorId,
      all: all === 'true',
    });
    return {
      success: true,
      data,
    };
  }

  @Get(':id')
  @Roles(
    'ADMIN',
    'GERENTE',
    'COMERCIAL',
    'OPERACIONES',
    'FACTURACION',
    'CONTABILIDAD',
    'INVENTARIO',
    'MANTENIMIENTO',
    'LOGISTICA',
    'BODEGA',
    'SUPERVISOR',
  )
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
      permisosModulosPersonalizados?: boolean;
      permisosModulos?: Record<string, string> | null;
    },
  ) {
    const data =
      user !== undefined
        ? await this.contractsService.findOne(id, empresaId, user)
        : await this.contractsService.findOne(id, empresaId);
    return {
      success: true,
      data,
    };
  }
}
