import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { UpdateCompanyProfileDto } from '../dto/update-company-profile.dto';
import { assertEmpresaId } from '../../../common/utils/tenant.util';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';

export interface CompanyDocumentProfile {
  id: string;
  nombre: string;
  rfc: string;
  email: string;
  telefono: string | null;
  direccion: string | null;
  sitioWeb: string | null;
  eslogan: string | null;
  representanteLegal: string | null;
  licenciaMti: string | null;
  notaPieDocumento: string | null;
  horasPromedioJornada: number;
  toleranciaAtrasoMinutos: number;
  modoCalculoHorasExtra: string;
  sucursalCentral: {
    id: string;
    nombre: string;
    codigo: string;
    direccion: string;
    telefono: string | null;
  } | null;
}

const cleanOptionalText = (value?: string | null): string | null => {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

@Injectable()
export class CompanyService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(empresaId: string): Promise<CompanyDocumentProfile> {
    assertEmpresaId(empresaId);
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      include: {
        sucursales: {
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
      },
    });

    if (!empresa) {
      throw new NotFoundException('Empresa no encontrada.');
    }

    const sucursalCentral = empresa.sucursales?.[0] ?? null;

    return {
      id: empresa.id,
      nombre: empresa.nombre,
      rfc: empresa.rfc,
      email: empresa.email,
      telefono: empresa.telefono ?? null,
      direccion: empresa.direccion ?? null,
      sitioWeb: empresa.sitioWeb ?? null,
      eslogan: empresa.eslogan ?? null,
      representanteLegal: empresa.representanteLegal ?? null,
      licenciaMti: empresa.licenciaMti ?? null,
      notaPieDocumento: empresa.notaPieDocumento ?? null,
      horasPromedioJornada: Number(empresa.horasPromedioJornada ?? 8),
      toleranciaAtrasoMinutos: Number(empresa.toleranciaAtrasoMinutos ?? 30),
      modoCalculoHorasExtra: empresa.modoCalculoHorasExtra || 'HOROMETRO_O_RELOJ',
      sucursalCentral: sucursalCentral
        ? {
            id: sucursalCentral.id,
            nombre: sucursalCentral.nombre,
            codigo: sucursalCentral.codigo,
            direccion: sucursalCentral.direccion,
            telefono: sucursalCentral.telefono ?? null,
          }
        : null,
    };
  }

  async updateProfile(
    empresaId: string,
    dto: UpdateCompanyProfileDto,
    usuarioId?: string,
  ): Promise<CompanyDocumentProfile> {
    assertEmpresaId(empresaId);
    const shouldSyncSucursal = dto.actualizarSucursalCentral !== false;

    const dataToSave = {
      nombre: dto.nombre.trim(),
      rfc: dto.rfc.trim(),
      email: dto.email.trim(),
      telefono: cleanOptionalText(dto.telefono),
      direccion: cleanOptionalText(dto.direccion),
      sitioWeb: cleanOptionalText(dto.sitioWeb),
      eslogan: cleanOptionalText(dto.eslogan),
      representanteLegal: cleanOptionalText(dto.representanteLegal),
      licenciaMti: cleanOptionalText(dto.licenciaMti),
      notaPieDocumento: cleanOptionalText(dto.notaPieDocumento),
      ...(dto.horasPromedioJornada !== undefined
        ? { horasPromedioJornada: Number(dto.horasPromedioJornada) }
        : {}),
      ...(dto.toleranciaAtrasoMinutos !== undefined
        ? { toleranciaAtrasoMinutos: Math.round(Number(dto.toleranciaAtrasoMinutos)) }
        : {}),
      ...(dto.modoCalculoHorasExtra !== undefined
        ? { modoCalculoHorasExtra: dto.modoCalculoHorasExtra }
        : {}),
    };

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.empresa.findUnique({
        where: { id: empresaId },
        include: {
          sucursales: {
            orderBy: { createdAt: 'asc' },
            take: 1,
          },
        },
      });

      if (!existing) {
        throw new NotFoundException('Empresa no encontrada.');
      }

      const updated = await tx.empresa.update({
        where: { id: empresaId },
        data: dataToSave,
      });

      let sucursalCentral = existing.sucursales?.[0] ?? null;
      if (shouldSyncSucursal && sucursalCentral && tx.sucursal?.update) {
        const nextSucursalDir = dataToSave.direccion || sucursalCentral.direccion;
        const nextSucursalTel =
          dataToSave.telefono !== null
            ? dataToSave.telefono
            : sucursalCentral.telefono;
        sucursalCentral = await tx.sucursal.update({
          where: { id: sucursalCentral.id },
          data: {
            direccion: nextSucursalDir,
            telefono: nextSucursalTel,
          },
        });
      }

      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId ?? null,
        accion: 'EMPRESA_DATOS_DOCUMENTO_ACTUALIZADOS',
        entidadTipo: 'EMPRESA',
        entidadId: empresaId,
        detalles: {
          anterior: {
            nombre: existing.nombre,
            rfc: existing.rfc,
            email: existing.email,
            telefono: existing.telefono,
            direccion: existing.direccion,
          },
          nuevo: dataToSave,
          sincronizoSucursalCentral: Boolean(shouldSyncSucursal && sucursalCentral),
        },
      });

      return {
        id: updated.id,
        nombre: updated.nombre,
        rfc: updated.rfc,
        email: updated.email,
        telefono: updated.telefono ?? null,
        direccion: updated.direccion ?? null,
        sitioWeb: updated.sitioWeb ?? null,
        eslogan: updated.eslogan ?? null,
        representanteLegal: updated.representanteLegal ?? null,
        licenciaMti: updated.licenciaMti ?? null,
        notaPieDocumento: updated.notaPieDocumento ?? null,
        horasPromedioJornada: Number(updated.horasPromedioJornada ?? 8),
        toleranciaAtrasoMinutos: Number(updated.toleranciaAtrasoMinutos ?? 30),
        modoCalculoHorasExtra: updated.modoCalculoHorasExtra || 'HOROMETRO_O_RELOJ',
        sucursalCentral: sucursalCentral
          ? {
              id: sucursalCentral.id,
              nombre: sucursalCentral.nombre,
              codigo: sucursalCentral.codigo,
              direccion: sucursalCentral.direccion,
              telefono: sucursalCentral.telefono ?? null,
            }
          : null,
      };
    });
  }
}
