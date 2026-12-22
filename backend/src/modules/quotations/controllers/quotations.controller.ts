import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  ParseUUIDPipe,
  UseGuards,
  Query,
  Req,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { QuotationsService } from '../services/quotations.service';
import { CreateQuotationDto } from '../dto/create-quotation.dto';
import { CreatePublicQuotationDto } from '../dto/create-public-quotation.dto';
import { UpdateQuotationDto } from '../dto/update-quotation.dto';
import { RejectQuotationDto } from '../dto/reject-quotation.dto';
import { CancelQuotationDto } from '../dto/cancel-quotation.dto';
import { SendQuotationEmailDto } from '../dto/send-quotation-email.dto';
import { AcceptOnBehalfDto } from '../dto/accept-on-behalf.dto';
import { ConfirmExternalAvailabilityDto } from '../dto/confirm-external-availability.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles, StrictRoles } from '../../auth/decorators/roles.decorator';
import { GetUser } from '../../auth/decorators/get-user.decorator';
import { extractClientIp } from '../../../common/utils/client-ip.util';
import { EstadoCotizacion } from '@prisma/client';

@Controller('quotations')
export class QuotationsController {
  constructor(private readonly quotationsService: QuotationsService) {}

  @Post('public-request')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async createPublicRequest(@Body() createDto: CreatePublicQuotationDto) {
    const data = await this.quotationsService.createPublic(createDto);
    return {
      success: true,
      data,
    };
  }

  @Get('public-request/:token')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async findByPublicToken(@Param('token') token: string, @Req() req: Request) {
    const ip = extractClientIp(req);
    const userAgent = req.headers['user-agent'];
    const requestId = req.headers['x-request-id'] as string | undefined;
    const data = await this.quotationsService.findByPublicToken(token, {
      ip,
      userAgent,
      requestId,
    });
    return {
      success: true,
      data,
    };
  }

  @Get('public/:token')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async findByPublicTokenDirect(
    @Param('token') token: string,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    const userAgent = req.headers['user-agent'];
    const requestId = req.headers['x-request-id'] as string | undefined;
    const data = await this.quotationsService.findByPublicToken(token, {
      ip,
      userAgent,
      requestId,
    });
    return {
      success: true,
      data,
    };
  }

  @Post('public/:token/accept')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async acceptPublicQuotation(
    @Param('token') token: string,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    const userAgent = req.headers['user-agent'];
    const requestId = req.headers['x-request-id'] as string | undefined;
    const result = await this.quotationsService.acceptPublic(token, {
      ip,
      userAgent,
      requestId,
    });
    return result;
  }

  @Post('public/:token/reject')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async rejectPublicQuotation(
    @Param('token') token: string,
    @Body() rejectDto: RejectQuotationDto,
    @Req() req: Request,
  ) {
    const ip = extractClientIp(req);
    const userAgent = req.headers['user-agent'];
    const requestId = req.headers['x-request-id'] as string | undefined;
    const result = await this.quotationsService.rejectPublic(
      token,
      rejectDto.motivo,
      {
        ip,
        userAgent,
        requestId,
      },
    );
    return result;
  }

  @Patch(':id/revoke-public-token')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async revokePublicToken(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId?: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    return user !== undefined || usuarioId !== undefined
      ? this.quotationsService.revokePublicToken(id, empresaId, usuarioId, user)
      : this.quotationsService.revokePublicToken(id, empresaId);
  }

  @Patch(':id/rotate-public-token')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async rotatePublicToken(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId?: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    return user !== undefined || usuarioId !== undefined
      ? this.quotationsService.rotatePublicToken(id, empresaId, usuarioId, user)
      : this.quotationsService.rotatePublicToken(id, empresaId);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async create(
    @Body() createDto: CreateQuotationDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('sucursalId') sucursalId?: string,
    @GetUser('id') usuarioId?: string,
  ) {
    const data = await this.quotationsService.create(
      createDto,
      empresaId,
      sucursalId,
      usuarioId,
    );
    return {
      success: true,
      message: 'Cotización registrada con éxito',
      data,
    };
  }

  @Get('sales-ranking')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE')
  async getSalesRanking(
    @GetUser('empresaId') empresaId: string,
    @Query('mes') mes?: string,
  ) {
    const data = await this.quotationsService.getSalesRanking(empresaId, mes);
    return {
      success: true,
      data,
    };
  }

  @Post('seed-sales-data')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @StrictRoles()
  async seedSalesData(@GetUser('empresaId') empresaId: string) {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException(
        'La generación de datos de prueba está deshabilitada en producción.',
      );
    }
    const data = await this.quotationsService.seedSalesTestData(empresaId);
    return {
      success: true,
      message: 'Datos de prueba de ventas generados exitosamente',
      data,
    };
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    'ADMIN',
    'GERENTE',
    'COMERCIAL',
    'OPERACIONES',
    'FACTURACION',
    'INVENTARIO',
    'MANTENIMIENTO',
  )
  async findAll(
    @GetUser('empresaId') empresaId: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
    @Query('all') all?: string,
    @Query('scope') scope?: string,
  ) {
    const scopeParam = scope?.toLowerCase();
    const showAll =
      scopeParam === 'all'
        ? true
        : scopeParam === 'mine'
          ? false
          : all !== undefined
            ? all === 'true'
            : undefined;
    const data =
      user !== undefined || showAll !== undefined
        ? await this.quotationsService.findAll(empresaId, user, showAll)
        : await this.quotationsService.findAll(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Get('number/:numeroCotizacion')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    'ADMIN',
    'GERENTE',
    'COMERCIAL',
    'OPERACIONES',
    'FACTURACION',
    'INVENTARIO',
    'MANTENIMIENTO',
  )
  async findVersionsByNumber(
    @Param('numeroCotizacion') numeroCotizacion: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    const data =
      user !== undefined
        ? await this.quotationsService.findVersionsByNumber(
            numeroCotizacion,
            empresaId,
            user,
          )
        : await this.quotationsService.findVersionsByNumber(
            numeroCotizacion,
            empresaId,
          );
    return {
      success: true,
      data,
    };
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    'ADMIN',
    'GERENTE',
    'COMERCIAL',
    'OPERACIONES',
    'FACTURACION',
    'INVENTARIO',
    'MANTENIMIENTO',
  )
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    const data =
      user !== undefined
        ? await this.quotationsService.findOne(id, empresaId, user)
        : await this.quotationsService.findOne(id, empresaId);
    return {
      success: true,
      data,
    };
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateQuotationDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId?: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    if (
      updateDto.estado === EstadoCotizacion.ACEPTADA ||
      updateDto.estado === EstadoCotizacion.CONVERTIDA_A_CONTRATO
    ) {
      throw new BadRequestException(
        'No se permite cambiar la cotización a ACEPTADA directamente mediante edición. El cliente debe aceptarla a través del enlace público seguro.',
      );
    }
    const data = await this.quotationsService.update(
      id,
      updateDto,
      empresaId,
      usuarioId,
      user,
    );
    return {
      success: true,
      message: 'Cotización actualizada con éxito',
      data,
    };
  }

  @Post(':id/approve-internal')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE')
  async approveInternal(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId?: string,
  ) {
    const data = await this.quotationsService.approveInternal(
      id,
      empresaId,
      usuarioId,
    );
    return {
      success: true,
      message:
        'Cotización aprobada internamente y marcada como enviada al cliente.',
      data,
    };
  }

  @Post(':id/send-email')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async sendToClient(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId?: string,
    @Body() sendDto?: SendQuotationEmailDto,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    return this.quotationsService.sendToClient(
      id,
      empresaId,
      usuarioId,
      sendDto,
      user,
    );
  }

  @Post(':id/accept-on-behalf')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async acceptOnBehalf(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() acceptDto: AcceptOnBehalfDto,
    @Req() req: Request,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    const ip = extractClientIp(req);
    const userAgent = req.headers['user-agent'];
    const requestId = req.headers['x-request-id'] as string | undefined;
    return user !== undefined
      ? this.quotationsService.acceptOnBehalf(
          id,
          empresaId,
          usuarioId,
          acceptDto,
          { ip, userAgent, requestId },
          user,
        )
      : this.quotationsService.acceptOnBehalf(
          id,
          empresaId,
          usuarioId,
          acceptDto,
          { ip, userAgent, requestId },
        );
  }

  @Post(':id/confirm-external-availability')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'OPERACIONES', 'INVENTARIO', 'COMERCIAL')
  async confirmExternalAvailability(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() dto: ConfirmExternalAvailabilityDto,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    return this.quotationsService.confirmExternalAvailability(
      id,
      empresaId,
      usuarioId,
      dto,
      user,
    );
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async cancelQuotation(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
    @Body() cancelDto: CancelQuotationDto,
    @Req() req: Request,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    const ip = extractClientIp(req);
    const userAgent = req.headers['user-agent'];
    const requestId = req.headers['x-request-id'] as string | undefined;
    return this.quotationsService.cancelQuotation(
      id,
      empresaId,
      cancelDto.motivo,
      usuarioId,
      user,
      { ip, userAgent, requestId },
    );
  }

  @Post(':id/version')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'GERENTE', 'COMERCIAL')
  async createNewVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser()
    user?: {
      id: string;
      roles?: (string | { nombre?: string; rol?: { nombre?: string } })[];
    },
  ) {
    const data =
      user !== undefined
        ? await this.quotationsService.createNewVersion(id, empresaId, user)
        : await this.quotationsService.createNewVersion(id, empresaId);
    return {
      success: true,
      message: 'Nueva versión de cotización creada con éxito',
      data,
    };
  }
}
