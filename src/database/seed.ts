import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { Role } from '../common/enums/role.enum';
import { Delivery } from '../deliveries/entities/delivery.entity';
import { DeliveryStatus } from '../deliveries/enums/delivery-status.enum';
import { Tenant } from '../tenants/entities/tenant.entity';
import { User } from '../users/entities/user.entity';
import AppDataSource from './data-source';

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === 'production' && !process.env.SEED_MANAGER_PASSWORD) {
    throw new Error('SEED_MANAGER_PASSWORD é obrigatório em produção');
  }
  await AppDataSource.initialize();
  const tenants = AppDataSource.getRepository(Tenant);
  const users = AppDataSource.getRepository(User);
  const deliveries = AppDataSource.getRepository(Delivery);
  const managerPassword = process.env.SEED_MANAGER_PASSWORD ?? 'Manager@123';
  const driverPassword = process.env.SEED_DRIVER_PASSWORD ?? 'Driver@123';

  let tenant = await tenants.findOne({ where: { slug: 'acme-logistica' } });
  tenant ??= await tenants.save(
    tenants.create({ slug: 'acme-logistica', name: 'ACME Logística', isActive: true }),
  );

  let manager = await users.findOne({
    where: { tenantId: tenant.id, email: 'gerente@acme.com' },
  });
  manager ??= await users.save(
    users.create({
      tenantId: tenant.id,
      email: 'gerente@acme.com',
      fullName: 'Gerente ACME',
      passwordHash: await bcrypt.hash(managerPassword, 12),
      role: Role.MANAGER,
      isActive: true,
    }),
  );

  let driver = await users.findOne({
    where: { tenantId: tenant.id, email: 'motorista@acme.com' },
  });
  driver ??= await users.save(
    users.create({
      tenantId: tenant.id,
      email: 'motorista@acme.com',
      fullName: 'Motorista ACME',
      passwordHash: await bcrypt.hash(driverPassword, 12),
      role: Role.DRIVER,
      isActive: true,
    }),
  );

  const existingDelivery = await deliveries.findOne({
    where: { tenantId: tenant.id, trackingCode: 'ACME-2026-001' },
  });
  if (!existingDelivery) {
    await deliveries.save(
      deliveries.create({
        tenantId: tenant.id,
        trackingCode: 'ACME-2026-001',
        status: DeliveryStatus.PENDING,
        driverId: driver.id,
        origin: 'Centro de Distribuição - São Paulo/SP',
        destination: 'Cliente - Campinas/SP',
        scheduledAt: new Date(Date.now() + 86_400_000),
        deliveredAt: null,
      }),
    );
  }

  console.log('Seed concluído para o tenant acme-logistica.');
  await AppDataSource.destroy();
}

seed().catch(async (error: unknown) => {
  console.error(error);
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  process.exitCode = 1;
});
