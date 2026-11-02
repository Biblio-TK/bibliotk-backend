import type { RolUsuario } from '../../database/schema';

export interface JwtPayload {
  sub: string;
  email: string;
  matricula: string;
  rol: RolUsuario;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  matriculaOIdentificador: string;
  rol: RolUsuario;
}
