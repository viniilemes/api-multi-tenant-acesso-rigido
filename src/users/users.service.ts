import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { FindOptionsWhere, QueryFailedError, Repository } from 'typeorm';
import { Role } from '../common/enums/role.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateDriverDto } from './dto/create-driver.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './entities/user.entity';

export type SafeUser = Omit<User, 'passwordHash' | 'tenant' | 'users'>;

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly usersRepository: Repository<User>) {}

  async createDriver(actor: AuthenticatedUser, dto: CreateDriverDto): Promise<User> {
    const user = this.usersRepository.create({
      tenantId: actor.tenantId,
      email: dto.email.trim().toLowerCase(),
      fullName: dto.fullName.trim(),
      passwordHash: await bcrypt.hash(dto.password, 12),
      role: Role.DRIVER,
      isActive: true,
    });
    try {
      return await this.usersRepository.save(user);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      ) {
        throw new ConflictException('Já existe um usuário com este e-mail neste tenant');
      }
      throw error;
    }
  }

  async findAll(
    actor: AuthenticatedUser,
    query: ListUsersQueryDto,
  ): Promise<{
    data: User[];
    meta: { page: number; limit: number; total: number; pages: number };
  }> {
    const where: FindOptionsWhere<User> = { tenantId: actor.tenantId };
    if (query.role) where.role = query.role;
    if (query.isActive !== undefined) where.isActive = query.isActive;

    const [data, total] = await this.usersRepository.findAndCount({
      where,
      order: { fullName: 'ASC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return {
      data,
      meta: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
    };
  }

  async findOne(actor: AuthenticatedUser, id: string): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id, tenantId: actor.tenantId } });
    if (!user) throw new NotFoundException('Usuário não encontrado');
    return user;
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateUserDto): Promise<User> {
    const user = await this.findOne(actor, id);
    if (id === actor.id && dto.isActive === false) {
      throw new BadRequestException('Você não pode desativar seu próprio usuário');
    }
    if (dto.fullName !== undefined) user.fullName = dto.fullName.trim();
    if (dto.isActive !== undefined) user.isActive = dto.isActive;
    return this.usersRepository.save(user);
  }
}
