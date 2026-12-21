// Casos de uso das datas das provas (Fase 3): raiz de composição do módulo. Cada pedido monta os seus sobre a
// ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioProvas, ConsultasProvas } from '../../repositorios/RepositorioProvas.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { obterTurmaAcessivel, exigirProfessorDaDisciplina } from '../turmas/acessoTurma.js';
import { exigirLeituraDisciplina } from '../../dominio/avaliacao/AcessoNotas.js';
import { camel } from '../../util/sql.js';
import { ObterDatasProvas, DefinirDatasProvas, ProximasProvas } from './Provas.js';

export { ObterDatasProvas, DefinirDatasProvas, ProximasProvas };

/** As dependências dos casos de uso das provas, sobre a ligação do pedido. */
export function dependenciasProvas(ligacao, repositorio = new RepositorioProvas(ligacao, ligacao.contexto)) {
  return {
    repositorio,
    turmas: { obterTurmaAcessivel: (u, turmaId) => obterTurmaAcessivel(ligacao, u, turmaId) },
    acesso: { exigirLeitura: exigirLeituraDisciplina, exigirProfessor: exigirProfessorDaDisciplina },
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    camel,
  };
}

/** Os casos de uso das provas de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoProvas(ligacao) {
  const deps = dependenciasProvas(ligacao);
  return {
    get obter() { return new ObterDatasProvas(deps); },
    get definir() { return new DefinirDatasProvas(deps); },
  };
}

/** Para o resumo do portal: as próximas provas da turma, sobre a ligação que ele já usa. */
export const proximas = (bd, turmaId, opcoes) =>
  new ProximasProvas({ repositorio: { consultas: ConsultasProvas.de(bd) }, camel }).executar(turmaId, opcoes);
