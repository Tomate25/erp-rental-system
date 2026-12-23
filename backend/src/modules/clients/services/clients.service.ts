import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateClientDto } from '../dto/create-client.dto';
import { UpdateClientDto } from '../dto/update-client.dto';
import { Prisma } from '@prisma/client';
import { recordAuditInTx } from '../../auditoria/utils/audit-tx.util';

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeName(value?: string | null): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private matchesSellerText(
    texto: string,
    usuario: { nombre?: string | null; apellido?: string | null },
  ): boolean {
    const queryNorm = this.normalizeName(texto);
    if (!queryNorm) return false;
    const fullNorm = this.normalizeName(
      `${usuario.nombre || ''} ${usuario.apellido || ''}`,
    );
    if (!fullNorm) return false;
    if (fullNorm === queryNorm || fullNorm.includes(queryNorm)) return true;

    const queryTokens = queryNorm.split(' ').filter((t) => t.length >= 2);
    const fullTokens = fullNorm.split(' ').filter((t) => t.length >= 2);
    if (queryTokens.length === 0 || fullTokens.length === 0) return false;

    return queryTokens.every((qt) =>
      fullTokens.some((ft) => ft === qt || ft.startsWith(qt)),
    );
  }

  private async resolveVendedorByText(texto: string, empresaId: string) {
    if (!this.prisma.usuario?.findMany) return null;
    const trimmed = String(texto || '').trim();
    if (!trimmed) return null;

    const usuarios = await this.prisma.usuario.findMany({
      where: { empresaId },
      select: { id: true, nombre: true, apellido: true },
    });
    const matches = usuarios.filter((u) => this.matchesSellerText(trimmed, u));
    return matches.length === 1 ? matches[0] : null;
  }

  private async resolveAdvisorDisplayName(
    usuario: { id: string; nombre?: string | null; apellido?: string | null },
    empresaId: string,
    displayMap?: Map<string, string>,
  ): Promise<string> {
    const mapped = displayMap?.get(usuario.id)?.trim();
    if (mapped) return mapped;

    if (!displayMap && this.prisma.vendedor?.findFirst) {
      const vend = await this.prisma.vendedor.findFirst({
        where: { empresaId, usuarioId: usuario.id, activo: true },
        select: { nombreMostrar: true },
      });
      const display = vend?.nombreMostrar?.trim();
      if (display) return display;
    }

    return `${usuario.nombre || ''} ${usuario.apellido || ''}`.trim();
  }

  async listAdvisors(empresaId: string) {
    const usuarios = await this.prisma.usuario.findMany({
      where: {
        empresaId,
        activo: true,
        roles: {
          some: {
            rol: {
              nombre: {
                in: ['ADMIN', 'GERENTE', 'COMERCIAL', 'VENDEDOR', 'VENTAS', 'ASESOR'],
              },
            },
          },
        },
      },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
      },
      orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
    });

    const displayMap = new Map<string, string>();
    if (usuarios.length > 0 && this.prisma.vendedor?.findMany) {
      const vendedores = await this.prisma.vendedor.findMany({
        where: {
          empresaId,
          activo: true,
          usuarioId: { in: usuarios.map((u) => u.id) },
        },
        select: {
          usuarioId: true,
          nombreMostrar: true,
        },
      });
      for (const v of vendedores) {
        const display = v.nombreMostrar?.trim();
        if (v.usuarioId && display && !displayMap.has(v.usuarioId)) {
          displayMap.set(v.usuarioId, display);
        }
      }
    }

    return usuarios.map((u) => ({
      ...u,
      nombreCompleto:
        displayMap.get(u.id) || `${u.nombre || ''} ${u.apellido || ''}`.trim(),
    }));
  }

  private async findVendedor(vendedorId: string, empresaId: string) {
    const vendedor = await this.prisma.usuario.findFirst({
      where: { id: vendedorId, empresaId },
      select: { id: true, nombre: true, apellido: true },
    });
    if (!vendedor) {
      throw new BadRequestException(
        'El vendedor no existe o no pertenece a tu empresa',
      );
    }
    return vendedor;
  }

  async create(
    createClientDto: CreateClientDto,
    empresaId: string,
    usuarioId?: string,
  ) {
    const { rfc } = createClientDto;

    // Verificar duplicidad de RFC en la misma empresa si se proporciona
    if (rfc) {
      const clientExists = await this.prisma.cliente.findFirst({
        where: {
          rfc,
          empresaId,
        },
      });
      if (clientExists) {
        throw new BadRequestException(
          'Ya existe un cliente con este RFC registrado en tu empresa',
        );
      }
    }

    let vendedor = createClientDto.vendedor?.trim() || undefined;
    let vendedorId = createClientDto.vendedorId || undefined;

    if (vendedorId) {
      const vendedorAsignado = await this.findVendedor(vendedorId, empresaId);
      vendedor = await this.resolveAdvisorDisplayName(
        vendedorAsignado,
        empresaId,
      );
    } else if (vendedor) {
      const matched = await this.resolveVendedorByText(vendedor, empresaId);
      if (matched) {
        vendedorId = matched.id;
        vendedor = await this.resolveAdvisorDisplayName(matched, empresaId);
      } else if (usuarioId) {
        // Si el usuario escribió un texto libre que no coincide con otro asesor,
        // vinculamos al creador logueado para que aparezca en "Mis clientes".
        const creador = await this.prisma.usuario.findFirst({
          where: { id: usuarioId, empresaId },
          select: { id: true, nombre: true, apellido: true },
        });
        if (creador) {
          vendedorId = creador.id;
          vendedor = await this.resolveAdvisorDisplayName(creador, empresaId);
        }
      }
    } else if (usuarioId) {
      const creador = await this.prisma.usuario.findFirst({
        where: { id: usuarioId, empresaId },
        select: { id: true, nombre: true, apellido: true },
      });
      if (creador) {
        vendedorId = creador.id;
        vendedor = await this.resolveAdvisorDisplayName(creador, empresaId);
      }
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const cliente = await tx.cliente.create({
        data: {
          ...createClientDto,
          vendedor,
          vendedorId,
          empresaId,
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId ?? null,
        accion: 'CLIENTE_CREADO',
        entidadTipo: 'CLIENTE',
        entidadId: cliente.id,
        detalles: {
          nombre: cliente.nombre,
          rfc: cliente.rfc,
          vendedorId: cliente.vendedorId,
        },
      });
      return cliente;
    });
  }

  async findAll(empresaId: string) {
    return this.prisma.cliente.findMany({
      where: { empresaId },
      orderBy: [{ numeroCliente: 'asc' }, { nombre: 'asc' }],
      include: {
        contactos: true, // Incluye los contactos relacionados
        vendedorAsignado: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
      },
    });
  }

  async findOne(id: string, empresaId: string) {
    const cliente = await this.prisma.cliente.findFirst({
      where: {
        id,
        empresaId,
      },
      include: {
        contactos: true,
        vendedorAsignado: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
      },
    });

    if (!cliente) {
      throw new NotFoundException(`No se encontró el cliente con ID: ${id}`);
    }

    return cliente;
  }

  async update(
    id: string,
    updateClientDto: UpdateClientDto,
    empresaId: string,
    usuarioId?: string,
    roles?: string[],
  ) {
    // Verificar que exista y pertenezca a la empresa
    const anterior = await this.findOne(id, empresaId);

    // Crédito, condición de pago y vendedor asignado (comisiones) son decisiones
    // de Gerencia/Contabilidad; el área comercial no puede cambiarlos.
    if (roles) {
      const r = roles.map((x) => String(x).toUpperCase());
      const privilegiado = r.some((x) => ['ADMIN', 'GERENTE', 'CONTABILIDAD'].includes(x));
      if (!privilegiado) {
        const a = anterior as unknown as Record<string, unknown>;
        const cambios: string[] = [];
        if (
          updateClientDto.limiteCredito !== undefined &&
          Number(updateClientDto.limiteCredito) !== Number(a.limiteCredito ?? 0)
        ) {
          cambios.push('límite de crédito');
        }
        if (
          updateClientDto.condicionPago !== undefined &&
          (updateClientDto.condicionPago || null) !== ((a.condicionPago as string) || null)
        ) {
          cambios.push('condición de pago');
        }
        if (
          updateClientDto.vendedorId !== undefined &&
          (updateClientDto.vendedorId || null) !== ((a.vendedorId as string) || null)
        ) {
          cambios.push('vendedor asignado');
        }
        if (
          updateClientDto.vendedorId === undefined &&
          updateClientDto.vendedor !== undefined &&
          (updateClientDto.vendedor || '').trim() !== String(a.vendedor || '').trim()
        ) {
          cambios.push('vendedor asignado');
        }
        if (cambios.length > 0) {
          throw new ForbiddenException(
            `Solo Gerencia, Contabilidad o Administración pueden cambiar: ${[...new Set(cambios)].join(', ')}.`,
          );
        }
      }
    }

    let vendedor = updateClientDto.vendedor;
    let vendedorId = updateClientDto.vendedorId;
    if (vendedorId) {
      const vendedorAsignado = await this.findVendedor(vendedorId, empresaId);
      vendedor = await this.resolveAdvisorDisplayName(
        vendedorAsignado,
        empresaId,
      );
    } else if (vendedor && vendedor.trim()) {
      const matched = await this.resolveVendedorByText(vendedor, empresaId);
      if (matched) {
        vendedorId = matched.id;
        vendedor = await this.resolveAdvisorDisplayName(matched, empresaId);
      }
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const cliente = await tx.cliente.update({
        where: { id },
        data: {
          ...updateClientDto,
          ...(vendedor !== undefined ? { vendedor } : {}),
          ...(vendedorId !== undefined ? { vendedorId } : {}),
        },
      });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId ?? null,
        accion: 'CLIENTE_ACTUALIZADO',
        entidadTipo: 'CLIENTE',
        entidadId: id,
        detalles: {
          nombreAnterior: anterior.nombre,
          nombreNuevo: cliente.nombre,
          camposModificados: Object.keys(updateClientDto),
        },
      });
      return cliente;
    });
  }

  async remove(id: string, empresaId: string, usuarioId?: string) {
    // Verificar que exista y pertenezca a la empresa
    const cliente = await this.findOne(id, empresaId);

    const [contratosCount, cotizacionesCount, facturasCount] =
      await Promise.all([
        this.prisma.contrato.count({ where: { clienteId: id } }),
        this.prisma.cotizacion.count({ where: { clienteId: id } }),
        this.prisma.factura.count({ where: { clienteId: id } }),
      ]);

    if (contratosCount > 0 || cotizacionesCount > 0 || facturasCount > 0) {
      throw new BadRequestException(
        `No se puede eliminar el cliente porque posee historial comercial activo (${contratosCount} contratos, ${cotizacionesCount} cotizaciones, ${facturasCount} facturas). Se recomienda conservar su registro por integridad fiscal y contable.`,
      );
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const eliminado = await tx.cliente.delete({ where: { id } });
      await recordAuditInTx(tx, {
        empresaId,
        usuarioId: usuarioId ?? null,
        accion: 'CLIENTE_ELIMINADO',
        entidadTipo: 'CLIENTE',
        entidadId: id,
        detalles: { nombre: cliente.nombre, rfc: cliente.rfc },
      });
      return eliminado;
    });
  }
}
