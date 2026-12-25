import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { ConselhoController } from '../controladores/ConselhoController.js';

/**
 * Rotas do conselho de notas e das vistas anuais (Fase 3). Vê: quem vê a turma. Gere (abrir, votar,
 * fechar): director de turma ou direcção pedagógica, verificado no caso de uso; o director de turma só vota no
 * dia que a direcção pedagógica libertou. Os caminhos de antes não mudaram.
 * @param {import('express').Router} r
 * @param {{ auth: Function, escola: Function[], caro: Function, caroSeFicheiro: Function }} opcoes
 */
export function rotasConselho(r, { auth, escola, caro, caroSeFicheiro }) {
  const CN = new ConselhoController();
  const td = E.paramsTurmaDisciplina;
  const GERE_CN = [auth, pode('conselho.gerir')];
  // As turmas com conselho de notas: todas para a direcção pedagógica, as que dirige para um professor
  r.get('/conselhos', ...GERE_CN, CN.listar);
  // O acesso mestre do director de turma no dia do conselho: liberta-o (ou retira-o) a direcção pedagógica
  r.post('/turmas/:id/conselho/libertar', auth, pode('conselho.libertar'), v({ params: paramsId, body: E.libertarConselho }), CN.libertar);
  r.delete('/turmas/:id/conselho/libertar', auth, pode('conselho.libertar'), v({ params: paramsId }), CN.retirarLibertacao);
  r.get('/turmas/:id/conselho', ...escola, v({ params: paramsId }), CN.obter);
  r.post('/turmas/:id/conselho', ...GERE_CN, v({ params: paramsId, body: E.abrirConselho }), CN.abrir);
  r.patch('/turmas/:id/conselho', ...GERE_CN, v({ params: paramsId, body: E.actualizarConselho }), CN.actualizar);
  r.put('/turmas/:id/conselho/votos', ...GERE_CN, v({ params: paramsId, body: E.votosConselho }), CN.votar);
  r.post('/turmas/:id/conselho/fechar', ...GERE_CN, v({ params: paramsId }), CN.fechar);
  r.post('/turmas/:id/conselho/reabrir', auth, pode('conselho.reabrir'), v({ params: paramsId, body: E.motivo }), CN.reabrir);
  r.get('/turmas/:id/conselho/relatorio', ...escola, v({ params: paramsId, query: E.formatoRelatorio }), caroSeFicheiro, CN.relatorio);
  r.get('/turmas/:id/disciplinas/:disciplinaId/resultados', ...escola, v({ params: td }), CN.miniPautaAnual);
  // Mapa geral, visão única: todas as disciplinas (do professor) com as MT dos 3 trimestres e a nota final
  r.get('/turmas/:id/visao-unica', ...escola, v({ params: paramsId }), CN.visaoUnica);
  r.get('/turmas/:id/visao-unica/pdf', ...escola, v({ params: paramsId }), caro, CN.visaoUnicaPdf);
}
