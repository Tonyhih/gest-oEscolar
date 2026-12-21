import { contextoSistema } from '../middleware/autenticacao.js';
import { exigirPermissao as pode } from '../middleware/autorizacao.js';
import { validar as v } from '../middleware/validar.js';
import { limitarPedidos } from '../middleware/limites.js';
import { paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { AcessosController } from '../controladores/AcessosController.js';

/**
 * Rotas dos acessos ao portal (Fase 3): as entradas públicas (activar, recuperar e pedir o acesso) e o que
 * a secretaria, a direcção e o director de turma fazem com as credenciais. Os caminhos e as respostas são
 * os de antes; só mudaram de ficheiro.
 * @param {import('express').Router} r
 * @param {{ config: object, auth: Function, limiteEntrada: Function }} opcoes
 */
export function rotasAcessos(r, { config, auth, limiteEntrada }) {
  const AC = new AcessosController({ config });

  // Encarregados: activar a conta com o código da escola, repor a palavra-passe e pedir o acesso (públicas)
  r.post('/auth/activar', contextoSistema, limiteEntrada, v({ body: E.activarConta }), AC.activar);
  r.post('/auth/recuperar', contextoSistema, limiteEntrada, v({ body: E.recuperarConta }), AC.recuperar);
  // Alunos: activar a conta com o n.º de processo e o código, e repor a palavra-passe (públicas)
  r.post('/auth/activar-aluno', contextoSistema, limiteEntrada, v({ body: E.activarContaAluno }), AC.activarAluno);
  r.post('/auth/recuperar-aluno', contextoSistema, limiteEntrada, v({ body: E.recuperarContaAluno }), AC.recuperarAluno);
  r.post('/auth/pedido-acesso', contextoSistema, limitarPedidos(config.limitePedidos ?? 10), v({ body: E.pedidoAcesso }), AC.pedir);

  // Ficha do encarregado: o número já é de outra ficha?
  r.get('/encarregados/por-telefone', auth, pode('encarregados.gerir'), v({ query: E.filtroTelefone }), AC.porTelefone);
  // Credenciais do portal: na ficha do aluno, para a turma toda e ao aprovar um pedido
  r.post('/encarregados/:id/codigo-acesso', auth, pode('codigosAcesso.gerar'), v({ params: paramsId }), AC.codigoEncarregado);
  r.post('/encarregados/:id/utilizador-portal', auth, pode('codigosAcesso.gerar'), v({ params: paramsId, body: E.utilizadorEncarregado }), AC.utilizadorEncarregado);
  r.post('/alunos/:id/codigo-acesso', auth, pode('codigosAcesso.gerar'), v({ params: paramsId }), AC.codigoAluno);
  r.post('/turmas/:id/acessos-alunos', auth, pode('codigosAcesso.gerar'), v({ params: paramsId }), AC.codigosAlunosTurma);
  r.get('/turmas/:id/acessos-encarregados', auth, pode('codigosAcesso.gerar'), v({ params: paramsId }), AC.estadoTurma);
  r.post('/turmas/:id/acessos-encarregados', auth, pode('codigosAcesso.gerar'), v({ params: paramsId }), AC.codigosTurma);
  r.get('/pedidos-acesso', auth, pode('pedidosAcesso.gerir'), AC.pedidos);
  r.post('/pedidos-acesso/:id', auth, pode('pedidosAcesso.gerir'), v({ params: paramsId, body: E.resolverPedido }), AC.resolverPedido);
}
