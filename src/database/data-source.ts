import 'dotenv/config';
import { DataSource } from 'typeorm';
import { Delivery } from '../deliveries/entities/delivery.entity';
import { Tenant } from '../tenants/entities/tenant.entity';
import { User } from '../users/entities/user.entity';

const isSslEnabled = process.env.DATABASE_SSL === 'true';

const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/logistics',
  entities: [Tenant, User, Delivery],
  migrations: [`${__dirname}/migrations/*{.ts,.js}`],
  migrationsTableName: 'migrations',
  synchronize: false,
  ssl: isSslEnabled ? { rejectUnauthorized: false } : false,
});

export default AppDataSource;
