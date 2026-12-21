import { describe, it, expect } from 'vitest';
import { EstadoMatricula, LugaresTurma, Matricula } from '../../src/dominio/matriculas/index.js';
import { CalendarioPropinas, Cobranca, Dinheiro, EstadoCobranca, EstadoPagamento, Pagamento } from '../../src/dominio/financas/index.js';

const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const matricula = (extra = {}) => new Matricula({ id: 'm1', aluno_id: 'a1', turma_id: 't1', ano_lectivo_id: 'ano26', estado: 'activa', ordem: 7, ...extra });
const turma = (extra = {}) => ({ id: 't2', anoLectivoId: 'ano26', ordem: 7, ...extra });

describe('Estados da matrícula (State)', () => {
  it('só a activa muda de estado; as outras são finais, com a mesma mensagem de sempre', () => {
    const activa = EstadoMatricula.de('activa');
    expect(activa.anular().valor).toBe('anulada');
    expect(activa.desistir().valor).toBe('desistente');
    expect(activa.concluir().valor).toBe('concluida');
    for (const v of ['anulada', 'concluida', 'transferida', 'desistente']) {
      const e = EstadoMatricula.de(v);
      for (const t of ['anular', 'desistir', 'concluir', 'mudarTurma']) {
        expect(erro(() => e[t]())).toMatchObject({ codigo: 'REGRA', message: 'A matrícula não está activa.' });
      }
    }
  });
  it('cada estado é um objecto único e imutável; um valor desconhecido é recusado', () => {
    expect(EstadoMatricula.de('activa')).toBe(EstadoMatricula.de('activa'));
    expect(Object.isFrozen(EstadoMatricula.de('activa'))).toBe(true);
    expect(() => EstadoMatricula.de('suspensa')).toThrow(TypeError);
  });
  it('confirma-se a partir de uma matrícula activa ou concluída', () => {
    expect(['activa', 'concluida'].map((v) => EstadoMatricula.de(v).confirmavel)).toEqual([true, true]);
    expect(['anulada', 'transferida', 'desistente'].map((v) => EstadoMatricula.de(v).confirmavel)).toEqual([false, false, false]);
  });
});

describe('Matrícula', () => {
  it('muda de turma no mesmo ano lectivo, para outra turma', () => {
    expect(matricula().mudarTurma(turma())).toEqual({ turmaAnterior: 't1', turma: 't2' });
    expect(erro(() => matricula().mudarTurma(turma({ id: 't1' }))).message).toBe('O aluno já está nesta turma.');
    expect(erro(() => matricula().mudarTurma(turma({ anoLectivoId: 'ano27' }))).message).toBe('A nova turma tem de ser do mesmo ano lectivo.');
    expect(erro(() => matricula({ estado: 'anulada' }).mudarTurma(turma())).message).toBe('A matrícula não está activa.');
  });
  it('anular e desistir mudam o estado e dizem a acção do histórico; não se repetem', () => {
    const m = matricula();
    expect(m.anular()).toMatchObject({ accao: 'anular' });
    expect(m.estado.valor).toBe('anulada');
    expect(() => m.desistir()).toThrow('A matrícula não está activa.');
    const d = matricula();
    expect(d.desistir().estado.valor).toBe('desistente');
  });
  it('confirmação: outro ano, classe igual ou superior; a activa fica concluída', () => {
    const m = matricula();
    expect(m.confirmarPara(turma({ anoLectivoId: 'ano27', ordem: 8 }))).toEqual({ concluirAnterior: true });
    expect(m.estado.valor).toBe('concluida');
    // Uma concluída confirma-se sem mudar de estado
    expect(matricula({ estado: 'concluida' }).confirmarPara(turma({ anoLectivoId: 'ano27' }))).toEqual({ concluirAnterior: false });
    expect(erro(() => matricula().confirmarPara(turma())).message).toBe('A confirmação é para outro ano lectivo.');
    expect(erro(() => matricula().confirmarPara(turma({ anoLectivoId: 'ano27', ordem: 6 }))).message).toBe('A nova classe não pode ser inferior à anterior.');
    expect(erro(() => matricula({ estado: 'anulada' }).confirmarPara(turma({ anoLectivoId: 'ano27' }))).message)
      .toBe('Só se confirma a partir de uma matrícula activa ou concluída.');
  });
});

describe('Lugares da turma (RN07)', () => {
  const t = (ocupados, extra = {}) => new LugaresTurma({ id: 't', ano_lectivo_id: 'a', estado: 'activo', capacidade: 40, ordem: 7, ...extra }, ocupados);
  it('reserva enquanto houver vagas', () => {
    expect(t(39).reservar().vagas).toBe(1);
    expect(t(30).reservar(10).id).toBe('t');
  });
  it('recusa a turma cheia, a lista maior do que as vagas e a turma inactiva', () => {
    expect(erro(() => t(40).reservar())).toMatchObject({ codigo: 'CONFLITO', message: 'A turma está cheia (40 alunos).' });
    expect(erro(() => t(39).reservar(3)).message).toBe('A turma só tem 1 vaga e a lista tem 3 alunos.');
    expect(erro(() => t(45).reservar(2)).message).toBe('A turma só tem 0 vagas e a lista tem 2 alunos.');
    expect(erro(() => t(0, { estado: 'inactivo' }).reservar())).toMatchObject({ codigo: 'REGRA', message: 'A turma está inactiva.' });
  });
});

describe('Dinheiro (Value Object em cêntimos)', () => {
  it('soma sem erros de vírgula flutuante', () => {
    expect(Dinheiro.kwanzas(0.1).mais(Dinheiro.kwanzas(0.2)).kwanzas).toBe(0.3);
    expect(Dinheiro.somar(['1000.10', '2000.20', 0.05].map(Dinheiro.kwanzas)).kwanzas).toBe(3000.35);
  });
  it('percentagem arredondada ao cêntimo; JSON em Kz', () => {
    expect(Dinheiro.kwanzas(5000).percentagem(10).kwanzas).toBe(500);
    expect(Dinheiro.kwanzas(333.33).percentagem(7.5).kwanzas).toBe(25);
    expect(JSON.stringify({ v: Dinheiro.kwanzas(12.5) })).toBe('{"v":12.5}');
  });
  it('só cêntimos inteiros; é imutável', () => {
    expect(() => new Dinheiro(1.5)).toThrow(TypeError);
    expect(Object.isFrozen(Dinheiro.ZERO)).toBe(true);
    expect(Dinheiro.kwanzas(1).igual(new Dinheiro(100))).toBe(true);
  });
});

describe('Cobrança e estados (State)', () => {
  const cob = (extra = {}) => new Cobranca({ id: 'c1', descricao: 'Propina – Janeiro 2027', valor: '5000.00', vencimento: '2027-01-10',
    estado: 'pendente', multa_percentagem: '10', ...extra });
  it('multa só depois do vencimento; em atraso só se pendente', () => {
    expect(cob().multaEm('2027-01-10').kwanzas).toBe(0);
    expect(cob().multaEm('2027-01-11').kwanzas).toBe(500);
    expect(cob().emAtraso('2027-01-11')).toBe(true);
    expect(cob({ estado: 'paga' }).emAtraso('2027-02-01')).toBe(false);
  });
  it('pendente → paga ou anulada; paga → pendente (pagamento anulado); anulada é final', () => {
    const p = EstadoCobranca.de('pendente');
    expect(p.pagar().valor).toBe('paga');
    expect(p.anular().valor).toBe('anulada');
    expect(EstadoCobranca.de('paga').reabrir().valor).toBe('pendente');
    expect(erro(() => EstadoCobranca.de('paga').anular())).toMatchObject({ codigo: 'CONFLITO' });
    expect(erro(() => EstadoCobranca.de('anulada').pagar('X'))).toMatchObject({ codigo: 'CONFLITO', message: 'Já não está pendente: X.' });
    expect(() => EstadoCobranca.de('anulada').reabrir()).toThrow(TypeError);
  });
  it('o pagamento só se anula uma vez', () => {
    expect(EstadoPagamento.de('valido').anular().valor).toBe('anulado');
    expect(erro(() => EstadoPagamento.de('anulado').anular()).message).toBe('O pagamento já está anulado.');
  });
});

describe('Pagamento', () => {
  const cob = (id, extra = {}) => new Cobranca({ id, descricao: `Propina ${id}`, valor: '5000', vencimento: '2027-01-10', estado: 'pendente', multa_percentagem: 10, ...extra });
  it('paga as cobranças por inteiro, com a multa de cada uma na data, e passa-as a pagas', () => {
    const cs = [cob('a'), cob('b', { vencimento: '2027-02-10' })];
    const p = Pagamento.registar(cs, 2, { data: '2027-02-01', hoje: '2027-02-05', metodo: 'numerario' });
    expect(p.total.kwanzas).toBe(10500);
    expect(p.itens.map((i) => i.multa.kwanzas)).toEqual([500, 0]);
    expect(p.ano).toBe(2027);
    expect(cs.map((c) => c.estado.valor)).toEqual(['paga', 'paga']);
  });
  it('recusa data futura, cobranças que não são do aluno e cobranças já pagas (todas listadas)', () => {
    const op = { data: '2027-02-01', hoje: '2027-02-05', metodo: 'numerario' };
    expect(erro(() => Pagamento.registar([cob('a')], 1, { ...op, data: '2027-03-01' })).message).toBe('A data do pagamento não pode ser futura.');
    expect(erro(() => Pagamento.registar([cob('a')], 2, op))).toMatchObject({ codigo: 'NAO_ENCONTRADO' });
    const e = erro(() => Pagamento.registar([cob('a', { estado: 'paga' }), cob('b', { estado: 'anulada' }), cob('c')], 3, op));
    expect(e).toMatchObject({ codigo: 'CONFLITO', message: 'Já não está pendente: Propina a, Propina b.' });
  });
});

describe('Calendário das propinas', () => {
  it('os meses a partir do início do ano lectivo são do 1.º ano civil, os outros do 2.º', () => {
    const c = new CalendarioPropinas('2026/2027', '2026-09-01');
    expect(c.propinas({ nome: 'Propina 7.ª', meses: [9, 12, 1, 6], dia_vencimento: 10 })).toEqual([
      { descricao: 'Propina 7.ª – Setembro 2026', mesReferencia: '2026-09-01', vencimento: '2026-09-10' },
      { descricao: 'Propina 7.ª – Dezembro 2026', mesReferencia: '2026-12-01', vencimento: '2026-12-10' },
      { descricao: 'Propina 7.ª – Janeiro 2027', mesReferencia: '2027-01-01', vencimento: '2027-01-10' },
      { descricao: 'Propina 7.ª – Junho 2027', mesReferencia: '2027-06-01', vencimento: '2027-06-10' },
    ]);
  });
  it('sem trimestres, o ano lectivo começa em Setembro', () => {
    expect(new CalendarioPropinas('2026/2027', null).anoDoMes(8)).toBe(2027);
    expect(new CalendarioPropinas('2026/2027', '2026-02-01').anoDoMes(2)).toBe(2026);
  });
});
