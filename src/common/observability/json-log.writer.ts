import { Injectable } from '@nestjs/common';

export type NivelLog = 'info' | 'warn' | 'error';

/**
 * Escribe registros estructurados como una sola línea JSON en stdout para que
 * `docker compose logs backend | jq` pueda filtrarlos sin parseo adicional.
 *
 * En `NODE_ENV=test` no emite nada para mantener limpia la salida de Jest; las
 * pruebas inspeccionan los registros espiando `write`.
 */
@Injectable()
export class JsonLogWriter {
  private readonly habilitado = process.env.NODE_ENV !== 'test';

  write(
    level: NivelLog,
    context: string,
    payload: Record<string, unknown>,
  ): void {
    if (!this.habilitado) {
      return;
    }

    const linea = JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      context,
      ...payload,
    });

    process.stdout.write(`${linea}\n`);
  }
}
