import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { Permission } from '../common/enums/permission.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateDriverDto } from './dto/create-driver.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('drivers')
  @RequirePermissions(Permission.USER_CREATE)
  @ApiOperation({ summary: 'Cria um motorista no tenant do gerente' })
  @ApiCreatedResponse({ description: 'Motorista criado' })
  createDriver(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateDriverDto,
  ): Promise<User> {
    return this.usersService.createDriver(actor, dto);
  }

  @Get()
  @RequirePermissions(Permission.USER_READ)
  @ApiOperation({ summary: 'Lista somente os usuários do tenant atual' })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListUsersQueryDto) {
    return this.usersService.findAll(actor, query);
  }

  @Get(':id')
  @RequirePermissions(Permission.USER_READ)
  @ApiOperation({ summary: 'Busca um usuário dentro do tenant atual' })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<User> {
    return this.usersService.findOne(actor, id);
  }

  @Patch(':id')
  @RequirePermissions(Permission.USER_UPDATE)
  @ApiOperation({ summary: 'Atualiza nome ou estado de um usuário do tenant atual' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<User> {
    return this.usersService.update(actor, id, dto);
  }
}
