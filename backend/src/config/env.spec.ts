import { loadEnv } from './env';

describe('loadEnv', () => {
  const validEnv = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  };

  it('applique les valeurs par défaut', () => {
    const env = loadEnv(validEnv);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.REDIS_URL).toBe('redis://localhost:6379');
    expect(env.APP_TZ).toBe('Africa/Porto-Novo');
  });

  it('convertit PORT en nombre', () => {
    const env = loadEnv({ ...validEnv, PORT: '8080' });
    expect(env.PORT).toBe(8080);
  });

  it('refuse le démarrage sans DATABASE_URL, avec un message explicite', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });

  it('refuse un NODE_ENV inconnu', () => {
    expect(() => loadEnv({ ...validEnv, NODE_ENV: 'staging' })).toThrow(/Configuration invalide/);
  });
});
