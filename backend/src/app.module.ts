import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { ClientsModule } from './modules/clients/clients.module';
import { RolesModule } from './modules/roles/roles.module';
import { UsersModule } from './modules/users/users.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { QuotationsModule } from './modules/quotations/quotations.module';
import { AvailabilityModule } from './modules/availability/availability.module';
import { BillingModule } from './modules/billing/billing.module';
import { ContractsModule } from './modules/contracts/contracts.module';
import { OperationsModule } from './modules/operations/operations.module';
import { MaintenanceModule } from './modules/maintenance/maintenance.module';
import { HorometrosModule } from './modules/horometros/horometros.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { CxcModule } from './modules/cxc/cxc.module';
import { CommissionsModule } from './modules/commissions/commissions.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { AuditoriaModule } from './modules/auditoria/auditoria.module';
import { MailModule } from './modules/mail/mail.module';
import { NumberingModule } from './modules/numbering/numbering.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { InsumosModule } from './modules/insumos/insumos.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { PromotionsModule } from './modules/promotions/promotions.module';
import { ReportsModule } from './modules/reports/reports.module';
import { CompanyModule } from './modules/company/company.module';
import { DiasHorasInterceptor } from './common/interceptors/dias-horas.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),
    PrismaModule,
    HealthModule,
    AuthModule,
    AuditoriaModule,
    ClientsModule,
    RolesModule,
    UsersModule,
    InventoryModule,
    QuotationsModule,
    AvailabilityModule,
    BillingModule,
    ContractsModule,
    OperationsModule,
    MaintenanceModule,
    HorometrosModule,
    AccountingModule,
    CxcModule,
    CommissionsModule,
    PayrollModule,
    MailModule,
    NumberingModule,
    ProvidersModule,
    InsumosModule,
    PurchasesModule,
    PromotionsModule,
    ReportsModule,
    CompanyModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      // dias/horas son Decimal(10,2): sin esto salen como texto en el JSON.
      provide: APP_INTERCEPTOR,
      useClass: DiasHorasInterceptor,
    },
  ],
})
export class AppModule {}
