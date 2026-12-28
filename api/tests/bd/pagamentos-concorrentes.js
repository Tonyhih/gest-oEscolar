import { it, expect, beforeAll, afterAll, describe } from 'vitest';
import { casosDeUsoFinancas } from '../../src/aplicacao/financas/index.js';
import { casosDeUsoFacturacao } from '../../src/aplicacao/facturacao/index.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 5: pagamentos com factura-recibo registados ao mesmo tempo, pelos casos de uso da API.
// Precisa de um PostgreSQL verdadeiro (o PGlite tem uma só sessão). Corre a partir de ligacao-postgres.test.js, depois da
// numeração: usa a escola A, que ela deixou com o módulo ligado, com uma série de FR nova. A que a numeração usou não serve:
// deu números a documentos de ensaio que não estão em fiscal_documentos, e um documento só sai se continuar o anterior (entrega 6).

const ANO = Number(hojeEmAngola().slice(0, 4));
const PAGAMENTOS = 30;

/** @param {() => { escolaA: string, criarBd: (poolMax: number) => any, comoDono: (fn: (c: any) => Promise<any>) => Promise<any> }} preparar */
export function casosDosPagamentos(preparar) {
  describe('Pagamentos com factura-recibo ao mesmo tempo', () => {
    let p, bd, u, aluno, rubricas, comMulta, estabelecimento;
    const dono = (sql, v) => p.comoDono(async (c) => (await c.query(sql, v)).rows);

    beforeAll(async () => {
      p = preparar();
      const id = p.escolaA;
      bd = p.criarBd(PAGAMENTOS);
      // A primeira ligação de um pool pergunta o papel com outra: se as primeiras vierem todas juntas, não sobra nenhuma
      await comContexto(bd, ContextoEscola.daEscola(id), (l) => l.query('SELECT 1'));
      await dono(`UPDATE fiscal_escolas SET adesao_agt_em = '2026-01-01', codigo_actividade = '85200' WHERE escola_id = $1`, [id]);
      u = { id: (await dono(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id]))[0].id, perfil: 'director', escolaId: id };
      aluno = (await dono('SELECT aluno_id AS id FROM aluno_encarregados WHERE escola_id = $1 LIMIT 1', [id]))[0].id;
      estabelecimento = (await dono('SELECT * FROM fiscal_estabelecimentos WHERE escola_id = $1', [id]))[0];
      await dono(`UPDATE fiscal_series SET estado = 'F' WHERE escola_id = $1 AND tipo = 'FR' AND estado <> 'F'`, [id]);
      await naEscola((l) => casosDeUsoFacturacao(l).registarSerie.executar(u, { estabelecimentoId: estabelecimento.id, tipo: 'FR', ano: ANO, codigo: 'FRA3', ultimo: 1000 }));
      rubricas = (await dono(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, tipo_operacao, tratamento_iva)
        SELECT $1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Rubrica ' || n, 'outro', 1000, 'TB', 'taxa_normal'
        FROM generate_series(1, 2) n RETURNING id`, [id])).map((r) => r.id);
      comMulta = (await dono(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, multa_percentagem, tipo_operacao, tratamento_iva)
        VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Com multa', 'outro', 1000, 10, 'TB', 'taxa_normal') RETURNING id`, [id]))[0].id;
    });
    afterAll(async () => { await bd?.fechar(); });

    const cobrancas = async (quantas, rubrica = rubricas[0]) => (await dono(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
      SELECT $1, $2, $3, 'Uniforme ' || n, 1000, '${ANO + 1}-12-31', $4 FROM generate_series(1, $5::int) n RETURNING id`, [u.escolaId, aluno, rubrica, u.id, quantas])).map((r) => r.id);
    const naEscola = (fn) => comContexto(bd, ContextoEscola.daEscola(u.escolaId), fn);
    const pagar = (ids) => naEscola((l) => casosDeUsoFinancas(l).registarPagamento.executar(u, { alunoId: aluno, cobrancas: ids, metodo: 'numerario', estabelecimento: estabelecimento.id }));
    const atrasadas = async (quantas) => (await dono(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
      SELECT $1, $2, $3, 'Atrasada ' || n, 1000, '2026-01-10', $4 FROM generate_series(1, $5::int) n RETURNING id`, [u.escolaId, aluno, comMulta, u.id, quantas])).map((r) => r.id);
    const adiantadas = async (quantas) => (await dono(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, mes_referencia, criado_por)
      SELECT $1, $2, $3, 'Mês adiantado ' || n, 1000, '${ANO + 1}-12-31', '${ANO + 1}-06-01', $4 FROM generate_series(1, $5::int) n RETURNING id`, [u.escolaId, aluno, rubricas[0], u.id, quantas])).map((r) => r.id);
    const erros = (r) => r.filter((x) => x.status === 'rejected').map((x) => x.reason);
    const documentos = () => dono('SELECT sequencia, pagamento_id FROM fiscal_documentos WHERE escola_id = $1 ORDER BY sequencia', [u.escolaId]);
    const seguidos = (docs) => docs.map((d) => d.sequencia - docs[0].sequencia);

    it('cada pagamento sai com a sua factura, com números seguidos e um recibo para cada', async () => {
      const r = await Promise.allSettled((await cobrancas(PAGAMENTOS)).map((c) => pagar([c])));
      expect(erros(r)).toEqual([]);
      const docs = await documentos();
      expect(docs).toHaveLength(PAGAMENTOS);
      expect(seguidos(docs)).toEqual(docs.map((_, i) => i));
      expect(new Set(r.map((x) => x.value.facturas[0].numero)).size).toBe(PAGAMENTOS);
      expect(new Set(r.map((x) => x.value.numero)).size).toBe(PAGAMENTOS);
    });

    it('a mesma cobrança paga por vários ao mesmo tempo: um pagamento e uma factura', async () => {
      const [c] = await cobrancas(1);
      const antes = (await documentos()).length;
      const r = await Promise.allSettled(Array.from({ length: 10 }, () => pagar([c])));
      expect(erros(r).map((e) => e.codigo)).toEqual(Array(9).fill('CONFLITO'));
      expect(await documentos()).toHaveLength(antes + 1);
      expect((await dono('SELECT count(*)::int AS n FROM pagamento_itens WHERE cobranca_id = $1', [c]))[0].n).toBe(1);
    });

    it('com o director a gravar os dados fiscais, o estabelecimento e as rubricas ao mesmo tempo, ninguém se trava', async () => {
      const [d] = await dono('SELECT * FROM fiscal_escolas WHERE escola_id = $1', [u.escolaId]);
      const dados = { nif: d.nif, nomeFiscal: d.nome_fiscal, moradaFiscal: d.morada_fiscal, regimeIva: 'geral', codigoActividade: '85200', adesaoAgtEm: '2026-01-01' };
      const [x, y] = [await cobrancas(20, rubricas[0]), await cobrancas(20, rubricas[1])];
      const tratamentos = [['TB', 'taxa_normal'], ['TB', 'isento_livros']];
      const director = (i) => naEscola(async (l) => {
        const casos = casosDeUsoFacturacao(l);
        await casos.gravar.executar(u, { ...dados, moradaFiscal: `Rua Inventada, ${i}` });
        await casos.actualizarEstabelecimento.executar(u, estabelecimento.id, { morada: `Rua Inventada, ${i}` });
        const [tipoOperacao, tratamentoIva] = tratamentos[i % 2];
        await casos.gravarRubricas.executar(u, rubricas.map((id) => ({ id, tipoOperacao, tratamentoIva })));
      });
      const r = await Promise.allSettled([
        ...x.map((c, i) => pagar(i % 2 ? [c, y[i]] : [y[i], c])),
        ...(await atrasadas(10)).map((c) => pagar([c])),
        ...Array.from({ length: 10 }, (_, i) => director(i)),
      ]);
      expect(erros(r).map((e) => e.message)).toEqual([]);
      expect(await dono(`SELECT count(*)::int AS n FROM fiscal_linhas WHERE escola_id = $1 AND codigo LIKE '%-MULTA'`, [u.escolaId])).toEqual([{ n: 10 }]);
      const docs = await documentos();
      expect(seguidos(docs)).toEqual(docs.map((_, i) => i));
    });

    // Daqui para baixo há duas séries: a ordem em que se bloqueiam é sempre a mesma (Numeracao)
    const porSerie = () => dono(`SELECT tipo, count(*)::int AS n, max(sequencia) - min(sequencia) + 1 AS seguidos FROM fiscal_documentos WHERE escola_id = $1 GROUP BY tipo, serie_id`, [u.escolaId]);

    it('com meses adiantados e do próprio mês misturados, saem as duas facturas de cada pagamento, sem saltos', async () => {
      await naEscola((l) => casosDeUsoFacturacao(l).registarSerie.executar(u, { estabelecimentoId: estabelecimento.id, tipo: 'FA', ano: ANO, codigo: 'FAA3', ultimo: 1000 }));
      const [x, y, z] = [await cobrancas(20), await adiantadas(20), await adiantadas(10)];
      const r = await Promise.allSettled([...x.map((c, i) => pagar(i % 2 ? [c, y[i]] : [y[i], c])), ...z.map((c) => pagar([c]))]);
      expect(erros(r).map((e) => e.message)).toEqual([]);
      expect(r.slice(0, 20).every((d) => d.value.facturas.map((f) => f.numero.slice(0, 2)).join() === 'FR,FA')).toBe(true);
      const series = await porSerie();
      expect(series.find((s) => s.tipo === 'FA')).toMatchObject({ n: 30 });
      for (const s of series) expect(s.seguidos).toBe(s.n);
    });

    it('um pagamento por facturar facturado por três ao mesmo tempo só sai uma vez, com outros pagamentos pelo meio', async () => {
      const verificacao = (problemas) => dono(`INSERT INTO fiscal_verificacoes (escola_id, documentos, total_problemas, problemas, pontas) VALUES ($1, 0, $2, '[]', '[]')`, [u.escolaId, problemas]);
      await verificacao(1); // a emissão pára
      const [x, y] = [await cobrancas(8), await adiantadas(8)];
      const parados = [];
      for (const [i, c] of x.entries()) parados.push(await pagar([c, y[i]]));
      expect(parados.every((d) => d.sem_factura)).toBe(true);
      await verificacao(0);
      const antes = (await porSerie()).reduce((s, d) => s + d.n, 0);
      const facturar = (d) => naEscola((l) => casosDeUsoFacturacao(l).facturarPagamento.executar(u, { pagamentoId: d.id }));
      const novos = await cobrancas(10);
      const r = await Promise.allSettled([...parados, ...parados, ...parados].map(facturar).concat(novos.map((c) => pagar([c]))));
      expect(r.filter((d) => d.status === 'fulfilled')).toHaveLength(8 + 10);
      expect(new Set(erros(r).map((e) => e.codigo))).toEqual(new Set(['NAO_ENCONTRADO']));
      const series = await porSerie();
      expect(series.reduce((s, d) => s + d.n, 0)).toBe(antes + 16 + 10);
      for (const s of series) expect(s.seguidos).toBe(s.n);
    });
  });
}
