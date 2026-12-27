import { generateKeyPairSync } from 'node:crypto';
import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { ProgramaFiscal } from '../../src/dominio/facturacao/index.js';
import { casosDeUsoFacturacao } from '../../src/aplicacao/facturacao/index.js';
import { criarEnviador, ligacoesAgt } from '../../src/aplicacao/facturacao/envio/index.js';
import { hojeEmAngola } from '../../src/util/relogio.js';
import { semEspacos, textoPdf } from '../unit/apoio/textoPdf.js';

// Facturação electrónica, entrega 10: a factura em PDF, do pagamento até ao papel, na secretaria e no portal. NIF inventados.

const ANO = Number(hojeEmAngola().slice(0, 4));
const HOJE = new Date().toISOString().slice(0, 10);
let ctx, a, b, enviador;

async function preparar(codigo, nif, contas) {
  const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
  const director = { id: (await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id])).id, perfil: 'director', escolaId: id };
  const { aluno } = await ctx.um('SELECT aluno_id AS aluno FROM aluno_encarregados WHERE escola_id = $1 ORDER BY aluno_id LIMIT 1', [id]);
  await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
  await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em)
    VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral', '85200', '2026-01-01')`, [id, nif]);
  const sede = (await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Sede', 'Rua Inventada, 1', '1') RETURNING id`, [id])).id;
  const rubrica = (await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, tipo_operacao, tratamento_iva)
    VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Uniformes', 'outro', 1500, 'TB', 'taxa_normal') RETURNING id`, [id])).id;
  await comContexto(ctx.bdApp, ContextoEscola.daEscola(id), (l) => casosDeUsoFacturacao(l).registarSerie
    .executar(director, { estabelecimentoId: sede, tipo: 'FR', ano: ANO, codigo: `FR${codigo.slice(0, 3)}`, ultimo: 1000 }));
  return { id, director, contas, aluno, rubrica };
}
async function pagar(escola) {
  const { id } = await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
    VALUES ($1, $2, $3, 'Uniforme', 1500, $4, $5) RETURNING id`, [escola.id, escola.aluno, escola.rubrica, HOJE, escola.director.id]);
  const r = await ctx.como(escola.contas.secretaria).post(`/alunos/${escola.aluno}/pagamentos`).send({ cobrancas: [id], metodo: 'numerario' });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return { ...r.body.factura, pagamento: r.body.id };
}
/** O corpo da resposta em bytes: o supertest não sabe ler um PDF. */
const bytes = (res, fim) => { const p = []; res.on('data', (x) => p.push(x)); res.on('end', () => fim(null, Buffer.concat(p))); };
const imprimir = (conta, id, corpo = {}, onde = '/facturacao/facturas') => ctx.como(conta).post(`${onde}/${id}/impressoes`).send(corpo);
const impressoes = (id) => ctx.todos('SELECT * FROM fiscal_impressoes WHERE documento_id = $1 ORDER BY ordem', [id]);
async function texto(conta, id, corpo, onde) {
  const r = await imprimir(conta, id, corpo, onde).buffer(true).parse(bytes);
  expect(r.status).toBe(200);
  return { r, t: semEspacos(textoPdf(r.body)) };
}

beforeAll(async () => {
  ctx = await criarContexto();
  a = await preparar('LDA-101', '5000000001', A);
  b = await preparar('HBO-201', '5000000002', B);
  const chaveDoPrograma = await ChavePrivada.gerar();
  const programa = new ProgramaFiscal({ nome: 'PJschool Facturação', validacao: 'ENSAIO/0' });
  enviador = criarEnviador({ bd: ctx.bdApp, cofre: new CofreAberto(generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey),
    ligacoes: ligacoesAgt({ programa, chaveDoPrograma, bd: ctx.bdApp }), registo: { log() {}, warn() {}, error() {} } });
}, 60000);

describe('A factura em PDF, na secretaria', () => {
  it('só sai depois de assinada: o original e, daí em diante, a 2.ª via, em A4 ou em talão', async () => {
    const f = await pagar(a);
    const cedo = await imprimir(A.secretaria, f.id);
    expect([cedo.status, cedo.body.mensagem]).toEqual([409, expect.stringMatching(/a ser assinada/)]);
    expect(await impressoes(f.id)).toEqual([]);

    await enviador.assinar();
    const { r, t } = await texto(A.secretaria, f.id, { formato: 'talao' });
    expect(r.headers['content-type']).toMatch('application/pdf');
    expect(r.headers['content-disposition']).toContain('factura-FR-FRLDA-1-talao.pdf');
    for (const parte of ['FACTURA-RECIBO', 'FRFRLDA/1', 'Original', 'SEMVALORFISCAL', 'ColégioFictício', '1500,00Kz', 'Uniforme']) expect(t).toContain(parte);
    const segunda = await texto(A.secretaria, f.id);
    expect(segunda.r.headers['content-disposition']).toContain('factura-FR-FRLDA-1.pdf');
    expect(segunda.t).toContain('2.ªvia,emconformidadecomaoriginal');
    expect(segunda.t).not.toContain('Original');

    expect((await impressoes(f.id)).map((i) => [i.ordem, i.formato, i.complementos === null])).toEqual([[1, 'talao', false], [2, 'a4', true]]);
    expect((await ctx.todos(`SELECT entidade_id, depois FROM auditoria WHERE accao = 'imprimir_factura' ORDER BY criado_em`)).map((x) => [x.entidade_id, x.depois])).toEqual([
      [a.aluno, { factura: 'FR FRLDA/1', impressao: 1, formato: 'talao' }], [a.aluno, { factura: 'FR FRLDA/1', impressao: 2, formato: 'a4' }]]);
  });

  it('duas ao mesmo tempo: há um só original', async () => {
    const f = await pagar(a);
    await enviador.assinar();
    const textos = await Promise.all([texto(A.secretaria, f.id), texto(A.director, f.id)]);
    expect(textos.filter(({ t }) => t.includes('Original'))).toHaveLength(1);
    expect((await impressoes(f.id)).map((i) => i.ordem)).toEqual([1, 2]);
  });

  it('se o aluno mudar de nome, a 2.ª via diz o mesmo que o original', async () => {
    const f = await pagar(a);
    await enviador.assinar();
    const { nome } = await ctx.um('SELECT nome FROM alunos WHERE id = $1', [a.aluno]);
    expect((await texto(A.secretaria, f.id)).t).toContain(semEspacos(nome));
    await ctx.um(`UPDATE alunos SET nome = 'Outro Nome Qualquer' WHERE id = $1`, [a.aluno]);
    const { t } = await texto(A.secretaria, f.id);
    expect(t).toContain(semEspacos(nome));
    expect(t).not.toContain('OutroNomeQualquer');
    await ctx.um('UPDATE alunos SET nome = $2 WHERE id = $1', [a.aluno, nome]);
  });

  it('uma factura alterada por fora não se imprime; com o módulo desligado, uma já emitida sim', async () => {
    const f = await pagar(a);
    await enviador.assinar();
    const porFora = async (morada) => {
      await ctx.um('ALTER TABLE fiscal_documentos DISABLE TRIGGER USER');
      await ctx.um('UPDATE fiscal_documentos SET emissor_morada = $2 WHERE id = $1', [f.id, morada]);
      await ctx.um('ALTER TABLE fiscal_documentos ENABLE TRIGGER USER');
    };
    await porFora('Rua Trocada');
    const r = await imprimir(A.secretaria, f.id);
    expect([r.status, r.body.mensagem]).toEqual([409, expect.stringMatching(/não corresponde/)]);
    await porFora('Rua Inventada, 1');
    await ctx.um('UPDATE escolas SET facturacao_electronica = false WHERE id = $1', [a.id]);
    expect((await texto(A.secretaria, f.id)).t).toContain('Original');
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [a.id]);
  });

  it('o recibo passa a dizer que não serve de factura, só nas escolas que facturam', async () => {
    const f = await pagar(a);
    const recibo = async () => semEspacos(textoPdf((await ctx.como(A.secretaria).get(`/pagamentos/${f.pagamento}/recibo`).buffer(true).parse(bytes)).body));
    expect(await recibo()).toContain('nãoservedefactura');
    await ctx.um('UPDATE escolas SET facturacao_electronica = false WHERE id = $1', [a.id]);
    expect(await recibo()).not.toContain('nãoservedefactura');
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [a.id]);
  });
});

describe('Quem a pode ver', () => {
  it('nem outra escola, nem o professor, nem um formato que não existe', async () => {
    const f = await pagar(b);
    await enviador.assinar();
    expect((await imprimir(A.secretaria, f.id)).status).toBe(404);
    expect((await imprimir(B.rui, f.id)).status).toBe(403);
    expect((await imprimir(B.secretaria, f.id, { formato: 'a5' })).status).toBe(400);
    expect(await impressoes(f.id)).toEqual([]);
    expect((await imprimir(B.secretaria, f.id)).status).toBe(200);
  });

  it('no portal, o encarregado tira a dos seus educandos e mais nenhuma', async () => {
    const enc = await ctx.um(`SELECT ae.encarregado_id AS id FROM aluno_encarregados ae WHERE ae.aluno_id = $1 ORDER BY ae.principal DESC LIMIT 1`, [a.aluno]);
    const acesso = await ctx.como(A.secretaria).post(`/encarregados/${enc.id}/acesso-portal`).send({ email: 'encarregado@familia.test' });
    expect(acesso.status, JSON.stringify(acesso.body)).toBe(201);
    const conta = 'encarregado@familia.test';
    await ctx.token(conta, acesso.body.palavraPasseProvisoria);
    const outro = await ctx.um('SELECT aluno_id FROM aluno_encarregados WHERE escola_id = $1 AND aluno_id NOT IN (SELECT aluno_id FROM aluno_encarregados WHERE encarregado_id = $2) LIMIT 1', [a.id, enc.id]);
    const dele = await pagar(a);
    const alheia = await pagar({ ...a, aluno: outro.aluno_id });
    await enviador.assinar();
    const { pagamentos } = (await ctx.como(conta).get(`/portal/alunos/${a.aluno}`)).body.financas;
    expect(pagamentos.find((p) => p.id === dele.pagamento).factura).toMatchObject({ id: dele.id, numero: dele.numero, semValorFiscal: true });
    const { t } = await texto(conta, dele.id, {}, '/portal/facturas');
    expect(t).toContain('Original');
    expect((await impressoes(dele.id))[0].impresso_por).toBe(acesso.body.utilizador.id);
    expect((await imprimir(conta, alheia.id, {}, '/portal/facturas')).status).toBe(404);
    expect((await imprimir(conta, dele.id)).status).toBe(403);
  });
});

describe('O registo das impressões', () => {
  it('não se muda, não se apaga e não aceita um segundo original', async () => {
    const { documento_id: id, escola_id: escola, impresso_por: por } = await ctx.um('SELECT * FROM fiscal_impressoes WHERE ordem = 1 LIMIT 1');
    await expect(ctx.bd.query(`UPDATE fiscal_impressoes SET formato = 'a4'`)).rejects.toThrow(/só aceita inserções/);
    await expect(ctx.bd.query('DELETE FROM fiscal_impressoes')).rejects.toThrow(/só aceita inserções/);
    await expect(ctx.um('TRUNCATE fiscal_impressoes')).rejects.toThrow(/não se esvazia/);
    const inserir = (ordem, complementos) => ctx.um(`INSERT INTO fiscal_impressoes (escola_id, documento_id, ordem, formato, complementos, impresso_por) VALUES ($1, $2, $3, 'a4', $4, $5)`,
      [escola, id, ordem, complementos, por]);
    await expect(inserir(1, '{}')).rejects.toThrow(/unique/i);
    await expect(inserir(99, '{}')).rejects.toThrow(/fiscal_impressoes_original/);
  });
});
