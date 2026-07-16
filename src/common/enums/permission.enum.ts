export enum Permission {
  PROFILE_READ = 'profile:read',
  USER_READ = 'user:read',
  USER_CREATE = 'user:create',
  USER_UPDATE = 'user:update',
  DELIVERY_READ_OWN = 'delivery:read:own',
  DELIVERY_READ_ALL = 'delivery:read:all',
  DELIVERY_CREATE = 'delivery:create',
  DELIVERY_UPDATE = 'delivery:update',
  DELIVERY_STATUS_UPDATE_OWN = 'delivery:status:update:own',
  DASHBOARD_DRIVER = 'dashboard:driver',
  DASHBOARD_MANAGER = 'dashboard:manager',
}
