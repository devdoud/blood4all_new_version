import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode } from './error-codes';

/**
 * Exception applicative portant un code stable et un message utilisateur en français.
 * Toute erreur métier levée par un service doit passer par cette classe.
 */
export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    status: HttpStatus,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message, status);
  }
}
