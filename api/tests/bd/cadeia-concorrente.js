import { execFile } from 'node:child_process';
import { it, expect, beforeAll, afterAll, describe } from 'vitest';
import { casosDeUsoFinancas } from '../../src/aplicacao/financas/index.js';
import { verificarFacturas } from '../../src/aplicacao/facturacao/index.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 6: a cadeia com emissões ao mesmo tempo, a verificação enquanto se emite, e o comando da
// verificação diária tal como corre no servidor. Precisa de um PostgreSQL verdadeiro (o PGlite tem uma só sessão). Corre a
// partir de ligacao-postgres.test.js, depois dos pagamentos: usa a escola A com a série de FR que eles deixaram aberta.

const ANO = Number(hojeEmAngola().slice(0, 4));
const PAGAMENTOS = 30;
const SCRIPT = new URL('../../scripts/verificar-facturas.js', import.meta.url).pathname;

/** @param {() => { escolaA: string, urlDaApi: string, criarBd: (poolMax: number) => any, comoDono: (fn: (c: any) => Promise<any>) => Promise<any> }} preparar */
export function casosDaCadeia(preparar) {
  describe('Cadeia das facturas com emissões ao mesmo tempo', () => {
    let p, bd, u, aluno, rubrica, estabelecimento;
    const dono = (sql, v) => p.comoDono(async (c) => (await c.query(sql, v)).rows);
    const naEscola = (fn) => comContexto(bd, ContextoEscola.daEscola(u.escolaId), fn);
    const verificar = () => naEscola((l) => verificarFacturas(l).executar(u.escolaId));
    // As de adiantamento, dos testes anteriores, têm a sua própria cadeia
    const documentos = (tipo = 'FR') => dono('SELECT sequencia, resumo, resumo_anterior FROM fiscal_documentos WHERE escola_id = $1 AND tipo = $2 ORDER BY sequencia', [u.escolaId, tipo]);
    /** O que só o dono das tabelas consegue: alterar com os gatilhos desligados. */
    const porFora = (tabela, sql, v) => p.comoDono(async (c) => {
      await c.query(`ALTER TABLE ${tabela} DISABLE TRIGGER USER`);
      try { await c.query(sql, v); } finally { await c.query(`ALTER TABLE ${tabela} ENABLE TRIGGER USER`); }
    });
    const comando = () => new Promise((resolve) => {
      execFile(process.execPath, [SCRIPT], { env: { ...process.env, DATABASE_URL: p.urlDaApi, NODE_ENV: 'test' } },
        (erro, saida, erros) => resolve({ codigo: erro?.code ?? 0, saida, erros }));
    });

    beforeAll(async () => {
      p = preparar();
      const id = p.escolaA;
      bd = p.criarBd(PAGAMENTOS + 5);
      await comContexto(bd, ContextoEscola.daEscola(id), (l) => l.query('SELECT 1'));
      // Os testes da numeração deram números sem gravar documentos: uma verificação acusava-os, e com razão
      await porFora('fiscal_series', 'DELETE FROM fiscal_series s WHERE NOT EXISTS (SELECT 1 FROM fiscal_documentos d WHERE d.serie_id = s.id)');
      u = { id: (await dono(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id]))[0].id, perfil: 'director', escolaId: id };
      aluno = (await dono('SELECT aluno_id AS id FROM aluno_encarregados WHERE escola_id = $1 LIMIT 1', [id]))[0].id;
      estabelecimento = (await dono('SELECT id FROM fiscal_estabelecimentos WHERE escola_id = $1', [id]))[0].id;
      rubrica = (await dono(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, tipo_operacao, tratamento_iva)
        VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Cadeia', 'outro', 1000, 'TB', 'taxa_normal') RETURNING id`, [id]))[0].id;
    });
    afterAll(async () => { await bd?.fechar(); });

    const pagar = async (quantos) => {
      const ids = (await dono(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
        SELECT $1, $2, $3, 'Material ' || n, 1000 + n, '${ANO + 1}-12-31', $4 FROM generate_series(1, $5::int) n RETURNING id`, [u.escolaId, aluno, rubrica, u.id, quantos])).map((r) => r.id);
      return ids.map((c) => naEscola((l) => casosDeUsoFinancas(l).registarPagamento.executar(u, { alunoId: aluno, cobrancas: [c], metodo: 'numerario', estabelecimento })));
    };

    it('cada factura continua a anterior, com 30 pagamentos em paralelo e verificações pelo meio', async () => {
      const antes = (await documentos()).length;
      const emitir = await pagar(PAGAMENTOS);
      const r = await Promise.allSettled([...emitir, ...Array.from({ length: 5 }, verificar)]);
      expect(r.filter((x) => x.status === 'rejected').map((x) => x.reason)).toEqual([]);
      // Nenhuma verificação tomou por falta uma factura que ainda estava a ser emitida
      expect(r.slice(PAGAMENTOS).map((x) => x.value.problemas)).toEqual(Array(5).fill([]));
      const docs = await documentos();
      expect(docs).toHaveLength(antes + PAGAMENTOS);
      expect(docs.map((d) => d.resumo_anterior)).toEqual([null, ...docs.slice(0, -1).map((d) => d.resumo)]);
      expect(await verificar()).toEqual({ integra: true, documentos: docs.length + (await documentos('FA')).length, problemas: [] });
    });

    it('o comando diário, com a ligação da API: 0 se estiver tudo certo, 2 com uma alteração, sem dizer nomes nem valores', async () => {
      const certo = await comando();
      expect(certo).toMatchObject({ codigo: 0, erros: '' });
      expect(certo.saida).toMatch(/^LDA-101: \d+ documento\(s\) conferido\(s\), sem alterações\.$/m);

      await porFora('fiscal_documentos', `UPDATE fiscal_documentos SET cliente_nome = 'Fulano Trocado' WHERE escola_id = $1 AND tipo = 'FR' AND sequencia = 7`, [u.escolaId]);
      const alterado = await comando();
      expect(alterado.codigo).toBe(2);
      expect(alterado.erros).toMatch(/^LDA-101: 1 problema\(s\)[^\n]*parada\.\n {2}alterado: FRA3\/7\n$/);
      const [pago] = await Promise.all(await pagar(1));
      expect(pago.sem_factura).toEqual({ motivos: ['emissao_parada'] });
    });

    it('sem conseguir ligar à base, o comando diz que falhou', async () => {
      const url = new URL(p.urlDaApi);
      url.pathname = '/base_que_nao_existe';
      p = { ...p, urlDaApi: url.toString() };
      expect(await comando()).toMatchObject({ codigo: 1, erros: expect.stringMatching(/A verificação das facturas falhou/) });
    });
  });
}
