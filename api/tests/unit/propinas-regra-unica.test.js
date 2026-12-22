import { describe, it, expect } from 'vitest';
import { CalendarioPropinas, Cobranca, Pagamento } from '../../src/dominio/financas/index.js';

// F4.7 (22 dez 2026): a comparticipação das escolas públicas e comparticipadas segue a mesma regra da propina das
// privadas. O nome fica «Propina» em todas, e cada escola define o seu valor e a sua multa por atraso nas rubricas.
// Por isso não há Strategy por natureza: este teste fixa que a regra vem só da rubrica de cada escola.
const cobranca = (rubrica) => new Cobranca({
  id: 1, descricao: 'Propina – Janeiro 2027', valor: rubrica.valor, vencimento: '2027-01-10', estado: 'pendente',
  multa_percentagem: rubrica.multa,
});

describe('Propinas e comparticipações: uma só regra (F4.7)', () => {
  it('cada escola define o valor e a multa; a natureza da escola não entra no cálculo', () => {
    const publica = cobranca({ valor: '3000', multa: 5 });
    const privada = cobranca({ valor: '25000', multa: 10 });
    expect(publica.multaEm('2027-01-11').kwanzas).toBe(150);
    expect(privada.multaEm('2027-01-11').kwanzas).toBe(2500);
  });

  it('uma escola sem multa por atraso não cobra multa', () => {
    expect(cobranca({ valor: '3000', multa: 0 }).multaEm('2027-03-01').kwanzas).toBe(0);
    expect(cobranca({ valor: '3000', multa: undefined }).multaEm('2027-03-01').kwanzas).toBe(0);
  });

  it('o pagamento soma o valor e a multa da rubrica da escola', () => {
    const p = Pagamento.registar([cobranca({ valor: '3000', multa: 5 })], 1, { data: '2027-01-20', hoje: '2027-01-20', metodo: 'numerario' });
    expect(p.total.kwanzas).toBe(3150);
  });

  it('os meses e o vencimento vêm da rubrica, com o mesmo nome «Propina» em todas as escolas', () => {
    const cal = new CalendarioPropinas('2026/2027', '2026-09-01');
    const meses = cal.propinas({ nome: 'Propina', meses: [9, 1], dia_vencimento: 10 });
    expect(meses.map((m) => m.descricao)).toEqual(['Propina – Setembro 2026', 'Propina – Janeiro 2027']);
    expect(meses.map((m) => m.vencimento)).toEqual(['2026-09-10', '2027-01-10']);
  });
});
