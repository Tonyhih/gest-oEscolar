// Casos de uso da equipa da escola (Fase 3, RF07–RF09): raiz de composição do módulo. Cada pedido monta os
// seus sobre a ligação do pedido (req.bd), já no ContextoEscola do director.
import { RepositorioUtilizadores, ConsultasUtilizadores } from '../../repositorios/RepositorioUtilizadores.js';
import { Equipa } from '../../dominio/equipa/index.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { gerarHash, gerarSenha } from '../../infra/seguranca/credenciais.js';
import { dadosEscola } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { ListarEquipa, CriarUtilizador, ImportarEquipa, ActualizarUtilizador, ReporPalavraPasse, ListaDeAcessosPdf } from './Equipa.js';

export { ListarEquipa, CriarUtilizador, ImportarEquipa, ActualizarUtilizador, ReporPalavraPasse, ListaDeAcessosPdf };

/** As dependências dos casos de uso da equipa, sobre a ligação do pedido. */
export function dependenciasUtilizadores(ligacao) {
  return {
    repositorio: new RepositorioUtilizadores(ligacao, ligacao.contexto),
    ligacao,
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
    credenciais: { gerarHash, gerarSenha },
    cabecalho: { dadosEscola },
    pdf: { listaCredenciais: geradorPdf(ligacao).listaCredenciais },
    relogio: { hoje: () => new Date().toISOString().slice(0, 10) },
  };
}

/** Os casos de uso da equipa de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoUtilizadores(ligacao) {
  const deps = dependenciasUtilizadores(ligacao);
  return {
    get listar() { return new ListarEquipa(deps); },
    get criar() { return new CriarUtilizador(deps); },
    get importar() { return new ImportarEquipa(deps); },
    get actualizar() { return new ActualizarUtilizador(deps); },
    get reporPalavraPasse() { return new ReporPalavraPasse(deps); },
    get credenciaisPdf() { return new ListaDeAcessosPdf(deps); },
  };
}

/** As linhas da lista de acessos (a equipa da escola do director, sem ele), sobre qualquer ligação. */
export async function credenciais(bd, u) {
  return (await ConsultasUtilizadores.de(bd).equipaParaAcessos(u.escolaId, u.id)).map(Equipa.linhaDeAcesso);
}
