import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Put,
  Patch,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { UsersService } from '../services/users.service';
import { CreateUserDto } from '../dto/create-user.dto';
import { UpdateUserRolesDto } from '../dto/update-user-roles.dto';
import { UpdateUserModulePermissionsDto } from '../dto/update-user-module-permissions.dto';
import { ChangePasswordDto } from '../dto/change-password.dto';
import { AdminChangePasswordDto } from '../dto/admin-change-password.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { GetUser } from '../../auth/decorators/get-user.decorator';
import { Throttle } from '@nestjs/throttler';
import { ERP_MODULES_CATALOG } from '../../auth/constants/modules.constant';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('modulos')
  @Roles('ADMIN')
  getModulesCatalog() {
    return {
      success: true,
      data: ERP_MODULES_CATALOG,
    };
  }

  @Get()
  @Roles('ADMIN') // Solo el administrador del sistema puede ver a todos los usuarios
  async findAll(@GetUser('empresaId') empresaId: string) {
    const data = await this.usersService.findAll(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Post()
  @Roles('ADMIN')
  async create(
    @Body() createUserDto: CreateUserDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') currentUserId: string,
  ) {
    const data = await this.usersService.create(
      createUserDto,
      empresaId,
      currentUserId,
    );
    return {
      success: true,
      message: 'Usuario registrado con éxito',
      data,
    };
  }

  @Post('sync-vendedores')
  @Roles('ADMIN')
  async syncVendedores(@GetUser('empresaId') empresaId: string) {
    return this.usersService.syncAllVendedores(empresaId);
  }

  @Put(':id/roles')
  @Roles('ADMIN')
  async updateRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateUserRolesDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') currentUserId: string,
  ) {
    return this.usersService.updateRoles(
      id,
      updateDto,
      empresaId,
      currentUserId,
    );
  }

  @Patch(':id/roles')
  @Roles('ADMIN')
  async patchRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateUserRolesDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') currentUserId: string,
  ) {
    return this.usersService.updateRoles(
      id,
      updateDto,
      empresaId,
      currentUserId,
    );
  }

  @Put(':id/permisos-modulos')
  @Roles('ADMIN')
  async updateModulePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateUserModulePermissionsDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') currentUserId: string,
  ) {
    return this.usersService.updateModulePermissions(
      id,
      updateDto,
      empresaId,
      currentUserId,
    );
  }

  @Patch(':id/permisos-modulos')
  @Roles('ADMIN')
  async patchModulePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateUserModulePermissionsDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') currentUserId: string,
  ) {
    return this.usersService.updateModulePermissions(
      id,
      updateDto,
      empresaId,
      currentUserId,
    );
  }

  @Patch(':id/status')
  @Roles('ADMIN')
  async toggleStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('id') currentUserId: string,
    @GetUser('empresaId') empresaId: string,
  ) {
    const result = await this.usersService.toggleStatus(
      id,
      currentUserId,
      empresaId,
    );
    return {
      success: true,
      message: result.message,
      data: { activo: result.activo },
    };
  }

  @Post(':id/unlock')
  @Roles('ADMIN')
  async unlockUser(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') currentUserId: string,
  ) {
    const result = await this.usersService.unlockAndResetPassword(
      id,
      empresaId,
      currentUserId,
    );
    return {
      success: true,
      message: result.message,
      data: { tempPassword: result.tempPassword },
    };
  }

  @Post('change-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async changePassword(
    @Body() changePasswordDto: ChangePasswordDto,
    @GetUser('id') userId: string,
  ) {
    return this.usersService.forceChangePassword(
      userId,
      changePasswordDto.oldPassword,
      changePasswordDto.newPassword,
    );
  }

  @Patch(':id/password')
  @Roles('ADMIN')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async adminChangePassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() adminChangePasswordDto: AdminChangePasswordDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') currentUserId: string,
    @GetUser('roles') currentUserRoles: string[],
  ) {
    return this.usersService.adminChangePassword(
      id,
      adminChangePasswordDto.newPassword,
      empresaId,
      currentUserId,
      currentUserRoles,
    );
  }
}
