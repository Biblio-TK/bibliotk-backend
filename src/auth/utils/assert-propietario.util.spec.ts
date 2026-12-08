import { ForbiddenException } from '@nestjs/common';
import { assertPropietarioORPersonal } from './assert-propietario.util';

describe('assertPropietarioORPersonal', () => {
  const propietarioId = '11111111-1111-4111-8111-111111111111';
  const otroId = '22222222-2222-4222-8222-222222222222';

  it('permite a ADMIN y BIBLIOTECARIO operar sobre cualquier usuario', () => {
    expect(() =>
      assertPropietarioORPersonal({ id: otroId, rol: 'ADMIN' }, propietarioId),
    ).not.toThrow();

    expect(() =>
      assertPropietarioORPersonal(
        { id: otroId, rol: 'BIBLIOTECARIO' },
        propietarioId,
      ),
    ).not.toThrow();
  });

  it('permite a un LECTOR acceder a sus propios recursos', () => {
    expect(() =>
      assertPropietarioORPersonal(
        { id: propietarioId, rol: 'LECTOR' },
        propietarioId,
      ),
    ).not.toThrow();
  });

  it('lanza ForbiddenException si un LECTOR intenta acceder a recursos de otro usuario o falta actor', () => {
    expect(() =>
      assertPropietarioORPersonal(
        { id: otroId, rol: 'LECTOR' },
        propietarioId,
        'Acceso denegado.',
      ),
    ).toThrow(new ForbiddenException('Acceso denegado.'));

    expect(() => assertPropietarioORPersonal(undefined, propietarioId)).toThrow(
      ForbiddenException,
    );
  });
});
