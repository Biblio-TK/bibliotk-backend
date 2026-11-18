import { SetMetadata, type CustomDecorator } from '@nestjs/common';
import type { AuditMetadata } from '../interfaces/auditoria.interface';

export const AUDITAR_ACCION_KEY = 'auditar_accion_metadata';

/**
 * Decorador para registrar automáticamente una acción en la bitácora de auditoría.
 */
export const AuditarAccion = (
  metadata: AuditMetadata,
): CustomDecorator<string> => SetMetadata(AUDITAR_ACCION_KEY, metadata);
