import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { PrismaModule } from '../../prisma/prisma.module';
import { assertStrongJwtSecret } from './jwt-secret.util';

@Module({
  imports: [
    PrismaModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = assertStrongJwtSecret(
          'JWT_ACCESS_SECRET',
          configService.get<string>('JWT_ACCESS_SECRET'),
        );
        const refreshSecret = assertStrongJwtSecret(
          'JWT_REFRESH_SECRET',
          configService.get<string>('JWT_REFRESH_SECRET'),
        );
        if (refreshSecret === secret) {
          throw new Error('JWT_REFRESH_SECRET debe ser distinto de JWT_ACCESS_SECRET');
        }
        return {
          secret,
          signOptions: {
            expiresIn: (configService.get<string>('JWT_ACCESS_EXPIRATION') ||
              '15m') as unknown as import('@nestjs/jwt').JwtSignOptions['expiresIn'],
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService, JwtStrategy, PassportModule],
})
export class AuthModule {}
