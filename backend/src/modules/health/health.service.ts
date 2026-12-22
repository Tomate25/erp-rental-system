import { Injectable, HttpStatus, HttpException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Endpoint público: solo informa si el servicio y la base de datos responden.
   * No expone versión de Node, memoria ni tiempos internos.
   */
  async checkHealth() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new HttpException(
        {
          status: 'error',
          database: { status: 'disconnected' },
          timestamp: new Date().toISOString(),
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: { status: 'healthy' },
    };
  }
}
