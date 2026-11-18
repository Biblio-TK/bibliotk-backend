import { SetMetadata, type CustomDecorator } from '@nestjs/common';

export const CRON_SCHEDULE_METADATA_KEY = 'cron_schedule_expression';

export enum CronExpression {
  EVERY_DAY_AT_MIDNIGHT = '0 0 * * *',
  EVERY_HOUR = '0 * * * *',
}

/**
 * Decorador tipado para declarar tareas programadas automáticas en servicios de NestJS.
 */
export const Cron = (
  expression: CronExpression | string,
): CustomDecorator<string> =>
  SetMetadata(CRON_SCHEDULE_METADATA_KEY, expression);
