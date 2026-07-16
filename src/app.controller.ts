import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from './common/decorators/public.decorator';

@ApiTags('infra')
@Controller('health')
export class AppController {
  constructor(private readonly dataSource: DataSource) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Verifica a aplicação e a conexão com o banco' })
  async health(): Promise<{ status: string; database: string; timestamp: string }> {
    await this.dataSource.query('SELECT 1');
    return { status: 'ok', database: 'up', timestamp: new Date().toISOString() };
  }
}
