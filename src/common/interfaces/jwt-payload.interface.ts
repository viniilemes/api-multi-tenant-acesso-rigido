import { Role } from '../enums/role.enum';

export interface JwtPayload {
  sub: string;
  tenantId: string;
  role: Role;
  type: 'access';
  iat?: number;
  exp?: number;
}
