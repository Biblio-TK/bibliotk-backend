import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Transporter } from 'nodemailer';
import type { Env } from '../../config/env.validation';
import {
  MAIL_TRANSPORTER,
  type EnviarRecuperacionPasswordInput,
} from './mail.constants';
import { renderPasswordResetEmail } from './templates/password-reset.template';

@Injectable()
export class MailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);

  constructor(
    @Inject(MAIL_TRANSPORTER) private readonly transporter: Transporter,
    private readonly configService: ConfigService<Env, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    if (nodeEnv === 'test') {
      return;
    }

    const smtpHost = this.configService.get('SMTP_HOST', { infer: true });
    if (!smtpHost) {
      this.logger.warn(
        'SMTP_HOST no está configurado; los correos se emitirán mediante jsonTransport local sin envío SMTP real.',
      );
      return;
    }

    try {
      await this.transporter.verify();
      this.logger.log(`Conexión SMTP verificada correctamente (${smtpHost}).`);
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      const message = `No se pudo verificar el servidor SMTP (${smtpHost}): ${detail}`;
      if (nodeEnv === 'production') {
        this.logger.error(message);
      } else {
        this.logger.warn(message);
      }
    }
  }

  onModuleDestroy(): void {
    if (typeof this.transporter.close === 'function') {
      this.transporter.close();
    }
  }

  async enviarRecuperacionPassword(
    input: EnviarRecuperacionPasswordInput,
  ): Promise<void> {
    const from = this.configService.get('SMTP_FROM', { infer: true });
    const { subject, html, text } = renderPasswordResetEmail({
      nombre: input.nombre,
      enlace: input.enlace,
      ttlMinutos: input.ttlMinutos,
    });

    await this.transporter.sendMail({
      from,
      to: input.para,
      subject,
      html,
      text,
    });
  }
}
