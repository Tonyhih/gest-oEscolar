import { it, expect, beforeAll, afterAll, describe } from 'vitest';
import { Numeracao, RegistarSerie } from '../../src/aplicacao/facturacao/index.js';
import { ClienteFiscal, DocumentoFiscal, LinhaFiscal } from '../../src/dominio/facturacao/index.js';
import { Dinheiro } from '../../src/dominio/partilhado/Dinheiro.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { ConsultasFacturacao, RepositorioFacturacao } from '../../src/repositorios/RepositorioFacturacao.js';
import { publicador } from '../../src/aplicacao/observadores/index.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 4: «50 emissões ao mesmo tempo saem sem saltos nem repetidos». Só um PostgreSQL
// verdadeiro o prova: são 50 ligações com 50 transacções abertas ao mesmo tempo (o PGlite tem uma só sessão).
// Corre a partir de ligacao-postgres.test.js, que monta o servidor, os papéis e as migrações.
//
// Enquanto não há tabela dos documentos (entrega 5), cada emissão grava o seu na tabela emissoes_de_teste, na mesma
// transacção. Ela não tem nenhum único de propósito: um número repetido tem de aparecer no teste, não ser recusado.

const ANO = Number(hojeEmAngola().slice(0, 4));
const EMISSOES = 50;
const NIF = { A: '5000000001', B: '5000000002' }; // inventados
const seguidos = (de, quantos) => Array.from({ length: quantos }, (_, i) => de + i);
const linhaDePropina = () => new LinhaFiscal({ codigo: 'r1', descricao: 'Propina', tipoOperacao: 'SE', precoBase: Dinheiro.kwanzas(45000),
  imposto: { taxa: 0, codigoIsencao: 'M21', mencao: 'Isento' } });

/** Ninguém passa enquanto não chegarem todos: garante que as transacções estão mesmo abertas ao mesmo tempo. */
function encontro(quantos) {
  let abrir;
  const aberto = new Promise((r) => { abrir = r; });
  let chegaram = 0;
  return () => { if (++chegaram === quantos) abrir(); return aberto; };
}

/**
 * @param {() => { escolaA: string, escolaB: string, criarBd: (poolMax: number) => any, comoDono: (fn: (c: any) => Promise<any>) => Promise<any>,
 *   comClienteDaApi: (fn: (c: any) => Promise<any>) => Promise<any>, terminarLigacao: (pid: number) => Promise<any> }} preparar
 */
export function casosDaNumeracao(preparar) {
  describe('Numeração das facturas com emissões ao mesmo tempo', () => {
    let p, bd;
    const escolas = {};

    beforeAll(async () => {
      p = preparar();
      bd = p.criarBd(EMISSOES);
      await p.comoDono(async (c) => {
        await c.query(`CREATE TABLE emissoes_de_teste (ordem bigserial, escola_id uuid, serie text, numero text, sequencia int, momento timestamptz)`);
        await c.query('GRANT ALL ON emissoes_de_teste, emissoes_de_teste_ordem_seq TO pjschool_app');
        for (const [letra, id] of [['A', p.escolaA], ['B', p.escolaB]]) {
          await c.query('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
          await c.query(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva)
            VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral')`, [id, NIF[letra]]);
          const { rows: [e] } = await c.query(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt)
            VALUES ($1, 'Sede', 'Rua Inventada, 1', '1') RETURNING id`, [id]);
          const { rows: [u] } = await c.query(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id]);
          escolas[letra] = { id, estabelecimentoId: e.id, director: { id: u.id, perfil: 'director', escolaId: id } };
        }
      });
    });
    afterAll(async () => {
      await bd?.fechar();
      await p?.comoDono((c) => c.query('DROP TABLE IF EXISTS emissoes_de_teste'));
    });

    const naEscola = (escola, fn) => comContexto(bd, ContextoEscola.daEscola(escola.id), (l) => fn(new RepositorioFacturacao(l, l.contexto, { publicador })));
    const abrirSerie = (escola, codigo, d = {}) => naEscola(escola, (repositorio) => new RegistarSerie({ repositorio, relogio: null })
      .executar(escola.director, { estabelecimentoId: escola.estabelecimentoId, tipo: 'FR', ano: ANO, codigo, ultimo: 1000, ...d }));

    /** Emite com o cliente de uma transacção aberta, como fará o registo do pagamento. */
    const emitirCom = (cliente, escola, { tipo = 'FR', depoisDeGravar = async () => {} } = {}) => {
      const uow = new ConsultasFacturacao(async (sql, v) => (await cliente.query(sql, v)).rows);
      return new Numeracao(uow).comNumero(escola.id, { tipo, estabelecimentoId: escola.estabelecimentoId }, async ({ serie, momento, data, escola: fiscais }) => {
        const doc = DocumentoFiscal.emitirFactura({ tipo, serie, data, escola: fiscais, cliente: new ClienteFiscal({ nome: 'Maria Exemplo' }), linhas: [linhaDePropina()] });
        await cliente.query('INSERT INTO emissoes_de_teste (escola_id, serie, numero, sequencia, momento) VALUES ($1, $2, $3, $4, $5)',
          [escola.id, serie.codigo, doc.numero, Number(doc.numero.split('/')[1]), momento]);
        await depoisDeGravar();
        return doc.numero;
      });
    };

    /** Várias emissões, cada uma na sua ligação; nenhuma pede número antes de estarem todas dentro da transacção. */
    const aoMesmoTempo = (pedidos) => {
      const chegar = encontro(pedidos.length);
      return Promise.allSettled(pedidos.map(({ escola, ...opcoes }) => naEscola(escola, (repo) => repo.transaccao(async (cliente) => {
        await cliente.query('SELECT 1');
        await chegar();
        return emitirCom(cliente, escola, opcoes);
      }))));
    };
    const emitidos = (serie) => p.comoDono(async (c) => (await c.query('SELECT sequencia, numero, momento FROM emissoes_de_teste WHERE serie = $1 ORDER BY sequencia', [serie])).rows);
    const naBase = (codigo) => p.comoDono(async (c) => (await c.query('SELECT proximo, estado, ultima_emissao_em FROM fiscal_series WHERE codigo = $1', [codigo])).rows[0]);

    it('50 emissões ao mesmo tempo na mesma série: do 1 ao 50, sem saltos nem repetidos', async () => {
      await abrirSerie(escolas.A, 'FRA1');
      const r = await aoMesmoTempo(Array.from({ length: EMISSOES }, () => ({ escola: escolas.A })));
      expect(r.filter((x) => x.status === 'rejected').map((x) => x.reason)).toEqual([]);
      const docs = await emitidos('FRA1');
      expect(docs.map((d) => d.sequencia)).toEqual(seguidos(1, EMISSOES));
      expect(docs[EMISSOES - 1].numero).toBe(`FR FRA1/${EMISSOES}`);
      // O que cada um recebeu é o que ficou gravado, e a hora acompanha o número
      expect(r.map((x) => x.value).sort()).toEqual(docs.map((d) => d.numero).sort());
      const horas = docs.map((d) => d.momento.getTime());
      expect(horas).toEqual([...horas].sort((a, b) => a - b));
      expect(await naBase('FRA1')).toEqual({ proximo: EMISSOES + 1, estado: 'U', ultima_emissao_em: docs[EMISSOES - 1].momento });
    });

    it('as que falham a meio, já com número, não deixam nenhum em falta', async () => {
      const falhar = async () => { throw new Error('caiu a meio'); };
      const r = await aoMesmoTempo(Array.from({ length: EMISSOES }, (_, i) => ({ escola: escolas.A, ...(i % 5 === 0 ? { depoisDeGravar: falhar } : {}) })));
      const falhadas = r.filter((x) => x.status === 'rejected');
      expect(falhadas.map((x) => x.reason.message)).toEqual(Array(10).fill('caiu a meio'));
      expect((await emitidos('FRA1')).map((d) => d.sequencia)).toEqual(seguidos(1, EMISSOES + 40));
      expect((await naBase('FRA1')).proximo).toBe(EMISSOES + 41);
    });

    it('se a ligação cair antes de confirmar, o número volta e sai no documento seguinte', async () => {
      const antes = (await naBase('FRA1')).proximo;
      await p.comClienteDaApi(async (c) => {
        c.on('error', () => {}); // a queda é de propósito
        await c.query(`SELECT set_config('app.escola_id', $1, false)`, [escolas.A.id]);
        const { rows: [{ pid }] } = await c.query('SELECT pg_backend_pid() AS pid');
        await c.query('BEGIN');
        expect(await emitirCom(c, escolas.A)).toBe(`FR FRA1/${antes}`);
        await p.terminarLigacao(pid);
        await expect(c.query('COMMIT')).rejects.toThrow();
      });
      const [r] = await aoMesmoTempo([{ escola: escolas.A }]);
      expect(r.value).toBe(`FR FRA1/${antes}`);
      expect((await emitidos('FRA1')).map((d) => d.sequencia)).toEqual(seguidos(1, antes));
    });

    it('duas escolas ao mesmo tempo: cada uma com a sua sequência', async () => {
      await abrirSerie(escolas.B, 'FRB1');
      const antes = (await naBase('FRA1')).proximo;
      const r = await aoMesmoTempo(Array.from({ length: EMISSOES }, (_, i) => ({ escola: i % 2 ? escolas.B : escolas.A })));
      expect(r.every((x) => x.status === 'fulfilled')).toBe(true);
      expect((await emitidos('FRA1')).map((d) => d.sequencia)).toEqual(seguidos(1, antes - 1 + 25));
      expect((await emitidos('FRB1')).map((d) => d.sequencia)).toEqual(seguidos(1, 25));
    });

    it('uma emissão demorada só faz esperar a sua série: outra série e outra escola seguem', async () => {
      await abrirSerie(escolas.A, 'FTA1', { tipo: 'FT' });
      const ordem = [];
      let acabar;
      const demora = new Promise((r) => { acabar = r; });
      let comNumero;
      const bloqueou = new Promise((r) => { comNumero = r; });
      const lenta = aoMesmoTempo([{ escola: escolas.A, depoisDeGravar: async () => { comNumero(); await demora; } }]).then(() => ordem.push('lenta'));
      await Promise.race([bloqueou, lenta]); // se a lenta falhar antes de ter número, o teste falha já
      const mesma = aoMesmoTempo([{ escola: escolas.A }]).then(() => ordem.push('mesma série'));
      try {
        const [[outraSerie], [outraEscola]] = await Promise.all([aoMesmoTempo([{ escola: escolas.A, tipo: 'FT' }]), aoMesmoTempo([{ escola: escolas.B }])]);
        expect([outraSerie.value, outraEscola.value]).toEqual(['FT FTA1/1', 'FR FRB1/26']);
        expect(ordem).toEqual([]);
      } finally { acabar(); }
      await Promise.all([lenta, mesma]);
      expect(ordem).toEqual(['lenta', 'mesma série']);
      const docs = await emitidos('FRA1');
      expect(docs.map((d) => d.sequencia)).toEqual(seguidos(1, docs.length));
    });

    it('no fim da série, só saem os números autorizados', async () => {
      await abrirSerie(escolas.A, 'NCA1', { tipo: 'NC', ultimo: 5 }); // outra série não interfere
      await p.comoDono((c) => c.query(`UPDATE fiscal_series SET estado = 'F' WHERE codigo = 'FTA1'`));
      await abrirSerie(escolas.A, 'FTA2', { tipo: 'FT', primeiro: 101, ultimo: 110 });
      const r = await aoMesmoTempo(Array.from({ length: EMISSOES }, () => ({ escola: escolas.A, tipo: 'FT' })));
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(10);
      for (const x of r.filter((y) => y.status === 'rejected')) expect(x.reason).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/Não há uma série aberta de FT/) });
      expect((await emitidos('FTA2')).map((d) => d.sequencia)).toEqual(seguidos(101, 10));
      expect(await naBase('FTA2')).toMatchObject({ proximo: 111, estado: 'F' });
    });

    it('com a seguinte já à espera, a série que acaba dá o lugar a ela no meio das 50: ninguém fica sem número', async () => {
      await abrirSerie(escolas.A, 'FTA3', { tipo: 'FT', ultimo: 11 });
      await aoMesmoTempo([{ escola: escolas.A, tipo: 'FT' }]);
      await abrirSerie(escolas.A, 'FTA4', { tipo: 'FT' });
      const r = await aoMesmoTempo(Array.from({ length: EMISSOES }, () => ({ escola: escolas.A, tipo: 'FT' })));
      expect(r.filter((x) => x.status === 'rejected').map((x) => x.reason)).toEqual([]);
      expect((await emitidos('FTA3')).map((d) => d.sequencia)).toEqual(seguidos(1, 11));
      expect((await emitidos('FTA4')).map((d) => d.sequencia)).toEqual(seguidos(1, 40));
      expect([await naBase('FTA3'), await naBase('FTA4')]).toMatchObject([{ estado: 'F' }, { estado: 'U', proximo: 41 }]);
    });

    it('duas escolas com o mesmo NIF a registar a mesma série ao mesmo tempo: só uma fica com ela', async () => {
      await p.comoDono((c) => c.query('UPDATE fiscal_escolas SET nif = $2 WHERE escola_id = $1', [escolas.B.id, NIF.A]));
      const r = await Promise.allSettled([escolas.A, escolas.B].map((e) => abrirSerie(e, 'RGIGUAL', { tipo: 'RG' })));
      expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(r.find((x) => x.status === 'rejected').reason).toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/já está registada com este NIF/) });
      // E a série que a escola B tinha com o NIF antigo deixou de servir
      const [emissao] = await aoMesmoTempo([{ escola: escolas.B }]);
      expect(emissao.reason).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/Não há uma série aberta de FR/) });
    });
  });
}
