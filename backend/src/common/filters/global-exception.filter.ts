import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Response } from 'express';
import { AppException } from '../errors/app.exception';
import { ErrorCode, ErrorCodes } from '../errors/error-codes';

interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    details: Record<string, unknown>;
  };
}

/**
 * Filtre global : toute erreur sort au format unique
 * `{ error: { code, message, details } }` (plan §3.2).
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, envelope } = this.toEnvelope(exception);

    if (status >= 500) {
      this.logger.error(
        `Erreur interne: ${exception instanceof Error ? exception.message : String(exception)}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json(envelope);
  }

  private toEnvelope(exception: unknown): { status: number; envelope: ErrorEnvelope } {
    if (exception instanceof AppException) {
      return {
        status: exception.getStatus(),
        envelope: {
          error: { code: exception.code, message: exception.message, details: exception.details },
        },
      };
    }

    if (exception instanceof ThrottlerException) {
      return {
        status: HttpStatus.TOO_MANY_REQUESTS,
        envelope: {
          error: {
            code: ErrorCodes.RATE_LIMITED,
            message: 'Trop de requêtes. Veuillez réessayer dans un instant.',
            details: {},
          },
        },
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      // Les erreurs de ValidationPipe arrivent en BadRequestException avec un tableau de messages.
      const messages =
        typeof body === 'object' && body !== null && 'message' in body
          ? (body as { message: string | string[] }).message
          : exception.message;

      return {
        status,
        envelope: {
          error: {
            code: this.codeForStatus(status),
            message: Array.isArray(messages) ? 'Requête invalide.' : String(messages),
            details: Array.isArray(messages) ? { violations: messages } : {},
          },
        },
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      envelope: {
        error: {
          code: ErrorCodes.INTERNAL_ERROR,
          message: 'Une erreur interne est survenue.',
          details: {},
        },
      },
    };
  }

  private codeForStatus(status: number): ErrorCode {
    const byStatus: Record<number, ErrorCode> = {
      [HttpStatus.BAD_REQUEST]: ErrorCodes.VALIDATION_ERROR,
      [HttpStatus.UNAUTHORIZED]: ErrorCodes.UNAUTHENTICATED,
      [HttpStatus.FORBIDDEN]: ErrorCodes.FORBIDDEN,
      [HttpStatus.NOT_FOUND]: ErrorCodes.NOT_FOUND,
      [HttpStatus.CONFLICT]: ErrorCodes.CONFLICT,
      [HttpStatus.TOO_MANY_REQUESTS]: ErrorCodes.RATE_LIMITED,
      [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCodes.SERVICE_UNAVAILABLE,
    };
    return byStatus[status] ?? ErrorCodes.INTERNAL_ERROR;
  }
}
