import { contextoSistema } from '../middleware/autenticacao.js';
import { limitarPedidos } from '../middleware/limites.js';
import { validar as v } from '../middleware/validar.js';
import * as E from '../validacao/esquemas.js';
import { EstatisticaController } from '../controladores/EstatisticaController.js';

/**
 * Estatística anónima dos aparelhos: cada aparelho envia, uma vez por dia, o browser e o sistema (entrada pública,
 * sem sessão); o administrador da plataforma vê o resumo. Nada identifica a pessoa (migração 059).
 * @param {import('express').Router} r
 * @param {{ config: object, AP: Function[] }} opcoes
 */
export function rotasEstatistica(r, { config, AP }) {
  const EC = new EstatisticaController();
  // Um aparelho envia uma vez por dia; o limite por IP só trava abusos (uma escola inteira pode estar no mesmo IP)
  r.post('/estatistica/aparelho', contextoSistema, limitarPedidos(config.limiteEstatistica ?? 300), v({ body: E.aparelhoAnonimo }), EC.contar);
  r.get('/plataforma/estatistica/aparelhos', ...AP, v({ query: E.filtroEstatistica }), EC.resumo);
}
