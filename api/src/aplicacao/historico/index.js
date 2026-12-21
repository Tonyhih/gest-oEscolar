// Casos de uso do histórico escolar (Fase 3, RF49): raiz de composição do módulo. Cada pedido monta os seus
// sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioHistorico, ConsultasHistorico } from '../../repositorios/RepositorioHistorico.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { obterAluno } from '../pessoas/partilhado.js';
import { camel } from '../../util/sql.js';
import { ListarHistorico, DefinirClasseHistorico } from './Historico.js';

export { ListarHistorico, DefinirClasseHistorico };

/** As dependências dos casos de uso do histórico, sobre a ligação do pedido. */
export function dependenciasHistorico(ligacao) {
  return {
    repositorio: new RepositorioHistorico(ligacao, ligacao.contexto),
    pessoas: { obterAluno: (u, id) => obterAluno(ligacao, u, id) },
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    camel,
  };
}

/** Os casos de uso do histórico de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoHistorico(ligacao) {
  const deps = dependenciasHistorico(ligacao);
  return {
    get listar() { return new ListarHistorico(deps); },
    get definir() { return new DefinirClasseHistorico(deps); },
  };
}

/** Notas do histórico de uma classe, para o certificado: o ano lectivo e as linhas (disciplina, nome, nota). */
export async function notasDaClasse(bd, alunoId, classe) {
  const notas = await ConsultasHistorico.de(bd).notasDaClasse(alunoId, classe);
  return { ano: notas[0]?.ano_lectivo ?? null, notas };
}
