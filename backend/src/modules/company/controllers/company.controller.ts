import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { CompanyService } from '../services/company.service';
import { UpdateCompanyProfileDto } from '../dto/update-company-profile.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { GetUser } from '../../auth/decorators/get-user.decorator';

@Controller('company')
@UseGuards(JwtAuthGuard)
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Get('profile')
  async getProfile(@GetUser('empresaId') empresaId: string) {
    const data = await this.companyService.getProfile(empresaId);
    return {
      success: true,
      data,
    };
  }

  @Put('profile')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'GERENTE')
  async updateProfile(
    @Body() dto: UpdateCompanyProfileDto,
    @GetUser('empresaId') empresaId: string,
    @GetUser('id') usuarioId: string,
  ) {
    const data = await this.companyService.updateProfile(
      empresaId,
      dto,
      usuarioId,
    );
    return {
      success: true,
      message:
        'Información global de la empresa y documentos actualizada con éxito.',
      data,
    };
  }
}
