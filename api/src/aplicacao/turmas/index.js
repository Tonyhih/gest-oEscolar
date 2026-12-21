// Casos de uso das turmas (Fase 3): raiz de composição do módulo. Cada pedido monta os seus sobre a ligação
// do pedido (req.bd), já no ContextoEscola do utilizador. As leituras partilhadas com os outros módulos
// (turma acessível, disciplinas do plano) estão em acessoTurma.js.
import { RepositorioTurmas } from '../../repositorios/RepositorioTurmas.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { ListarTurmas, ObterTurma, CriarTurma, ActualizarTurma } from './GestaoTurmas.js';
import { ListarAtribuicoes, DefinirAtribuicoes, DistribuicaoProfessores } from './Atribuicoes.js';
import { AreaDoProfessor, RankingTurma } from './AreaProfessor.js';

export { ListarTurmas, ObterTurma, CriarTurma, ActualizarTurma, ListarAtribuicoes, DefinirAtribuicoes, DistribuicaoProfessores, AreaDoProfessor, RankingTurma };
export { obterTurmaAcessivel, disciplinasDaTurma, exigirProfessorDaDisciplina } from './acessoTurma.js';

/** As dependências dos casos de uso das turmas, sobre a ligação do pedido. */
export function dependenciasTurmas(ligacao) {
  return {
    repositorio: new RepositorioTurmas(ligacao, ligacao.contexto),
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
  };
}

/** Os casos de uso das turmas de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoTurmas(ligacao) {
  const deps = dependenciasTurmas(ligacao);
  return {
    get listar() { return new ListarTurmas(deps); },
    get obter() { return new ObterTurma(deps); },
    get criar() { return new CriarTurma(deps); },
    get actualizar() { return new ActualizarTurma(deps); },
    get listarAtribuicoes() { return new ListarAtribuicoes(deps); },
    get definirAtribuicoes() { return new DefinirAtribuicoes(deps); },
    get distribuicao() { return new DistribuicaoProfessores(deps); },
    get areaDoProfessor() { return new AreaDoProfessor(deps); },
    get ranking() { return new RankingTurma(deps); },
  };
}

/** Para o início e o quadro de honra (ainda não migrados): as turmas do ano, já formatadas. */
export const listarTurmas = (bd, u, filtros) => casosDeUsoTurmas(bd).listar.executar(u, filtros);
