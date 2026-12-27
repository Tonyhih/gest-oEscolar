import { generateKeyPairSync } from 'node:crypto';
import { it, expect, beforeAll, afterAll, describe } from 'vitest';
import { casosDeUsoFinancas } from '../../src/aplicacao/financas/index.js';
import { casosDeUsoFacturacao, verificarFacturas } from '../../src/aplicacao/facturacao/index.js';
import { assinarDocumentos } from '../../src/aplicacao/facturacao/envio/index.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 7: assinar enquanto se emite, com mais de um enviador e com o director a trocar a chave.
// Precisa de um PostgreSQL verdadeiro (o PGlite tem uma só sessão). Corre a partir de ligacao-postgres.test.js, na escola B,
// em que os outros testes da facturação não mexem. Chaves de ensaio, criadas aqui.

const ANO = Number(hojeEmAngola().slice(0, 4));
const PAGAMENTOS = 20;

/** @param {() => { escolaB: string, criarBd: (poolMax: number) => any, comoDono: (fn: (c: any) => Promise<any>) => Promise<any> }} preparar */
export function casosDaAssinatura(preparar) {
  describe('Assinar ao mesmo tempo que se emite e se troca a chave', () => {
    let p, bd, u, aluno, rubrica, estabelecimento, cofre;
    const dono = (sql, v) => p.comoDono(async (c) => (await c.query(sql, v)).rows);
    const naEscola = (fn) => comContexto(bd, ContextoEscola.daEscola(u.escolaId), fn);
    const assinar = (limite) => naEscola((l) => assinarDocumentos(l, { cofre }).executar(u.escolaId, { limite }));
    const guardar = () => naEscola((l) => casosDeUsoFacturacao(l, { cofre }).guardarChave.executar(u, {
      chave: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
    const documentos = () => dono('SELECT d.id, d.estado, d.chave_id, c.fim FROM fiscal_documentos d LEFT JOIN fiscal_chaves c ON c.id = d.chave_id WHERE d.escola_id = $1 ORDER BY d.sequencia', [u.escolaId]);
    const pagar = async (quantos) => {
      const ids = (await dono(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
        SELECT $1, $2, $3, 'Material ' || n, 1000 + n, '${ANO + 1}-12-31', $4 FROM generate_series(1, $5::int) n RETURNING id`, [u.escolaId, aluno, rubrica, u.id, quantos])).map((r) => r.id);
      return ids.map((c) => naEscola((l) => casosDeUsoFinancas(l).registarPagamento.executar(u, { alunoId: aluno, cobrancas: [c], metodo: 'numerario', estabelecimento })));
    };
    const erros = (r) => r.filter((x) => x.status === 'rejected').map((x) => x.reason.message);

    beforeAll(async () => {
      p = preparar();
      const id = p.escolaB;
      bd = p.criarBd(PAGAMENTOS + 10);
      cofre = new CofreAberto(generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey);
      await comContexto(bd, ContextoEscola.daEscola(id), (l) => l.query('SELECT 1'));
      u = { id: (await dono(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id]))[0].id, perfil: 'director', escolaId: id };
      aluno = (await dono('SELECT aluno_id AS id FROM aluno_encarregados WHERE escola_id = $1 LIMIT 1', [id]))[0].id;
      await dono('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
      // Pode já ter dados fiscais dos testes da numeração: aqui interessa que esteja em «testes», com um NIF e uma série só destes
      await dono(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em, ambiente)
        VALUES ($1, '5000000077', 'Colégio Fictício', 'Rua Inventada, 7', 'geral', '85200', '2026-01-01', 'testes')
        ON CONFLICT (escola_id) DO UPDATE SET nif = EXCLUDED.nif, ambiente = 'testes', codigo_actividade = '85200', adesao_agt_em = '2026-01-01'`, [id]);
      estabelecimento = (await dono(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Assinaturas', 'Rua Inventada, 7', '77') RETURNING id`, [id]))[0].id;
      await naEscola((l) => casosDeUsoFacturacao(l).registarSerie.executar(u, { estabelecimentoId: estabelecimento, tipo: 'FR', ano: ANO, codigo: 'FRASS', ultimo: 1000 }));
      rubrica = (await dono(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, tipo_operacao, tratamento_iva)
        VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Assinaturas', 'outro', 1000, 'TB', 'taxa_normal') RETURNING id`, [id]))[0].id;
      await guardar();
    });
    afterAll(async () => { await bd?.fechar(); });

    it('três enviadores repartem o trabalho: cada factura é assinada uma vez', async () => {
      await Promise.all(await pagar(PAGAMENTOS));
      const r = await Promise.all([assinar(8), assinar(8), assinar(8)]);
      expect(r.every((x) => x.alterados.length === 0)).toBe(true);
      expect(r.reduce((n, x) => n + x.assinados, 0)).toBe(PAGAMENTOS);
      expect((await documentos()).map((d) => d.estado)).toEqual(Array(PAGAMENTOS).fill('por_enviar'));
    });

    it('a emitir, a assinar e a trocar a chave ao mesmo tempo, ninguém se trava e tudo acaba assinado com a que vale', async () => {
      const r = await Promise.allSettled([
        ...await pagar(PAGAMENTOS),
        ...Array.from({ length: 4 }, async () => { for (let i = 0; i < 5; i++) await assinar(5); }),
        ...Array.from({ length: 3 }, guardar),
      ]);
      expect(erros(r)).toEqual([]);
      while ((await assinar()).assinados);
      const docs = await documentos();
      expect(docs).toHaveLength(2 * PAGAMENTOS);
      expect(docs.filter((d) => d.estado !== 'por_enviar' || d.fim !== null)).toEqual([]);
      expect(new Set(docs.map((d) => d.chave_id)).size).toBe(1);
      expect((await dono(`SELECT count(*)::int AS n FROM fiscal_chaves WHERE escola_id = $1 AND fim IS NULL`, [u.escolaId]))[0].n).toBe(1);
      expect((await naEscola((l) => verificarFacturas(l).executar(u.escolaId))).problemas).toEqual([]);
    });
  });
}
