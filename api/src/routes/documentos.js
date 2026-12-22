import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { DocumentosController } from '../controladores/DocumentosController.js';

/**
 * Rotas dos documentos oficiais (Fase 3): mini-pautas e termo em PDF, certificados, declarações e a lista
 * dos documentos emitidos de um aluno. A reimpressão (/documentos/:id/pdf) fica registada mais abaixo, no
 * mesmo sítio de antes (rotaReimpressao). Os caminhos e as respostas são os de antes.
 * @param {import('express').Router} r
 * @param {{ auth: Function, escola: Function[], caro: Function, controller: DocumentosController }} opcoes
 */
export function rotasDocumentos(r, { auth, escola, caro, controller: D }) {
  const td = E.paramsTurmaDisciplina;
  const EMITE = [auth, pode('documentos.emitir')];
  r.get('/turmas/:id/disciplinas/:disciplinaId/mini-pauta', ...escola, v({ params: td, query: E.queryTrimestre }), caro, D.miniPauta);
  r.get('/turmas/:id/disciplinas/:disciplinaId/mini-pauta-final', ...escola, v({ params: td }), caro, D.miniPautaFinal);
  r.get('/alunos/:id/termo', ...EMITE, v({ params: paramsId, query: E.queryAnoLectivo }), caro, D.termo);
  r.get('/alunos/:id/termo-exame', ...EMITE, v({ params: paramsId, query: E.queryTermoExame }), caro, D.termoExame);
  r.get('/turmas/:id/finalistas', ...EMITE, v({ params: paramsId, query: E.formatoRelatorio }), caro, D.finalistas);
  r.get('/alunos/:id/certificados/previa', ...EMITE, v({ params: paramsId, query: E.queryCiclo }), D.previa);
  r.post('/alunos/:id/certificados', ...EMITE, v({ params: paramsId, body: E.certificado }), caro, D.emitir);
  r.post('/alunos/:id/declaracoes', ...EMITE, v({ params: paramsId, body: E.declaracao }), caro, D.declaracao);
  r.get('/alunos/:id/documentos', ...EMITE, v({ params: paramsId }), D.listar);
}

/**
 * Verificação pública de um documento pelo código impresso (decisão 7): sem sessão, com limite de tentativas
 * falhadas por IP (como a entrada), para não se adivinharem códigos.
 */
export function rotaVerificacao(r, { limite, controller: D }) {
  r.get('/verificar/:codigo', limite, v({ params: E.paramsCodigoVerificacao }), D.verificar);
}

/** Reimpressão de um documento emitido, exactamente como foi emitido. */
export function rotaReimpressao(r, { auth, caro, controller: D }) {
  r.get('/documentos/:id/pdf', auth, pode('documentos.emitir'), v({ params: paramsId }), caro, D.pdf);
}
