import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireAnyPermission } from '../common/decorators/any-permission.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permission } from '../common/enums/permission.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { DashboardService } from './dashboard.service';

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @RequireAnyPermission(Permission.DASHBOARD_DRIVER, Permission.DASHBOARD_MANAGER)
  @ApiOperation({ summary: 'Retorna indicadores moldados ao perfil autenticado' })
  getDashboard(@CurrentUser() actor: AuthenticatedUser) {
    return this.dashboardService.getDashboard(actor);
  }
}
