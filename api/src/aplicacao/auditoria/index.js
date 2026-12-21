// Consulta do registo de auditoria, RF39 (Fase 3): caso de uso e raiz de composição, sobre a ligação do pedido.
import { RepositorioAuditoria } from '../../repositorios/RepositorioAuditoria.js';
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

export function casosDeUsoAuditoria(ligacao) {
  const deps = { repositorio: new RepositorioAuditoria(ligacao, ligacao.contexto), camel };
  return { get listar() { return new ListarAuditoria(deps); } };
}
