import { redact } from './redact';

describe('redact — aucune donnée sensible dans le journal d’audit', () => {
  it('masque les clés sensibles à tous les niveaux', () => {
    const input = {
      email: 'doc@example.com',
      password: 'super-secret',
      nested: { refreshToken: 'abc', authorization: 'Bearer xyz', keep: 1 },
      list: [{ apiSecret: 's3cr3t', ok: true }],
    };
    const out = redact(input) as Record<string, unknown>;
    const json = JSON.stringify(out);
    expect(json).not.toContain('super-secret');
    expect(json).not.toContain('Bearer xyz');
    expect(json).not.toContain('s3cr3t');
    expect(out['email']).toBe('doc@example.com');
    expect((out['nested'] as Record<string, unknown>)['keep']).toBe(1);
  });

  it('laisse passer les primitives et null', () => {
    expect(redact('texte')).toBe('texte');
    expect(redact(42)).toBe(42);
    expect(redact(null)).toBeNull();
  });
});
