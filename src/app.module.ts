import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { ObservabilityModule } from './common/observability/observability.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { validate } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { AuditoriaModule } from './modules/auditoria/auditoria.module';
import { AutoprestamoModule } from './modules/autoprestamo/autoprestamo.module';
import { BooksModule } from './modules/books/books.module';
import { CatalogoModule } from './modules/catalogo/catalogo.module';
import { CirculacionModule } from './modules/circulacion/circulacion.module';
import { MailModule } from './modules/mail/mail.module';
import { MultasModule } from './modules/multas/multas.module';
import { PrestamosModule } from './modules/prestamos/prestamos.module';
import { StorageModule } from './modules/storage/storage.module';
import { SyncOfflineModule } from './modules/sync-offline/sync-offline.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
    }),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 100,
      },
    ]),
    ScheduleModule.forRoot(),
    DatabaseModule,
    ObservabilityModule,
    StorageModule,
    MailModule,
    UsersModule,
    AuthModule,
    BooksModule,
    CatalogoModule,
    CirculacionModule,
    UsuariosModule,
    PrestamosModule,
    AutoprestamoModule,
    AuditoriaModule,
    MultasModule,
    SyncOfflineModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
