import { describe, it, expect } from 'vitest';
import {
  AcessoNotas, CorrecaoNota, EscalaNotas, EstadoTrimestre, LancamentoNotas, Pauta, RegimeAvaliacao, RegimeDescritivo,
  RegimeEnsinoGeral, RegimeEstagio, RegimeTecnicoProfissional, RegraTransicao, regimeDaTurma,
} from '../../src/dominio/avaliacao/index.js';

const turma = (extra = {}) => ({ ramo: 'geral', classe_de_exame: false, avaliacao_qualitativa: false, apenas_estagio: false, ...extra });
const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('Regimes de avaliação (Strategy)', () => {
  it('escolhe o regime pela classe', () => {
    expect(regimeDaTurma(turma())).toBeInstanceOf(RegimeEnsinoGeral);
    expect(regimeDaTurma(turma({ ramo: 'tecnico_profissional' }))).toBeInstanceOf(RegimeTecnicoProfissional);
    expect(regimeDaTurma(turma({ avaliacao_qualitativa: true }))).toBeInstanceOf(RegimeDescritivo);
    expect(regimeDaTurma(turma({ apenas_estagio: true, ramo: 'tecnico_profissional' }))).toBeInstanceOf(RegimeEstagio);
  });
  it('a classe base não se instancia', () => {
    expect(() => new RegimeAvaliacao()).toThrow(TypeError);
  });
  it('só MAC no 3.º trimestre das classes de exame do ensino geral', () => {
    const exame = regimeDaTurma(turma({ classe_de_exame: true }));
    expect([1, 2, 3].map((t) => exame.soMac(t))).toEqual([false, false, true]);
    expect(exame.soMac('3')).toBe(true);
    expect(regimeDaTurma(turma()).soMac(3)).toBe(false);
    expect(regimeDaTurma(turma({ ramo: 'tecnico_profissional', classe_de_exame: true })).soMac(3)).toBe(false);
  });
  it('nomes das provas e da média anual', () => {
    expect(regimeDaTurma(turma()).nomesProvas).toEqual(['NPP', 'NPT']);
    expect(regimeDaTurma(turma({ ramo: 'tecnico_profissional' })).nomesProvas).toEqual(['CP1', 'CP2']);
    expect(regimeDaTurma(turma()).nomeMedia).toBe('MFD');
    expect(regimeDaTurma(turma({ ramo: 'tecnico_profissional' })).nomeMedia).toBe('MF');
    expect(regimeDaTurma(turma({ classe_de_exame: true })).nomeMedia).toBe('CAP');
  });
  it('RN12 e RN16: Iniciação e 13.ª não têm notas numéricas, e cada uma diz porquê', () => {
    const iniciacao = regimeDaTurma(turma({ avaliacao_qualitativa: true }));
    const estagio = regimeDaTurma(turma({ apenas_estagio: true }));
    expect(iniciacao.permiteNotasNumericas).toBe(false);
    expect(iniciacao.motivoDaRecusa('notasNumericas')).toMatch(/Iniciação/);
    expect(estagio.permiteNotasNumericas).toBe(false);
    expect(estagio.motivoDaRecusa('notasNumericas')).toMatch(/13\.ª/);
    expect(regimeDaTurma(turma()).permiteNotasNumericas).toBe(true);
    expect(regimeDaTurma(turma()).motivoDaRecusa('notasNumericas')).toBe(null);
  });
  it('descritiva só na Iniciação; exame só nas classes de exame; 13.ª sem publicação', () => {
    expect(regimeDaTurma(turma({ avaliacao_qualitativa: true })).permiteAvaliacaoDescritiva).toBe(true);
    expect(regimeDaTurma(turma()).permite('avaliacaoDescritiva')).toBe(false);
    expect(regimeDaTurma(turma()).motivoDaRecusa('avaliacaoDescritiva')).toMatch(/só existe na Iniciação/);
    expect(regimeDaTurma(turma()).motivoDaRecusa('exame')).toMatch(/não é classe de exame/);
    expect(regimeDaTurma(turma({ classe_de_exame: true })).permiteExame).toBe(true);
    expect(regimeDaTurma(turma({ classe_de_exame: true })).motivoDaRecusa('exame')).toBe(null);
    expect(regimeDaTurma(turma({ apenas_estagio: true })).temNotasTrimestrais).toBe(false);
    expect(regimeDaTurma(turma({ apenas_estagio: true })).motivoDaRecusa('notasTrimestrais')).toMatch(/13\.ª/);
  });
  it('Liskov: qualquer regime responde a todas as perguntas sem lançar erros, e só explica o que recusa', () => {
    const regimes = [turma(), turma({ classe_de_exame: true }), turma({ ramo: 'tecnico_profissional' }),
      turma({ avaliacao_qualitativa: true }), turma({ apenas_estagio: true })].map(regimeDaTurma);
    for (const r of regimes) {
      for (const operacao of ['notasNumericas', 'avaliacaoDescritiva', 'exame', 'notasTrimestrais']) {
        const permite = r.permite(operacao);
        expect(typeof permite).toBe('boolean');
        const motivo = r.motivoDaRecusa(operacao);
        expect(permite ? motivo === null : typeof motivo === 'string' && motivo.length > 0).toBe(true);
      }
      for (const t of [1, 2, 3]) expect(r.grelhaDoTrimestre(t).colunas.length > 0).toBe(true);
      expect(typeof r.nomeMedia).toBe('string');
    }
    expect(erro(() => regimes[0].permite('outra')).name).toBe('TypeError');
  });
});

describe('EscalaNotas (RN05)', () => {
  it('aceita até ao máximo e indica cada nota acima', () => {
    const e = new EscalaNotas(10);
    expect(() => e.validar([{ a: 10, b: null }], ['a', 'b'])).not.toThrow();
    const x = erro(() => e.validar([{ a: 11 }, { a: 3, b: 12 }], ['a', 'b']));
    expect(x.codigo).toBe('ESCALA');
    expect(x.detalhes).toEqual([{ campo: 'body.0.a', mensagem: 'Máximo 10.' }, { campo: 'body.1.b', mensagem: 'Máximo 10.' }]);
  });
  it('recusa escalas inválidas', () => {
    expect(() => new EscalaNotas(0)).toThrow(TypeError);
    expect(() => new EscalaNotas('x')).toThrow(TypeError);
  });
});

describe('EstadoTrimestre', () => {
  const prof = { perfil: 'professor' };
  const director = { perfil: 'director' };
  it('o professor só lança com o trimestre aberto e por publicar', () => {
    expect(() => new EstadoTrimestre({ aberto: true }).exigirLancavel(prof)).not.toThrow();
    expect(erro(() => new EstadoTrimestre({ aberto: false }).exigirLancavel(prof)).message).toMatch(/fechado/);
    expect(erro(() => new EstadoTrimestre({ aberto: true, publicado: true }).exigirLancavel(prof)).message).toMatch(/publicadas/);
  });
  it('o director lança fora do prazo só com justificação', () => {
    expect(erro(() => new EstadoTrimestre({ aberto: false }).exigirLancavel(director)).codigo).toBe('JUSTIFICACAO');
    expect(erro(() => new EstadoTrimestre({ aberto: true, publicado: true }).exigirLancavel(director)).message).toMatch(/publicado/);
    expect(() => new EstadoTrimestre({ aberto: false }).exigirLancavel(director, 'Correcção pedida pelo conselho')).not.toThrow();
    expect(() => new EstadoTrimestre({ aberto: true }).exigirLancavel(director)).not.toThrow();
  });
  it('não se publica duas vezes; sem trimestre conta como fechado', () => {
    expect(erro(() => new EstadoTrimestre({ publicado: true }).exigirPublicavel()).codigo).toBe('CONFLITO');
    expect(new EstadoTrimestre()).toMatchObject({ aberto: false, publicado: false });
  });
});

describe('AcessoNotas', () => {
  const t = { ehDirectorTurma: false, disciplinasDoProfessor: ['mat'] };
  it('o professor lança e vê só as suas disciplinas; o director lança todas', () => {
    const p = new AcessoNotas({ perfil: 'professor' });
    expect(() => p.exigirLancamento(t, 'mat')).not.toThrow();
    expect(erro(() => p.exigirLancamento(t, 'por')).codigo).toBe('PROIBIDO');
    expect(erro(() => p.exigirLeitura(t, 'por')).codigo).toBe('PROIBIDO');
    expect(() => p.exigirLeitura({ ...t, ehDirectorTurma: true }, 'por')).not.toThrow();
    expect(() => new AcessoNotas({ perfil: 'director' }).exigirLancamento(t, 'por')).not.toThrow();
  });
  it('exame: a secretaria lança; descritiva: só professores e director', () => {
    expect(() => new AcessoNotas({ perfil: 'secretaria' }).exigirLancamentoExame(t, 'por')).not.toThrow();
    expect(erro(() => new AcessoNotas({ perfil: 'secretaria' }).exigirLancamentoDescritivo()).codigo).toBe('PROIBIDO');
  });
  it('publicação: direcção pedagógica ou director de turma', () => {
    expect(erro(() => new AcessoNotas({ perfil: 'professor' }).exigirPublicacao(t)).codigo).toBe('PROIBIDO');
    expect(() => new AcessoNotas({ perfil: 'professor' }).exigirPublicacao({ ...t, ehDirectorTurma: true })).not.toThrow();
    expect(() => new AcessoNotas({ perfil: 'director' }).exigirPublicacao(t)).not.toThrow();
  });
  it('as acções do director ficam distinguidas na auditoria', () => {
    const d = new AcessoNotas({ perfil: 'director' });
    const p = new AcessoNotas({ perfil: 'professor' });
    expect([d.accao('lancar'), p.accao('lancar')]).toEqual(['lancar_director', 'lancar']);
    expect([d.justificacao('x'), d.justificacao(undefined), p.justificacao('x')]).toEqual(['x', null, null]);
  });
});

describe('LancamentoNotas', () => {
  const geral = regimeDaTurma(turma());
  const exame = regimeDaTurma(turma({ classe_de_exame: true }));
  it('normaliza: AC omitidas são 5 vazias; npp e npt omitidos são vazios', () => {
    const l = new LancamentoNotas({ regime: geral, trimestre: 1, itens: [{ matricula: 'a' }] });
    expect(l.itens).toEqual([{ matricula: 'a', ac: [null, null, null, null, null], npp: null, npt: null }]);
  });
  it('3.º trimestre das classes de exame: as provas não se guardam', () => {
    const l = new LancamentoNotas({ regime: exame, trimestre: 3, itens: [{ matricula: 'a', ac: [8, 9, null, null, null], npp: 7, npt: 6 }] });
    expect(l.itens[0]).toMatchObject({ npp: null, npt: null, ac: [8, 9, null, null, null] });
  });
  it('matrícula repetida: fica a última; as colunas vêm alinhadas', () => {
    const l = new LancamentoNotas({ regime: geral, trimestre: 1, itens: [
      { matricula: 'a', npp: 1 }, { matricula: 'b', ac: [1, 2, 3, 4, 5], npp: 2, npt: 3 }, { matricula: 'a', npp: 9 }] });
    expect(l.matriculas).toEqual(['a', 'b', 'a']);
    expect(l.colunas()).toEqual({
      matriculas: ['a', 'b'], ac: [[null, 1], [null, 2], [null, 3], [null, 4], [null, 5]], npp: [9, 2], npt: [null, 3],
    });
  });
  it('valida a escala de todas as notas, com o nome de cada campo', () => {
    const l = new LancamentoNotas({ regime: geral, trimestre: 1, itens: [{ matricula: 'a', ac: [null, 21, null, null, null], npt: 25 }] });
    expect(erro(() => l.validarEscala(new EscalaNotas(20))).detalhes.map((d) => d.campo)).toEqual(['body.0.ac.1', 'body.0.npt']);
  });
  it('é imutável', () => {
    const l = new LancamentoNotas({ regime: geral, trimestre: 1, itens: [{ matricula: 'a' }] });
    expect(() => { l.itens[0].npp = 5; }).toThrow(TypeError);
  });
});

describe('CorrecaoNota (RF31)', () => {
  const escala = new EscalaNotas(20);
  const geral = regimeDaTurma(turma());
  const semAc = { ac1: null, ac2: null, ac3: null, ac4: null, ac5: null, so_mac: false };
  it('classifica a correcção', () => {
    expect(new CorrecaoNota({ campo: 'exame', valor: 1 }).tipo).toBe('exame');
    expect(new CorrecaoNota({ campo: 'ac3', valor: 1 }).tipo).toBe('ac');
    expect(new CorrecaoNota({ campo: 'npt', valor: 1 }).tipo).toBe('directa');
    expect(() => new CorrecaoNota({ campo: 'mt; DROP TABLE notas', valor: 1 })).toThrow(TypeError);
  });
  it('o MAC calculado das AC não se corrige directamente', () => {
    expect(erro(() => new CorrecaoNota({ campo: 'mac', valor: 12 }).validar({ ...semAc, ac2: 10 }, geral, escala)).message).toMatch(/AV1 a AV5/);
    expect(() => new CorrecaoNota({ campo: 'mac', valor: 12 }).validar(semAc, geral, escala)).not.toThrow();
  });
  it('sem provas quando só há MAC; sem exame fora das classes de exame; dentro da escala', () => {
    expect(erro(() => new CorrecaoNota({ campo: 'npp', valor: 12 }).validar({ ...semAc, so_mac: true }, geral, escala)).message).toMatch(/só há MAC/);
    expect(erro(() => new CorrecaoNota({ campo: 'exame', valor: 12 }).validar(semAc, geral, escala)).message).toMatch(/não tem exame/);
    expect(erro(() => new CorrecaoNota({ campo: 'npt', valor: 21 }).validar(semAc, geral, escala)).codigo).toBe('ESCALA');
  });
});

describe('RegraTransicao e Pauta', () => {
  const transicao = RegraTransicao.daTurma({ nota_minima_aprovacao: 10, minimo_negativa: 7, max_negativas: 2, classe_de_exame: false });
  const alunos = [{ matricula: 'm1', aluno: { nome: 'A' } }, { matricula: 'm2', aluno: { nome: 'B' } }];
  const disciplinas = [{ id: 'd1', sigla: 'MAT', chave: true }, { id: 'd2', sigla: 'POR', chave: false }];

  it('conta negativas ignorando as notas em falta', () => {
    expect(transicao.contarNegativas([9, null, 10, '8.5', undefined])).toBe(2);
  });
  it('pauta trimestral: MT por disciplina, negativas e vazias', () => {
    const linhas = Pauta.trimestral({ alunos, disciplinas, transicao,
      mts: [{ matricula_id: 'm1', disciplina_id: 'd1', mt: 9 }, { matricula_id: 'm1', disciplina_id: 'd2', mt: 14 }] });
    expect(linhas).toEqual([
      { aluno: { nome: 'A' }, notas: { MAT: 9, POR: 14 }, negativas: 1, situacao: null },
      { aluno: { nome: 'B' }, notas: { MAT: null, POR: null }, negativas: 0, situacao: null },
    ]);
  });
  it('pauta final: situação, motivos e votos do conselho só onde houve voto', () => {
    const linhas = Pauta.final({ alunos, disciplinas, transicao, finais: [
      { matricula_id: 'm1', disciplina_id: 'd1', nota_final: 9, votos: 0 },
      { matricula_id: 'm1', disciplina_id: 'd2', nota_final: 12, votos: 0 },
      { matricula_id: 'm2', disciplina_id: 'd1', nota_final: 10, votos: 1 },
      { matricula_id: 'm2', disciplina_id: 'd2', nota_final: 11, votos: 0 }] });
    expect(linhas[0]).toMatchObject({ situacao: 'nao_transita', negativas: 1, motivos: ['Negativa numa disciplina-chave.'], votos: {} });
    expect(linhas[1]).toMatchObject({ situacao: 'transita', negativas: 0, votos: { MAT: 1 }, notas: { MAT: 10, POR: 11 } });
  });
  it('RN21: pauta final da Iniciação, transita com as avaliações dos três trimestres e fica pendente sem elas', () => {
    const [m1, m2] = Pauta.finalDescritiva({ alunos, disciplinas, textos: [
      ...[1, 2, 3].map((t) => ({ matricula_id: 'm1', trimestre: t, texto: `Texto ${t}` })),
      { matricula_id: 'm2', trimestre: 1, texto: 'Suficiente' }, { matricula_id: 'm2', trimestre: 3, texto: '  ' }] });
    expect(m1).toMatchObject({ avaliacoes: { 1: 'Texto 1', 2: 'Texto 2', 3: 'Texto 3' }, situacao: 'transita', negativas: 0, motivos: [] });
    expect(m2).toMatchObject({ avaliacoes: { 1: 'Suficiente', 2: null }, situacao: 'pendente',
      motivos: ['Falta a avaliação do 2.º trimestre.', 'Falta a avaliação do 3.º trimestre.'] });
    // A app instalada (versões antigas) ainda lê as notas e os votos: continuam na resposta, vazios
    expect(m1).toMatchObject({ notas: { MAT: null, POR: null }, votos: {} });
  });
  it('Iniciação e 13.ª', () => {
    expect(Pauta.descritiva({ alunos, textos: [{ matricula_id: 'm2', texto: 'Muito bem' }] }).map((l) => l.descritiva)).toEqual([null, 'Muito bem']);
    const e = Pauta.estagio({ alunos, estagios: [{ matricula_id: 'm1', nota: 15, tfc_nota: 16, curso_concluido: true }] });
    expect(e.map((l) => [l.notas, l.situacao])).toEqual([[{ ESTAGIO: 15, TFC: 16 }, 'concluido'], [{ ESTAGIO: null, TFC: null }, 'pendente']]);
  });
});
