import { ConflictException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Role } from '../common/enums/role.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { User } from '../users/entities/user.entity';
import { Delivery } from './entities/delivery.entity';
import { DeliveryStatus } from './enums/delivery-status.enum';
import { DeliveriesService } from './deliveries.service';

const actor = (role: Role): AuthenticatedUser => ({
  id: role === Role.DRIVER ? '11111111-1111-4111-8111-111111111111' : 'manager-id',
  tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  tenantSlug: 'tenant-a',
  email: 'user@example.com',
  fullName: 'User',
  role,
});

const delivery = (overrides: Partial<Delivery> = {}): Delivery =>
  ({
    id: '22222222-2222-4222-8222-222222222222',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    trackingCode: 'TEST-1',
    status: DeliveryStatus.PENDING,
    driverId: '11111111-1111-4111-8111-111111111111',
    origin: 'Origin',
    destination: 'Destination',
    scheduledAt: new Date(),
    deliveredAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }) as Delivery;

describe('DeliveriesService', () => {
  let deliveryFindOne: jest.Mock;
  let deliverySave: jest.Mock;
  let deliveriesRepository: Repository<Delivery>;
  let userFindOne: jest.Mock;
  let usersRepository: Repository<User>;
  let service: DeliveriesService;

  beforeEach(() => {
    deliveryFindOne = jest.fn();
    deliverySave = jest.fn((value) => Promise.resolve(value as Delivery));
    deliveriesRepository = {
      findOne: deliveryFindOne,
      findAndCount: jest.fn(),
      create: jest.fn((value) => value as Delivery),
      save: deliverySave,
    } as unknown as Repository<Delivery>;
    userFindOne = jest.fn();
    usersRepository = { findOne: userFindOne } as unknown as Repository<User>;
    service = new DeliveriesService(deliveriesRepository, usersRepository);
  });

  it('combina id e tenantId em toda busca individual de gerente', async () => {
    deliveryFindOne.mockResolvedValue(delivery());
    const manager = actor(Role.MANAGER);

    await service.findOne(manager, '22222222-2222-4222-8222-222222222222');

    expect(deliveriesRepository.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: '22222222-2222-4222-8222-222222222222',
          tenantId: manager.tenantId,
        },
      }),
    );
  });

  it('acrescenta driverId ao escopo de leitura do motorista', async () => {
    deliveryFindOne.mockResolvedValue(delivery());
    const driver = actor(Role.DRIVER);

    await service.findOne(driver, '22222222-2222-4222-8222-222222222222');

    expect(deliveriesRepository.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: driver.tenantId,
          driverId: driver.id,
        }),
      }),
    );
  });

  it('responde como não encontrado quando o registro não pertence ao escopo', async () => {
    deliveryFindOne.mockResolvedValue(null);

    await expect(
      service.findOne(actor(Role.DRIVER), '22222222-2222-4222-8222-222222222222'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('permite motorista avançar somente a própria entrega na sequência válida', async () => {
    const current = delivery();
    deliveryFindOne.mockResolvedValue(current);

    const result = await service.updateStatus(actor(Role.DRIVER), current.id, {
      status: DeliveryStatus.IN_TRANSIT,
    });

    expect(result.status).toBe(DeliveryStatus.IN_TRANSIT);
    expect(deliveriesRepository.save).toHaveBeenCalled();
  });

  it('recusa salto de status feito pelo motorista', async () => {
    const current = delivery();
    deliveryFindOne.mockResolvedValue(current);

    await expect(
      service.updateStatus(actor(Role.DRIVER), current.id, {
        status: DeliveryStatus.DELIVERED,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('valida motorista pelo mesmo tenant antes de criar uma entrega', async () => {
    const manager = actor(Role.MANAGER);
    userFindOne.mockResolvedValue({ id: 'driver-id' });
    deliverySave.mockResolvedValue(delivery({ driverId: 'driver-id' }));

    await service.create(manager, {
      trackingCode: 'TRACK-1',
      origin: 'Origin',
      destination: 'Destination',
      scheduledAt: new Date().toISOString(),
      driverId: 'driver-id',
    });

    expect(usersRepository.findOne).toHaveBeenCalledWith({
      where: {
        id: 'driver-id',
        tenantId: manager.tenantId,
        role: Role.DRIVER,
        isActive: true,
      },
    });
  });
});
