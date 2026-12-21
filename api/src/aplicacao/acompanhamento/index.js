// Casos de uso do acompanhamento pedagógico da escola (Fase 3): raiz de composição do módulo. Cada pedido monta os
// seus sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioAcompanhamento } from '../../repositorios/RepositorioAcompanhamento.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { motivosDeRisco } from '../../dominio/direccaoTurma/index.js';
import { dadosEscola } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { camel } from '../../util/sql.js';
import { trimestreCorrente as corrente } from '../../dominio/acompanhamento/index.js';
import { ObterAcompanhamento, AproveitamentoPdf } from './Acompanhamento.js';

export { ObterAcompanhamento, AproveitamentoPdf };

const relogio = { hoje: () => new Date().toISOString().slice(0, 10) };

/** O trimestre em curso pela data (hoje, se não for dada). */
export const trimestreCorrente = (trimestres, dia = relogio.hoje()) => corrente(trimestres, dia);

/** As dependências dos casos de uso do acompanhamento, sobre a ligação do pedido. */
export function dependenciasAcompanhamento(ligacao) {
  return {
    repositorio: new RepositorioAcompanhamento(ligacao, ligacao.contexto),
    risco: { motivosDeRisco },
    relogio,
    camel,
    ligacao,
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    cabecalho: { dadosEscola },
    pdf: { aproveitamentoEscola: geradorPdf(ligacao).aproveitamentoEscola },
  };
}

/** Os casos de uso do acompanhamento de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoAcompanhamento(ligacao) {
  const deps = dependenciasAcompanhamento(ligacao);
  return {
    get obter() { return new ObterAcompanhamento(deps); },
    get aproveitamentoPdf() { return new AproveitamentoPdf(deps); },
  };
}

/** Para o lembrete aos professores (avisos): o acompanhamento de um trimestre, sobre a ligação do pedido. */
export const obter = (bd, u, filtro) => casosDeUsoAcompanhamento(bd).obter.executar(u, filtro);
