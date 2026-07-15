import { ArgumentsHost, BadRequestException, HttpStatus, NotFoundException } from '@nestjs/common';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { GlobalExceptionFilter } from './global-exception.filter';

describe('GlobalExceptionFilter', () => {
  const filter = new GlobalExceptionFilter();

  function run(exception: unknown): { status: number; body: unknown } {
    let captured: { status: number; body: unknown } = { status: 0, body: undefined };
    const response = {
      status(code: number) {
        captured.status = code;
        return this;
      },
      json(body: unknown) {
        captured = { ...captured, body };
      },
    };
    const host = {
      switchToHttp: () => ({ getResponse: () => response }),
    } as unknown as ArgumentsHost;

    filter.catch(exception, host);
    return captured;
  }

  it('sérialise une AppException avec son code métier', () => {
    const { status, body } = run(
      new AppException(
        ErrorCodes.INVALID_TRANSITION,
        'Transition impossible.',
        HttpStatus.CONFLICT,
        {
          from: 'WITHDRAWN',
        },
      ),
    );
    expect(status).toBe(409);
    expect(body).toEqual({
      error: {
        code: 'INVALID_TRANSITION',
        message: 'Transition impossible.',
        details: { from: 'WITHDRAWN' },
      },
    });
  });

  it('mappe les erreurs de validation (tableau de messages) vers VALIDATION_ERROR', () => {
    const { status, body } = run(new BadRequestException(['email must be an email']));
    expect(status).toBe(400);
    expect(body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        details: { violations: ['email must be an email'] },
      },
    });
  });

  it('mappe une HttpException standard vers le code du statut', () => {
    const { status, body } = run(new NotFoundException('Introuvable'));
    expect(status).toBe(404);
    expect(body).toMatchObject({ error: { code: 'NOT_FOUND', message: 'Introuvable' } });
  });

  it("masque les erreurs inconnues derrière INTERNAL_ERROR sans fuite d'information", () => {
    const { status, body } = run(new Error('secret interne: mot de passe db'));
    expect(status).toBe(500);
    expect(body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Une erreur interne est survenue.',
        details: {},
      },
    });
  });
});
