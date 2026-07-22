import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Appointment, Role } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AppointmentsService } from './appointments.service';
import { CreateAppointmentDto, UpdateAppointmentDto } from './dto/appointment.dto';

@ApiTags('appointments')
@ApiBearerAuth()
@Roles(Role.DONOR)
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Post()
  @ApiOperation({ summary: 'Prise de rendez-vous en ≤ 3 gestes (EF-M7-05)' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAppointmentDto): Promise<Appointment> {
    return this.appointmentsService.create(user, dto);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Mes rendez-vous, triés par date' })
  listMine(@CurrentUser() user: AuthUser): Promise<Appointment[]> {
    return this.appointmentsService.listMine(user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Reprogrammation ou annulation en un geste (EF-M7-05)' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentDto,
  ): Promise<Appointment> {
    return this.appointmentsService.update(user, id, dto);
  }
}
