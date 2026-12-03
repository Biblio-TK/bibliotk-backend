import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.validation';

export interface RecaptchaSiteVerifyResponse {
  success: boolean;
  challenge_ts?: string;
  hostname?: string;
  score?: number;
  action?: string;
  'error-codes'?: string[];
}

const DEFAULT_RECAPTCHA_VERIFY_URL =
  'https://www.google.com/recaptcha/api/siteverify';
const DEFAULT_TIMEOUT_MS = 4000;

@Injectable()
export class RecaptchaService {
  private readonly logger = new Logger(RecaptchaService.name);
  private readonly nodeEnv: Env['NODE_ENV'];
  private readonly secretKey: string;
  private readonly verifyUrl: string;
  private readonly timeoutMs: number;

  constructor(private readonly configService: ConfigService<Env, true>) {
    this.nodeEnv =
      this.configService.get('NODE_ENV', { infer: true }) ?? 'development';
    this.secretKey = (
      this.configService.get('RECAPTCHA_SECRET_KEY', { infer: true }) ?? ''
    ).trim();
    this.verifyUrl =
      this.configService.get('RECAPTCHA_VERIFY_URL', { infer: true }) ??
      DEFAULT_RECAPTCHA_VERIFY_URL;
    this.timeoutMs =
      this.configService.get('EXTERNAL_API_TIMEOUT_MS', { infer: true }) ??
      DEFAULT_TIMEOUT_MS;
  }

  /**
   * Verifica el token de Google reCAPTCHA contra el endpoint `siteverify`.
   * Permite bypass controlado únicamente cuando `NODE_ENV=test` y el token no está vacío.
   */
  async verifyToken(token: string, remoteIp?: string | null): Promise<void> {
    const normalizedToken = typeof token === 'string' ? token.trim() : '';
    if (normalizedToken.length === 0) {
      throw new BadRequestException(
        'Debe completar la verificación anti-bot (reCAPTCHA).',
      );
    }

    if (this.nodeEnv === 'test') {
      return;
    }

    if (this.secretKey.length === 0) {
      this.logger.error(
        'RECAPTCHA_SECRET_KEY no está configurada; se rechaza la solicitud para proteger el registro.',
      );
      throw new ForbiddenException(
        'No fue posible validar la verificación anti-bot (reCAPTCHA) en este momento. Intente nuevamente más tarde.',
      );
    }

    const body = new URLSearchParams({
      secret: this.secretKey,
      response: normalizedToken,
    });

    const trimmedIp = remoteIp?.trim();
    if (trimmedIp) {
      body.set('remoteip', trimmedIp);
    }

    const payload = await this.requestSiteVerify(body);

    if (!payload.success) {
      const errorCodes = payload['error-codes'] ?? [];
      this.logger.warn(
        `Verificación reCAPTCHA rechazada por Google: ${errorCodes.length > 0 ? errorCodes.join(', ') : 'sin código de error'}`,
      );

      if (errorCodes.includes('timeout-or-duplicate')) {
        throw new ForbiddenException(
          'La verificación anti-bot (reCAPTCHA) ha expirado o ya fue utilizada. Por favor, complete el desafío nuevamente.',
        );
      }

      throw new ForbiddenException(
        'La verificación anti-bot (reCAPTCHA) falló o el token no es válido. Intente nuevamente.',
      );
    }
  }

  private async requestSiteVerify(
    body: URLSearchParams,
  ): Promise<RecaptchaSiteVerifyResponse> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await fetch(this.verifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
        signal: controller.signal,
      });

      if (!response.ok) {
        this.logger.warn(
          `Google reCAPTCHA respondió con estado HTTP ${response.status}.`,
        );
        throw new ForbiddenException(
          'No fue posible validar la verificación anti-bot (reCAPTCHA) en este momento. Intente nuevamente más tarde.',
        );
      }

      const rawData: unknown = await response.json();
      if (!this.isRecaptchaSiteVerifyResponse(rawData)) {
        this.logger.warn(
          'Google reCAPTCHA devolvió una respuesta con formato inesperado.',
        );
        throw new ForbiddenException(
          'No fue posible validar la verificación anti-bot (reCAPTCHA) en este momento. Intente nuevamente más tarde.',
        );
      }

      return rawData;
    } catch (error: unknown) {
      if (error instanceof ForbiddenException) {
        throw error;
      }

      const errorMessage =
        error instanceof Error ? error.message : 'Error desconocido de red';
      this.logger.warn(
        `Fallo o timeout (${this.timeoutMs}ms) al verificar reCAPTCHA: ${errorMessage}`,
      );
      throw new ForbiddenException(
        'No fue posible validar la verificación anti-bot (reCAPTCHA) en este momento. Intente nuevamente más tarde.',
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private isRecaptchaSiteVerifyResponse(
    value: unknown,
  ): value is RecaptchaSiteVerifyResponse {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return false;
    }

    const record = value as Record<string, unknown>;
    if (typeof record.success !== 'boolean') {
      return false;
    }

    if (
      record['error-codes'] !== undefined &&
      (!Array.isArray(record['error-codes']) ||
        !record['error-codes'].every((item) => typeof item === 'string'))
    ) {
      return false;
    }

    return true;
  }
}
