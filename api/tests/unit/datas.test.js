import { describe, it, expect } from 'vitest';
import { data } from '../../src/validacao/comum.js';

describe('Validação de datas (aaaa-mm-dd que existe)', () => {
  it.each(['2026-12-18', '2028-02-29', '2027-01-01'])('aceita %s', (d) => {
    expect(data.safeParse(d).success).toBe(true);
  });
  it.each(['2026-02-31', '2027-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-1-1', '18/12/2026', ''])('recusa %s', (d) => {
    expect(data.safeParse(d).success).toBe(false);
  });
});
