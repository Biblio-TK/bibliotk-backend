import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ActualizarAlumnoDto } from './actualizar-alumno.dto';
import { CrearAlumnoAdminDto } from './crear-alumno-admin.dto';
import { CrearSolicitudUsuarioDto } from './crear-solicitud-usuario.dto';
import { DictaminarUsuarioDto } from './dictaminar-usuario.dto';
import { ActualizarPersonalDto, CrearPersonalDto } from './personal.dto';
import {
  isFutureIsoDate,
  isStrongPassword,
} from './usuario-validators.decorator';

const FUTURE_ISO = new Date(Date.now() + 86_400_000 * 30).toISOString();
const PAST_ISO = new Date(Date.now() - 86_400_000).toISOString();

describe('usuario-validators.decorator', () => {
  describe('isStrongPassword', () => {
    it('acepta contraseñas válidas con mayúscula, minúscula, número, carácter especial y longitud >= 8', () => {
      expect(isStrongPassword('AlumnoPass2026!')).toBe(true);
      expect(isStrongPassword('BiblioTK#2026')).toBe(true);
    });

    it('rechaza contraseñas débiles o con espacios como único carácter especial', () => {
      expect(isStrongPassword('Ab1!xyz')).toBe(false); // menos de 8 caracteres
      expect(isStrongPassword('password123!')).toBe(false); // sin mayúscula
      expect(isStrongPassword('PASSWORD123!')).toBe(false); // sin minúscula
      expect(isStrongPassword('PasswordSinNum!')).toBe(false); // sin número
      expect(isStrongPassword('Password1234')).toBe(false); // sin carácter especial
      expect(isStrongPassword('Password 1234')).toBe(false); // espacio no cuenta como especial
      expect(isStrongPassword('A'.repeat(70) + 'a1!')).toBe(false); // > 72 caracteres
      expect(isStrongPassword(null)).toBe(false);
    });
  });

  describe('isFutureIsoDate', () => {
    it('acepta fechas ISO futuras y rechaza fechas pasadas, actuales o inválidas', () => {
      expect(isFutureIsoDate(FUTURE_ISO)).toBe(true);
      expect(isFutureIsoDate(PAST_ISO)).toBe(false);
      expect(isFutureIsoDate(new Date(Date.now() - 1000).toISOString())).toBe(
        false,
      );
      expect(isFutureIsoDate('no-es-fecha')).toBe(false);
      expect(isFutureIsoDate('')).toBe(false);
      expect(isFutureIsoDate(123456)).toBe(false);
    });
  });

  describe('Validación DTO con class-validator', () => {
    const baseAlumnoPayload = {
      matriculaOIdentificador: '2026-0492',
      nombre: 'Alejandro',
      apellidos: 'Morales Méndez',
      email: 'alejandro.morales@universidad.edu.mx',
      password: 'AlumnoPass2026!',
      limiteLibros: 3,
      diasPrestamo: 14,
      fechaExpiracionCredencial: FUTURE_ISO,
    };

    it('CrearAlumnoAdminDto exige password robusta, limiteLibros 0..10, diasPrestamo 1..30 y fecha futura', async () => {
      const validDto = plainToInstance(CrearAlumnoAdminDto, baseAlumnoPayload);
      expect(await validate(validDto)).toHaveLength(0);

      const sinPassword = plainToInstance(CrearAlumnoAdminDto, {
        ...baseAlumnoPayload,
        password: '',
      });
      expect(await validate(sinPassword)).not.toHaveLength(0);

      const passwordDebil = plainToInstance(CrearAlumnoAdminDto, {
        ...baseAlumnoPayload,
        password: 'password123',
      });
      expect(await validate(passwordDebil)).not.toHaveLength(0);

      const limiteAlto = plainToInstance(CrearAlumnoAdminDto, {
        ...baseAlumnoPayload,
        limiteLibros: 11,
      });
      expect(await validate(limiteAlto)).not.toHaveLength(0);

      const limiteNegativo = plainToInstance(CrearAlumnoAdminDto, {
        ...baseAlumnoPayload,
        limiteLibros: -1,
      });
      expect(await validate(limiteNegativo)).not.toHaveLength(0);

      const diasAltos = plainToInstance(CrearAlumnoAdminDto, {
        ...baseAlumnoPayload,
        diasPrestamo: 31,
      });
      expect(await validate(diasAltos)).not.toHaveLength(0);

      const diasCero = plainToInstance(CrearAlumnoAdminDto, {
        ...baseAlumnoPayload,
        diasPrestamo: 0,
      });
      expect(await validate(diasCero)).not.toHaveLength(0);

      const fechaPasada = plainToInstance(CrearAlumnoAdminDto, {
        ...baseAlumnoPayload,
        fechaExpiracionCredencial: PAST_ISO,
      });
      expect(await validate(fechaPasada)).not.toHaveLength(0);

      const limitesEnBorde = plainToInstance(CrearAlumnoAdminDto, {
        ...baseAlumnoPayload,
        limiteLibros: 10,
        diasPrestamo: 30,
      });
      expect(await validate(limitesEnBorde)).toHaveLength(0);
    });

    it('ActualizarAlumnoDto mantiene password opcional y valida complejidad/topes/fecha cuando se envían', async () => {
      const sinPassword = plainToInstance(ActualizarAlumnoDto, {
        nombre: 'Alejandro',
      });
      expect(await validate(sinPassword)).toHaveLength(0);

      const conPasswordDebil = plainToInstance(ActualizarAlumnoDto, {
        password: 'Password123',
      });
      expect(await validate(conPasswordDebil)).not.toHaveLength(0);

      const conPasswordRobusta = plainToInstance(ActualizarAlumnoDto, {
        password: 'NuevoPassword#2026',
        limiteLibros: 10,
        diasPrestamo: 30,
        fechaExpiracionCredencial: FUTURE_ISO,
      });
      expect(await validate(conPasswordRobusta)).toHaveLength(0);
    });

    it('CrearSolicitudUsuarioDto exige contraseña robusta', async () => {
      const baseSolicitud = {
        matriculaOIdentificador: '202614098',
        nombre: 'María Fernanda',
        apellidos: 'González Rojas',
        email: 'mfernanda@universidad.edu.mx',
        password: 'Password#2026',
        aceptaTerminos: true,
        recaptchaToken: 'valid-token',
      };

      expect(
        await validate(
          plainToInstance(CrearSolicitudUsuarioDto, baseSolicitud),
        ),
      ).toHaveLength(0);
      expect(
        await validate(
          plainToInstance(CrearSolicitudUsuarioDto, {
            ...baseSolicitud,
            password: 'weakpassword',
          }),
        ),
      ).not.toHaveLength(0);
    });

    it('CrearPersonalDto y ActualizarPersonalDto aplican política de contraseña robusta', async () => {
      const personalPayload = {
        matriculaOIdentificador: 'BIB-001',
        nombre: 'Laura',
        apellidos: 'Mendoza',
        email: 'laura@bibliotk.edu.mx',
        password: 'StaffPassword#2026',
        rol: 'BIBLIOTECARIO',
      };

      expect(
        await validate(plainToInstance(CrearPersonalDto, personalPayload)),
      ).toHaveLength(0);
      expect(
        await validate(
          plainToInstance(CrearPersonalDto, {
            ...personalPayload,
            password: 'simple12',
          }),
        ),
      ).not.toHaveLength(0);

      expect(
        await validate(
          plainToInstance(ActualizarPersonalDto, { nombre: 'Laura Sofía' }),
        ),
      ).toHaveLength(0);
      expect(
        await validate(
          plainToInstance(ActualizarPersonalDto, { password: 'simple12' }),
        ),
      ).not.toHaveLength(0);
    });

    it('DictaminarUsuarioDto rechaza fechaExpiracionCredencial en el pasado', async () => {
      expect(
        await validate(
          plainToInstance(DictaminarUsuarioDto, {
            nuevoEstado: 'ACTIVO',
            fechaExpiracionCredencial: PAST_ISO,
          }),
        ),
      ).not.toHaveLength(0);

      expect(
        await validate(
          plainToInstance(DictaminarUsuarioDto, {
            nuevoEstado: 'ACTIVO',
            fechaExpiracionCredencial: FUTURE_ISO,
          }),
        ),
      ).toHaveLength(0);
    });
  });
});
