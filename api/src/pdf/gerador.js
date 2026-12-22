// Os documentos em PDF, gerados fora da thread principal (PoolPdf). Tem as mesmas funções do catálogo
// (pdf/documentos/catalogo.js), todas assíncronas: os casos de uso pedem-nas daqui e não dos documentos.
//
// Fase 3 (F3.2): o gerador recebe a ligação do pedido em vez de a ir buscar a um AsyncLocalStorage. Os dados já
// foram lidos quando o PDF é pedido, por isso o gerador põe a ligação em pausa (devolve o cliente ao pool) antes de
// esperar pelo trabalhador. Sem ligação (scripts, testes), não há nada a pausar.
import { poolPdf } from './PoolPdf.js';

/** Os nomes dos documentos, os mesmos do catálogo (o teste pdf-catalogo confirma). */
export const DOCUMENTOS = Object.freeze([
  'miniPautaModelo',
  'pauta',
  'termo',
  'certificado',
  'declaracao',
  'pedidoPalavraPasseDirector',
  'notaCobranca',
  'recibo',
  'relatorioConselho',
  'listaReuniaoPais',
  'mapaGeralUnico',
  'aproveitamentoEscola',
  'listaDevedores',
  'listaCredenciais',
  'relatorioFinanceiro',
  'boletim',
  'termoExame',
  'finalistasDiploma',
]);

/**
 * As funções que geram os PDF sobre a ligação do pedido: { pauta(dados), recibo(dados), ... }.
 * @param {{ pausar?: () => Promise<void> } | null | undefined} ligacao
 * @returns {Readonly<Record<string, (dados: object) => Promise<Buffer>>>}
 */
export function geradorPdf(ligacao) {
  const documento = (nome) => async (dados) => {
    await ligacao?.pausar?.();
    return poolPdf().gerar(nome, dados);
  };
  return Object.freeze(Object.fromEntries(DOCUMENTOS.map((nome) => [nome, documento(nome)])));
}
