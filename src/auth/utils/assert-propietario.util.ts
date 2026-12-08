import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedUser } from '../interfaces/jwt-payload.interface';

export type ActorAutorizacion = Pick<AuthenticatedUser, 'id' | 'rol'>;

/**
 * Garantiza que un usuario con rol LECTOR únicamente pueda consultar o modificar
 * sus propios recursos, mientras que el personal (ADMIN y BIBLIOTECARIO) puede
 * operar sobre los recursos de cualquier lector.
 */
export function assertPropietarioORPersonal(
  actor: ActorAutorizacion | undefined,
  propietarioId: string,
  mensaje = 'No cuenta con permisos para acceder a recursos de otro usuario.',
): void {
  if (!actor) {
    throw new ForbiddenException(mensaje);
  }

  if (actor.rol === 'ADMIN' || actor.rol === 'BIBLIOTECARIO') {
    return;
  }

  if (actor.id !== propietarioId) {
    throw new ForbiddenException(mensaje);
  }
}
