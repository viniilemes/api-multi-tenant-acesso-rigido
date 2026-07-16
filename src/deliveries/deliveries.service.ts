import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, QueryFailedError, Repository } from 'typeorm';
import { Role } from '../common/enums/role.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { User } from '../users/entities/user.entity';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { ListDeliveriesQueryDto } from './dto/list-deliveries-query.dto';
import { UpdateDeliveryStatusDto } from './dto/update-delivery-status.dto';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';
import { Delivery } from './entities/delivery.entity';
import { DeliveryStatus } from './enums/delivery-status.enum';

const MANAGER_TRANSITIONS: Readonly<Record<DeliveryStatus, readonly DeliveryStatus[]>> = {
  [DeliveryStatus.PENDING]: [DeliveryStatus.IN_TRANSIT, DeliveryStatus.CANCELLED],
  [DeliveryStatus.IN_TRANSIT]: [DeliveryStatus.DELIVERED, DeliveryStatus.CANCELLED],
  [DeliveryStatus.DELIVERED]: [],
  [DeliveryStatus.CANCELLED]: [],
};

const DRIVER_TRANSITIONS: Readonly<Record<DeliveryStatus, readonly DeliveryStatus[]>> = {
  [DeliveryStatus.PENDING]: [DeliveryStatus.IN_TRANSIT],
  [DeliveryStatus.IN_TRANSIT]: [DeliveryStatus.DELIVERED],
  [DeliveryStatus.DELIVERED]: [],
  [DeliveryStatus.CANCELLED]: [],
};

@Injectable()
export class DeliveriesService {
  constructor(
    @InjectRepository(Delivery)
    private readonly deliveriesRepository: Repository<Delivery>,
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
  ) {}

  async create(actor: AuthenticatedUser, dto: CreateDeliveryDto): Promise<Delivery> {
    if (dto.driverId) await this.ensureActiveDriver(actor.tenantId, dto.driverId);
    const delivery = this.deliveriesRepository.create({
      tenantId: actor.tenantId,
      trackingCode: dto.trackingCode.toUpperCase(),
      origin: dto.origin.trim(),
      destination: dto.destination.trim(),
      scheduledAt: new Date(dto.scheduledAt),
      driverId: dto.driverId ?? null,
      deliveredAt: null,
      status: DeliveryStatus.PENDING,
    });
    try {
      return await this.deliveriesRepository.save(delivery);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      ) {
        throw new ConflictException('Código de rastreio já utilizado neste tenant');
      }
      throw error;
    }
  }

  async findAll(
    actor: AuthenticatedUser,
    query: ListDeliveriesQueryDto,
  ): Promise<{
    data: Delivery[];
    meta: { page: number; limit: number; total: number; pages: number };
  }> {
    const where: FindOptionsWhere<Delivery> = { tenantId: actor.tenantId };
    if (actor.role === Role.DRIVER) where.driverId = actor.id;
    else if (query.driverId) where.driverId = query.driverId;
    if (query.status) where.status = query.status;

    const [data, total] = await this.deliveriesRepository.findAndCount({
      where,
      relations: { driver: true },
      order: { scheduledAt: 'ASC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return {
      data,
      meta: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
    };
  }

  async findOne(actor: AuthenticatedUser, id: string): Promise<Delivery> {
    const where: FindOptionsWhere<Delivery> = { id, tenantId: actor.tenantId };
    if (actor.role === Role.DRIVER) where.driverId = actor.id;
    const delivery = await this.deliveriesRepository.findOne({
      where,
      relations: { driver: true },
    });
    if (!delivery) throw new NotFoundException('Entrega não encontrada');
    return delivery;
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateDeliveryDto): Promise<Delivery> {
    const delivery = await this.findOne(actor, id);
    if (delivery.status !== DeliveryStatus.PENDING) {
      throw new ConflictException('Somente entregas pendentes podem ter seus dados alterados');
    }
    if (dto.driverId) await this.ensureActiveDriver(actor.tenantId, dto.driverId);
    if (dto.origin !== undefined) delivery.origin = dto.origin.trim();
    if (dto.destination !== undefined) delivery.destination = dto.destination.trim();
    if (dto.scheduledAt !== undefined) delivery.scheduledAt = new Date(dto.scheduledAt);
    if (dto.driverId !== undefined) delivery.driverId = dto.driverId;
    return this.deliveriesRepository.save(delivery);
  }

  async updateStatus(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateDeliveryStatusDto,
  ): Promise<Delivery> {
    const delivery = await this.findOne(actor, id);
    if (delivery.status === dto.status) return delivery;

    const transitions = actor.role === Role.DRIVER ? DRIVER_TRANSITIONS : MANAGER_TRANSITIONS;
    if (!transitions[delivery.status].includes(dto.status)) {
      throw new ConflictException(
        `Transição de ${delivery.status} para ${dto.status} não permitida para seu perfil`,
      );
    }
    if (dto.status === DeliveryStatus.IN_TRANSIT && !delivery.driverId) {
      throw new BadRequestException(
        'A entrega precisa de um motorista antes de iniciar o trânsito',
      );
    }
    if (actor.role === Role.DRIVER && delivery.driverId !== actor.id) {
      throw new ForbiddenException('Motoristas só podem atualizar as próprias entregas');
    }

    delivery.status = dto.status;
    delivery.deliveredAt = dto.status === DeliveryStatus.DELIVERED ? new Date() : null;
    return this.deliveriesRepository.save(delivery);
  }

  private async ensureActiveDriver(tenantId: string, driverId: string): Promise<void> {
    const driver = await this.usersRepository.findOne({
      where: { id: driverId, tenantId, role: Role.DRIVER, isActive: true },
    });
    if (!driver) throw new BadRequestException('Motorista inválido para este tenant');
  }
}
