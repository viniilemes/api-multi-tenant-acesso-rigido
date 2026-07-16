import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1760000000000 implements MigrationInterface {
  name = 'InitialSchema1760000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');
    await queryRunner.query(`CREATE TYPE "user_role" AS ENUM ('DRIVER', 'MANAGER')`);
    await queryRunner.query(
      `CREATE TYPE "delivery_status" AS ENUM ('PENDING', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED')`,
    );
    await queryRunner.query(`
      CREATE TABLE "tenants" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "slug" varchar(80) NOT NULL,
        "name" varchar(160) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_tenants" PRIMARY KEY ("id"),
        CONSTRAINT "uq_tenants_slug" UNIQUE ("slug"),
        CONSTRAINT "ck_tenants_slug" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" uuid NOT NULL,
        "email" varchar(160) NOT NULL,
        "password_hash" varchar NOT NULL,
        "full_name" varchar(160) NOT NULL,
        "role" "user_role" NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_users" PRIMARY KEY ("id"),
        CONSTRAINT "uq_users_tenant_email" UNIQUE ("tenant_id", "email"),
        CONSTRAINT "uq_users_tenant_id" UNIQUE ("tenant_id", "id"),
        CONSTRAINT "fk_users_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "ck_users_email_lowercase" CHECK ("email" = lower("email"))
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "deliveries" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" uuid NOT NULL,
        "tracking_code" varchar(50) NOT NULL,
        "status" "delivery_status" NOT NULL DEFAULT 'PENDING',
        "driver_id" uuid,
        "origin" varchar(255) NOT NULL,
        "destination" varchar(255) NOT NULL,
        "scheduled_at" timestamptz NOT NULL,
        "delivered_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_deliveries" PRIMARY KEY ("id"),
        CONSTRAINT "uq_deliveries_tenant_tracking" UNIQUE ("tenant_id", "tracking_code"),
        CONSTRAINT "fk_deliveries_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_deliveries_driver_same_tenant" FOREIGN KEY ("tenant_id", "driver_id")
          REFERENCES "users"("tenant_id", "id") ON DELETE RESTRICT,
        CONSTRAINT "ck_deliveries_delivered_at" CHECK (
          ("status" = 'DELIVERED' AND "delivered_at" IS NOT NULL)
          OR ("status" <> 'DELIVERED' AND "delivered_at" IS NULL)
        )
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_users_tenant_role" ON "users" ("tenant_id", "role")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_deliveries_tenant_status" ON "deliveries" ("tenant_id", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_deliveries_tenant_driver" ON "deliveries" ("tenant_id", "driver_id")`,
    );
    await queryRunner.query(`
      CREATE FUNCTION prevent_tenant_id_change() RETURNS trigger AS $$
      BEGIN
        IF NEW.tenant_id <> OLD.tenant_id THEN
          RAISE EXCEPTION 'tenant_id is immutable';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(`
      CREATE TRIGGER "trg_users_tenant_immutable"
      BEFORE UPDATE ON "users" FOR EACH ROW EXECUTE FUNCTION prevent_tenant_id_change()
    `);
    await queryRunner.query(`
      CREATE TRIGGER "trg_deliveries_tenant_immutable"
      BEFORE UPDATE ON "deliveries" FOR EACH ROW EXECUTE FUNCTION prevent_tenant_id_change()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TRIGGER IF EXISTS "trg_deliveries_tenant_immutable" ON "deliveries"',
    );
    await queryRunner.query('DROP TRIGGER IF EXISTS "trg_users_tenant_immutable" ON "users"');
    await queryRunner.query('DROP FUNCTION IF EXISTS prevent_tenant_id_change');
    await queryRunner.query('DROP TABLE IF EXISTS "deliveries"');
    await queryRunner.query('DROP TABLE IF EXISTS "users"');
    await queryRunner.query('DROP TABLE IF EXISTS "tenants"');
    await queryRunner.query('DROP TYPE IF EXISTS "delivery_status"');
    await queryRunner.query('DROP TYPE IF EXISTS "user_role"');
  }
}
