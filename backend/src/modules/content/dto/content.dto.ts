import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class ListContentQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() category?: string;
}

export class CreateContentDto {
  @ApiProperty() @IsString() @Length(2, 60) category!: string;
  @ApiProperty() @IsString() @Length(3, 200) title!: string;
  @ApiProperty() @IsString() @Length(10, 5000) body!: string;
  @ApiPropertyOptional({ default: false }) @IsOptional() @IsBoolean() published?: boolean;
}

export class UpdateContentDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 60) category?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 200) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(10, 5000) body?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() published?: boolean;
}
