import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Centre de notifications du compte connecté (EF-M6-03)' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('unread') unread?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.notificationsService.listForUser(
      user.id,
      unread === 'true',
      Math.max(Number(page) || 1, 1),
      Math.min(Number(limit) || 20, 100),
    );
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Marquer une notification comme lue' })
  async markRead(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    const { updated } = await this.notificationsService.markRead(user.id, id);
    if (!updated) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Notification introuvable ou déjà lue.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { message: 'Notification lue.' };
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tout marquer comme lu' })
  markAllRead(@CurrentUser() user: AuthUser): Promise<{ updated: number }> {
    return this.notificationsService.markAllRead(user.id);
  }
}
