import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import type { Env } from '../../config/env.validation';
import { MAIL_TRANSPORTER } from './mail.constants';
import { MailService } from './mail.service';

describe('MailService', () => {
  let service: MailService;
  let transporterMock: {
    sendMail: jest.Mock;
    verify: jest.Mock;
    close: jest.Mock;
  };
  let envValues: Partial<Record<keyof Env, unknown>>;

  beforeEach(async () => {
    envValues = {
      NODE_ENV: 'development',
      SMTP_HOST: 'localhost',
      SMTP_FROM: 'Biblio-TK <no-reply@bibliotk.local>',
    };

    transporterMock = {
      sendMail: jest.fn().mockResolvedValue({ messageId: 'msg-1' }),
      verify: jest.fn().mockResolvedValue(true),
      close: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        {
          provide: MAIL_TRANSPORTER,
          useValue: transporterMock,
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: keyof Env) => envValues[key]),
          },
        },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
  });

  it('envía el correo de recuperación en HTML (escapado) y texto plano', async () => {
    await service.enviarRecuperacionPassword({
      para: 'lector@utt.edu.mx',
      nombre: 'Ana <script>alert(1)</script>',
      enlace: 'http://localhost:4200/restablecer-password?token=abc123',
      ttlMinutos: 30,
    });

    expect(transporterMock.sendMail).toHaveBeenCalledTimes(1);
    const firstCall = transporterMock.sendMail.mock.calls[0] as unknown[];
    const mail = firstCall[0] as {
      from: string;
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(mail.from).toBe('Biblio-TK <no-reply@bibliotk.local>');
    expect(mail.to).toBe('lector@utt.edu.mx');
    expect(mail.subject).toContain('Biblio-TK');
    expect(mail.html).toContain(
      'http://localhost:4200/restablecer-password?token=abc123',
    );
    expect(mail.html).toContain('30 minutos');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(mail.text).toContain(
      'http://localhost:4200/restablecer-password?token=abc123',
    );
  });

  it('verifica la conexión SMTP al iniciar fuera de test cuando SMTP_HOST está configurado', async () => {
    await service.onModuleInit();

    expect(transporterMock.verify).toHaveBeenCalledTimes(1);
  });

  it('no tumba la aplicación si verify() falla en development ni en production', async () => {
    transporterMock.verify.mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(service.onModuleInit()).resolves.toBeUndefined();

    envValues.NODE_ENV = 'production';
    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect(transporterMock.verify).toHaveBeenCalledTimes(2);
  });

  it('omite verify() en NODE_ENV=test o cuando SMTP_HOST está vacío', async () => {
    envValues.NODE_ENV = 'test';
    await service.onModuleInit();

    envValues.NODE_ENV = 'development';
    envValues.SMTP_HOST = '';
    await service.onModuleInit();

    expect(transporterMock.verify).not.toHaveBeenCalled();
  });

  it('cierra el transporter en onModuleDestroy', () => {
    service.onModuleDestroy();
    expect(transporterMock.close).toHaveBeenCalledTimes(1);
  });
});
