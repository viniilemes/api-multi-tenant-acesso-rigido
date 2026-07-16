import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ROLE_PERMISSIONS } from '../constants/role-permissions';
import { ANY_PERMISSIONS_KEY } from '../decorators/any-permission.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { Permission } from '../enums/permission.enum';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const anyRequired = this.reflector.getAllAndOverride<Permission[]>(ANY_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length && !anyRequired?.length) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;
    const granted = user ? ROLE_PERMISSIONS[user.role] : undefined;
    const hasAll =
      !required?.length || required.every((permission) => granted?.includes(permission));
    const hasAny =
      !anyRequired?.length || anyRequired.some((permission) => granted?.includes(permission));
    if (!granted || !hasAll || !hasAny) {
      throw new ForbiddenException('Seu perfil não possui permissão para este recurso');
    }
    return true;
  }
}
