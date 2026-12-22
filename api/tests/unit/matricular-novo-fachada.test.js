import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MatricularNovo, ImportarMatriculas } from '../../src/aplicacao/matriculas/index.js';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';

// F5.1: MatricularNovo é a fachada (Façade) e a única entrada para matricular um aluno novo. A importação de uma
// lista usa-a dentro da sua transacção, em vez de repetir a sequência aluno → encarregado → matrícula → código.

const secretaria = { id: 'u1', perfil: 'secretaria', escolaId: 'e1' };

function falsas() {
  const passos = [];
  let n = 0;
  const turma = { reservar: (vagas = 1) => { passos.push(['reservar', vagas]); return { id: 't1' }; } };
  const uow = {
    cliente: 'cliente-da-transaccao',
    turma: async () => turma,
    criar: async ({ alunoId }) => { passos.push(['matricula', alunoId]); return { id: `m-${alunoId}` }; },
    historico: async () => {},
  };
  const deps = {
    repositorio: {
      emTransaccao: async (fn) => fn(uow, new EventosDaOperacao()),
      obter: async (id) => ({ id }),
      obterVarias: async (ids) => ids.map((id) => ({ id })),
    },
    pessoas: {
      inserirAluno: async (c, u, aluno) => { n += 1; passos.push(['aluno', aluno.nome, c]); return { id: `a${n}` }; },
      inserirEncarregadoPrincipal: async (c, u, alunoId, ee) => { passos.push(['encarregado', alunoId, ee.nome]); return { id: `ee-${alunoId}` }; },
    },
    acessos: { codigoNaMatricula: async (c, u, chave, encarregadoId) => { passos.push(['codigo', encarregadoId, chave]); return { codigo: '123456' }; } },
  };
  return { deps, passos };
}

describe('MatricularNovo (Façade, F5.1)', () => {
  it('aluno, encarregado, matrícula e código de acesso, por esta ordem, na mesma transacção', async () => {
    const { deps, passos } = falsas();
    const r = await new MatricularNovo(deps).executar(secretaria,
      { chave: 'k1', turma: 't1', aluno: { nome: 'Ana' }, encarregado: { nome: 'Rosa' }, acessoPortal: true });
    expect(passos).toEqual([['reservar', 1], ['aluno', 'Ana', 'cliente-da-transaccao'], ['encarregado', 'a1', 'Rosa'],
      ['matricula', 'a1'], ['codigo', 'ee-a1', 'k1']]);
    expect(r).toEqual({ matricula: { id: 'm-a1' }, acesso: { codigo: '123456' } });
  });

  it('sem encarregado ou sem pedido de acesso, não há código', async () => {
    const sem = falsas();
    expect((await new MatricularNovo(sem.deps).executar(secretaria, { turma: 't1', aluno: { nome: 'Ana' }, acessoPortal: true })).acesso).toBe(null);
    const semPedido = falsas();
    await new MatricularNovo(semPedido.deps).executar(secretaria, { turma: 't1', aluno: { nome: 'Ana' }, encarregado: { nome: 'Rosa' } });
    expect(semPedido.passos.map(([p]) => p)).toEqual(['reservar', 'aluno', 'encarregado', 'matricula']);
  });

  it('a importação reserva as vagas de uma vez e matricula cada aluno pela fachada, sem código de acesso', async () => {
    const { deps, passos } = falsas();
    const r = await new ImportarMatriculas(deps).executar(secretaria, { turma: 't1', alunos: [
      { nome: 'Ana', encarregadoNome: 'Rosa', encarregadoTelefone: '923000000' },
      { nome: 'Beto' },
    ] });
    expect(passos).toEqual([['reservar', 2], ['aluno', 'Ana', 'cliente-da-transaccao'], ['encarregado', 'a1', 'Rosa'], ['matricula', 'a1'],
      ['aluno', 'Beto', 'cliente-da-transaccao'], ['matricula', 'a2']]);
    expect(r).toEqual([{ id: 'm-a1' }, { id: 'm-a2' }]);
  });

  it('nenhum outro caso de uso das matrículas cria alunos: só a fachada chama pessoas.inserirAluno', () => {
    const pasta = new URL('../../src/aplicacao/matriculas/', import.meta.url).pathname;
    const comInsercao = readdirSync(pasta).filter((f) => f.endsWith('.js'))
      .filter((f) => /pessoas\.inserirAluno\(/.test(readFileSync(join(pasta, f), 'utf8')));
    expect(comInsercao).toEqual(['MatricularNovo.js']);
  });
});
