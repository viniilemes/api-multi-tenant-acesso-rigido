import { Permission } from '../enums/permission.enum';
import { Role } from '../enums/role.enum';

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  [Role.DRIVER]: [
    Permission.PROFILE_READ,
    Permission.DELIVERY_READ_OWN,
    Permission.DELIVERY_STATUS_UPDATE_OWN,
    Permission.DASHBOARD_DRIVER,
  ],
  [Role.MANAGER]: [
    Permission.PROFILE_READ,
    Permission.USER_READ,
    Permission.USER_CREATE,
    Permission.USER_UPDATE,
    Permission.DELIVERY_READ_ALL,
    Permission.DELIVERY_CREATE,
    Permission.DELIVERY_UPDATE,
    Permission.DASHBOARD_MANAGER,
  ],
};
