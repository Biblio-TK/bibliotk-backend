import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let reflector: jest.Mocked<Pick<Reflector, 'getAllAndOverride'>>;
  let guard: JwtAuthGuard;

  const mockContext = {
    getHandler: jest.fn(),
    getClass: jest.fn(),
  } as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    };
    guard = new JwtAuthGuard(reflector as unknown as Reflector);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('permite el acceso sin validar JWT cuando el endpoint está marcado con @Public()', () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    const parentProto = Object.getPrototypeOf(
      JwtAuthGuard.prototype,
    ) as InstanceType<ReturnType<typeof AuthGuard>>;
    const superSpy = jest.spyOn(parentProto, 'canActivate');

    const result = guard.canActivate(mockContext);

    expect(result).toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
      mockContext.getHandler(),
      mockContext.getClass(),
    ]);
    expect(superSpy).not.toHaveBeenCalled();
  });

  it('delega a Passport cuando el endpoint no está marcado con @Public()', () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    const parentProto = Object.getPrototypeOf(
      JwtAuthGuard.prototype,
    ) as InstanceType<ReturnType<typeof AuthGuard>>;
    const superSpy = jest
      .spyOn(parentProto, 'canActivate')
      .mockReturnValue(true);

    const result = guard.canActivate(mockContext);

    expect(result).toBe(true);
    expect(superSpy).toHaveBeenCalledWith(mockContext);
  });
});
