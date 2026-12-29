import { describe, it, expect } from 'vitest';
import { HorasTempos } from '../../src/dominio/horario/index.js';

const com = (extra) => new HorasTempos({ ...new HorasTempos().json(), ...extra });
const turno = (inicio, extra = {}) => ({ inicio, duracao: 45, pausa: 5, intervalo: 20, intervaloDepois: 3, ...extra });

describe('HorasTempos', () => {
  it('as sugeridas são válidas; o intervalo grande toma o lugar da pausa', () => {
    expect(new HorasTempos().exigirValidas().textos('manha')).toEqual(['7h30–8h15', '8h20–9h05', '9h10–9h55', '10h15–11h00', '11h05–11h50', '11h55–12h40']);
    expect(com({ manha: turno('07:00', { pausa: 0, intervalo: 15, intervaloDepois: 2 }) }).textos('manha').slice(0, 3)).toEqual(['7h00–7h45', '7h45–8h30', '8h45–9h30']);
  });

  it('um turno pode começar quando o anterior acaba, mas não antes; e nenhum passa da meia-noite', () => {
    expect(() => com({ tarde: turno('12:40') }).exigirValidas()).not.toThrow();
    expect(() => com({ tarde: turno('12:39') }).exigirValidas()).toThrow('O turno da tarde começa antes de o da manhã acabar (12h40).');
    expect(() => com({ noite: turno('19:30') }).exigirValidas()).toThrow('acaba depois da meia-noite');
  });
});
