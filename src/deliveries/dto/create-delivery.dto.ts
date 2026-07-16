import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateDeliveryDto {
  @ApiProperty({ example: 'ACME-2026-001' })
  @IsString()
  @Matches(/^[A-Za-z0-9-]+$/)
  @MinLength(3)
  @MaxLength(50)
  trackingCode: string;

  @ApiProperty({ example: 'Centro de Distribuição - São Paulo/SP' })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  origin: string;

  @ApiProperty({ example: 'Cliente - Campinas/SP' })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  destination: string;

  @ApiProperty({ format: 'date-time' })
  @IsDateString()
  scheduledAt: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  driverId?: string;
}
