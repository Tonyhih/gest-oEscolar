/**
 * A cadeia de responsabilidade de cada pedido (padrão Chain of Responsibility, Fase 5, F5.2). Cada elo decide
 * se o pedido segue para o próximo ou acaba ali (com a resposta ou com um erro para o tratarErros):
 *
 *   1. limite geral            limitarGeral, no router, antes de todas as rotas (por sessão ou por IP)
 *   2. entrada pública         contextoSistema e o limite das entradas (login, activar, recuperar, pedidos):
 *                              só nas rotas sem autenticação, antes da validação
 *   3. autenticação            exigirAutenticacao: o token, a conta e a escola; no fim dela corre a idempotência
 *                              (um reenvio com a mesma chave recebe a resposta guardada sem repetir o registo)
 *   4. limite por utilizador   as rotas caras (PDF, importações), depois da autenticação (contam por utilizador)
 *   5. permissão               exigirPermissao / exigirPerfil e o acesso restrito, depois da autenticação
 *   6. validação               validar (Zod): req.dados, depois da permissão (quem não pode não chega a validar)
 *   7. controlador             o último elo; os erros de qualquer elo vão para tratarErros (middleware/erros.js)
 *
 * Diferença em relação ao plano (docs/ARCHITECTURE.md): a idempotência não é um elo depois da validação, corre no
 * fim da autenticação. Fica assim de propósito: a fila sem rede já depende deste comportamento e a chave é do
 * próprio utilizador. O teste tests/unit/cadeia-middlewares.test.js lê as rotas montadas e falha se a ordem mudar.
 */
export const ETAPAS = Object.freeze({
  LIMITE_GERAL: 'limite_geral',
  ENTRADA_PUBLICA: 'entrada_publica',
  AUTENTICACAO: 'autenticacao',
  LIMITE_UTILIZADOR: 'limite_utilizador',
  PERMISSAO: 'permissao',
  VALIDACAO: 'validacao',
});

/**
 * Marca um middleware com a sua etapa na cadeia (para o teste da ordem e para quem lê o código).
 * @template {Function} F
 * @param {string} etapa
 * @param {F} middleware
 * @returns {F}
 */
export function naEtapa(etapa, middleware) {
  if (!Object.values(ETAPAS).includes(etapa)) throw new TypeError(`Etapa desconhecida da cadeia de middlewares: ${etapa}`);
  Object.defineProperty(middleware, 'etapa', { value: etapa, enumerable: false });
  return middleware;
}
