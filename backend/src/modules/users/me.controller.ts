import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { SafeUser } from './safe-user.mapper';
import { UpdateMeDto } from './dto/update-me.dto';
import { UsersService } from './users.service';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Profil du compte connecté (DTO sans champs sensibles)' })
  getMe(@CurrentUser() user: AuthUser): Promise<SafeUser> {
    return this.usersService.getMe(user.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Mise à jour des informations non sensibles (EF-M1-05)' })
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto): Promise<SafeUser> {
    return this.usersService.updateMe(user, dto);
  }
}
