import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireAnyPermission } from '../common/decorators/any-permission.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { Permission } from '../common/enums/permission.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { ListDeliveriesQueryDto } from './dto/list-deliveries-query.dto';
import { UpdateDeliveryStatusDto } from './dto/update-delivery-status.dto';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';
import { DeliveriesService } from './deliveries.service';
import { Delivery } from './entities/delivery.entity';

@ApiTags('deliveries')
@ApiBearerAuth()
@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly deliveriesService: DeliveriesService) {}

  @Post()
  @RequirePermissions(Permission.DELIVERY_CREATE)
  @ApiOperation({ summary: 'Gerente cria uma entrega dentro do tenant atual' })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateDeliveryDto,
  ): Promise<Delivery> {
    return this.deliveriesService.create(actor, dto);
  }

  @Get()
  @RequireAnyPermission(Permission.DELIVERY_READ_OWN, Permission.DELIVERY_READ_ALL)
  @ApiOperation({
    summary: 'Gerente vê o tenant inteiro; motorista vê somente entregas atribuídas a ele',
  })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListDeliveriesQueryDto) {
    return this.deliveriesService.findAll(actor, query);
  }

  @Get(':id')
  @RequireAnyPermission(Permission.DELIVERY_READ_OWN, Permission.DELIVERY_READ_ALL)
  @ApiOperation({ summary: 'Busca uma entrega respeitando tenant e propriedade do motorista' })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Delivery> {
    return this.deliveriesService.findOne(actor, id);
  }

  @Patch(':id')
  @RequirePermissions(Permission.DELIVERY_UPDATE)
  @ApiOperation({ summary: 'Gerente altera dados de uma entrega pendente' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeliveryDto,
  ): Promise<Delivery> {
    return this.deliveriesService.update(actor, id, dto);
  }

  @Patch(':id/status')
  @RequireAnyPermission(Permission.DELIVERY_STATUS_UPDATE_OWN, Permission.DELIVERY_UPDATE)
  @ApiOperation({
    summary: 'Atualiza status com transições diferentes para motorista e gerente',
  })
  updateStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeliveryStatusDto,
  ): Promise<Delivery> {
    return this.deliveriesService.updateStatus(actor, id, dto);
  }
}
