import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import type { Env } from '../../config/env.validation';
import { MAIL_TRANSPORTER } from './mail.constants';
import { MailService } from './mail.service';

@Module({
  providers: [
    {
      provide: MAIL_TRANSPORTER,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Env, true>) => {
        const host = configService.get('SMTP_HOST', { infer: true });
        if (!host) {
          return nodemailer.createTransport({ jsonTransport: true });
        }

        const user = configService.get('SMTP_USER', { infer: true });
        const pass = configService.get('SMTP_PASS', { infer: true });
        const options: SMTPTransport.Options = {
          host,
          port: configService.get('SMTP_PORT', { infer: true }),
          secure: configService.get('SMTP_SECURE', { infer: true }),
          ...(user.length > 0 ? { auth: { user, pass } } : {}),
        };

        return nodemailer.createTransport(options);
      },
    },
    MailService,
  ],
  exports: [MailService, MAIL_TRANSPORTER],
})
export class MailModule {}
