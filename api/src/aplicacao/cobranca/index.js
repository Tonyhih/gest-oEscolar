// Casos de uso da cobrança da plataforma (Fase 3): definições, preço por aluno de cada escola, notas de
// cobrança, pagamentos e a auditoria do administrador. Raiz de composição; corre no contexto da plataforma.
import { RepositorioCobranca } from '../../repositorios/RepositorioCobranca.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { dadosEscola } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import {
  ObterDefinicoes, ActualizarDefinicoes, ResumoCobranca, DefinirPrecoEscola, EmitirNotaCobranca, ListarNotasCobranca,
  RegistarPagamentoNota, NotaCobrancaPdf, AuditoriaPlataforma,
} from './Cobranca.js';

export {
  ObterDefinicoes, ActualizarDefinicoes, ResumoCobranca, DefinirPrecoEscola, EmitirNotaCobranca, ListarNotasCobranca,
  RegistarPagamentoNota, NotaCobrancaPdf, AuditoriaPlataforma,
};
export { ACCAO_COPIA_PRECO } from '../../repositorios/RepositorioCobranca.js';

const dia = (ms) => new Date(ms).toISOString().slice(0, 10);

/** As dependências dos casos de uso da cobrança, sobre a ligação do pedido. */
export function dependenciasCobranca(ligacao) {
  return {
    repositorio: new RepositorioCobranca(ligacao, ligacao.contexto),
    ligacao,
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
    cabecalho: { dadosEscola },
    pdf: { notaCobranca: geradorPdf(ligacao).notaCobranca },
    relogio: { hoje: () => dia(Date.now()), amanha: () => dia(Date.now() + 86400000) },
  };
}

/** Os casos de uso da cobrança de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoCobranca(ligacao) {
  const deps = dependenciasCobranca(ligacao);
  const novo = (Classe) => new Classe(deps);
  return {
    get definicoes() { return novo(ObterDefinicoes); },
    get actualizarDefinicoes() { return novo(ActualizarDefinicoes); },
    get resumo() { return novo(ResumoCobranca); },
    get definirPreco() { return novo(DefinirPrecoEscola); },
    get emitir() { return novo(EmitirNotaCobranca); },
    get listar() { return novo(ListarNotasCobranca); },
    get pagamento() { return novo(RegistarPagamentoNota); },
    get pdf() { return novo(NotaCobrancaPdf); },
    get auditoria() { return novo(AuditoriaPlataforma); },
  };
}
