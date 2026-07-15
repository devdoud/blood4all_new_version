import { Injectable } from '@nestjs/common';
import { Env, loadEnv } from './env';

@Injectable()
export class ConfigService {
  readonly env: Env;

  constructor() {
    this.env = loadEnv(process.env);
  }

  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  get corsOrigins(): string[] {
    return this.env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
  }
}
