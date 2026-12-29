import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { ConsultasFacturacao, RepositorioFacturacao } from '../../src/repositorios/RepositorioFacturacao.js';
import { Numeracao, RegistarSerie } from '../../src/aplicacao/facturacao/index.js';
import { publicador } from '../../src/aplicacao/observadores/index.js';
import { EstadoSerie } from '../../src/dominio/facturacao/index.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 4: guardar as séries, e «uma escola não vê nem usa a série de outra». A numeração com
// muitas emissões ao mesmo tempo prova-se num PostgreSQL verdadeiro (tests/bd/numeracao-concorrente.js). NIF inventados.

const ANO = Number(hojeEmAngola().slice(0, 4));
let ctx, a, b;

const naEscola = (escola, fn) => comContexto(ctx.bdApp, ContextoEscola.daEscola(escola.id), (l) => fn(new RepositorioFacturacao(l, l.contexto, { publicador }), l));
const registar = (escola, d = {}) => naEscola(escola, (repositorio) => new RegistarSerie({ repositorio, relogio: null })
  .executar(escola.director, { estabelecimentoId: escola.sede, tipo: 'FR', ano: ANO, codigo: 'FRA1', ultimo: 1000, ...d }));
/** Gasta um número como quem emite. */
const gastar = (escola, d = {}) => naEscola(escola, (repositorio) => repositorio.emTransaccao((uow) => new Numeracao(uow)
  .comNumero(d.escolaId ?? escola.id, { tipo: 'FR', estabelecimentoId: escola.sede, ...d }, async ({ serie, data }) => serie.atribuirNumero(serie.tipo, data))));
const linha = (codigo) => ctx.um('SELECT * FROM fiscal_series WHERE codigo = $1', [codigo]);

beforeAll(async () => {
  ctx = await criarContexto();
  const preparar = async (codigo, nif) => {
    const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
    await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva)
      VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral')`, [id, nif]);
    const estabelecimento = async (nome, codigoAgt) => (await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt)
      VALUES ($1, $2, 'Rua Inventada, 1', $3) RETURNING id`, [id, nome, codigoAgt])).id;
    const director = { id: (await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id])).id, perfil: 'director', escolaId: id };
    return { id, director, sede: await estabelecimento('Sede', '1'), anexo: await estabelecimento('Anexo', null) };
  };
  a = await preparar('LDA-101', '5000000001');
  b = await preparar('HBO-201', '5000000002');
}, 60000);

describe('Registar uma série', () => {
  it('guarda o que a AGT deu, com a resposta tal como veio, e fica na auditoria da escola', async () => {
    const resposta = { seriesCode: 'FRA1', authorizedQuantity: 1000 };
    const r = await registar(a, { resposta });
    expect(r).toEqual({ id: expect.any(String), codigo: 'FRA1', proximoNumero: 'FR FRA1/1' });
    expect(await linha('FRA1')).toMatchObject({ escola_id: a.id, nif: '5000000001', ambiente: 'simulado', tipo: 'FR', ano: ANO, contingencia: false,
      formacao: false, primeiro: 1, ultimo: 1000, proximo: 1, estado: 'A', ultima_emissao_em: null, resposta_agt: resposta, registada_por: a.director.id });
    expect(await ctx.um(`SELECT escola_id, depois FROM auditoria WHERE accao = 'registar_serie_fiscal'`))
      .toMatchObject({ escola_id: a.id, depois: { codigo: 'FRA1', tipo: 'FR', estabelecimento: 'Sede' } });
  });

  it('só há uma por fechar para o mesmo uso; contingência, formação, outro ano e outro tipo são outros usos', async () => {
    await expect(registar(a, { codigo: 'FRA2' })).rejects.toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/por fechar.*FRA1/) });
    await registar(a, { codigo: 'FRAC', contingencia: true });
    await registar(a, { codigo: 'FRAF', formacao: true });
    await registar(a, { codigo: 'FRAS', ano: ANO + 1 });
    await registar(a, { codigo: 'NCA1', tipo: 'NC' });
    await expect(registar(a, { codigo: 'NCA1', tipo: 'FT' })).rejects.toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/já está registada com este NIF/) });
  });

  it('recusa com o módulo desligado, sem dados fiscais e num estabelecimento sem código da AGT', async () => {
    await expect(registar(a, { codigo: 'RGA1', tipo: 'RG', estabelecimentoId: a.anexo })).rejects.toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/código da AGT/) });
    await ctx.um('UPDATE escolas SET facturacao_electronica = false WHERE id = $1', [a.id]);
    await expect(registar(a, { codigo: 'RGA1', tipo: 'RG' })).rejects.toMatchObject({ codigo: 'PROIBIDO' });
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [a.id]);
    expect(await linha('RGA1')).toBeUndefined();
  });
});

describe('Dar números', () => {
  it('segue a ordem e escolhe a série pelo uso: a normal nunca sai na de contingência nem na de formação', async () => {
    expect([await gastar(a), await gastar(a)]).toEqual(['FR FRA1/1', 'FR FRA1/2']);
    expect(await gastar(a, { contingencia: true })).toBe('FR FRAC/1');
    expect(await gastar(a, { formacao: true })).toBe('FR FRAF/1');
    expect(await gastar(a)).toBe('FR FRA1/3');
    expect(await linha('FRA1')).toMatchObject({ proximo: 4, estado: 'U', ultima_emissao_em: expect.any(Date) });
    await expect(gastar(a, { tipo: 'RG' })).rejects.toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/Não há uma série aberta de RG/) });
  });

  it('uma emissão que não gasta número, ou gasta dois, não fica gravada', async () => {
    const emitir = (fn) => naEscola(a, (r) => r.emTransaccao((uow) => new Numeracao(uow).comNumero(a.id, { tipo: 'FR', estabelecimentoId: a.sede }, fn)));
    await expect(emitir(async () => {})).rejects.toThrow(/gastou 0/);
    await expect(emitir(async ({ serie, data }) => { serie.atribuirNumero('FR', data); serie.atribuirNumero('FR', data); })).rejects.toThrow(/gastou 2/);
    expect((await linha('FRA1')).proximo).toBe(4);
  });

  it('com o relógio do servidor atrasado, pára e avisa, sem gastar número', async () => {
    const antes = await linha('FRA1');
    const atrasada = new Date(antes.ultima_emissao_em.getTime() - 1);
    await expect(naEscola(a, (r) => r.transaccao(async (cliente) => {
      const uow = new ConsultasFacturacao(async (sql, p) => (await cliente.query(sql, p)).rows);
      uow.agora = async () => atrasada;
      return new Numeracao(uow).comNumero(a.id, { tipo: 'FR', estabelecimentoId: a.sede }, async ({ serie, data }) => serie.atribuirNumero('FR', data));
    }))).rejects.toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/hora do servidor está atrasada/) });
    expect(await linha('FRA1')).toEqual(antes);
  });

  it('se a escola mudar de NIF, as séries do NIF antigo deixam de servir', async () => {
    const mudar = (nif) => ctx.um('UPDATE fiscal_escolas SET nif = $2 WHERE escola_id = $1', [a.id, nif]);
    await mudar('5000000009');
    await expect(gastar(a)).rejects.toMatchObject({ codigo: 'REGRA' });
    await mudar('5000000001');
    expect(await gastar(a)).toBe('FR FRA1/4');
  });
});

describe('Na base de dados, mesmo sem passar pela API', () => {
  const mudar = (codigo, set) => ctx.bd.query(`UPDATE fiscal_series SET ${set} WHERE codigo = $1`, [codigo]);

  it('o próximo número só avança de um em um e o que a AGT autorizou não muda', async () => {
    for (const set of ['proximo = proximo + 2, ultima_emissao_em = now()', 'proximo = proximo - 1', "proximo = proximo + 1, ultima_emissao_em = '2025-01-01'",
      'ultima_emissao_em = now()']) await expect(mudar('FRA1', set), set).rejects.toThrow(/um a um|anterior à|só muda com/);
    for (const set of ['ultimo = 5000', "codigo = 'OUTRO'", `ano = ${ANO + 1}`, "nif = '5000000009'", "ambiente = 'producao'", 'formacao = true', "resposta_agt = '{}'"]) {
      await expect(mudar('FRA1', set), set).rejects.toThrow(/não muda/);
    }
    await expect(ctx.bd.query(`DELETE FROM fiscal_series WHERE codigo = 'FRA1'`)).rejects.toThrow(/não se apaga/);
    expect((await linha('FRA1')).proximo).toBe(5);
  });

  it('as transições de estado são as do domínio (EstadoSerie)', async () => {
    const estados = ['A', 'U', 'F'];
    const dominio = [];
    for (const de of estados) {
      for (const metodo of ['usar', 'fechar']) {
        try { const para = EstadoSerie.de(de)[metodo]().valor; if (para !== de) dominio.push(`${de} → ${para}`); } catch { /* recusada */ }
      }
    }
    const NUMERO = 'proximo = proximo + 1, ultima_emissao_em = clock_timestamp()';
    const ate = { A: [], U: [`estado = 'U', ${NUMERO}`], F: ["estado = 'F'"] };
    const aceites = [];
    for (const de of estados) {
      for (const para of estados.filter((e) => e !== de)) {
        await ctx.bd.transaccao(async (tx) => {
          // A série do ano seguinte ainda não deu nenhum número
          for (const set of [...ate[de]]) await tx.query(`UPDATE fiscal_series SET ${set} WHERE codigo = 'FRAS'`);
          try {
            await tx.query(`UPDATE fiscal_series SET estado = '${para}'${para === 'U' ? `, ${NUMERO}` : ''} WHERE codigo = 'FRAS'`);
            aceites.push(`${de} → ${para}`);
          } catch (e) {
            if (!/Transição de estado inválida/.test(e.message)) throw e;
          }
          throw new Error('desfazer');
        }).catch((e) => { if (e.message !== 'desfazer') throw e; });
      }
    }
    expect(aceites.sort()).toEqual(dominio.sort());
    expect(aceites).toEqual(['A → F', 'A → U', 'U → F']);
  });

  it('uma série fechada não dá números, e pode abrir-se outra para o mesmo uso', async () => {
    await mudar('FRAC', "estado = 'F'");
    await expect(gastar(a, { contingencia: true })).rejects.toMatchObject({ codigo: 'REGRA' });
    await expect(mudar('FRAC', "estado = 'U', proximo = proximo + 1, ultima_emissao_em = now()")).rejects.toThrow(/Transição de estado inválida/);
    await registar(a, { codigo: 'FRAC2', contingencia: true });
    expect(await gastar(a, { contingencia: true })).toBe('FR FRAC2/1');
  });
});

describe('Uma escola não vê nem usa as séries de outra', () => {
  it('pelos casos de uso, a B não emite na série nem no estabelecimento da A', async () => {
    const antes = await linha('FRA1');
    await expect(gastar(b)).rejects.toMatchObject({ codigo: 'REGRA' }); // a B ainda não tem séries
    await expect(gastar(b, { estabelecimentoId: a.sede })).rejects.toMatchObject({ codigo: 'REGRA' });
    await expect(gastar(b, { escolaId: a.id, estabelecimentoId: a.sede })).rejects.toMatchObject({ codigo: 'REGRA' });
    await expect(registar(b, { codigo: 'FRB0', estabelecimentoId: a.sede })).rejects.toMatchObject({ codigo: 'NAO_ENCONTRADO' });
    expect(await linha('FRA1')).toEqual(antes);
  });

  it('com NIF diferentes, o mesmo código nas duas não choca e cada uma segue a sua ordem', async () => {
    await registar(b, { codigo: 'FRA1' });
    expect([await gastar(b), await gastar(a), await gastar(b)]).toEqual(['FR FRA1/1', 'FR FRA1/5', 'FR FRA1/2']);
  });

  it('com o mesmo NIF, a mesma série não entra nas duas; outra série entra', async () => {
    await ctx.um(`UPDATE fiscal_escolas SET nif = '5000000001' WHERE escola_id = $1`, [b.id]);
    await expect(registar(b, { codigo: 'NCA1', tipo: 'NC' })).rejects.toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/mais de uma escola/) });
    await registar(b, { codigo: 'NCB1', tipo: 'NC' });
    expect(await gastar(b, { tipo: 'NC' })).toBe('NC NCB1/1');
  });

  it('na base de dados, sem filtrar pela escola, a B não lê, não muda, não apaga e não cria séries da A', async () => {
    await naEscola(b, async (_r, l) => {
      expect((await l.query('SELECT DISTINCT escola_id FROM fiscal_series')).rows).toEqual([{ escola_id: b.id }]);
      expect((await l.query('SELECT id FROM fiscal_series WHERE escola_id = $1 FOR UPDATE', [a.id])).rows).toEqual([]);
      for (const sql of [`UPDATE fiscal_series SET estado = 'F' WHERE escola_id = $1`, 'DELETE FROM fiscal_series WHERE escola_id = $1']) {
        const r = await l.query(sql, [a.id]);
        expect(r.rowCount ?? r.affectedRows, sql).toBe(0);
      }
      const criar = (escola, estabelecimento) => l.query(`INSERT INTO fiscal_series (escola_id, estabelecimento_id, nif, ambiente, tipo, ano, codigo, primeiro, ultimo, proximo)
        VALUES ($1, $2, '5000000001', 'simulado', 'RG', ${ANO}, 'INTRUSA', 1, 10, 1)`, [escola, estabelecimento]);
      await expect(criar(a.id, a.sede)).rejects.toThrow(/row-level security/);
      await expect(criar(b.id, a.sede)).rejects.toThrow(/foreign key/);
    });
    await comContexto(ctx.bdApp, ContextoEscola.nenhum(), async (l) => expect((await l.query('SELECT 1 FROM fiscal_series')).rows).toEqual([]));
    expect(await linha('INTRUSA')).toBeUndefined();
  });
});
