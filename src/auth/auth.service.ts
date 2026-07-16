import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { JwtPayload } from '../common/interfaces/jwt-payload.interface';
import { Tenant } from '../tenants/entities/tenant.entity';
import { User } from '../users/entities/user.entity';
import { AuthResponseDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';

const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.oujUZFJ2en3EozH9nYG8u8n1w5mK';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(Tenant) private readonly tenantsRepository: Repository<Tenant>,
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const tenant = await this.tenantsRepository.findOne({
      where: { slug: dto.tenantSlug.toLowerCase(), isActive: true },
    });
    const user = tenant
      ? await this.usersRepository
          .createQueryBuilder('user')
          .addSelect('user.passwordHash')
          .where('user.tenantId = :tenantId', { tenantId: tenant.id })
          .andWhere('LOWER(user.email) = :email', { email: dto.email.toLowerCase() })
          .andWhere('user.isActive = true')
          .getOne()
      : null;

    const passwordMatches = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!tenant || !user || !passwordMatches) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const payload: JwtPayload = {
      sub: user.id,
      tenantId: tenant.id,
      role: user.role,
      type: 'access',
    };
    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: this.expirationInSeconds(),
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        tenantSlug: tenant.slug,
      },
    };
  }

  private expirationInSeconds(): number {
    const value = this.config.get<string>('auth.jwtExpiresIn', '15m');
    if (/^\d+$/.test(value)) return Number(value);
    const match = /^(\d+)([smhd])$/.exec(value);
    if (!match) return 900;
    const units: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86_400 };
    return Number(match[1]) * units[match[2]];
  }
}
