import type {
  NivelLog,
  RolUsuario,
} from '../../../database/schema/multas-auditoria.schema';

export interface AuditMetadata {
  modulo: string;
  accion: string;
  nivel?: NivelLog;
  entidadAfectada?: string;
  detallesAdicionales?: string;
}

export interface CrearLogSistemaInterface {
  usuarioId?: string | null;
  rolEnMomento?: RolUsuario | null;
  nivel?: NivelLog;
  modulo: string;
  accion: string;
  entidadAfectada?: string | null;
  entidadId?: string | null;
  datosAnteriores?: Record<string, unknown> | null;
  datosNuevos?: Record<string, unknown> | null;
  detallesAdicionales?: string | null;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface ContextoAuditoriaRequest {
  usuarioId?: string | null;
  rolEnMomento?: RolUsuario | null;
  direccionIp?: string | null;
  userAgent?: string | null;
}
