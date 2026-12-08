import { PartialType } from '@nestjs/swagger';
import { CrearAlumnoAdminDto } from './crear-alumno-admin.dto';

/**
 * Datos editables de un alumno. El rol nunca puede modificarse desde este DTO.
 */
export class ActualizarAlumnoDto extends PartialType(CrearAlumnoAdminDto) {}
