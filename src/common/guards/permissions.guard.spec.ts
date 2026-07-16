import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ANY_PERMISSIONS_KEY } from '../decorators/any-permission.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { Permission } from '../enums/permission.enum';
import { Role } from '../enums/role.enum';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { PermissionsGuard } from './permissions.guard';

const manager: AuthenticatedUser = {
  id: 'manager-id',
  tenantId: 'tenant-a',
  tenantSlug: 'tenant-a',
  email: 'manager@example.com',
  fullName: 'Manager',
  role: Role.MANAGER,
};

function contextFor(user?: AuthenticatedUser): ExecutionContext {
  return {
    getHandler: () => function handler() {},
    getClass: () => class TestController {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  it('permite quando o perfil possui todas as permissões exigidas', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === PERMISSIONS_KEY ? [Permission.DELIVERY_CREATE] : undefined,
      ),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(guard.canActivate(contextFor(manager))).toBe(true);
  });

  it('nega escalada de motorista para permissão de gerente', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === PERMISSIONS_KEY ? [Permission.USER_CREATE] : undefined,
      ),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const driver = { ...manager, id: 'driver-id', role: Role.DRIVER };

    expect(() => guard.canActivate(contextFor(driver))).toThrow(ForbiddenException);
  });

  it('aceita qualquer uma das permissões alternativas da rota dinâmica', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ANY_PERMISSIONS_KEY
          ? [Permission.DELIVERY_READ_OWN, Permission.DELIVERY_READ_ALL]
          : undefined,
      ),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const driver = { ...manager, id: 'driver-id', role: Role.DRIVER };

    expect(guard.canActivate(contextFor(driver))).toBe(true);
  });

  it('nega rota protegida quando não há usuário autenticado', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === PERMISSIONS_KEY ? [Permission.PROFILE_READ] : undefined,
      ),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() => guard.canActivate(contextFor())).toThrow(ForbiddenException);
  });
});
