import { HttpStatus, Injectable } from '@nestjs/common';
import { ContentArticle } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateContentDto, UpdateContentDto } from './dto/content.dto';

/** Contenus éducatifs administrables (EF-M13-01/04). */
@Injectable()
export class ContentService {
  constructor(private readonly prisma: PrismaService) {}

  listPublished(category?: string): Promise<ContentArticle[]> {
    return this.prisma.contentArticle.findMany({
      where: { published: true, category },
      orderBy: { updatedAt: 'desc' },
    });
  }

  listAll(category?: string): Promise<ContentArticle[]> {
    return this.prisma.contentArticle.findMany({
      where: { category },
      orderBy: { updatedAt: 'desc' },
    });
  }

  create(dto: CreateContentDto): Promise<ContentArticle> {
    return this.prisma.contentArticle.create({
      data: {
        id: newId(),
        category: dto.category,
        title: dto.title,
        body: dto.body,
        published: dto.published ?? false,
      },
    });
  }

  async update(id: string, dto: UpdateContentDto): Promise<ContentArticle> {
    const existing = await this.prisma.contentArticle.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException(ErrorCodes.NOT_FOUND, 'Contenu introuvable.', HttpStatus.NOT_FOUND);
    }
    return this.prisma.contentArticle.update({ where: { id }, data: dto });
  }
}
