import { newId } from './ids';

describe('newId — UUID v7', () => {
  const UUID_V7_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it('produit un UUID v7 valide (version et variant corrects)', () => {
    expect(newId()).toMatch(UUID_V7_REGEX);
  });

  it('produit des identifiants uniques', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(ids.size).toBe(1000);
  });

  it('est triable chronologiquement (préfixe timestamp croissant)', async () => {
    const first = newId();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = newId();
    expect(second > first).toBe(true);
  });
});
