import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { RolesGuard } from './common/auth/roles.guard';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { MailModule } from './mail/mail.module';
import { AdminModule } from './modules/admin/admin.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { AuditInterceptor } from './modules/audit/audit.interceptor';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { ContentModule } from './modules/content/content.module';
import { DonationsModule } from './modules/donations/donations.module';
import { DonorsModule } from './modules/donors/donors.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { QrModule } from './modules/qr/qr.module';
import { ReservationsModule } from './modules/reservations/reservations.module';
import { SearchModule } from './modules/search/search.module';
import { SolicitationModule } from './modules/solicitation/solicitation.module';
import { StockModule } from './modules/stock/stock.module';
import { TensionAlertsModule } from './modules/tension-alerts/tension-alerts.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    MailModule,
    AuditModule,
    NotificationsModule,
    // Limite globale par défaut ; l'auth porte sa propre limite (5/min) par décorateur.
    // skipIf test : les suites d'intégration enchaînent les requêtes volontairement.
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
      skipIf: () => process.env.NODE_ENV === 'test',
    }),
    ScheduleModule.forRoot(),
    AuthModule,
    UsersModule,
    StockModule,
    SearchModule,
    QrModule,
    ReservationsModule,
    AdminModule,
    DonorsModule,
    AppointmentsModule,
    DonationsModule,
    SolicitationModule,
    TensionAlertsModule,
    ContentModule,
    HealthModule,
  ],
  providers: [
    // Ordre d'exécution des guards globaux : Throttler → Jwt → Roles.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Audit systématique des requêtes mutantes (plan T-501).
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule {}
