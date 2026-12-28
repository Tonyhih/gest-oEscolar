import { generateKeyPairSync } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { criarContexto, A, B } from './contexto.js';
import { semEspacos, textoPdf } from '../unit/apoio/textoPdf.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { ProgramaFiscal } from '../../src/dominio/facturacao/index.js';
import { casosDeUsoFacturacao, verificarFacturas } from '../../src/aplicacao/facturacao/index.js';
import { criarEnviador, ligacoesAgt } from '../../src/aplicacao/facturacao/envio/index.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 11: anular e corrigir com notas de crédito, substituir o que a AGT rejeitou e o ecrã do
// director. A AGT é a simulada, que aqui se lembra de tudo: uma nota sobre uma factura que ela não conheça é rejeitada. As
// chaves nascem em cada corrida; os NIF e os nomes são inventados.

const ANO = Number(hojeEmAngola().slice(0, 4));
const HOJE = new Date().toISOString().slice(0, 10);
const cofre = new CofreAberto(generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey);
const programa = new ProgramaFiscal({ nome: 'PJschool Facturação', validacao: 'ENSAIO/0' });
const chaveDoPrograma = await ChavePrivada.gerar();
let ctx, a, b, agt, enviador, registos;

const naEscola = (escola, fn) => comContexto(ctx.bdApp, ContextoEscola.daEscola(escola.id), fn);
const contar = async (tabela, onde = 'true') => (await ctx.um(`SELECT count(*)::int AS n FROM ${tabela} WHERE ${onde}`)).n;
const doc = (numero) => ctx.um('SELECT * FROM fiscal_documentos WHERE numero = $1', [numero]);
const documentos = (escola = a) => ctx.todos('SELECT * FROM fiscal_documentos WHERE escola_id = $1 ORDER BY emitido_em, tipo, sequencia', [escola.id]);
const passarTempo = () => ctx.um(`UPDATE fiscal_envios SET proxima_em = now() - interval '1 second', reservado_ate = NULL WHERE terminado_em IS NULL`);
/** Deixa o enviador trabalhar até não haver nada para fazer, com as esperas cortadas. */
async function trabalhar(voltas = 12) {
  for (let i = 0; i < voltas; i++) {
    const n = await enviador.assinar() + await enviador.enviar();
    if (!n && !(await ctx.todos('SELECT 1 FROM fiscal_envios WHERE terminado_em IS NULL')).length) return;
    await passarTempo();
  }
}
let seguinte = 0;
async function cobrar(escola = a, valor = 1500) {
  return (await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
    VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [escola.id, escola.aluno, escola.rubrica, `Uniforme ${++seguinte}`, valor, HOJE, escola.director.id])).id;
}
const pagar = async (escola = a, { valores = [1500], ...d } = {}) => {
  const cobrancas = [];
  for (const v of valores) cobrancas.push(await cobrar(escola, v));
  const r = await ctx.como(escola.contas.secretaria).post(`/alunos/${escola.aluno}/pagamentos`).send({ cobrancas, metodo: 'numerario', ...d });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return { ...r.body, cobrancas };
};
/** Um pagamento com a factura já validada pela AGT. */
async function facturado(opcoes, escola = a) {
  const p = await pagar(escola, opcoes);
  await trabalhar();
  expect((await doc(p.factura.numero)).estado).toBe('valido');
  return p;
}
/** Um pagamento com a factura rejeitada, com o código que se quiser. */
async function rejeitado(codigo = 'E11', opcoes = {}) {
  agt.ordens.rejeitar(codigo);
  const p = await pagar(a, opcoes);
  await trabalhar();
  expect((await doc(p.factura.numero)).estado).toBe('rejeitado');
  return p;
}
const director = (escola = a) => ctx.como(escola.contas.director);
const anular = (p, motivo = 'Pagamento em duplicado') => director().post(`/pagamentos/${p.id}/anular`).send({ motivo });
const passarNota = (facturaId, linhas, motivo = 'Uniforme devolvido') => director().post(`/facturacao/facturas/${facturaId}/notas-credito`).send({ motivo, linhas });
const substituir = (id, d = {}) => director().post(`/facturacao/facturas/${id}/substituir`).send(d);
const ficha = async () => (await ctx.como(a.contas.secretaria).get(`/alunos/${a.aluno}/financas`)).body;
const acompanhar = async (escola = a) => (await director(escola).get('/facturacao/acompanhamento')).body;
const integra = async () => (await naEscola(a, (l) => verificarFacturas(l).executar(a.id))).integra;
const ligar = (ligada) => ctx.um('UPDATE escolas SET facturacao_electronica = $2 WHERE id = $1', [a.id, ligada]);

const TABELAS = ['fiscal_paragens', 'fiscal_envio_documentos', 'fiscal_envios', 'fiscal_impressoes', 'fiscal_linhas', 'fiscal_documentos', 'fiscal_por_facturar', 'fiscal_chaves',
  'fiscal_verificacoes', 'fiscal_clientes'];
/** O que existe agora, para confirmar que um pedido recusado não deixou nada. */
const retrato = async () => [await documentos(), await contar('auditoria'), await contar('avisos'), await ctx.todos('SELECT id, estado FROM pagamentos ORDER BY id'),
  await ctx.todos('SELECT id, estado FROM cobrancas ORDER BY id'), await ctx.todos('SELECT codigo, proximo FROM fiscal_series ORDER BY codigo'), await ctx.todos('SELECT * FROM fiscal_clientes')];
async function recusado(pedido, estado, mensagem) {
  const antes = await retrato();
  const r = await pedido();
  expect([r.status, r.body.mensagem]).toEqual([estado, expect.stringMatching(mensagem)]);
  expect(await retrato()).toEqual(antes);
}

beforeAll(async () => {
  ctx = await criarContexto({ cofrePublico: null });
  const preparar = async (codigo, nif, contas) => {
    const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
    const quem = { id: (await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id])).id, perfil: 'director', escolaId: id };
    const { aluno, encarregado, nome } = await ctx.um(`SELECT ae.aluno_id AS aluno, e.id AS encarregado, e.nome FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
      WHERE ae.escola_id = $1 AND ae.principal ORDER BY ae.aluno_id LIMIT 1`, [id]);
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
    await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em)
      VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral', '85200', '2026-01-01')`, [id, nif]);
    const sede = (await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Sede', 'Rua Inventada, 1', '1') RETURNING id`, [id])).id;
    const { id: rubrica } = await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, tipo_operacao, tratamento_iva)
      VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Uniformes', 'outro', 1500, 'TB', 'taxa_normal') RETURNING id`, [id]);
    const escola = { id, codigo, nif, director: quem, contas, aluno, encarregado, nomeEncarregado: nome, sede, rubrica };
    for (const tipo of ['FR', 'NC']) {
      await naEscola(escola, (l) => casosDeUsoFacturacao(l).registarSerie.executar(quem, { estabelecimentoId: sede, tipo, ano: ANO, codigo: `${tipo}${codigo.slice(0, 3)}`, ultimo: 1000 }));
    }
    return escola;
  };
  a = await preparar('LDA-101', '5000000001', A);
  b = await preparar('HBO-201', '5000000002', B);
}, 60000);

beforeEach(async () => {
  for (const t of [...TABELAS, 'fiscal_series']) await ctx.um(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
  for (const t of TABELAS) await ctx.um(`DELETE FROM ${t}`);
  await ctx.um(`UPDATE fiscal_series SET proximo = primeiro, estado = 'A', ultima_emissao_em = NULL`);
  for (const t of [...TABELAS, 'fiscal_series']) await ctx.um(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
  await ctx.um(`DELETE FROM avisos WHERE chave LIKE 'documento:%'`);
  registos = [];
  const guardar = (nivel) => (texto) => registos.push(`${nivel} ${texto}`);
  const ligacoes = ligacoesAgt({ programa, chaveDoPrograma, bd: ctx.bdApp, simulada: { lembraTudo: true } });
  agt = ligacoes.get('simulado');
  enviador = criarEnviador({ bd: ctx.bdApp, cofre, ligacoes, registo: { log: guardar('log'), warn: guardar('warn'), error: guardar('error') } });
});

describe('Anular um pagamento com factura', () => {
  it('passa a nota de crédito na mesma altura, e a factura fica anulada quando a AGT a validar', async () => {
    const p = await facturado({ valores: [1500, 100] });
    const r = await anular(p);
    expect([r.status, r.body]).toEqual([200, { id: p.id, estado: 'anulado', notaCredito: { id: expect.any(String), numero: 'NC NCLDA/1' },
      notasCredito: [{ id: expect.any(String), numero: 'NC NCLDA/1' }] }]);
    for (const id of p.cobrancas) expect((await ctx.um('SELECT estado FROM cobrancas WHERE id = $1', [id])).estado).toBe('pendente');

    const factura = await doc(p.factura.numero);
    const nota = await doc('NC NCLDA/1');
    expect(factura.estado).toBe('valido'); // a AGT ainda não disse nada
    expect(nota).toMatchObject({ tipo: 'NC', estado: 'por_assinar', referencia_documento_id: factura.id, natureza: 'anulacao', motivo: 'Pagamento em duplicado', pagamento_id: null,
      liquido: factura.liquido, imposto: factura.imposto, total: factura.total, cliente_nome: factura.cliente_nome, ambiente: 'simulado' });
    expect(await ctx.um(`SELECT entidade, entidade_id, depois, justificacao FROM auditoria WHERE accao = 'emitir_nota_credito'`)).toEqual({ entidade: 'aluno', entidade_id: a.aluno,
      justificacao: 'Pagamento em duplicado', depois: { notaCredito: 'NC NCLDA/1', factura: factura.numero, natureza: 'anulacao', total: 1600, ambiente: 'simulado' } });

    await trabalhar();
    expect((await documentos()).map((d) => [d.tipo, d.estado])).toEqual([['FR', 'anulado'], ['NC', 'valido']]);
    expect(await integra()).toBe(true);
    const { factura: naFicha } = (await ficha()).pagamentos.find((x) => x.id === p.id);
    expect(naFicha).toEqual({ id: factura.id, numero: factura.numero, estado: 'anulado', semValorFiscal: true, total: 1600,
      notasCredito: [{ id: nota.id, numero: 'NC NCLDA/1', natureza: 'anulacao', estado: 'valido', total: 1600 }] });
    // O que se pagar outra vez leva outra factura
    const outra = await ctx.como(a.contas.secretaria).post(`/alunos/${a.aluno}/pagamentos`).send({ cobrancas: p.cobrancas, metodo: 'numerario' });
    expect(outra.body.factura.numero).toBe('FR FRLDA/2');
  });

  it('enquanto a AGT não responder é recusado, em qualquer passo do envio', async () => {
    const p = await pagar();
    const espera = () => recusado(() => anular(p), 409, /ainda espera pela AGT/);
    await espera();
    await enviador.assinar();
    await espera();
    await enviador.enviar();
    expect((await doc(p.factura.numero)).estado).toBe('enviado');
    await espera();
  });

  it('com a factura rejeitada, anula-se sem nota: para a AGT ela não existe', async () => {
    const p = await rejeitado();
    expect((await anular(p, 'x'.repeat(200))).body).toEqual({ id: p.id, estado: 'anulado' });
    expect(await contar('fiscal_documentos', `tipo = 'NC'`)).toBe(0);
    expect((await acompanhar()).rejeitados).toEqual([]); // e já não é preciso outra
    await recusado(() => substituir(p.factura.id), 409, /foi anulado/);
  });

  it('o motivo tem de caber na nota de crédito', async () => {
    const p = await facturado();
    await recusado(() => anular(p, 'x'.repeat(47)), 422, /até 46 caracteres/);
    expect((await anular(p, 'x'.repeat(46))).status).toBe(200);
  });

  it('sem série de notas de crédito, ou se algo falhar a meio, nada fica', async () => {
    const p = await facturado();
    await ctx.um(`UPDATE fiscal_series SET estado = 'F' WHERE codigo = 'NCLDA'`);
    try { await recusado(() => anular(p), 422, /série aberta de NC/); } finally {
      await ctx.um('ALTER TABLE fiscal_series DISABLE TRIGGER USER');
      await ctx.um(`UPDATE fiscal_series SET estado = 'A' WHERE codigo = 'NCLDA'`);
      await ctx.um('ALTER TABLE fiscal_series ENABLE TRIGGER USER');
    }
    await ctx.um(`CREATE FUNCTION falhar_de_proposito() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha de propósito'; END $$`);
    await ctx.um(`CREATE TRIGGER falhar_de_proposito BEFORE INSERT ON auditoria FOR EACH ROW WHEN (NEW.accao = 'anular_pagamento') EXECUTE FUNCTION falhar_de_proposito()`);
    const antes = await retrato();
    try { expect((await anular(p)).status).toBeGreaterThanOrEqual(400); } finally { await ctx.um('DROP FUNCTION falhar_de_proposito() CASCADE'); }
    expect(await retrato()).toEqual(antes);
  });

  it('se a AGT rejeitar a nota, a factura continua a valer e o director passa outra', async () => {
    const p = await facturado();
    await anular(p);
    agt.ordens.rejeitar('E99');
    await trabalhar();
    expect((await documentos()).map((d) => d.estado)).toEqual(['valido', 'rejeitado']);
    expect(registos.at(-1)).toBe('warn LDA-101: a AGT rejeitou a nota de crédito NC NCLDA/1 (E99).');

    const { rejeitados } = await acompanhar();
    expect(rejeitados).toMatchObject([{ tipo: 'NC', numero: 'NC NCLDA/1', factura: p.factura.numero, natureza: 'anulacao', accao: 'equipa' }]);
    const r = await substituir(rejeitados[0].id, { motivo: 'Outro motivo' });
    expect([r.status, r.body.numero]).toEqual([201, 'NC NCLDA/2']);
    const [antiga, nova] = [await doc('NC NCLDA/1'), await doc('NC NCLDA/2')];
    expect(nova).toMatchObject({ corrige_documento_id: antiga.id, natureza: 'anulacao', motivo: 'Outro motivo', total: 1500 });
    await trabalhar();
    expect((await documentos()).map((d) => d.estado)).toEqual(['anulado', 'rejeitado', 'valido']);
    expect((await acompanhar()).rejeitados).toEqual([]);
    expect(await integra()).toBe(true);
  });

  it('desligado o módulo, uma factura de ensaio não prende o pagamento; uma de produção obriga a ligá-lo', async () => {
    const [ensaio, producao] = [await facturado(), await facturado()];
    // Uma factura de produção feita de conta: a ligação verdadeira ainda não existe
    await ctx.um('ALTER TABLE fiscal_documentos DISABLE TRIGGER USER');
    await ctx.um(`UPDATE fiscal_documentos SET ambiente = 'producao' WHERE id = $1`, [producao.factura.id]);
    await ctx.um('ALTER TABLE fiscal_documentos ENABLE TRIGGER USER');
    await recusado(() => anular(producao), 422, /noutro ambiente/);
    await ligar(false);
    try {
      expect((await anular(ensaio)).body).toEqual({ id: ensaio.id, estado: 'anulado' });
      await recusado(() => anular(producao), 422, /está desligada/);
      expect((await director().get('/facturacao/acompanhamento')).status).toBe(403);
      expect((await passarNota(producao.factura.id, [{ ordem: 1, valor: 1 }])).status).toBe(403);
      expect((await substituir(producao.factura.id)).status).toBe(403);
    } finally { await ligar(true); }
  });
});

describe('Devolver parte de uma factura', () => {
  it('a nota leva só o que se devolve, a factura continua válida e o pagamento também', async () => {
    const p = await facturado({ valores: [1500, 100] });
    const antes = (await director().get(`/facturacao/facturas/${p.factura.id}`)).body;
    expect(antes).toMatchObject({ numero: p.factura.numero, estado: 'valido', total: 1600, linhas: [{ ordem: 1, total: 1500, porDevolver: 1500 }, { ordem: 2, total: 100, porDevolver: 100 }] });

    const r = await passarNota(p.factura.id, [{ ordem: 2, valor: 100 }, { ordem: 1, valor: 500.55 }]);
    expect([r.status, r.body.numero]).toEqual([201, 'NC NCLDA/1']);
    expect(await doc('NC NCLDA/1')).toMatchObject({ natureza: 'rectificacao', total: 600.55 });
    expect((await director().get(`/facturacao/facturas/${p.factura.id}`)).body.linhas.map((l) => l.porDevolver)).toEqual([999.45, 0]);
    await trabalhar();
    expect((await documentos()).map((d) => d.estado)).toEqual(['valido', 'valido']);
    expect((await ficha()).pagamentos.find((x) => x.id === p.id)).toMatchObject({ estado: 'valido', factura: { estado: 'valido', notasCredito: [{ natureza: 'rectificacao', total: 600.55 }] } });
    // A família fica a saber
    expect(await ctx.todos(`SELECT aluno_id, titulo, mensagem FROM avisos WHERE chave LIKE 'documento:%'`)).toEqual([{ aluno_id: a.aluno, titulo: 'Nota de crédito NC NCLDA/1',
      mensagem: expect.stringMatching(new RegExp(`600,55.*sobre a factura ${p.factura.numero}`)) }]);
  });

  it('nunca devolve mais do que falta, e só se anula o resto depois de a AGT responder às notas anteriores', async () => {
    const p = await facturado({ valores: [1500, 100] });
    const id = p.factura.id;
    await recusado(() => passarNota(id, [{ ordem: 1, valor: 1500.01 }]), 422, /mais do que a linha/);
    await recusado(() => passarNota(id, [{ ordem: 1, valor: 1500 }, { ordem: 2, valor: 100 }]), 422, /anule o pagamento/);
    expect((await passarNota(id, [{ ordem: 1, valor: 1000 }])).status).toBe(201);
    await recusado(() => passarNota(id, [{ ordem: 1, valor: 500.01 }]), 422, /mais do que a linha/);
    await recusado(() => anular(p), 409, /ainda espera pela AGT/);
    expect((await passarNota(id, [{ ordem: 1, valor: 500 }, { ordem: 2, valor: 100 }])).status).toBe(201); // o resto, em duas vezes
    await trabalhar();
    expect((await documentos()).map((d) => d.estado)).toEqual(['valido', 'valido', 'valido']); // a AGT também fez as contas (E42)
    await recusado(() => passarNota(id, [{ ordem: 1, valor: 0.01 }]), 422, /mais do que a linha/);
  });

  it('depois de devolver uma parte, anular o pagamento devolve só o que falta, com mais uma nota', async () => {
    const p = await facturado({ valores: [1500, 100] });
    await passarNota(p.factura.id, [{ ordem: 1, valor: 333.33 }]);
    await trabalhar();
    const r = await anular(p);
    expect([r.status, r.body.notaCredito.numero]).toEqual([200, 'NC NCLDA/2']);
    expect(await doc('NC NCLDA/2')).toMatchObject({ natureza: 'anulacao', total: 1266.67 });
    await trabalhar();
    expect((await documentos()).map((d) => d.estado)).toEqual(['anulado', 'valido', 'valido']); // a AGT também fez as contas (E42)
    for (const id of p.cobrancas) expect((await ctx.um('SELECT estado FROM cobrancas WHERE id = $1', [id])).estado).toBe('pendente');
    expect(await integra()).toBe(true);
  });

  it('com tudo já devolvido, em várias notas, o pagamento anula-se sem mais nenhuma', async () => {
    const p = await facturado();
    await passarNota(p.factura.id, [{ ordem: 1, valor: 1000 }]);
    await passarNota(p.factura.id, [{ ordem: 1, valor: 500 }]);
    await trabalhar();
    expect((await anular(p)).body).toEqual({ id: p.id, estado: 'anulado' });
    expect(await contar('fiscal_documentos', `tipo = 'NC'`)).toBe(2);
  });

  it('só sobre uma factura válida, de um pagamento por anular', async () => {
    const p = await pagar();
    await recusado(() => passarNota(p.factura.id, [{ ordem: 1, valor: 10 }]), 409, /só um documento válido/);
    await trabalhar();
    await anular(p);
    await recusado(() => passarNota(p.factura.id, [{ ordem: 1, valor: 10 }]), 409, /já foi anulado/);
    await trabalhar();
    await recusado(() => passarNota(p.factura.id, [{ ordem: 1, valor: 10 }]), 409, /já foi anulado/);
    const { id: nota } = await doc('NC NCLDA/1');
    expect((await passarNota(nota, [{ ordem: 1, valor: 10 }])).status).toBe(409);
  });

  it('uma nota parcial rejeitada substitui-se por outra igual, e só essa conta', async () => {
    const p = await facturado({ valores: [1500, 100] });
    await passarNota(p.factura.id, [{ ordem: 2, valor: 33.33 }]);
    agt.ordens.rejeitar('E42');
    await trabalhar();
    const rejeitada = await doc('NC NCLDA/1');
    expect(rejeitada.estado).toBe('rejeitado');
    const r = await substituir(rejeitada.id);
    expect(await doc(r.body.numero)).toMatchObject({ corrige_documento_id: rejeitada.id, natureza: 'rectificacao', motivo: 'Uniforme devolvido', total: 33.33, liquido: rejeitada.liquido });
    await trabalhar();
    expect((await doc(r.body.numero)).estado).toBe('valido');
    expect((await director().get(`/facturacao/facturas/${p.factura.id}`)).body.linhas[1].porDevolver).toBe(66.67);
  });

  it.each([
    ['sem linhas', { linhas: [] }], ['com um valor a zero', { linhas: [{ ordem: 1, valor: 0 }] }], ['com milésimos', { linhas: [{ ordem: 1, valor: 1.005 }] }],
    ['com a mesma linha duas vezes', { linhas: [{ ordem: 1, valor: 1 }, { ordem: 1, valor: 1 }] }], ['sem motivo', { motivo: '', linhas: [{ ordem: 1, valor: 1 }] }],
    ['com um motivo longo de mais', { motivo: 'x'.repeat(47), linhas: [{ ordem: 1, valor: 1 }] }],
  ])('um pedido %s é recusado', async (_, corpo) => {
    const r = await director().post(`/facturacao/facturas/${a.id}/notas-credito`).send({ motivo: 'Engano', ...corpo });
    expect(r.status).toBe(400);
  });
});

describe('Um documento no lugar de um rejeitado', () => {
  it('leva outro número e o NIF certo, e a família recebe a nova; a antiga fica como estava', async () => {
    const p = await rejeitado('E11', { valores: [1500, 100], nifCliente: '5000000077' });
    const antiga = await doc(p.factura.numero);
    const { rejeitados } = await acompanhar();
    expect(rejeitados).toMatchObject([{ id: antiga.id, numero: antiga.numero, clienteNif: '5000000077', alunoId: a.aluno, accao: 'nif', explicacao: expect.stringMatching(/NIF/), erros: [{ codigo: 'E11' }] }]);

    const r = await substituir(antiga.id, { nif: '5000 000 078' });
    expect([r.status, r.body.numero]).toEqual([201, 'FR FRLDA/2']);
    const nova = await doc('FR FRLDA/2');
    expect(nova).toMatchObject({ corrige_documento_id: antiga.id, pagamento_id: p.id, cliente_nif: '5000000078', total: 1600, estado: 'por_assinar' });
    expect(await doc(antiga.numero)).toEqual(antiga);
    expect(await ctx.todos('SELECT nif, nome FROM fiscal_clientes')).toEqual([{ nif: '5000000078', nome: a.nomeEncarregado }]);
    expect(await ctx.um(`SELECT antes, depois FROM auditoria WHERE accao = 'substituir_factura'`)).toEqual({ antes: { factura: antiga.numero, nif: '5000000077' },
      depois: { factura: nova.numero, nif: '5000000078', total: 1600, ambiente: 'simulado' } });
    expect(await ctx.todos(`SELECT titulo, mensagem FROM avisos WHERE chave LIKE 'documento:%'`)).toEqual([{ titulo: 'Nova factura: FR FRLDA/2',
      mensagem: expect.stringContaining('substitui a FR FRLDA/1') }]);

    await trabalhar();
    expect((await doc(nova.numero)).estado).toBe('valido'); // a AGT confere que o corrigido foi mesmo rejeitado
    const { factura } = (await ficha()).pagamentos.find((x) => x.id === p.id);
    expect(factura).toEqual({ id: nova.id, numero: nova.numero, estado: 'valido', semValorFiscal: true, substitui: antiga.numero, total: 1600 });
    expect((await acompanhar()).rejeitados).toEqual([]);
    expect(await integra()).toBe(true);
    await recusado(() => substituir(antiga.id), 409, /já foi substituído por FR FRLDA\/2/);
    await recusado(() => substituir(nova.id), 409, /não foi rejeitado/);
  });

  it('pode sair sem NIF, e se a segunda também for rejeitada, sai uma terceira', async () => {
    const p = await rejeitado('E11', { nifCliente: '5000000077' });
    agt.ordens.rejeitar('E99');
    const segunda = await substituir(p.factura.id, { nif: null });
    await trabalhar();
    expect(await doc(segunda.body.numero)).toMatchObject({ estado: 'rejeitado', cliente_nif: null });
    expect(await contar('fiscal_clientes')).toBe(0);
    expect((await acompanhar()).rejeitados.map((x) => x.numero)).toEqual([segunda.body.numero]);
    const terceira = await substituir(segunda.body.id);
    await trabalhar();
    expect((await documentos()).map((d) => d.estado)).toEqual(['rejeitado', 'rejeitado', 'valido']);
    expect(terceira.body.numero).toBe('FR FRLDA/3');
    // E essa já se anula como as outras
    expect((await anular(p)).body.notaCredito.numero).toBe('NC NCLDA/1');
  });

  it('o NIF não se troca se outra factura com ele contar, e o erro foi outro', async () => {
    await facturado({ nifCliente: '5000000077' });
    const p = await rejeitado('E21');
    await recusado(() => substituir(p.factura.id, { nif: '5000000078' }), 422, /ele não se troca/);
    await recusado(() => substituir(p.factura.id, { nif: null }), 422, /ele não se troca/);
    await recusado(() => substituir(p.factura.id, { nif: '123' }), 422, /NIF inválido/);
    const r = await substituir(p.factura.id);
    expect(await doc(r.body.numero)).toMatchObject({ cliente_nif: '5000000077' });
  });

  it('usa a rubrica como está hoje: se o erro era do IVA, corrige-se nela', async () => {
    const p = await rejeitado('E20');
    expect((await acompanhar()).rejeitados[0].accao).toBe('imposto');
    await ctx.um(`UPDATE rubricas SET tipo_operacao = 'SE', tratamento_iva = 'isento_ensino' WHERE id = $1`, [a.rubrica]);
    try {
      const r = await substituir(p.factura.id);
      expect(await doc(r.body.numero)).toMatchObject({ liquido: 1500, imposto: 0, total: 1500 });
    } finally { await ctx.um(`UPDATE rubricas SET tipo_operacao = 'TB', tratamento_iva = 'taxa_normal' WHERE id = $1`, [a.rubrica]); }
  });

  it('com a emissão parada por uma factura alterada, não sai nem nota nem substituição', async () => {
    const [boa, ma] = [await facturado(), await rejeitado()];
    await ctx.um(`INSERT INTO fiscal_verificacoes (escola_id, documentos, total_problemas, problemas, pontas) VALUES ($1, 1, 1, '[]', '[]')`, [a.id]);
    await recusado(() => anular(boa), 409, /emissão está parada/);
    await recusado(() => substituir(ma.factura.id), 409, /emissão está parada/);
  });
});

describe('O ecrã do director', () => {
  const envelhecer = async (numero, horas) => {
    await ctx.um('ALTER TABLE fiscal_documentos DISABLE TRIGGER USER');
    await ctx.um(`UPDATE fiscal_documentos SET emitido_em = now() - $2 * interval '1 hour' WHERE numero = $1`, [numero, horas]);
    await ctx.um('ALTER TABLE fiscal_documentos ENABLE TRIGGER USER');
  };
  const pendencias = async (escola = a) => (await director(escola).get('/inicio/escola')).body.pendencias.facturas;

  it('sem nada para resolver, vem vazio e o início não diz nada', async () => {
    await facturado();
    expect(await acompanhar()).toEqual({ totais: { rejeitados: 0, aEspera: 0, atrasados: 0, atrasadosGraves: 0, paragensDaEscola: 0, porFacturar: 0, valorPorFacturar: 0, diferencas: 0, recusadas: 0,
      adiantamentos: 0, contingenciasPorAvisar: 0 },
      rejeitados: [], atrasados: [], paragens: [], comAviso: [], notasCredito: [], porFacturar: [], adiantamentos: [],
      // O que é da entrega 12 prova-se em facturacao-contingencia.test.js
      comunicacao: expect.objectContaining({ impedimento: null, contingencia: false, dias: 0, nivel: null }), series: expect.any(Array), pedidosSeries: [], contingencias: [], reposicao: null,
      diferencas: [], conferencia: null });
    expect(await pendencias()).toBeUndefined();
  });

  it('às 2 horas o atraso aparece no ecrã; às 12, também no início do director', async () => {
    const [nova, media, velha] = [await pagar(), await pagar(), await pagar()];
    await envelhecer(media.factura.numero, 2.5);
    expect(await acompanhar()).toMatchObject({ totais: { aEspera: 3, atrasados: 1, atrasadosGraves: 0 }, atrasados: [{ numero: media.factura.numero, horas: 2, grave: false, estado: 'por_assinar' }] });
    expect(await pendencias()).toBeUndefined();
    await envelhecer(velha.factura.numero, 12.1);
    const { totais, atrasados } = await acompanhar();
    expect(totais).toMatchObject({ aEspera: 3, atrasados: 2, atrasadosGraves: 1 });
    expect(atrasados.map((x) => [x.numero, x.grave])).toEqual([[velha.factura.numero, true], [media.factura.numero, false]]);
    expect(atrasados.map((x) => x.numero)).not.toContain(nova.factura.numero);
    expect(await pendencias()).toEqual({ rejeitados: 0, atrasados: 1, paragens: 0 });
    // Só o director: a secretaria e o subdirector administrativo têm o mesmo início, sem isto
    expect((await ctx.como(a.contas.secretaria).get('/inicio/escola')).body.pendencias.facturas).toBeUndefined();
    // O módulo desligado também cala o início
    await ligar(false);
    try { expect(await pendencias()).toBeUndefined(); } finally { await ligar(true); }
  });

  it('uma paragem diz quem a resolve; uma penalização e as notas de crédito ficam à vista', async () => {
    const p = await facturado();
    agt.ordens.penalizar('W1');
    const tarde = await facturado();
    agt.ordens.recusar('E28');
    const presa = await pagar();
    await anular(p);
    await trabalhar();
    const r = await acompanhar();
    expect(r.paragens).toMatchObject([{ motivo: 'adesao', codigo: 'E28', resolve: 'escola', serie: null }]);
    expect(r.comAviso).toMatchObject([{ numero: tarde.factura.numero, avisos: [{ codigo: 'W1' }] }]);
    expect(r.notasCredito).toMatchObject([{ numero: 'NC NCLDA/1', factura: p.factura.numero, motivo: 'Pagamento em duplicado', total: 1500 }]);
    expect((await doc(presa.factura.numero)).estado).toBe('parado');
    expect(await pendencias()).toEqual({ rejeitados: 0, atrasados: 0, paragens: 1 });
  });

  it('só o director lá chega, e só ao que é da sua escola', async () => {
    const p = await rejeitado();
    for (const conta of [a.contas.secretaria, a.contas.adao, a.contas.subAdministrativo]) {
      expect((await ctx.como(conta).get('/facturacao/acompanhamento')).status).toBe(403);
      expect((await ctx.como(conta).post(`/facturacao/facturas/${p.factura.id}/substituir`).send({})).status).toBe(403);
    }
    expect((await acompanhar(b)).rejeitados).toEqual([]);
    expect((await director(b).get(`/facturacao/facturas/${p.factura.id}`)).status).toBe(404);
    expect((await director(b).post(`/facturacao/facturas/${p.factura.id}/substituir`).send({})).status).toBe(404);
    expect((await director(b).post(`/facturacao/facturas/${p.factura.id}/notas-credito`).send({ motivo: 'Intruso', linhas: [{ ordem: 1, valor: 1 }] })).status).toBe(404);
  });
});

describe('Em papel', () => {
  const pdf = (id, conta = a.contas.secretaria, caminho = '/facturacao/facturas') => ctx.como(conta).post(`${caminho}/${id}/impressoes`).send({}).buffer().parse((res, fim) => {
    const partes = []; res.on('data', (x) => partes.push(x)); res.on('end', () => fim(null, Buffer.concat(partes))); });

  it('a nota de crédito sai logo que está assinada, com a factura e o motivo', async () => {
    const p = await facturado();
    const { notaCredito } = (await anular(p)).body;
    expect((await pdf(notaCredito.id)).status).toBe(409);
    await enviador.assinar();
    const r = await pdf(notaCredito.id);
    expect([r.status, r.headers['content-disposition']]).toEqual([200, expect.stringMatching(/nota-credito-NC-NCLDA-1\.pdf/)]);
    const texto = semEspacos(textoPdf(r.body));
    for (const t of ['NOTA DE CRÉDITO', p.factura.numero, 'Pagamento em duplicado', 'Original', 'SEM VALOR FISCAL']) expect(texto).toContain(semEspacos(t));
    // Validada a nota, a 2.ª via da factura diz que está anulada
    await trabalhar();
    expect(semEspacos(textoPdf((await pdf(p.factura.id)).body))).toContain('ANULADA');
  });
});

describe('A base de dados recusa, mesmo que a aplicação se engane', () => {
  /** Copia um documento com outros dados, sem o deixar gravado. */
  const copiar = (id, d) => ctx.bd.transaccao(async (tx) => {
    for (const x of [d].flat()) {
      await tx.query('INSERT INTO fiscal_documentos SELECT (jsonb_populate_record(x, $2::jsonb)).* FROM fiscal_documentos x WHERE x.id = $1',
        [id, JSON.stringify({ id: crypto.randomUUID(), sequencia: 900 + (seguinte += 1), numero: `${x.tipo ?? 'FR'} X/${900 + seguinte}`, estado: 'por_assinar', chave_id: null, assinatura: null, assinado_em: null, ...x })]);
    }
    throw new Error('aceite');
  });
  const nota = (id, d = {}) => ({ tipo: 'NC', pagamento_id: null, referencia_documento_id: id, natureza: 'rectificacao', motivo: 'Engano', ...d });

  it('uma nota que passe o valor da factura, ou sobre o que não é uma factura válida do mesmo cliente', async () => {
    const [p, ma] = [await facturado(), await rejeitado()];
    const { id, liquido, imposto, total } = await doc(p.factura.numero);
    const metade = { liquido: 700, imposto: 50, total: 750 };
    await expect(copiar(id, nota(id))).rejects.toThrow('aceite');
    await expect(copiar(id, [nota(id, metade), nota(id, metade)])).rejects.toThrow(/não bate certo|check/);
    await expect(copiar(id, [nota(id, { liquido: 600, imposto: 150, total: 750 }), nota(id, { liquido: 600, imposto: 150, total: 750 })])).rejects.toThrow('aceite');
    await expect(copiar(id, nota(id, { liquido: liquido + 1, imposto, total: total + 1 }))).rejects.toThrow(/não bate certo/);
    await expect(copiar(id, nota(id, { ...metade, natureza: 'anulacao' }))).rejects.toThrow(/não bate certo/);
    await expect(copiar(id, [nota(id, metade), nota(id, { natureza: 'anulacao' })])).rejects.toThrow(/não bate certo/);
    await expect(copiar(id, nota(ma.factura.id))).rejects.toThrow(/só uma factura válida/);
    await expect(copiar(id, nota(id, { cliente_nif: '5000000077' }))).rejects.toThrow(/mesmo cliente/);
    await expect(copiar(id, nota(id, { ambiente: 'producao' }))).rejects.toThrow(/mesmo ambiente/);
  });

  it('uma substituição do que não foi rejeitado, ou de outro pagamento; e anular sem nota', async () => {
    const [p, ma] = [await facturado(), await rejeitado()];
    await expect(copiar(ma.factura.id, { corrige_documento_id: ma.factura.id })).rejects.toThrow('aceite');
    await expect(copiar(p.factura.id, { corrige_documento_id: p.factura.id })).rejects.toThrow(/rejeitado pela AGT/);
    await expect(copiar(ma.factura.id, { corrige_documento_id: ma.factura.id, pagamento_id: p.id })).rejects.toThrow(/não diz respeito ao mesmo/);
    const mudar = () => ctx.bd.query(`UPDATE fiscal_documentos SET estado = 'anulado' WHERE id = $1`, [p.factura.id]);
    await expect(mudar()).rejects.toThrow(/só se anula com uma nota de crédito válida/);
    await anular(p); // passada, mas ainda por validar
    await expect(mudar()).rejects.toThrow(/só se anula com uma nota de crédito válida/);
  });
});
