import { generateKeyPairSync } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import jwt from 'jsonwebtoken';
import { criarContexto, A, B } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { casosDeUsoFacturacao, verificarFacturas } from '../../src/aplicacao/facturacao/index.js';
import { assinarDocumentos } from '../../src/aplicacao/facturacao/envio/index.js';
import { resumir } from '../../src/aplicacao/facturacao/resumir.js';
import { CadeiaFiscal } from '../../src/dominio/facturacao/index.js';
import { ConsultasIntegridadeFiscal } from '../../src/repositorios/RepositorioIntegridadeFiscal.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 7: o director guarda a chave da escola sem ela voltar a aparecer, e as facturas saem
// assinadas. As chaves são de ensaio e nascem em cada corrida; os NIF e os nomes são inventados. A assinatura e a troca da
// chave ao mesmo tempo provam-se num PostgreSQL verdadeiro (tests/bd/assinatura-concorrente.js).

const ANO = Number(hojeEmAngola().slice(0, 4));
const HOJE = new Date().toISOString().slice(0, 10);
const cofre = generateKeyPairSync('rsa', { modulusLength: 3072 });
const nova = () => { const p = generateKeyPairSync('rsa', { modulusLength: 2048 }); return { pem: p.privateKey.export({ type: 'pkcs8', format: 'pem' }), publica: p.publicKey }; };
const miolo = (pem) => pem.replace(/-----[A-Z ]+-----|\s/g, '');
const chaves = { a1: nova(), a2: nova(), b1: nova() };
let ctx, a, b;

const naEscola = (escola, fn) => comContexto(ctx.bdApp, ContextoEscola.daEscola(escola.id), fn);
const assinar = (escola, opcoes) => naEscola(escola, (l) => assinarDocumentos(l, { cofre: new CofreAberto(cofre.privateKey) }).executar(escola.id, opcoes));
const verificar = async (escola) => (await naEscola(escola, (l) => verificarFacturas(l).executar(escola.id))).problemas.map((p) => `${p.tipo} ${p.serie}/${p.de}`);
const guardar = (quem, chave) => ctx.como(quem).put('/facturacao/chave').send({ chave });
const dadosFiscais = async (quem = A.director) => (await ctx.como(quem).get('/facturacao/dados-fiscais')).body;
const documentos = (escola) => ctx.todos('SELECT * FROM fiscal_documentos WHERE escola_id = $1 ORDER BY emitido_em', [escola.id]);
const ambiente = (escola, valor) => ctx.um('UPDATE fiscal_escolas SET ambiente = $2 WHERE escola_id = $1', [escola.id, valor]);
const abrirSerie = (escola, codigo) => naEscola(escola, (l) => casosDeUsoFacturacao(l).registarSerie.executar(escola.director, { estabelecimentoId: escola.sede, tipo: 'FR', ano: ANO, codigo, ultimo: 1000 }));

let seguinte = 0;
async function pagar(escola, estado = 201) {
  const { id: rubrica } = await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, tipo_operacao, tratamento_iva)
    VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), $2, 'outro', 1500, 'TB', 'taxa_normal') RETURNING id`, [escola.id, `Rubrica ${++seguinte}`]);
  const { id } = await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
    VALUES ($1, $2, $3, 'Uniforme', 1500, $4, $5) RETURNING id`, [escola.id, escola.aluno, rubrica, HOJE, escola.director.id]);
  const r = await ctx.como(escola.secretaria).post(`/alunos/${escola.aluno}/pagamentos`).send({ cobrancas: [id], metodo: 'numerario' });
  expect(r.status, JSON.stringify(r.body)).toBe(estado);
  return r.body;
}
async function porFora(sql, p) {
  const tabelas = ['fiscal_documentos', 'fiscal_chaves'];
  for (const t of tabelas) await ctx.um(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
  try { await ctx.um(sql, p); } finally { for (const t of tabelas) await ctx.um(`ALTER TABLE ${t} ENABLE TRIGGER USER`); }
}

beforeAll(async () => {
  ctx = await criarContexto({ cofrePublico: cofre.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') });
  const preparar = async (codigo, nif, contas) => {
    const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
    const director = { id: (await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id])).id, perfil: 'director', escolaId: id };
    const { aluno } = await ctx.um('SELECT aluno_id AS aluno FROM aluno_encarregados WHERE escola_id = $1 ORDER BY aluno_id LIMIT 1', [id]);
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
    await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em)
      VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral', '85200', '2026-01-01')`, [id, nif]);
    const sede = (await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Sede', 'Rua Inventada, 1', '1') RETURNING id`, [id])).id;
    return { id, nif, director, secretaria: contas.secretaria, aluno, sede };
  };
  a = await preparar('LDA-101', '5000000001', A);
  b = await preparar('HBO-201', '5000000002', B);
}, 60000);

describe('Em ensaio, ninguém precisa da chave da AGT', () => {
  it('o ecrã não a pede e a API não a aceita', async () => {
    expect(await dadosFiscais()).not.toHaveProperty('chave');
    expect((await dadosFiscais()).emFalta).not.toContain('chave');
    const r = await guardar(A.director, chaves.a1.pem);
    expect([r.status, r.body.mensagem]).toEqual([422, expect.stringMatching(/em ensaio/)]);
    expect(await ctx.todos('SELECT 1 FROM fiscal_chaves')).toEqual([]);
  });

  it('as facturas saem por assinar, com a versão do programa, e o enviador assina-as com uma chave criada para isso', async () => {
    await abrirSerie(a, 'FRA1');
    for (let i = 0; i < 3; i++) await pagar(a);
    expect((await documentos(a)).map((d) => [d.estado, d.assinatura, d.versao_programa])).toEqual(Array(3).fill(['por_assinar', null, '1.0']));
    expect(await assinar(a, { limite: 2 })).toEqual({ assinados: 2, alterados: [], semChave: 0 });
    expect((await documentos(a)).map((d) => d.estado)).toEqual(['por_enviar', 'por_enviar', 'por_assinar']); // os mais antigos primeiro
    expect(await assinar(a)).toEqual({ assinados: 1, alterados: [], semChave: 0 });
    expect(await assinar(a)).toEqual({ assinados: 0, alterados: [], semChave: 0 });
    const chave = await ctx.todos('SELECT * FROM fiscal_chaves');
    expect(chave).toEqual([expect.objectContaining({ escola_id: a.id, nif: a.nif, ambiente: 'simulado', registada_por: null, fim: null })]);
    for (const d of await documentos(a)) {
      expect(d).toMatchObject({ chave_id: chave[0].id, assinado_em: expect.any(Date) });
      const publica = `-----BEGIN PUBLIC KEY-----\n${chave[0].publica}\n-----END PUBLIC KEY-----`;
      expect(jwt.verify(d.assinatura, publica, { algorithms: ['RS256'] })).toEqual({ documentNo: d.numero, taxRegistrationNumber: a.nif, documentType: 'FR', documentDate: d.data,
        customerTaxID: '999999999', customerCountry: 'AO', companyName: d.cliente_nome, documentTotals: { taxPayable: d.imposto, netTotal: d.liquido, grossTotal: d.total } });
    }
    expect(await verificar(a)).toEqual([]);
  });
});

describe('A sério, o director guarda a chave da AGT', () => {
  it('enquanto falta, o ecrã di-lo e não sai nenhuma factura', async () => {
    await ambiente(a, 'testes');
    await ambiente(b, 'testes');
    expect(await dadosFiscais()).toMatchObject({ emFalta: expect.arrayContaining(['chave']), chave: { podeGuardar: true, emVigor: null } });
    await abrirSerie(a, 'FRT1');
    const antes = (await documentos(a)).length;
    expect((await pagar(a, 422)).mensagem).toMatch(/falta a chave da AGT/);
    expect(await documentos(a)).toHaveLength(antes);
    expect(await ctx.um(`SELECT proximo FROM fiscal_series WHERE codigo = 'FRT1'`)).toEqual({ proximo: 1 }); // nem se gastou o número
  });

  it('só o director, e só uma chave que sirva', async () => {
    for (const quem of [A.secretaria, A.subAdministrativo, A.subPedagogico]) expect((await guardar(quem, chaves.a1.pem)).status, quem).toBe(403);
    expect((await guardar(A.director, '')).status).toBe(400);
    expect((await guardar(A.director, 'x'.repeat(20001))).status).toBe(400);
    const cortada = await guardar(A.director, chaves.a1.pem.slice(0, 700));
    expect(cortada.status).toBe(422);
    expect(JSON.stringify(cortada.body)).not.toContain(miolo(chaves.a1.pem).slice(0, 20));
    expect(await ctx.todos(`SELECT 1 FROM fiscal_chaves WHERE ambiente = 'testes'`)).toEqual([]);
  });

  it('fica guardada e cifrada, e não volta a aparecer: nem na resposta, nem na base, nem na auditoria', async () => {
    const r = await ctx.como(A.director).put('/facturacao/chave').set('Idempotency-Key', 'guardar-a-chave-0001').send({ chave: chaves.a1.pem });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const director = (await ctx.um('SELECT nome FROM utilizadores WHERE id = $1', [a.director.id])).nome;
    expect(r.body.chave).toEqual({ podeGuardar: true, emVigor: { impressaoDigital: expect.stringMatching(/^[0-9a-f]{64}$/), inicio: expect.any(String), registadaPor: director } });
    expect(r.body.emFalta).not.toContain('chave');
    expect(await dadosFiscais()).toEqual(r.body);
    expect((await guardar(A.director, chaves.a1.pem)).status).toBe(409);

    // Procura pedaços da chave em todas as tabelas, em texto e em bytes
    const corpo = miolo(chaves.a1.pem);
    const bytes = Buffer.from(corpo, 'base64');
    const pedacos = [corpo.slice(60, 100), corpo.slice(800, 840), bytes.subarray(40, 70).toString('hex'), bytes.subarray(600, 630).toString('hex')];
    const tabelas = (await ctx.todos(`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public'`)).map((x) => x.t);
    expect(tabelas).toContain('pedidos_idempotentes');
    for (const t of tabelas) {
      const { tudo } = await ctx.um(`SELECT coalesce(string_agg(x::text, ' '), '') AS tudo FROM ${t} x`);
      for (const p of pedacos) expect(tudo.includes(p), t).toBe(false);
    }
    expect((await ctx.um(`SELECT antes, depois FROM auditoria WHERE accao = 'guardar_chave_fiscal'`))).toEqual({ antes: null,
      depois: { impressaoDigital: r.body.chave.emVigor.impressaoDigital, ambiente: 'testes' } });
  });

  it('outra escola não a vê nem a usa, mesmo que lhe copiem o envelope', async () => {
    expect((await dadosFiscais(B.director)).chave).toEqual({ podeGuardar: true, emVigor: null });
    await naEscola(b, async (l) => {
      expect((await l.query('SELECT 1 FROM fiscal_chaves')).rows).toEqual([]);
      await expect(l.query(`INSERT INTO fiscal_chaves (escola_id, nif, ambiente, publica, impressao_digital, cofre, chave_envolvida, vetor, marca, cifrado, registada_por)
        VALUES ($1, '5000000001', 'producao', 'x', repeat('a', 64), repeat('b', 64), '\\x00', repeat('v', 12)::bytea, repeat('m', 16)::bytea, '\\x00', $2)`, [a.id, a.director.id])).rejects.toThrow(/row-level security/);
    });
    await abrirSerie(b, 'FRT2');
    await ctx.um(`INSERT INTO fiscal_chaves SELECT (jsonb_populate_record(c, $2::jsonb)).* FROM fiscal_chaves c WHERE c.escola_id = $1 AND ambiente = 'testes'`,
      [a.id, JSON.stringify({ id: '00000000-0000-4000-8000-0000000000b1', escola_id: b.id, nif: b.nif, registada_por: b.director.id })]);
    await pagar(b);
    await expect(assinar(b)).rejects.toThrow(/não abre/);
    expect((await documentos(b)).map((d) => d.estado)).toEqual(['por_assinar']);
    // O director da B guarda a dela e tudo segue
    expect((await guardar(B.director, chaves.b1.pem)).status).toBe(200);
    expect(await assinar(b)).toEqual({ assinados: 1, alterados: [], semChave: 0 });
    expect(await verificar(b)).toEqual([]);
  });

  it('sem a chave pública do cofre no servidor, a API não aceita nenhuma', async () => {
    const r = await naEscola(a, (l) => casosDeUsoFacturacao(l).guardarChave.executar(a.director, { chave: chaves.a2.pem })).catch((e) => e);
    expect(r.message).toMatch(/ainda não está preparado para guardar chaves/);
    expect((await naEscola(a, (l) => casosDeUsoFacturacao(l).obter.executar(a.director))).chave.podeGuardar).toBe(false);
  });

  it('uma chave guardada não se altera nem se apaga', async () => {
    for (const set of [`cifrado = '\\x00'`, `nif = '5000000009'`, `fim = NULL`, `publica = 'x'`]) {
      await expect(ctx.um(`UPDATE fiscal_chaves SET ${set} WHERE escola_id = $1`, [a.id]), set).rejects.toThrow(/não se altera/);
    }
    await expect(ctx.um('DELETE FROM fiscal_chaves WHERE escola_id = $1', [a.id])).rejects.toThrow(/só aceita inserções/);
    await expect(ctx.um('TRUNCATE fiscal_chaves CASCADE')).rejects.toThrow(/não se esvazia/);
  });
});

describe('Trocar a chave', () => {
  it('o que ainda não seguiu assina-se com a nova; o que já foi enviado fica como estava', async () => {
    for (let i = 0; i < 3; i++) await pagar(a);
    await assinar(a);
    const antes = (await documentos(a)).filter((d) => d.ambiente === 'testes');
    expect(antes.map((d) => d.estado)).toEqual(Array(3).fill('por_enviar'));
    await ctx.um(`UPDATE fiscal_documentos SET estado = 'enviado' WHERE id = $1`, [antes[0].id]);
    await pagar(a); // esta ainda por assinar

    const r = await guardar(A.director, chaves.a2.pem);
    expect(r.status).toBe(200);
    const dele = async () => (await documentos(a)).filter((d) => d.ambiente === 'testes');
    expect((await dele()).map((d) => d.estado)).toEqual(['enviado', 'parado', 'parado', 'por_assinar']);
    expect((await ctx.um(`SELECT antes, depois FROM auditoria WHERE accao = 'guardar_chave_fiscal' AND escola_id = $1 ORDER BY id DESC LIMIT 1`, [a.id])))
      .toMatchObject({ antes: { impressaoDigital: expect.any(String) }, depois: { facturasPorAssinarDeNovo: 2 } });
    expect(await verificar(a)).toEqual([]); // paradas, mas a assinatura antiga continua a conferir

    expect(await assinar(a)).toEqual({ assinados: 3, alterados: [], semChave: 0 });
    const depois = await dele();
    expect(depois.map((d) => d.estado)).toEqual(['enviado', 'por_enviar', 'por_enviar', 'por_enviar']);
    expect(depois[0]).toEqual({ ...antes[0], estado: 'enviado' });
    for (const d of depois.slice(1)) expect(jwt.verify(d.assinatura, chaves.a2.publica, { algorithms: ['RS256'] }).documentNo).toBe(d.numero);
    expect(jwt.verify(depois[0].assinatura, chaves.a1.publica, { algorithms: ['RS256'] }).documentNo).toBe(depois[0].numero);
    expect(depois.slice(0, 3).map((d) => d.resumo)).toEqual(antes.map((d) => d.resumo));
    expect(await verificar(a)).toEqual([]);
  });

  it('um documento parado por outra razão, com a chave em vigor, não se assina outra vez', async () => {
    const [d] = (await documentos(a)).filter((x) => x.estado === 'por_enviar' && x.ambiente === 'testes');
    await ctx.um(`UPDATE fiscal_documentos SET estado = 'parado' WHERE id = $1`, [d.id]);
    expect(await assinar(a)).toEqual({ assinados: 0, alterados: [], semChave: 0 });
    await ctx.um(`UPDATE fiscal_documentos SET estado = 'por_enviar' WHERE id = $1`, [d.id]);
    expect((await documentos(a)).find((x) => x.id === d.id)).toEqual(d);
  });

  it('com outro NIF, o que ficou por assinar espera pela chave do NIF antigo', async () => {
    await pagar(a);
    await ctx.um(`UPDATE fiscal_escolas SET nif = '5000000003' WHERE escola_id = $1`, [a.id]);
    expect((await dadosFiscais()).emFalta).toContain('chave');
    expect(await assinar(a)).toEqual({ assinados: 1, alterados: [], semChave: 0 }); // a chave do antigo ainda cá está
    await ctx.um('UPDATE fiscal_escolas SET nif = $2 WHERE escola_id = $1', [a.id, a.nif]);
    expect((await dadosFiscais()).emFalta).not.toContain('chave');
  });
});

describe('A base de dados recusa', () => {
  const enviado = async () => (await documentos(a)).find((d) => d.estado === 'enviado');
  it('mudar ou tirar uma assinatura, assinar sem chave, ou assinar com a de outro NIF ou uma que já terminou', async () => {
    const d = await enviado();
    const [porEnviar] = (await documentos(a)).filter((x) => x.estado === 'por_enviar' && x.ambiente === 'testes');
    for (const x of [d, porEnviar]) {
      await expect(ctx.um(`UPDATE fiscal_documentos SET assinatura = 'a.b.c' WHERE id = $1`, [x.id])).rejects.toThrow(/assinatura de um documento fiscal não se altera/);
      await expect(ctx.um('UPDATE fiscal_documentos SET assinatura = NULL, chave_id = NULL, assinado_em = NULL WHERE id = $1', [x.id])).rejects.toThrow(/não se altera/);
      await expect(ctx.um(`UPDATE fiscal_documentos SET versao_programa = '9' WHERE id = $1`, [x.id])).rejects.toThrow(/não se altera/);
    }
    await pagar(a);
    const [p] = (await documentos(a)).filter((x) => x.estado === 'por_assinar');
    await expect(ctx.um(`UPDATE fiscal_documentos SET estado = 'por_enviar' WHERE id = $1`, [p.id])).rejects.toThrow(/fiscal_documentos_assinatura/);
    const assinarCom = (chave) => ctx.um(`UPDATE fiscal_documentos SET estado = 'por_enviar', chave_id = $2, assinatura = 'a.b.c', assinado_em = now() WHERE id = $1`, [p.id, chave]);
    await expect(assinarCom(d.chave_id)).rejects.toThrow(/só se assina com a chave em vigor/); // a que terminou
    await expect(assinarCom((await ctx.um('SELECT id FROM fiscal_chaves WHERE escola_id = $1 AND fim IS NULL', [b.id])).id)).rejects.toThrow(/só se assina com a chave em vigor/);
    await expect(assinarCom((await ctx.um(`SELECT id FROM fiscal_chaves WHERE escola_id = $1 AND ambiente = 'simulado'`, [a.id])).id)).rejects.toThrow(/só se assina com a chave em vigor/);
  });
});

describe('Uma factura alterada', () => {
  it('por assinar, não se assina', async () => {
    const [p] = (await documentos(a)).filter((x) => x.estado === 'por_assinar');
    await porFora(`UPDATE fiscal_documentos SET cliente_nome = 'Outro' WHERE id = $1`, [p.id]);
    expect(await assinar(a)).toEqual({ assinados: 0, alterados: [p.numero], semChave: 0 });
    await porFora('UPDATE fiscal_documentos SET cliente_nome = $2 WHERE id = $1', [p.id, p.cliente_nome]);
    expect(await assinar(a)).toMatchObject({ assinados: 1, alterados: [] });
  });

  it('já assinada, é apanhada mesmo que lhe refaçam o resumo antes de alguém verificar', async () => {
    await pagar(a);
    await assinar(a);
    const ultima = (await documentos(a)).at(-1);
    await porFora('UPDATE fiscal_documentos SET liquido = liquido - 1, total = total - 1 WHERE id = $1', [ultima.id]);
    const novo = CadeiaFiscal.resumoDe(await new ConsultasIntegridadeFiscal(ctx.todos).documento(ultima.id, a.id), ultima.resumo_anterior, resumir);
    await porFora('UPDATE fiscal_documentos SET resumo = $2 WHERE id = $1', [ultima.id, novo]);
    expect(await verificar(a)).toEqual([`assinatura FRT1/${ultima.sequencia}`]);
    expect((await dadosFiscais()).verificacao).toMatchObject({ integra: false, problemas: [{ tipo: 'assinatura' }] });
    await porFora('UPDATE fiscal_documentos SET liquido = $2, total = $3, resumo = $4 WHERE id = $1', [ultima.id, ultima.liquido, ultima.total, ultima.resumo]);
    expect(await verificar(a)).toEqual([]);
  });
});

describe('Quem assina', () => {
  // Segue os import a partir de um ficheiro e devolve todos os que ele chega a carregar
  function alcanca(entrada) {
    const vistos = new Set();
    const ver = (ficheiro) => {
      if (vistos.has(ficheiro)) return;
      vistos.add(ficheiro);
      const codigo = readFileSync(ficheiro, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
      for (const [, , alvo] of codigo.matchAll(/(from\s+|import\s*\(?\s*)['"](\.[^'"]+)['"]/g)) ver(resolve(dirname(ficheiro), alvo));
    };
    ver(resolve(SRC, entrada));
    return [...vistos].map((f) => relative(SRC, f));
  }
  const SRC = new URL('../../src/', import.meta.url).pathname;
  const SO_DO_ENVIADOR = /^(aplicacao\/facturacao\/envio\/|infra\/facturacao\/(CofreAberto\.js|agt\/)|config\/ambienteEnviador\.js|enviador\.js)/;

  it('nada do que a API carrega assina, envia ou abre o cofre', () => {
    const api = alcanca('servidor.js');
    expect(api).toContain('aplicacao/facturacao/index.js');
    expect(api.length).toBeGreaterThan(200);
    expect(api.filter((f) => SO_DO_ENVIADOR.test(f))).toEqual([]);
    // Os trabalhadores dos PDF são outro ponto de entrada da API
    for (const f of readdirSync(SRC, { recursive: true }).filter((x) => /trabalhador.*\.js$/i.test(x))) expect(alcanca(f).filter((x) => SO_DO_ENVIADOR.test(x)), f).toEqual([]);
  });

  it('e o enviador não atende ninguém: não carrega o servidor nem as rotas', () => {
    const enviador = alcanca('enviador.js');
    expect(enviador).toEqual(expect.arrayContaining(['infra/facturacao/CofreAberto.js', 'aplicacao/facturacao/envio/AssinarDocumentos.js']));
    expect(enviador.filter((f) => /^(app|servidor)\.js|^(routes|controladores|controllers|middleware)\//.test(f))).toEqual([]);
  });
});
