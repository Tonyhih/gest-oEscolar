import { generateKeyPairSync } from 'node:crypto';
import { it, expect, beforeAll, afterAll, describe } from 'vitest';
import { casosDeUsoFinancas } from '../../src/aplicacao/financas/index.js';
import { casosDeUsoFacturacao, verificarFacturas } from '../../src/aplicacao/facturacao/index.js';
import { criarEnviador, ligacoesAgt } from '../../src/aplicacao/facturacao/envio/index.js';
import { casosDeUsoImpressao } from '../../src/aplicacao/facturacao/impressao/index.js';
import { ProgramaFiscal } from '../../src/dominio/facturacao/index.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 8: três enviadores a trabalhar ao mesmo tempo que se emite e se troca a chave, com a rede a
// falhar. Precisa de um PostgreSQL verdadeiro. Corre a partir de ligacao-postgres.test.js, na escola B, com um NIF só seu. A AGT
// é a simulada e as chaves são de ensaio.

const ANO = Number(hojeEmAngola().slice(0, 4));
const FACTURAS = Number(process.env.TESTE_ENVIOS_FACTURAS ?? 150);
const NIF = '5000000088';

/** @param {() => { escolaB: string, criarBd: (poolMax: number) => any, comoDono: (fn: (c: any) => Promise<any>) => Promise<any> }} preparar */
export function casosDosEnvios(preparar) {
  describe('Vários enviadores ao mesmo tempo', () => {
    let p, bd, u, aluno, rubrica, estabelecimento, cofre, agt, ligacoes;
    const registos = [];
    // Os testes anteriores deixam nesta base uma factura alterada de propósito e uma chave de outro cofre: o enviador dá por elas
    const deOutrosTestes = /FRA3\/7 foi alterada|guardada noutro cofre/;
    // A chave mudou entre assinar a pergunta e a AGT a conferir: volta-se a perguntar com a nova
    const perguntaComAChaveDeHaPouco = /não aceitou a pergunta sobre um envio \(E40\)/;
    const recebidas = new Map(); // a assinatura com que a AGT recebeu cada factura da primeira vez
    const dono = (sql, v) => p.comoDono(async (c) => (await c.query(sql, v)).rows);
    const naEscola = (fn) => comContexto(bd, ContextoEscola.daEscola(u.escolaId), fn);
    const enviador = () => criarEnviador({ bd, cofre, ligacoes, registo: { log() {}, warn: (t) => registos.push(t), error: (t) => registos.push(t) } });
    const guardar = () => naEscola((l) => casosDeUsoFacturacao(l, { cofre }).guardarChave.executar(u, {
      chave: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
    const documentos = () => dono('SELECT id, numero, estado, assinatura FROM fiscal_documentos WHERE emissor_nif = $1 ORDER BY sequencia', [NIF]);
    const pagar = async (quantos) => {
      const ids = (await dono(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
        SELECT $1, $2, $3, 'Material ' || n, 1000 + n, '${ANO + 1}-12-31', $4 FROM generate_series(1, $5::int) n RETURNING id`, [u.escolaId, aluno, rubrica, u.id, quantos])).map((r) => r.id);
      // Oito caixas a cobrar
      await Promise.all(Array.from({ length: 8 }, async () => {
        while (ids.length) { const c = ids.pop(); await naEscola((l) => casosDeUsoFinancas(l).registarPagamento.executar(u, { alunoId: aluno, cobrancas: [c], metodo: 'numerario', estabelecimento })); }
      }));
    };
    // As esperas entre tentativas são de segundos: aqui corta-se-lhes o tempo, sem tocar nas reservas de quem está a trabalhar
    const cortarEsperas = () => dono(`UPDATE fiscal_envios SET proxima_em = now() - interval '1 second' WHERE terminado_em IS NULL AND proxima_em > now()
      AND id IN (SELECT id FROM fiscal_envios WHERE terminado_em IS NULL FOR UPDATE SKIP LOCKED)`);

    /**
     * Acaba de pedir as séries que ficaram a meio quando a rede falhou. Os enviadores pedem-nas uma a uma e só voltam a isso ao
     * fim de um minuto: as facturas podem acabar antes. Os testes de baixo precisam da das notas de crédito e das de contingência.
     */
    const acabarDePedirSeries = async () => {
      for (let i = 0, faltam = 1; faltam; i++) {
        expect(i, 'séries por pedir').toBeLessThan(20);
        await dono('UPDATE fiscal_pedidos_series SET proxima_em = now() WHERE nif = $1 AND terminado_em IS NULL', [NIF]);
        await Promise.all([enviador(), enviador(), enviador()].map((e) => e.tratarDasSeries()));
        [{ n: faltam }] = await dono('SELECT count(*)::int AS n FROM fiscal_pedidos_series WHERE nif = $1 AND terminado_em IS NULL', [NIF]);
      }
    };

    beforeAll(async () => {
      p = preparar();
      const id = p.escolaB;
      bd = p.criarBd(30);
      cofre = new CofreAberto(generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey);
      // A chave muda quatro vezes com pedidos pelo caminho: aqui a AGT aceita as facturas assinadas com a anterior. O que
      // acontece se ela não aceitar está nos testes de integração
      const [simulada] = ligacoesAgt({ programa: new ProgramaFiscal({ nome: 'Ensaio', validacao: '0' }), chaveDoPrograma: await ChavePrivada.gerar(), bd,
        simulada: { regras: { aceitaChaveAnterior: true } } }).values();
      agt = simulada;
      ligacoes = new Map([['testes', agt]]);
      u = { id: (await dono(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id]))[0].id, perfil: 'director', escolaId: id };
      aluno = (await dono('SELECT aluno_id AS id FROM aluno_encarregados WHERE escola_id = $1 LIMIT 1', [id]))[0].id;
      await dono('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
      await dono(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em, ambiente)
        VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 8', 'geral', '85200', '2026-01-01', 'testes')
        ON CONFLICT (escola_id) DO UPDATE SET nif = EXCLUDED.nif, ambiente = 'testes'`, [id, NIF]);
      estabelecimento = (await dono(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Envios', 'Rua Inventada, 8', '88') RETURNING id`, [id]))[0].id;
      await naEscola((l) => casosDeUsoFacturacao(l).registarSerie.executar(u, { estabelecimentoId: estabelecimento, tipo: 'FR', ano: ANO, codigo: 'FRENV', ultimo: 100000 }));
      rubrica = (await dono(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, tipo_operacao, tratamento_iva)
        VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Envios', 'outro', 1000, 'TB', 'taxa_normal') RETURNING id`, [id]))[0].id;
      await guardar();
    });
    afterAll(async () => { await bd?.fechar(); });

    it('cada factura chega à AGT com um só resultado, por mais que a rede falhe e a chave mude', async () => {
      const sorte = (() => { let s = 7; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; })(); // sempre a mesma sequência
      const original = agt.pedir.bind(agt);
      let falhas = 0;
      let porAcabar = true;
      agt.pedir = async (servico, corpo) => {
        const azar = sorte();
        if (porAcabar && azar < 0.15) { falhas += 1; throw new Error('a rede caiu à ida'); }
        const r = await original(servico, corpo);
        if (servico === 'registarFactura') for (const d of JSON.parse(corpo).documents) if (!recebidas.has(d.documentNo)) recebidas.set(d.documentNo, d.jwsDocumentSignature);
        if (porAcabar && azar > 0.85) { falhas += 1; throw new Error('a rede caiu à volta'); }
        return r;
      };
      const parar = new AbortController();
      const aCorrer = [enviador(), enviador(), enviador()].map((e) => e.correr(parar.signal, { pausa: 5 }));
      const cortar = setInterval(() => { cortarEsperas().catch(() => {}); }, 40);
      try {
        await Promise.all([pagar(FACTURAS), (async () => { for (let i = 0; i < 4; i++) { await new Promise((r) => { setTimeout(r, 250); }); await guardar(); } })()]);
        porAcabar = false;
        await expect.poll(async () => (await documentos()).filter((d) => d.estado !== 'valido').length, { timeout: 60000, interval: 100 }).toBe(0);
      } finally {
        clearInterval(cortar);
        parar.abort();
        await Promise.all(aCorrer);
      }
      await acabarDePedirSeries();
      const docs = await documentos();
      expect(docs).toHaveLength(FACTURAS);
      expect(falhas).toBeGreaterThan(0);
      expect(registos.filter((t) => !deOutrosTestes.test(t) && !perguntaComAChaveDeHaPouco.test(t))).toEqual([]); // nem bloqueios cruzados, nem facturas às voltas
      expect(recebidas.size).toBeGreaterThanOrEqual(FACTURAS);
      // O que está guardado é o que a AGT recebeu: ninguém assinou outra vez uma factura que ela já tinha
      expect(docs.filter((d) => recebidas.get(d.numero) !== d.assinatura)).toEqual([]);
      const decisoes = await dono(`SELECT count(*)::int AS n, count(DISTINCT x.documento_id)::int AS docs FROM fiscal_envio_documentos x JOIN fiscal_documentos d ON d.id = x.documento_id
        WHERE d.emissor_nif = $1 AND x.resultado = 'valido'`, [NIF]);
      expect(decisoes).toEqual([{ n: FACTURAS, docs: FACTURAS }]);
      expect((await naEscola((l) => verificarFacturas(l).executar(u.escolaId))).problemas).toEqual([]);
    });

    it('a mesma factura impressa em quatro sítios ao mesmo tempo tem um só original (entrega 10)', async () => {
      for (const { id } of (await documentos()).slice(0, 3)) {
        await Promise.all(Array.from({ length: 4 }, () => naEscola((l) => casosDeUsoImpressao(l).imprimir.executar(u, { documentoId: id, formato: 'talao' }))));
        const l = await dono('SELECT ordem, complementos IS NOT NULL AS original FROM fiscal_impressoes WHERE documento_id = $1 ORDER BY ordem', [id]);
        expect(l).toEqual([1, 2, 3, 4].map((ordem) => ({ ordem, original: ordem === 1 })));
      }
    });

    describe('Anular e corrigir com os enviadores a trabalhar (entrega 11)', () => {
      const totais = (id) => dono(`SELECT count(*)::int AS notas, coalesce(sum(total), 0)::float8 AS total FROM fiscal_documentos WHERE referencia_documento_id = $1 AND estado <> 'rejeitado'`, [id]).then((r) => r[0]);
      /** O que aconteceu a cada pedido: 'feito' ou a mensagem da recusa. */
      const todos = (pedidos) => Promise.all(pedidos.map((fn) => naEscola(fn).then(() => 'feito', (e) => e.message)));
      const anular = (id) => (l) => casosDeUsoFinancas(l).anularPagamento.executar(u, { id, motivo: 'Em duplicado' });
      const devolver = (facturaId, valor) => (l) => casosDeUsoFacturacao(l).passarNota.executar(u, { facturaId, motivo: 'Em parte', linhas: [{ ordem: 1, valor }] });
      const comEnviadores = async (fn) => {
        const parar = new AbortController();
        const aCorrer = [enviador(), enviador()].map((e) => e.correr(parar.signal, { pausa: 5 }));
        const cortar = setInterval(() => { cortarEsperas().catch(() => {}); }, 40);
        try {
          await fn();
          await expect.poll(async () => (await documentos()).filter((d) => !['valido', 'anulado', 'rejeitado'].includes(d.estado)).length, { timeout: 60000, interval: 100 }).toBe(0);
        } finally { clearInterval(cortar); parar.abort(); await Promise.all(aCorrer); }
      };
      let livres;
      beforeAll(async () => {
        // A série das notas de crédito pediram-na os próprios enviadores, no teste de cima
        expect(await dono(`SELECT count(*)::int AS n FROM fiscal_series WHERE nif = $1 AND tipo = 'NC' AND ano = $2 AND estabelecimento_id = $3 AND NOT contingencia AND estado <> 'F'`, [NIF, ANO, estabelecimento])).toEqual([{ n: 1 }]);
        livres = await dono(`SELECT id, pagamento_id, total::float8 AS total FROM fiscal_documentos WHERE emissor_nif = $1 AND tipo = 'FR' AND estado = 'valido' ORDER BY sequencia DESC`, [NIF]);
        registos.length = 0;
      });

      it('anular o mesmo pagamento cinco vezes ao mesmo tempo dá uma só nota de crédito', async () => {
        const f = livres.pop();
        const r = await todos(Array.from({ length: 5 }, () => anular(f.pagamento_id)));
        expect(r.filter((x) => x === 'feito')).toHaveLength(1);
        expect(await totais(f.id)).toEqual({ notas: 1, total: f.total });
      });

      it('dez devoluções de 30% ao mesmo tempo param em três, e nunca passam o valor da factura', async () => {
        const f = livres.pop();
        const parte = Math.floor(f.total * 0.3);
        const r = await todos(Array.from({ length: 10 }, () => devolver(f.id, parte)));
        expect(r.filter((x) => x === 'feito')).toHaveLength(3);
        expect(new Set(r.filter((x) => x !== 'feito'))).toEqual(new Set([expect.stringMatching(/mais do que a linha/)]));
        expect(await totais(f.id)).toEqual({ notas: 3, total: parte * 3 });
      });

      it('com vinte anulações e vinte devoluções pelo meio dos envios, tudo chega ao fim sem bloqueios cruzados', async () => {
        const [paraAnular, paraDevolver] = [livres.splice(0, 20), livres.splice(0, 20)];
        await comEnviadores(async () => {
          const r = await todos([...paraAnular.map((f) => anular(f.pagamento_id)), ...paraDevolver.map((f) => devolver(f.id, 100)), ...paraDevolver.map((f) => anular(f.pagamento_id))]);
          // Na mesma factura, a devolução e a anulação chegam ao mesmo tempo: ganha uma
          expect(r.filter((x) => x === 'feito')).toHaveLength(40);
          expect(r.filter((x) => /deadlock/i.test(x))).toEqual([]);
        });
        const estados = await dono(`SELECT f.estado, n.natureza, n.estado AS nota, count(*)::int AS n FROM fiscal_documentos f JOIN fiscal_documentos n ON n.referencia_documento_id = f.id
          WHERE f.id = ANY($1::uuid[]) GROUP BY 1, 2, 3`, [[...paraAnular, ...paraDevolver].map((f) => f.id)]);
        for (const e of estados) expect([e.estado, e.nota]).toEqual([e.natureza === 'anulacao' ? 'anulado' : 'valido', 'valido']);
        expect(estados.reduce((s, e) => s + e.n, 0)).toBe(40);
        expect(registos.filter((t) => !deOutrosTestes.test(t) && !perguntaComAChaveDeHaPouco.test(t))).toEqual([]);
        // Os números das notas saíram sem saltos, e a cadeia bate certo
        const [{ n, maior }] = await dono(`SELECT count(*)::int AS n, max(sequencia) AS maior FROM fiscal_documentos WHERE emissor_nif = $1 AND tipo = 'NC'`, [NIF]);
        expect(n).toBe(maior);
        expect((await naEscola((l) => verificarFacturas(l).executar(u.escolaId))).problemas).toEqual([]);
      });

      it('substituir a mesma factura rejeitada quatro vezes ao mesmo tempo dá uma só no lugar dela', async () => {
        agt.ordens.rejeitar('E99');
        await comEnviadores(() => pagar(1));
        const [{ id }] = await dono(`SELECT id FROM fiscal_documentos WHERE emissor_nif = $1 AND estado = 'rejeitado'`, [NIF]);
        await comEnviadores(async () => {
          const r = await todos(Array.from({ length: 4 }, () => (l) => casosDeUsoFacturacao(l).substituir.executar(u, { documentoId: id })));
          expect(r.filter((x) => x === 'feito')).toHaveLength(1);
          expect(r.filter((x) => x !== 'feito' && !/já foi substituído/.test(x))).toEqual([]);
        });
        expect(await dono('SELECT estado FROM fiscal_documentos WHERE corrige_documento_id = $1', [id])).toEqual([{ estado: 'valido' }]);
      });

      it('três enviadores a pedir séries ao mesmo tempo: uma de cada, e nenhum pedido repetido (entrega 12)', async () => {
        const usos = await dono(`SELECT count(*)::int AS n FROM fiscal_series WHERE nif = $1 AND estado <> 'F' AND NOT formacao
          GROUP BY estabelecimento_id, tipo, ano, contingencia, recuperacao`, [NIF]);
        expect(usos.length).toBeGreaterThanOrEqual(5);
        expect(usos.every((x) => x.n === 1)).toBe(true);
        // Todas foram pedidas, menos a que a escola já tinha registado à mão
        const pedidos = await dono('SELECT count(*)::int AS n, count(DISTINCT serie_id)::int AS series FROM fiscal_pedidos_series WHERE nif = $1 AND terminado_em IS NOT NULL', [NIF]);
        expect(pedidos).toEqual([{ n: usos.length - 1, series: usos.length - 1 }]); // a rede falhou a meio de alguns: repetiu-se o mesmo pedido, não outro
      });

      it('a AGT cai e volta com oito caixas a cobrar: uma só contingência, sem saltos nem bloqueios, e chega tudo (entrega 12)', async () => {
        registos.length = 0;
        const antes = (await documentos()).length;
        const voltar = agt.ordens.cairTudo();
        await pagar(1);
        for (let i = 0; i < 2; i++) { await enviador().assinar(); await enviador().enviar(); }
        // Passaram duas horas desde a última entrega
        await p.comoDono(async (c) => {
          await c.query('ALTER TABLE fiscal_envios DISABLE TRIGGER USER');
          await c.query(`UPDATE fiscal_envios SET criado_em = criado_em - interval '2 hours' WHERE nif = $1 AND estado = 'por_entregar'`, [NIF]);
          await c.query('ALTER TABLE fiscal_envios ENABLE TRIGGER USER');
          await c.query(`UPDATE fiscal_comunicacao SET ultima_entrega_em = ultima_entrega_em - interval '2 hours' WHERE nif = $1`, [NIF]);
        });
        await pagar(40);
        const contar = (onde) => dono(`SELECT count(*)::int AS n FROM fiscal_documentos WHERE emissor_nif = $1 AND ${onde}`, [NIF]).then((r) => r[0].n);
        expect(await contar('contingencia')).toBe(40);
        expect(await dono('SELECT fim FROM fiscal_contingencias WHERE nif = $1', [NIF])).toEqual([{ fim: null }]);

        await comEnviadores(async () => { await Promise.all([pagar(40), (async () => { await new Promise((r) => { setTimeout(r, 150); }); voltar(); })()]); });
        expect((await documentos()).length).toBe(antes + 81);
        await pagar(1);
        await comEnviadores(async () => {});
        expect(await dono('SELECT count(*)::int AS n FROM fiscal_contingencias WHERE nif = $1 AND fim IS NULL', [NIF])).toEqual([{ n: 0 }]);
        expect(await dono('SELECT count(*)::int AS n FROM fiscal_contingencias WHERE nif = $1', [NIF])).toEqual([{ n: 1 }]);
        expect((await dono('SELECT contingencia FROM fiscal_documentos WHERE emissor_nif = $1 ORDER BY emitido_em DESC LIMIT 1', [NIF]))[0].contingencia).toBe(false);
        const saltos = await dono(`SELECT serie_id FROM fiscal_documentos WHERE emissor_nif = $1 GROUP BY serie_id HAVING count(*) <> max(sequencia)`, [NIF]);
        expect(saltos).toEqual([]);
        expect(registos.filter((t) => /deadlock|bloqueio cruzado/i.test(t))).toEqual([]);
        expect((await naEscola((l) => verificarFacturas(l).executar(u.escolaId))).problemas).toEqual([]);
      });

      it('os meses adiantados que começam: três enviadores, o director, devoluções e anulações ao mesmo tempo, e cada mês sai uma vez', async () => {
        registos.length = 0;
        const [m1, m2] = [`${ANO + 1}-05-01`, `${ANO + 1}-06-01`];
        const ids = (await dono(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, mes_referencia, criado_por)
          SELECT $1, $2, $3, 'Mês ' || n, 1000, '${ANO + 1}-12-31', CASE WHEN n % 2 = 0 THEN $5::date ELSE $6::date END, $4 FROM generate_series(1, 60) n RETURNING id, mes_referencia::text AS mes`,
        [u.escolaId, aluno, rubrica, u.id, m1, m2]));
        const doMes = (m) => ids.filter((x) => x.mes === m).map((x) => x.id);
        const pares = doMes(m1).map((c, i) => [c, doMes(m2)[i]]);
        await comEnviadores(() => Promise.all(pares.map((cobrancas) => naEscola((l) => casosDeUsoFinancas(l).registarPagamento.executar(u, { alunoId: aluno, cobrancas, metodo: 'numerario', estabelecimento })))));
        const adiantadas = await dono(`SELECT id, pagamento_id FROM fiscal_documentos WHERE emissor_nif = $1 AND tipo = 'FA' ORDER BY sequencia`, [NIF]);
        expect(adiantadas).toHaveLength(30);
        // O tempo passa: aqui, em vez do relógio, mudam-se os meses das cobranças para dois que já começaram
        await dono(`UPDATE cobrancas SET mes_referencia = CASE WHEN mes_referencia = $2 THEN '2026-01-01'::date ELSE '2026-02-01'::date END WHERE id = ANY($1::uuid[])`, [ids.map((x) => x.id), m1]);
        await comEnviadores(async () => {
          const r = await todos([
            ...adiantadas.map((f) => (l) => casosDeUsoFacturacao(l).facturarMeses.executar(u, f.id)),
            ...adiantadas.slice(0, 5).map((f) => anular(f.pagamento_id)), ...adiantadas.slice(5, 10).map((f) => devolver(f.id, 300)),
          ].concat([1, 2, 3].map(() => async () => { await enviador().facturarMeses(); })));
          expect(r.filter((x) => /deadlock|duplicate/i.test(x))).toEqual([]);
          await enviador().facturarMeses();
        });
        const meses = await dono(`SELECT f.id, p.estado, f.total::float8 AS total,
            (SELECT count(*)::int FROM fiscal_documentos d WHERE d.adiantamento_documento_id = f.id AND d.tipo = 'FR') AS facturas,
            (SELECT count(DISTINCT mes)::int FROM fiscal_documentos d WHERE d.adiantamento_documento_id = f.id AND d.tipo = 'FR') AS distintos,
            (SELECT coalesce(sum(d.total), 0)::float8 FROM fiscal_documentos d WHERE d.adiantamento_documento_id = f.id AND d.tipo = 'FR') AS facturado,
            (SELECT coalesce(sum(n.total), 0)::float8 FROM fiscal_documentos n WHERE n.referencia_documento_id = f.id AND n.mes IS NOT NULL) AS abatido,
            (SELECT coalesce(sum(n.total), 0)::float8 FROM fiscal_documentos n WHERE n.referencia_documento_id = f.id) AS notas
          FROM fiscal_documentos f JOIN pagamentos p ON p.id = f.pagamento_id WHERE f.emissor_nif = $1 AND f.tipo = 'FA'`, [NIF]);
        for (const m of meses) {
          expect(m.facturas).toBe(m.distintos);
          expect(m.facturado).toBe(m.abatido);
          expect(m.notas).toBe(m.total); // tudo abatido, devolvido ou anulado, e nunca a mais
        }
        expect(meses.filter((m) => m.estado === 'valido' && m.facturas === 2).length).toBeGreaterThanOrEqual(20);
        expect(registos.filter((t) => /deadlock|bloqueio cruzado|duplicate/i.test(t))).toEqual([]);
        expect(await dono(`SELECT serie_id FROM fiscal_documentos WHERE emissor_nif = $1 GROUP BY serie_id HAVING count(*) <> max(sequencia)`, [NIF])).toEqual([]);
        expect((await naEscola((l) => verificarFacturas(l).executar(u.escolaId))).problemas).toEqual([]);
      });
    });
  });
}
