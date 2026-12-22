import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { ListarHistorico, DefinirClasseHistorico } from '../../src/aplicacao/historico/index.js';
import { HistoricoEscolar } from '../../src/dominio/historico/index.js';
import { HistoricoController } from '../../src/controladores/HistoricoController.js';

// Fase 3: o histórico escolar com um repositório falso (sem base de dados).

const sec = { id: 's1', perfil: 'secretaria', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

function historicoFalso({ noSistema = false } = {}) {
  const registo = { substituicoes: [], auditoria: [], alunos: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    doAluno: async () => [
      { classe_codigo: '6', ano_lectivo: '2020', escola_origem: 'EP 12', disciplina_id: 'd1', disciplina: 'Língua Portuguesa', sigla: 'LP', nota_final: 8 },
      { classe_codigo: '7', ano_lectivo: '2021', escola_origem: null, disciplina_id: 'd2', disciplina: 'Matemática', sigla: 'MAT', nota_final: 14 },
    ],
    classeNoSistema: async () => noSistema,
    notasGravadas: async () => [{ disciplina_id: 'd1', nota_final: 7 }],
    substituirClasse: async (d) => registo.substituicoes.push(d),
  };
  const deps = {
    // A unidade de trabalho falsa guarda o que o observador da auditoria gravaria com os eventos registados
    repositorio: {
      consultas: uow,
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        registo.auditoria.push(...eventos.pendentes.map((e) => ({ executor: 'cliente-da-transaccao', ...e.registoAuditoria() })));
        return r;
      },
      publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))),
    },
    pessoas: { obterAluno: async (u, id) => registo.alunos.push(id) },
    camel: (x) => x,
  };
  return { deps, registo };
}

describe('HistoricoEscolar (domínio)', () => {
  it('escala 0–10 no primário e 0–20 depois; notas acima da escala dão ESCALA com o campo', () => {
    expect([HistoricoEscolar.escala('6'), HistoricoEscolar.escala('7')]).toEqual([10, 20]);
    let e;
    try { HistoricoEscolar.validarNotas('5', [{ disciplina: 'a', notaFinal: 9 }, { disciplina: 'b', notaFinal: 12 }]); } catch (x) { e = x; }
    expect([e.codigo, e.message, e.detalhes]).toEqual(['ESCALA', 'Há notas acima da escala da 5.ª classe (0–10).',
      [{ campo: 'body.notas.1.notaFinal', mensagem: 'Máximo 10 na 5.ª classe.' }]]);
    expect(() => HistoricoEscolar.validarNotas('9', [{ disciplina: 'a', notaFinal: 9 }, { disciplina: 'a', notaFinal: 10 }])).toThrow('Há disciplinas repetidas.');
  });
});

describe('Histórico escolar', () => {
  it('lista por classe, com a escala, depois de verificar o acesso ao aluno', async () => {
    const { deps, registo } = historicoFalso();
    const r = await new ListarHistorico(deps).executar(sec, 'a1');
    expect(registo.alunos).toEqual(['a1']);
    expect(r.map((c) => [c.classe, c.escala, c.notas.length])).toEqual([['6', 10, 1], ['7', 20, 1]]);
  });

  it('não substitui uma classe que o aluno já tem no sistema', async () => {
    const e = await erro(new DefinirClasseHistorico(historicoFalso({ noSistema: true }).deps).executar(sec, 'a1', '7', { notas: [] }));
    expect([e.codigo, e.message]).toEqual(['CONFLITO', 'O aluno já tem a 7.ª classe registada no sistema; as notas vêm das pautas.']);
  });

  it('substitui a classe e guarda o antes e o depois na auditoria', async () => {
    const { deps, registo } = historicoFalso();
    const notas = [{ disciplina: 'd1', notaFinal: 9 }];
    await new DefinirClasseHistorico(deps).executar(sec, 'a1', '6', { anoLectivo: '2020', notas });
    expect(registo.substituicoes[0]).toMatchObject({ escolaId: 'e1', alunoId: 'a1', classe: '6', notas, lancadoPor: 's1' });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'historico_escolar',
      antes: { classe: '6', notas: [{ disciplina_id: 'd1', nota_final: 7 }] }, depois: { classe: '6', anoLectivo: '2020', notas } });
  });

  it('o controller passa o aluno e a classe', async () => {
    let args;
    const c = new HistoricoController({ casosDeUso: () => ({ definir: { executar: async (...a) => { args = a; return []; } } }) });
    const res = { json(x) { this.x = x; } };
    await c.definir({ bd: {}, utilizador: sec, dados: { params: { id: 'a1', classe: '6' }, body: { notas: [] } } }, res);
    expect(args).toEqual([sec, 'a1', '6', { notas: [] }]);
  });
});
