import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Role } from '../common/enums/role.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Delivery } from '../deliveries/entities/delivery.entity';
import { DeliveryStatus } from '../deliveries/enums/delivery-status.enum';
import { User } from '../users/entities/user.entity';

type StatusCount = Record<DeliveryStatus, number>;

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Delivery) private readonly deliveriesRepository: Repository<Delivery>,
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
  ) {}

  async getDashboard(actor: AuthenticatedUser) {
    const statusCounts = await this.countDeliveriesByStatus(actor);
    if (actor.role === Role.DRIVER) {
      const nextDelivery = await this.deliveriesRepository.findOne({
        where: { tenantId: actor.tenantId, driverId: actor.id, status: DeliveryStatus.PENDING },
        order: { scheduledAt: 'ASC' },
      });
      return {
        profile: 'DRIVER',
        assignedDeliveries: Object.values(statusCounts).reduce((sum, value) => sum + value, 0),
        byStatus: statusCounts,
        nextDelivery,
      };
    }

    const activeDrivers = await this.usersRepository.count({
      where: { tenantId: actor.tenantId, role: Role.DRIVER, isActive: true },
    });
    const unassignedDeliveries = await this.deliveriesRepository.count({
      where: {
        tenantId: actor.tenantId,
        driverId: IsNull(),
        status: DeliveryStatus.PENDING,
      },
    });
    return {
      profile: 'MANAGER',
      totalDeliveries: Object.values(statusCounts).reduce((sum, value) => sum + value, 0),
      byStatus: statusCounts,
      activeDrivers,
      unassignedDeliveries,
    };
  }

  private async countDeliveriesByStatus(actor: AuthenticatedUser): Promise<StatusCount> {
    const query = this.deliveriesRepository
      .createQueryBuilder('delivery')
      .select('delivery.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('delivery.tenantId = :tenantId', { tenantId: actor.tenantId })
      .groupBy('delivery.status');
    if (actor.role === Role.DRIVER) {
      query.andWhere('delivery.driverId = :driverId', { driverId: actor.id });
    }
    const rows = await query.getRawMany<{ status: DeliveryStatus; count: string }>();
    const counts: StatusCount = {
      [DeliveryStatus.PENDING]: 0,
      [DeliveryStatus.IN_TRANSIT]: 0,
      [DeliveryStatus.DELIVERED]: 0,
      [DeliveryStatus.CANCELLED]: 0,
    };
    for (const row of rows) counts[row.status] = Number(row.count);
    return counts;
  }
}
