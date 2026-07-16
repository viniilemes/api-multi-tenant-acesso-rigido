import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateDriverDto {
  @ApiProperty({ example: 'João da Silva' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  fullName: string;

  @ApiProperty({ example: 'joao@acme.com' })
  @IsEmail()
  @MaxLength(160)
  email: string;

  @ApiProperty({ example: 'Driver@123', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/, {
    message: 'password deve conter maiúscula, minúscula, número e caractere especial',
  })
  password: string;
}
