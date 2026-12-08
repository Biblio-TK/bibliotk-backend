import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import { logsSistema, mfaCredenciales, multas } from '../../../database/schema';
import {
  credencialesQr,
  usuarios,
  type CredencialQrRecord,
  type NuevoUsuarioRecord,
  type RolUsuario,
  type UsuarioPublicoRecord,
  type UsuarioRecord,
} from '../../../database/schema/usuarios.schema';
import type { MetadatosForensesRequest } from '../../auditoria/utils/contexto-auditoria.util';
import type { EstadoDictamen } from '../dto/dictaminar-usuario.dto';
import type { FiltroUsuariosDto } from '../dto/filtro-usuarios.dto';
import type { FiltroPersonalDto, RolPersonal } from '../dto/personal.dto';

const ESTADOS_FUERA_DEL_PADRON = ['INACTIVO', 'RECHAZADO'] as const;

export interface UsuarioConCredencialRow {
  usuario: UsuarioRecord;
  credencialQr: CredencialQrRecord | null;
}

export interface UsuarioPadronRow extends UsuarioConCredencialRow {
  conMora: boolean;
  montoMora: number;
}

export interface UsuarioConCredencialJoinRow {
  usuario: UsuarioRecord;
  credencialQr: CredencialQrRecord;
}

export interface DictaminarUsuarioTxInput {
  usuarioId: string;
  nuevoEstado: EstadoDictamen;
  aprobadoPorId: string;
  rolAprobador: RolUsuario;
  motivoRechazoOSuspension: string | null;
  fechaExpiracionCredencial: Date | null;
  qrTokenHash: string | null;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface DictaminarUsuarioTxResult {
  usuario: UsuarioRecord;
  credencialQr: CredencialQrRecord | null;
}

export interface CrearAlumnoTxInput {
  matriculaOIdentificador: string;
  nombre: string;
  apellidos: string;
  email: string;
  passwordHash: string;
  telefono: string | null;
  fotografiaUrl: string | null;
  carreraOArea: string | null;
  limiteLibros: number;
  diasPrestamo: number;
  fechaExpiracionCredencial: Date | null;
  qrTokenHash: string;
  actorId: string;
  actorRol: RolUsuario;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface ActualizarAlumnoTxInput {
  usuarioId: string;
  cambios: Partial<NuevoUsuarioRecord>;
  actualizarExpiracionCredencial: boolean;
  fechaExpiracionCredencial: Date | null;
  actorId: string;
  actorRol: RolUsuario;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface RegenerarCredencialTxInput {
  usuarioId: string;
  qrTokenHash: string;
  actorId: string;
  actorRol: RolUsuario;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface BajaLogicaTxInput {
  usuarioId: string;
  actorId: string;
  actorRol: RolUsuario;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface CrearPersonalTxInput {
  matriculaOIdentificador: string;
  nombre: string;
  apellidos: string;
  email: string;
  passwordHash: string;
  rol: RolPersonal;
  telefono: string | null;
  fotografiaUrl: string | null;
  carreraOArea: string | null;
  actorId: string;
  actorRol: RolUsuario;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface ActualizarPersonalTxInput {
  usuarioId: string;
  cambios: Partial<NuevoUsuarioRecord>;
  esCambioSensible: boolean;
  actorId: string;
  actorRol: RolUsuario;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface ActualizarFotografiaTxInput {
  usuarioId: string;
  fotografiaUrl: string;
  actorId: string;
  actorRol: RolUsuario;
  direccionIp?: string | null;
  userAgent?: string | null;
}

export interface KpisUsuariosRow {
  totalUsuarios: number;
  conMora: number;
  montoMoraTotal: number;
  credencialesEmitidas: number;
}

export interface PersonalConMfaRow {
  usuario: UsuarioRecord;
  mfaHabilitado: boolean;
  mfaBloqueadoHasta: Date | null;
  mfaFechaActivacion: Date | null;
}

@Injectable()
export class UsuariosRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDatabase) {}

  async findById(id: string): Promise<UsuarioRecord | undefined> {
    const [user] = await this.db
      .select()
      .from(usuarios)
      .where(eq(usuarios.id, id))
      .limit(1);

    return user;
  }

  async findByEmail(email: string): Promise<UsuarioRecord | undefined> {
    const normalizedEmail = email.trim().toLowerCase();
    const [user] = await this.db
      .select()
      .from(usuarios)
      .where(sql`LOWER(${usuarios.email}) = ${normalizedEmail}`)
      .limit(1);

    return user;
  }

  async findByMatricula(matricula: string): Promise<UsuarioRecord | undefined> {
    const normalizedMatricula = matricula.trim();
    const [user] = await this.db
      .select()
      .from(usuarios)
      .where(
        sql`LOWER(${usuarios.matriculaOIdentificador}) = LOWER(${normalizedMatricula})`,
      )
      .limit(1);

    return user;
  }

  async createSolicitud(
    data: NuevoUsuarioRecord,
    meta?: MetadatosForensesRequest,
  ): Promise<UsuarioRecord> {
    return this.db.transaction(async (tx) => {
      const [createdUser] = await tx.insert(usuarios).values(data).returning();

      await tx.insert(logsSistema).values({
        usuarioId: createdUser.id,
        rolEnMomento: createdUser.rol,
        nivel: 'INFO',
        modulo: 'USUARIOS',
        accion: 'CREAR_SOLICITUD_INSCRIPCION',
        entidadAfectada: 'usuarios',
        entidadId: createdUser.id,
        datosAnteriores: null,
        datosNuevos: this.sanitizeUserForAudit(createdUser),
        detallesAdicionales:
          'Solicitud de inscripción de lector registrada en estado PENDIENTE.',
        direccionIp: meta?.direccionIp ?? null,
        userAgent: meta?.userAgent ?? null,
      });

      return createdUser;
    });
  }

  async findPaginated(
    filtro: FiltroUsuariosDto,
  ): Promise<{ items: UsuarioPadronRow[]; totalItems: number }> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 10;
    const offset = (page - 1) * limit;

    const conditions: SQL[] = [];

    if (filtro.estado) {
      conditions.push(eq(usuarios.estado, filtro.estado));
    }

    if (filtro.rol) {
      conditions.push(eq(usuarios.rol, filtro.rol));
    }

    if (filtro.rol === 'LECTOR' && !filtro.estado) {
      conditions.push(
        notInArray(usuarios.estado, [...ESTADOS_FUERA_DEL_PADRON]),
      );
    }

    if (filtro.search && filtro.search.trim().length > 0) {
      const pattern = `%${filtro.search.trim()}%`;
      const searchCondition = or(
        ilike(usuarios.nombre, pattern),
        ilike(usuarios.apellidos, pattern),
        ilike(usuarios.matriculaOIdentificador, pattern),
        ilike(usuarios.email, pattern),
        sql`${usuarios.nombre} || ' ' || ${usuarios.apellidos} ILIKE ${pattern}`,
      );
      if (searchCondition) {
        conditions.push(searchCondition);
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(${usuarios.id}) AS INTEGER)`,
      })
      .from(usuarios)
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);

    const rows = await this.db
      .select({
        usuario: usuarios,
        credencialQr: credencialesQr,
        conMora: sql<boolean>`EXISTS (
          SELECT 1 FROM multas
          WHERE multas.usuario_id = ${usuarios.id}
            AND multas.estado = 'PENDIENTE'
        )`,
        montoMora: sql<string>`COALESCE((
          SELECT SUM(multas.monto) FROM multas
          WHERE multas.usuario_id = ${usuarios.id}
            AND multas.estado = 'PENDIENTE'
        ), 0)`,
      })
      .from(usuarios)
      .leftJoin(credencialesQr, eq(credencialesQr.usuarioId, usuarios.id))
      .where(whereClause)
      .orderBy(desc(usuarios.createdAt))
      .limit(limit)
      .offset(offset);

    const items: UsuarioPadronRow[] = rows.map((row) => ({
      usuario: row.usuario,
      credencialQr: row.credencialQr ?? null,
      conMora: Boolean(row.conMora),
      montoMora: Number(row.montoMora ?? 0),
    }));

    return {
      items,
      totalItems,
    };
  }

  async dictaminarEnTransaccion(
    input: DictaminarUsuarioTxInput,
  ): Promise<DictaminarUsuarioTxResult> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [usuarioAnterior] = await tx
        .select()
        .from(usuarios)
        .where(eq(usuarios.id, input.usuarioId))
        .limit(1);

      const [credencialExistente] = await tx
        .select()
        .from(credencialesQr)
        .where(eq(credencialesQr.usuarioId, input.usuarioId))
        .limit(1);

      if (input.nuevoEstado === 'ACTIVO') {
        if (!input.qrTokenHash) {
          throw new Error(
            'El qrTokenHash es obligatorio para activar la cuenta y emitir la credencial QR.',
          );
        }

        const [usuarioActualizado] = await tx
          .update(usuarios)
          .set({
            estado: 'ACTIVO',
            aprobadoPorId: input.aprobadoPorId,
            fechaAprobacion: now,
            motivoRechazoOSuspension: null,
            updatedAt: now,
          })
          .where(eq(usuarios.id, input.usuarioId))
          .returning();

        const [credencialEmitida] = await tx
          .insert(credencialesQr)
          .values({
            usuarioId: input.usuarioId,
            qrTokenHash: input.qrTokenHash,
            estaActiva: true,
            fechaEmision: now,
            fechaExpiracion: input.fechaExpiracionCredencial,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: credencialesQr.usuarioId,
            set: {
              qrTokenHash: input.qrTokenHash,
              estaActiva: true,
              fechaEmision: now,
              fechaExpiracion: input.fechaExpiracionCredencial,
              updatedAt: now,
            },
          })
          .returning();

        await tx.insert(logsSistema).values({
          usuarioId: input.aprobadoPorId,
          rolEnMomento: input.rolAprobador,
          nivel: 'INFO',
          modulo: 'USUARIOS',
          accion: 'DICTAMEN_APROBADO',
          entidadAfectada: 'usuarios',
          entidadId: input.usuarioId,
          datosAnteriores: usuarioAnterior
            ? this.sanitizeUserForAudit(usuarioAnterior)
            : null,
          datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
          detallesAdicionales: `Solicitud aprobada (estado ACTIVO) y credencial digital QR emitida/reactivada.`,
          direccionIp: input.direccionIp ?? null,
          userAgent: input.userAgent ?? null,
        });

        return {
          usuario: usuarioActualizado,
          credencialQr: credencialEmitida,
        };
      }

      const [usuarioActualizado] = await tx
        .update(usuarios)
        .set({
          estado: input.nuevoEstado,
          aprobadoPorId: input.aprobadoPorId,
          motivoRechazoOSuspension: input.motivoRechazoOSuspension,
          updatedAt: now,
        })
        .where(eq(usuarios.id, input.usuarioId))
        .returning();

      let credencialActualizada: CredencialQrRecord | null = null;

      if (credencialExistente) {
        const [desactivada] = await tx
          .update(credencialesQr)
          .set({
            estaActiva: false,
            updatedAt: now,
          })
          .where(eq(credencialesQr.usuarioId, input.usuarioId))
          .returning();

        credencialActualizada = desactivada ?? null;
      }

      await tx.insert(logsSistema).values({
        usuarioId: input.aprobadoPorId,
        rolEnMomento: input.rolAprobador,
        nivel: 'WARNING',
        modulo: 'USUARIOS',
        accion:
          input.nuevoEstado === 'RECHAZADO'
            ? 'DICTAMEN_RECHAZADO'
            : 'DICTAMEN_SUSPENDIDO',
        entidadAfectada: 'usuarios',
        entidadId: input.usuarioId,
        datosAnteriores: usuarioAnterior
          ? this.sanitizeUserForAudit(usuarioAnterior)
          : null,
        datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
        detallesAdicionales: `Cuenta dictaminada a ${input.nuevoEstado}. Motivo: ${input.motivoRechazoOSuspension ?? 'N/A'}`,
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return {
        usuario: usuarioActualizado,
        credencialQr: credencialActualizada,
      };
    });
  }

  async crearAlumnoEnTransaccion(
    input: CrearAlumnoTxInput,
  ): Promise<DictaminarUsuarioTxResult> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [usuarioCreado] = await tx
        .insert(usuarios)
        .values({
          matriculaOIdentificador: input.matriculaOIdentificador,
          nombre: input.nombre,
          apellidos: input.apellidos,
          email: input.email,
          passwordHash: input.passwordHash,
          telefono: input.telefono,
          fotografiaUrl: input.fotografiaUrl,
          carreraOArea: input.carreraOArea,
          rol: 'LECTOR',
          estado: 'ACTIVO',
          limiteLibros: input.limiteLibros,
          diasPrestamo: input.diasPrestamo,
          aprobadoPorId: input.actorId,
          fechaAprobacion: now,
          motivoRechazoOSuspension: null,
          updatedAt: now,
        })
        .returning();

      const [credencialEmitida] = await tx
        .insert(credencialesQr)
        .values({
          usuarioId: usuarioCreado.id,
          qrTokenHash: input.qrTokenHash,
          estaActiva: true,
          fechaEmision: now,
          fechaExpiracion: input.fechaExpiracionCredencial,
          updatedAt: now,
        })
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'INFO',
        modulo: 'USUARIOS',
        accion: 'ALTA_ALUMNO',
        entidadAfectada: 'usuarios',
        entidadId: usuarioCreado.id,
        datosAnteriores: null,
        datosNuevos: this.sanitizeUserForAudit(usuarioCreado),
        detallesAdicionales:
          'Alta directa de alumno (rol LECTOR, estado ACTIVO) y emisión de credencial digital QR.',
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return {
        usuario: usuarioCreado,
        credencialQr: credencialEmitida,
      };
    });
  }

  async actualizarAlumnoEnTransaccion(
    input: ActualizarAlumnoTxInput,
  ): Promise<UsuarioRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [usuarioAnterior] = await tx
        .select()
        .from(usuarios)
        .where(eq(usuarios.id, input.usuarioId))
        .limit(1);

      const [usuarioActualizado] = await tx
        .update(usuarios)
        .set({
          ...input.cambios,
          updatedAt: now,
        })
        .where(eq(usuarios.id, input.usuarioId))
        .returning();

      if (input.actualizarExpiracionCredencial) {
        await tx
          .update(credencialesQr)
          .set({
            fechaExpiracion: input.fechaExpiracionCredencial,
            updatedAt: now,
          })
          .where(eq(credencialesQr.usuarioId, input.usuarioId));
      }

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'INFO',
        modulo: 'USUARIOS',
        accion: 'ACTUALIZAR_ALUMNO',
        entidadAfectada: 'usuarios',
        entidadId: input.usuarioId,
        datosAnteriores: usuarioAnterior
          ? this.sanitizeUserForAudit(usuarioAnterior)
          : null,
        datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
        detallesAdicionales:
          'Actualización de datos del alumno. El rol se mantiene fijo en LECTOR.',
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return usuarioActualizado;
    });
  }

  async regenerarCredencialEnTransaccion(
    input: RegenerarCredencialTxInput,
  ): Promise<CredencialQrRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [credencialAnterior] = await tx
        .select()
        .from(credencialesQr)
        .where(eq(credencialesQr.usuarioId, input.usuarioId))
        .limit(1);

      const [credencialRegenerada] = await tx
        .insert(credencialesQr)
        .values({
          usuarioId: input.usuarioId,
          qrTokenHash: input.qrTokenHash,
          estaActiva: true,
          fechaEmision: now,
          fechaExpiracion: credencialAnterior?.fechaExpiracion ?? null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: credencialesQr.usuarioId,
          set: {
            qrTokenHash: input.qrTokenHash,
            estaActiva: true,
            fechaEmision: now,
            updatedAt: now,
          },
        })
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'INFO',
        modulo: 'USUARIOS',
        accion: 'REGENERAR_QR',
        entidadAfectada: 'credenciales_qr',
        entidadId: credencialRegenerada.id,
        datosAnteriores: credencialAnterior
          ? {
              credencialId: credencialAnterior.id,
              estaActiva: credencialAnterior.estaActiva,
              fechaEmision: credencialAnterior.fechaEmision,
            }
          : null,
        datosNuevos: {
          credencialId: credencialRegenerada.id,
          estaActiva: credencialRegenerada.estaActiva,
          fechaEmision: credencialRegenerada.fechaEmision,
        },
        detallesAdicionales:
          'Regeneración del código QR: el token anterior quedó revocado y se emitió uno nuevo.',
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return credencialRegenerada;
    });
  }

  async bajaLogicaEnTransaccion(
    input: BajaLogicaTxInput,
  ): Promise<UsuarioRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [usuarioAnterior] = await tx
        .select()
        .from(usuarios)
        .where(eq(usuarios.id, input.usuarioId))
        .limit(1);

      const [usuarioActualizado] = await tx
        .update(usuarios)
        .set({
          estado: 'INACTIVO',
          updatedAt: now,
        })
        .where(eq(usuarios.id, input.usuarioId))
        .returning();

      await tx
        .update(credencialesQr)
        .set({
          estaActiva: false,
          updatedAt: now,
        })
        .where(eq(credencialesQr.usuarioId, input.usuarioId));

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'WARNING',
        modulo: 'USUARIOS',
        accion: 'BAJA_ALUMNO',
        entidadAfectada: 'usuarios',
        entidadId: input.usuarioId,
        datosAnteriores: usuarioAnterior
          ? this.sanitizeUserForAudit(usuarioAnterior)
          : null,
        datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
        detallesAdicionales:
          'Baja lógica del alumno: cuenta marcada INACTIVO y credencial QR deshabilitada.',
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return usuarioActualizado;
    });
  }

  async findPaginatedPersonal(
    filtro: FiltroPersonalDto,
  ): Promise<{ items: PersonalConMfaRow[]; totalItems: number }> {
    const page = filtro.page ?? 1;
    const limit = filtro.limit ?? 10;
    const offset = (page - 1) * limit;

    const conditions: SQL[] = [
      inArray(usuarios.rol, ['ADMIN', 'BIBLIOTECARIO']),
    ];

    if (filtro.rol) {
      conditions.push(eq(usuarios.rol, filtro.rol));
    }

    if (filtro.estado) {
      conditions.push(eq(usuarios.estado, filtro.estado));
    }

    if (filtro.search && filtro.search.trim().length > 0) {
      const pattern = `%${filtro.search.trim()}%`;
      const searchCond = or(
        ilike(usuarios.nombre, pattern),
        ilike(usuarios.apellidos, pattern),
        sql`${usuarios.nombre} || ' ' || ${usuarios.apellidos} ILIKE ${pattern}`,
        ilike(usuarios.matriculaOIdentificador, pattern),
        ilike(usuarios.email, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = and(...conditions);

    const [countRow] = await this.db
      .select({
        count: sql<number>`CAST(COUNT(${usuarios.id}) AS INTEGER)`,
      })
      .from(usuarios)
      .where(whereClause);

    const totalItems = Number(countRow?.count ?? 0);

    const rows = await this.db
      .select({
        usuario: usuarios,
        mfaHabilitado: mfaCredenciales.habilitado,
        mfaBloqueadoHasta: mfaCredenciales.bloqueadoHasta,
        mfaFechaActivacion: mfaCredenciales.fechaActivacion,
      })
      .from(usuarios)
      .leftJoin(mfaCredenciales, eq(mfaCredenciales.usuarioId, usuarios.id))
      .where(whereClause)
      .orderBy(desc(usuarios.createdAt))
      .limit(limit)
      .offset(offset);

    const items: PersonalConMfaRow[] = rows.map((row) => ({
      usuario: row.usuario,
      mfaHabilitado: Boolean(row.mfaHabilitado),
      mfaBloqueadoHasta: row.mfaBloqueadoHasta ?? null,
      mfaFechaActivacion: row.mfaFechaActivacion ?? null,
    }));

    return { items, totalItems };
  }

  async crearPersonalEnTransaccion(
    input: CrearPersonalTxInput,
  ): Promise<UsuarioRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [personalCreado] = await tx
        .insert(usuarios)
        .values({
          matriculaOIdentificador: input.matriculaOIdentificador,
          nombre: input.nombre,
          apellidos: input.apellidos,
          email: input.email,
          passwordHash: input.passwordHash,
          telefono: input.telefono,
          fotografiaUrl: input.fotografiaUrl,
          carreraOArea: input.carreraOArea,
          rol: input.rol,
          estado: 'ACTIVO',
          limiteLibros: 5,
          diasPrestamo: 14,
          aprobadoPorId: input.actorId,
          fechaAprobacion: now,
          motivoRechazoOSuspension: null,
          updatedAt: now,
        })
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'INFO',
        modulo: 'USUARIOS',
        accion: 'CREAR_PERSONAL',
        entidadAfectada: 'usuarios',
        entidadId: personalCreado.id,
        datosAnteriores: null,
        datosNuevos: this.sanitizeUserForAudit(personalCreado),
        detallesAdicionales: `Alta de cuenta de personal con rol ${personalCreado.rol}.`,
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return personalCreado;
    });
  }

  async actualizarPersonalEnTransaccion(
    input: ActualizarPersonalTxInput,
  ): Promise<UsuarioRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [usuarioAnterior] = await tx
        .select()
        .from(usuarios)
        .where(eq(usuarios.id, input.usuarioId))
        .limit(1);

      const [usuarioActualizado] = await tx
        .update(usuarios)
        .set({
          ...input.cambios,
          updatedAt: now,
        })
        .where(eq(usuarios.id, input.usuarioId))
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: input.esCambioSensible ? 'WARNING' : 'INFO',
        modulo: 'USUARIOS',
        accion: 'ACTUALIZAR_PERSONAL',
        entidadAfectada: 'usuarios',
        entidadId: input.usuarioId,
        datosAnteriores: usuarioAnterior
          ? this.sanitizeUserForAudit(usuarioAnterior)
          : null,
        datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
        detallesAdicionales: `Actualización de cuenta de personal (rol: ${usuarioActualizado.rol}, estado: ${usuarioActualizado.estado}).`,
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return usuarioActualizado;
    });
  }

  async bajaPersonalEnTransaccion(
    input: BajaLogicaTxInput,
  ): Promise<UsuarioRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [usuarioAnterior] = await tx
        .select()
        .from(usuarios)
        .where(eq(usuarios.id, input.usuarioId))
        .limit(1);

      const [usuarioActualizado] = await tx
        .update(usuarios)
        .set({
          estado: 'INACTIVO',
          updatedAt: now,
        })
        .where(eq(usuarios.id, input.usuarioId))
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'WARNING',
        modulo: 'USUARIOS',
        accion: 'BAJA_PERSONAL',
        entidadAfectada: 'usuarios',
        entidadId: input.usuarioId,
        datosAnteriores: usuarioAnterior
          ? this.sanitizeUserForAudit(usuarioAnterior)
          : null,
        datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
        detallesAdicionales:
          'Baja lógica de personal de biblioteca: cuenta marcada como INACTIVO.',
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return usuarioActualizado;
    });
  }

  async actualizarFotografiaEnTransaccion(
    input: ActualizarFotografiaTxInput,
  ): Promise<UsuarioRecord> {
    return this.db.transaction(async (tx) => {
      const now = new Date();

      const [usuarioAnterior] = await tx
        .select()
        .from(usuarios)
        .where(eq(usuarios.id, input.usuarioId))
        .limit(1);

      const [usuarioActualizado] = await tx
        .update(usuarios)
        .set({
          fotografiaUrl: input.fotografiaUrl,
          updatedAt: now,
        })
        .where(eq(usuarios.id, input.usuarioId))
        .returning();

      await tx.insert(logsSistema).values({
        usuarioId: input.actorId,
        rolEnMomento: input.actorRol,
        nivel: 'INFO',
        modulo: 'USUARIOS',
        accion: 'ACTUALIZAR_FOTOGRAFIA_USUARIO',
        entidadAfectada: 'usuarios',
        entidadId: input.usuarioId,
        datosAnteriores: usuarioAnterior
          ? this.sanitizeUserForAudit(usuarioAnterior)
          : null,
        datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
        detallesAdicionales:
          'Actualización de fotografía oficial para la credencial digital del usuario.',
        direccionIp: input.direccionIp ?? null,
        userAgent: input.userAgent ?? null,
      });

      return usuarioActualizado;
    });
  }

  async findKpis(): Promise<KpisUsuariosRow> {
    const estadosPadron = notInArray(usuarios.estado, [
      ...ESTADOS_FUERA_DEL_PADRON,
    ]);
    const condicionPadron = and(eq(usuarios.rol, 'LECTOR'), estadosPadron);

    const [[totalRow], [moraRow], [credencialesRow]] = await Promise.all([
      this.db
        .select({
          count: sql<number>`CAST(COUNT(${usuarios.id}) AS INTEGER)`,
        })
        .from(usuarios)
        .where(condicionPadron),
      this.db
        .select({
          count: sql<number>`CAST(COUNT(DISTINCT ${multas.usuarioId}) AS INTEGER)`,
          monto: sql<string>`COALESCE(SUM(${multas.monto}), 0)`,
        })
        .from(multas)
        .innerJoin(usuarios, eq(multas.usuarioId, usuarios.id))
        .where(and(condicionPadron, eq(multas.estado, 'PENDIENTE'))),
      this.db
        .select({
          count: sql<number>`CAST(COUNT(${credencialesQr.id}) AS INTEGER)`,
        })
        .from(credencialesQr)
        .innerJoin(usuarios, eq(credencialesQr.usuarioId, usuarios.id))
        .where(and(condicionPadron, eq(credencialesQr.estaActiva, true))),
    ]);

    return {
      totalUsuarios: Number(totalRow?.count ?? 0),
      conMora: Number(moraRow?.count ?? 0),
      montoMoraTotal: Number(moraRow?.monto ?? 0),
      credencialesEmitidas: Number(credencialesRow?.count ?? 0),
    };
  }

  async findExpedienteCredencialByUsuarioId(
    usuarioId: string,
  ): Promise<UsuarioConCredencialRow | undefined> {
    const [row] = await this.db
      .select({
        usuario: usuarios,
        credencialQr: credencialesQr,
      })
      .from(usuarios)
      .leftJoin(credencialesQr, eq(credencialesQr.usuarioId, usuarios.id))
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    if (!row) {
      return undefined;
    }

    return {
      usuario: row.usuario,
      credencialQr: row.credencialQr ?? null,
    };
  }

  async findByQrTokenHash(
    qrTokenHash: string,
  ): Promise<UsuarioConCredencialJoinRow | undefined> {
    const [row] = await this.db
      .select({
        usuario: usuarios,
        credencialQr: credencialesQr,
      })
      .from(credencialesQr)
      .innerJoin(usuarios, eq(credencialesQr.usuarioId, usuarios.id))
      .where(eq(credencialesQr.qrTokenHash, qrTokenHash))
      .limit(1);

    return row;
  }

  private sanitizeUserForAudit(user: UsuarioRecord): UsuarioPublicoRecord {
    const {
      passwordHash: _omittedPassword,
      passwordActualizadoEn: _omittedPasswordUpdatedAt,
      ...publicUser
    } = user;
    void _omittedPassword;
    void _omittedPasswordUpdatedAt;
    return publicUser;
  }
}
