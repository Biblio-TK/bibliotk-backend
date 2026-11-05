import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import {
  DRIZZLE_DB,
  type DrizzleDatabase,
} from '../../../database/database.provider';
import { logsSistema } from '../../../database/schema';
import {
  credencialesQr,
  usuarios,
  type CredencialQrRecord,
  type NuevoUsuarioRecord,
  type RolUsuario,
  type UsuarioPublicoRecord,
  type UsuarioRecord,
} from '../../../database/schema/usuarios.schema';
import type { EstadoDictamen } from '../dto/dictaminar-usuario.dto';
import type { FiltroUsuariosDto } from '../dto/filtro-usuarios.dto';

export interface UsuarioConCredencialRow {
  usuario: UsuarioRecord;
  credencialQr: CredencialQrRecord | null;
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
}

export interface DictaminarUsuarioTxResult {
  usuario: UsuarioRecord;
  credencialQr: CredencialQrRecord | null;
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

  async createSolicitud(data: NuevoUsuarioRecord): Promise<UsuarioRecord> {
    const [createdUser] = await this.db
      .insert(usuarios)
      .values(data)
      .returning();

    return createdUser;
  }

  async findPaginated(
    filtro: FiltroUsuariosDto,
  ): Promise<{ items: UsuarioConCredencialRow[]; totalItems: number }> {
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
      })
      .from(usuarios)
      .leftJoin(credencialesQr, eq(credencialesQr.usuarioId, usuarios.id))
      .where(whereClause)
      .orderBy(desc(usuarios.createdAt))
      .limit(limit)
      .offset(offset);

    const items: UsuarioConCredencialRow[] = rows.map((row) => ({
      usuario: row.usuario,
      credencialQr: row.credencialQr ?? null,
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
          accion: 'APROBAR_USUARIO_Y_EMITIR_QR',
          entidadAfectada: 'usuarios',
          entidadId: input.usuarioId,
          datosAnteriores: usuarioAnterior
            ? this.sanitizeUserForAudit(usuarioAnterior)
            : null,
          datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
          detallesAdicionales: `Solicitud aprobada (estado ACTIVO) y credencial digital QR emitida/reactivada.`,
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
            ? 'RECHAZAR_SOLICITUD_USUARIO'
            : 'SUSPENDER_CUENTA_USUARIO',
        entidadAfectada: 'usuarios',
        entidadId: input.usuarioId,
        datosAnteriores: usuarioAnterior
          ? this.sanitizeUserForAudit(usuarioAnterior)
          : null,
        datosNuevos: this.sanitizeUserForAudit(usuarioActualizado),
        detallesAdicionales: `Cuenta dictaminada a ${input.nuevoEstado}. Motivo: ${input.motivoRechazoOSuspension ?? 'N/A'}`,
      });

      return {
        usuario: usuarioActualizado,
        credencialQr: credencialActualizada,
      };
    });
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
    const { passwordHash: _omittedPassword, ...publicUser } = user;
    void _omittedPassword;
    return publicUser;
  }
}
