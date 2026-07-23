import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ContentArticle, Role } from '@prisma/client';
import { Roles } from '../../common/auth/decorators';
import { ContentService } from './content.service';
import { CreateContentDto, ListContentQueryDto, UpdateContentDto } from './dto/content.dto';

@ApiTags('content')
@ApiBearerAuth()
@Controller('content')
export class ContentController {
  constructor(private readonly contentService: ContentService) {}

  @Get()
  @ApiOperation({ summary: 'Bibliothèque de contenus éducatifs publiés (EF-M13-01)' })
  list(@Query() query: ListContentQueryDto): Promise<ContentArticle[]> {
    return this.contentService.listPublished(query.category);
  }

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Créer un contenu (EF-M13-04) — brouillon par défaut' })
  create(@Body() dto: CreateContentDto): Promise<ContentArticle> {
    return this.contentService.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Modifier ou publier un contenu (EF-M13-04)' })
  update(@Param('id') id: string, @Body() dto: UpdateContentDto): Promise<ContentArticle> {
    return this.contentService.update(id, dto);
  }
}
