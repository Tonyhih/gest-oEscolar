// Recursos das notas, das pautas e da publicação dos trimestres (Fase 5, F5.4). As vistas pedem «a grelha de
// MAT no 1.º trimestre» e não conhecem os URLs da API. Todos os pedidos continuam a sair por api/cliente.js
// (o único ponto de saída, com a fila sem rede e a chave de envio), com os mesmos caminhos e as mesmas opções.
import { api, descarregar } from '@/api/cliente.js';

const daDisciplina = (turmaId, disciplinaId) => `/turmas/${turmaId}/disciplinas/${disciplinaId}`;
const daPauta = (turmaId, vista) => `/turmas/${turmaId}${vista === 'final' ? '/pautas/final' : `/pautas/trimestres/${vista}`}`;

export const notas = {
  /** A grelha de notas de uma disciplina num trimestre. */
  grelha: (turmaId, disciplinaId, trimestre) => api.get(`${daDisciplina(turmaId, disciplinaId)}/notas`, { trimestre }),
  /** Grava a grelha (`query`: trimestre, versão, justificação; `opcoes`: por exemplo `{ fila: false }`). */
  gravarGrelha: (turmaId, disciplinaId, itens, query, opcoes) =>
    api.put(`${daDisciplina(turmaId, disciplinaId)}/notas`, itens, query, opcoes),
  /** Grava as notas do exame (prova final) das classes de exame. */
  gravarExames: (turmaId, disciplinaId, itens, query, opcoes) =>
    api.put(`${daDisciplina(turmaId, disciplinaId)}/exame`, itens, query, opcoes),
  /** Corrige uma nota já gravada, com justificação. */
  corrigir: (notaId, correccao) => api.post(`/notas/${notaId}/correccoes`, correccao),
  /** Grava a avaliação descritiva (Iniciação). */
  gravarDescritivas: (turmaId, itens, query) => api.put(`/turmas/${turmaId}/avaliacoes-descritivas`, itens, query),
  /** A mini-pauta de um trimestre em PDF. */
  miniPautaPdf: (turmaId, disciplinaId, nomeFicheiro, trimestre) =>
    descarregar(`${daDisciplina(turmaId, disciplinaId)}/mini-pauta`, nomeFicheiro, { trimestre }),
  /** A mini-pauta final (do ano) em PDF. */
  miniPautaFinalPdf: (turmaId, disciplinaId, nomeFicheiro) =>
    descarregar(`${daDisciplina(turmaId, disciplinaId)}/mini-pauta-final`, nomeFicheiro),
};

export const pautas = {
  /** A pauta de um trimestre (também dá as disciplinas da turma). */
  trimestral: (turmaId, trimestre) => api.get(daPauta(turmaId, trimestre)),
  /** A pauta final do ano. */
  final: (turmaId) => api.get(daPauta(turmaId, 'final')),
  /** A pauta (trimestre ou 'final') num ficheiro: `formato` é 'pdf' ou 'csv'. */
  descarregar: (turmaId, vista, nomeFicheiro, formato) => descarregar(daPauta(turmaId, vista), nomeFicheiro, { formato }),
  /** Publica as notas de um trimestre de uma turma. */
  publicarTrimestre: (turmaId, trimestre) => api.post(`/turmas/${turmaId}/trimestres/${trimestre}/publicar`),
  /** Publica um trimestre em várias turmas de uma vez. */
  publicarVariasTurmas: (trimestre, turmas, opcoes) => api.post(`/trimestres/${trimestre}/publicar`, { turmas }, undefined, opcoes),
};
