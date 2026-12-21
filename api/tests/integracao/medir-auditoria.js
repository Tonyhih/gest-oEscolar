// Medição da auditoria (docs/REFACTOR_PLAN.md, F0.3; CURRENT_STATE P6). Só corre com a variável de ambiente
// MEDIR_AUDITORIA (o caminho de um ficheiro): cada pedido de escrita que corre bem (2xx) nos testes de
// integração fica registado nesse ficheiro, com a rota e se acrescentou linhas à tabela auditoria.
// O relatório (scripts/relatorio-auditoria.js) compara o resultado com as lacunas conhecidas.
//
// Não muda a aplicação: põe uma camada à volta da app dos testes, que conta as linhas da auditoria antes e
// depois de cada escrita. Com pedidos em paralelo no mesmo teste, a contagem pode atribuir uma linha ao
// pedido errado; os testes de integração fazem os pedidos um de cada vez quase sempre.
import express from 'express';
import { appendFileSync } from 'node:fs';

const ESCRITA = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

/** O caminho sem a query e com os ids e os números trocados por :id ('/turmas/:id/trimestres/:id/publicar'). */
export const rotaDe = (url) => url.split('?')[0].replace(/^\/api\/v1/, '').replace(/\/+$/, '')
  .split('/').map((parte) => (ID.test(parte) ? ':id' : parte)).join('/');

/**
 * @param {import('express').Express} app  a app criada por criarApp
 * @param {{ query: Function }} pglite     a base de dados dos testes (dono das tabelas: vê todas as escolas)
 * @param {string} ficheiro                onde acrescentar uma linha JSON por escrita
 */
export function medirAuditoria(app, pglite, ficheiro) {
  const contar = async () => (await pglite.query('SELECT count(*)::int AS n FROM auditoria')).rows[0].n;
  const externa = express();
  externa.use((req, res, next) => {
    if (!ESCRITA.has(req.method)) return next();
    const metodo = req.method;
    const rota = rotaDe(req.originalUrl);
    contar().then((antes) => {
      res.on('finish', () => {
        if (res.statusCode < 200 || res.statusCode >= 300 || res.get('Idempotent-Replayed')) return;
        // A ligação do pedido é devolvida depois do «finish»: conta-se a seguir
        setTimeout(() => contar()
          .then((depois) => appendFileSync(ficheiro, `${JSON.stringify({ metodo, rota, auditada: depois > antes })}\n`))
          .catch(() => {}), 0);
      });
      next();
    }, next);
  });
  externa.use(app);
  return externa;
}
