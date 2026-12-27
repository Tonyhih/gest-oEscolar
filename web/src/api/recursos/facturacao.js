// Recursos da facturação electrónica: os dados fiscais, os estabelecimentos, o IVA das rubricas e a chave da escola (só o director, com o módulo
// ligado). As vistas não conhecem os URLs da API; cada função recebe os identificadores do caminho e passa o resto a
// api/cliente.js tal como as vistas o passam.
import { api } from '@/api/cliente.js';

export const facturacao = {
  /** Os dados fiscais, os estabelecimentos e o que falta para facturar. */
  dadosFiscais: (...resto) => api.get('/facturacao/dados-fiscais', ...resto),
  /** Grava os dados fiscais. */
  gravarDadosFiscais: (...resto) => api.put('/facturacao/dados-fiscais', ...resto),
  /** Cria um estabelecimento. */
  criarEstabelecimento: (...resto) => api.post('/facturacao/estabelecimentos', ...resto),
  /** Muda um estabelecimento (ou deixa de o usar). */
  actualizarEstabelecimento: (estabelecimentoId, ...resto) => api.patch(`/facturacao/estabelecimentos/${estabelecimentoId}`, ...resto),
  /** As rubricas em uso, com o tipo de operação e o IVA, e o regime da escola. */
  rubricas: (...resto) => api.get('/facturacao/rubricas', ...resto),
  /** Grava o tipo de operação e o IVA de uma ou mais rubricas. */
  gravarRubricas: (...resto) => api.put('/facturacao/rubricas', ...resto),
  /** Guarda a chave privada da escola, ou troca-a. Sempre com { fila: false }: nunca pode ficar no telemóvel. */
  guardarChave: (...resto) => api.put('/facturacao/chave', ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/facturacao/dados-fiscais"],
  ["put", "/facturacao/dados-fiscais"],
  ["post", "/facturacao/estabelecimentos"],
  ["patch", "/facturacao/estabelecimentos/:"],
  ["get", "/facturacao/rubricas"],
  ["put", "/facturacao/rubricas"],
  ["put", "/facturacao/chave"]]);
