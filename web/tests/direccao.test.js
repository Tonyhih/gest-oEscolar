import { describe, it, expect } from 'vitest';
import {
  accoesPedido, atrasosPorProfessor, filtrarLancamento, ligacaoWhatsApp, mensagemDevedor, mensagemProfessor,
  nivelPercentagem, normalizarTelefone, prazoPedido, textoPrazo, textoVariacao, turmasProntas, textoPublicacaoLote, textoLembretes,
} from '../src/util/direccao.js';

const linha = (turma, sigla, emFalta, professor, extra = {}) => ({
  turma: { id: turma, designacao: turma }, classe: turma[0], disciplina: { sigla }, emFalta, publicado: false,
  professor: professor ? { nome: professor, telefoneNormalizado: '244923100102' } : null, ...extra,
});

describe('Acompanhamento pedagógico', () => {
  it('cores das percentagens', () => {
    expect([90, 75, 60, 50, 49, null].map(nivelPercentagem)).toEqual(['bom', 'bom', 'medio', 'medio', 'fraco', 'neutro']);
  });

  it('prazo do trimestre', () => {
    expect(textoPrazo('2026-12-18', 2)).toEqual({ texto: 'Fecha daqui a 2 dias (18/12)', nivel: 'breve' });
    expect(textoPrazo('2026-12-18', 20).nivel).toBe('normal');
    expect(textoPrazo('2026-12-18', 1).texto).toBe('Fecha amanhã (18/12)');
    expect(textoPrazo('2026-12-18', 0).texto).toBe('Fecha hoje');
    expect(textoPrazo('2026-12-18', -3)).toEqual({ texto: 'Fechou a 18/12', nivel: 'fechado' });
  });

  it('filtra só as disciplinas em atraso e por classe', () => {
    const ls = [linha('7.ª A', 'MAT', 0, 'Adão'), linha('7.ª A', 'LP', 2, 'Lurdes'), linha('9.ª A', 'FIS', 1, 'Adão'),
      linha('9.ª A', 'HIS', 3, 'Lurdes', { publicado: true })];
    expect(filtrarLancamento(ls, { atrasados: true }).map((l) => l.disciplina.sigla)).toEqual(['LP', 'FIS']);
    expect(filtrarLancamento(ls, { classe: '9' }).map((l) => l.disciplina.sigla)).toEqual(['FIS', 'HIS']);
    expect(filtrarLancamento(ls)).toHaveLength(4);
  });

  it('agrupa os atrasos por professor e escreve o lembrete', () => {
    const ls = [linha('7.ª A', 'LP', 2, 'Lurdes Cambuta (fictícia)'), linha('9.ª A', 'FIS', 1, 'Adão Ngola'),
      linha('9.ª A', 'MAT', 4, 'Adão Ngola'), linha('9.ª A', 'GEO', 5, null)];
    const g = atrasosPorProfessor(ls);
    expect(g.map((x) => [x.nome, x.emFalta])).toEqual([['Adão Ngola', 5], ['Lurdes Cambuta (fictícia)', 2], [null, 5]]);
    const m = mensagemProfessor(g[1], 1, '2026-12-18');
    expect(m).toBe('Bom dia, professor(a) Lurdes. Faltam lançar as notas do 1.º trimestre: 7.ª A – LP (2 alunos). '
      + 'O prazo termina a 18/12/2026. Obrigado. — Direcção pedagógica');
    expect(ligacaoWhatsApp('244923100102', 'Olá mundo')).toBe('https://wa.me/244923100102?text=Ol%C3%A1%20mundo');
    expect(ligacaoWhatsApp(null, 'x')).toBeNull();
  });
});

describe('Finanças', () => {
  it('mensagem ao encarregado com o valor em atraso', () => {
    const d = { nome: 'Joaquim Muteka', cobrancas: 2, total: 10000, descricoes: 'Setembro, Outubro', encarregado: { nome: 'Rosa Muteka' } };
    expect(mensagemDevedor(d, 'Escola n.º 101').replace(/\s/g, ' ')).toBe('Bom dia, Rosa. A Escola n.º 101 informa que o(a) aluno(a) Joaquim Muteka tem '
      + '2 pagamentos em atraso (Setembro, Outubro), no valor de 10 000,00 Kz. Pedimos que regularize na secretaria. Obrigado.');
  });

  it('variação face ao mês anterior', () => {
    expect(textoVariacao(12, 'Novembro')).toBe('+12 % face a Novembro');
    expect(textoVariacao(-5, 'Novembro')).toBe('-5 % face a Novembro');
    expect(textoVariacao(0, 'Novembro')).toBe('Igual a Novembro');
    expect(textoVariacao(null, 'Novembro')).toBe('Sem recebimentos no mês anterior');
  });
});

describe('Pedidos de documentos', () => {
  it('acções conforme o estado', () => {
    expect(accoesPedido('pendente').map((a) => a.estado)).toEqual(['pronto', 'cancelado']);
    expect(accoesPedido('pronto').map((a) => a.estado)).toEqual(['entregue', 'pendente']);
    expect(accoesPedido('entregue')).toEqual([]);
  });

  it('prazo do pedido', () => {
    expect(prazoPedido('2026-12-10', 'pendente', '2026-12-16')).toEqual({ texto: 'Atrasado (10/12/2026)', nivel: 'atraso' });
    expect(prazoPedido('2026-12-16', 'pronto', '2026-12-16').nivel).toBe('hoje');
    expect(prazoPedido('2026-12-20', 'pendente', '2026-12-16').texto).toBe('Até 20/12/2026');
    expect(prazoPedido('2026-12-10', 'entregue', '2026-12-16')).toBeNull();
    expect(prazoPedido(null, 'pendente')).toBeNull();
  });

  it('telefone normalizado', () => {
    expect(normalizarTelefone('923 456 789')).toBe('244923456789');
    expect(normalizarTelefone('+244 923 456 789')).toBe('244923456789');
    expect(normalizarTelefone('')).toBeNull();
  });
});


describe('publicação em lote', () => {
  const l = (turma, emFalta, extra = {}) => ({ turma: { id: turma, designacao: `${turma} A` }, classe: turma, alunos: 30, emFalta, publicado: false, ...extra });
  it('turmas prontas: todas as disciplinas lançadas, com alunos e por publicar', () => {
    const linhas = [l('7', 0), l('7', 0), l('8', 0), l('8', 2), l('9', 0, { publicado: true }), l('10', 0, { alunos: 0 })];
    expect(turmasProntas(linhas)).toEqual([{ id: '7', designacao: '7 A', alunos: 30 }]);
    expect(turmasProntas(linhas, { classe: '8' })).toEqual([]);
    expect(turmasProntas(undefined)).toEqual([]);
  });
  it('texto do resultado, com as que falharam e porquê', () => {
    expect(textoPublicacaoLote({ publicadas: ['a', 'b'], falhadas: [] })).toBe('2 turmas publicadas. Os encarregados já podem ver as notas.');
    expect(textoPublicacaoLote({ publicadas: [], falhadas: [{ turma: 'c', motivo: 'Faltam 5 notas por lançar neste trimestre.' }] }, { c: '9.ª A' }))
      .toBe('Não foi possível publicar: 9.ª A (Faltam 5 notas por lançar neste trimestre).');
  });
});

describe('textoLembretes', () => {
  it('diz quantos professores foram avisados e quantos já o tinham sido hoje', () => {
    expect(textoLembretes({ avisados: 3, jaAvisados: 0 })).toBe('3 professores avisados na app. O lembrete aparece no Início de cada um.');
    expect(textoLembretes({ avisados: 1, jaAvisados: 1 }))
      .toBe('1 professor avisado na app. O lembrete aparece no Início de cada um. 1 professor já tinha sido avisado hoje.');
    expect(textoLembretes({ avisados: 0, jaAvisados: 2 })).toBe('2 professores já tinham sido avisados hoje.');
    expect(textoLembretes({ avisados: 0, jaAvisados: 0 })).toBe('Nenhum professor com notas em falta para avisar.');
  });
});
