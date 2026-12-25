// Consulta do registo de auditoria, RF39 (Fase 3): caso de uso e raiz de composição, sobre a ligação do pedido.
import { RepositorioAuditoria } from '../../repositorios/RepositorioAuditoria.js';
import { AlteracoesNotas } from '../../dominio/avaliacao/index.js';
import { camel } from '../../util/sql.js';

/**
 * Lista o registo de auditoria da escola do utilizador, com filtros e paginação. Dependências pelo construtor
 * (repositorio, camel). Responsabilidade única; inversão de dependências: sem SQL nem Express.
 */
export class ListarAuditoria {
  constructor({ repositorio, camel: converter }) {
    Object.assign(this, { repositorio, camel: converter });
  }

  async executar(u, { pagina, limite, ...filtro } = {}) {
    const r = await this.repositorio.consultas.pagina(u.escolaId, filtro, { pagina, limite });
    return { dados: this.camel(r.linhas), pagina: r.pagina, limite: r.limite, total: r.total };
  }
}

/**
 * A auditoria do professor: tudo o que mudou nas mini-pautas das disciplinas que lhe estão atribuídas, por quem e
 * porquê. Nunca mostra notas de outra disciplina ou de outra turma (o repositório parte das atribuições dele, e
 * AlteracoesNotas tira os votos das outras disciplinas).
 */
export class AlteracoesDoProfessor {
  constructor({ repositorio }) {
    this.repositorio = repositorio;
  }

  async executar(u, { pagina = 1, limite = 20, turma, disciplina } = {}) {
    if (!u.professorId) return { dados: [], pagina, limite, total: 0 };
    const c = this.repositorio.consultas;
    const r = await c.paginaDoProfessor(u.escolaId, u.professorId, { turma, disciplina }, { pagina, limite });
    const linhas = r.linhas.map((l) => ({ l, ...AlteracoesNotas.doRegisto(l) }));
    const ids = [...new Set(linhas.flatMap((x) => x.alteracoes.map((a) => a.matricula)))];
    const nomes = new Map((ids.length ? await c.alunosDasMatriculas(ids) : []).map((a) => [a.id, a.nome]));
    return {
      pagina: r.pagina, limite: r.limite, total: r.total,
      dados: linhas.map(({ l, trimestre, alteracoes, total }) => ({
        id: `${l.id}-${l.disciplina_id}`, data: l.data, utilizador: l.utilizador, proprio: l.utilizador_id === u.id, accao: l.accao, justificacao: l.justificacao,
        turma: { id: l.turma_id, designacao: l.turma }, disciplina: { id: l.disciplina_id, sigla: l.sigla, nome: l.disciplina },
        trimestre, alunosGravados: total,
        alteracoes: alteracoes.map(({ matricula, ...a }) => ({ aluno: nomes.get(matricula) ?? '—', ...a })),
      })),
    };
  }
}

export function casosDeUsoAuditoria(ligacao) {
  const deps = { repositorio: new RepositorioAuditoria(ligacao, ligacao.contexto), camel };
  return {
    get listar() { return new ListarAuditoria(deps); },
    get doProfessor() { return new AlteracoesDoProfessor(deps); },
  };
}
