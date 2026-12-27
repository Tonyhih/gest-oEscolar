import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { RepositorioFacturacao } from '../../src/repositorios/RepositorioFacturacao.js';
import { RegistarSerie } from '../../src/aplicacao/facturacao/index.js';
import { publicador } from '../../src/aplicacao/observadores/index.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 5: registar um pagamento cria a factura-recibo na mesma transacção. Com o módulo
// desligado nada muda; ficam gravados os dois ou nenhum; um pedido repetido não cria dois; uma escola não vê os de outra.
// NIF e nomes inventados. Os pagamentos em paralelo provam-se num PostgreSQL verdadeiro (tests/bd/pagamentos-concorrentes.js).

const ANO = Number(hojeEmAngola().slice(0, 4));
const HOJE = new Date().toISOString().slice(0, 10);
let ctx, a, b;

const contar = async (tabela, onde = 'true', p = []) => (await ctx.um(`SELECT count(*)::int AS n FROM ${tabela} WHERE ${onde}`, p)).n;
/** Quantas linhas tem cada tabela que um pagamento pode tocar. */
const TABELAS = ['pagamentos', 'pagamento_itens', 'auditoria', 'avisos', 'fiscal_documentos', 'fiscal_linhas', 'fiscal_clientes', 'fiscal_por_facturar'];
const contagens = async () => Object.fromEntries(await Promise.all(TABELAS.map(async (t) => [t, await contar(t)])));
const ligar = (escola, ligada) => ctx.um('UPDATE escolas SET facturacao_electronica = $2 WHERE id = $1', [escola.id, ligada]);
const serie = (codigo) => ctx.um('SELECT * FROM fiscal_series WHERE codigo = $1', [codigo]);
const documento = (id) => ctx.um('SELECT * FROM fiscal_documentos WHERE pagamento_id = $1', [id]);

const registarSerie = (escola, d = {}) => comContexto(ctx.bdApp, ContextoEscola.daEscola(escola.id), (l) => new RegistarSerie({
  repositorio: new RepositorioFacturacao(l, l.contexto, { publicador }), relogio: null,
}).executar(escola.director, { estabelecimentoId: escola.sede, tipo: 'FR', ano: ANO, codigo: 'FRA1', ultimo: 1000, ...d }));

let seguinte = 0;
/** Uma rubrica do preçário da escola, já com o IVA (ou sem ele, com fiscalidade: null). */
async function rubrica(escola, { nome = `Rubrica ${++seguinte}`, valor = 1500, fiscalidade = ['SE', 'isento_ensino'], multa = 0 } = {}) {
  return (await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, multa_percentagem, tipo_operacao, tratamento_iva)
    VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), $2, 'outro', $3, $4, $5, $6) RETURNING id`,
  [escola.id, nome, valor, multa, fiscalidade?.[0] ?? null, fiscalidade?.[1] ?? null])).id;
}
async function cobranca(escola, { rubricaId, valor = 1500, descricao = `Cobrança ${++seguinte}`, vencimento = HOJE, mes = null, aluno = escola.aluno, ...r } = {}) {
  return (await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, mes_referencia, criado_por)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
  [escola.id, aluno, rubricaId ?? await rubrica(escola, { valor, ...r }), descricao, valor, vencimento, mes, escola.director.id])).id;
}
const pagar = (escola, cobrancas, d = {}, chave = null, aluno = escola.aluno) => {
  const r = ctx.como(escola.secretaria).post(`/alunos/${aluno}/pagamentos`);
  if (chave) r.set('Idempotency-Key', chave);
  return r.send({ cobrancas, metodo: 'numerario', ...d });
};
const ficha = async (escola, aluno = escola.aluno) => (await ctx.como(escola.secretaria).get(`/alunos/${aluno}/financas`)).body;

/** Paga e confirma que nada ficou: nem o pagamento, nem a factura, nem o número, nem a auditoria. */
async function recusado(escola, cobrancas, d, estado, mensagem, codigoSerie = 'FRA1') {
  const antes = [await contagens(), await serie(codigoSerie)];
  const r = await pagar(escola, cobrancas, d);
  expect([r.status, r.body.mensagem]).toEqual([estado, expect.stringMatching(mensagem)]);
  expect([await contagens(), await serie(codigoSerie)]).toEqual(antes);
  for (const id of cobrancas) expect((await ctx.um('SELECT estado FROM cobrancas WHERE id = $1', [id])).estado).toBe('pendente');
}

/** Uma escrita na tabela falha de propósito enquanto fn corre. */
async function comFalhaEm(tabela, quando, fn) {
  await ctx.um(`CREATE FUNCTION falhar_de_proposito() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha de propósito'; END $$`);
  try {
    await ctx.um(`CREATE TRIGGER falhar_de_proposito BEFORE INSERT ON ${tabela} FOR EACH ROW WHEN (${quando}) EXECUTE FUNCTION falhar_de_proposito()`);
    await fn();
  } finally { await ctx.um('DROP FUNCTION falhar_de_proposito() CASCADE'); }
}

beforeAll(async () => {
  ctx = await criarContexto();
  const preparar = async (codigo, nif, contas) => {
    const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
    const director = { id: (await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id])).id, perfil: 'director', escolaId: id };
    const aluno = await ctx.um(`SELECT a.id, e.id AS encarregado, e.nome FROM alunos a JOIN aluno_encarregados ae ON ae.aluno_id = a.id AND ae.principal
      JOIN encarregados e ON e.id = ae.encarregado_id WHERE a.escola_id = $1 ORDER BY a.nome LIMIT 1`, [id]);
    await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em)
      VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral', '85200', '2026-01-01')`, [id, nif]);
    const estabelecimento = async (nome, agt) => (await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt)
      VALUES ($1, $2, 'Rua Inventada, 1', $3) RETURNING id`, [id, nome, agt])).id;
    return { id, director, secretaria: contas.secretaria, contaDirector: contas.director, aluno: aluno.id, encarregado: aluno.encarregado, nomeEncarregado: aluno.nome,
      sede: await estabelecimento('Sede', '1'), anexo: await estabelecimento('Anexo', '2') };
  };
  a = await preparar('LDA-101', '5000000001', A);
  b = await preparar('HBO-201', '5000000002', B);
}, 60000);

describe('Com o módulo desligado, tudo fica como hoje', () => {
  const CAMPOS_DO_PAGAMENTO = ['ano', 'anuladoMotivo', 'dataPagamento', 'estado', 'id', 'itens', 'metodo', 'numero', 'numeroTexto', 'referencia', 'registadoPor', 'valorTotal'];
  const semFactura = async () => {
    const c = await cobranca(a, { fiscalidade: null, multa: 10, vencimento: '2026-01-10', mes: `${ANO + 1}-06-01` }); // sem IVA, com multa e adiantada
    const antes = await contagens();
    // Mesmo com os campos novos no pedido
    const r = await pagar(a, [c], { nifCliente: '5000000077', estabelecimento: a.sede });
    expect(r.status).toBe(201);
    expect(Object.keys(r.body).sort()).toEqual(CAMPOS_DO_PAGAMENTO);
    expect(r.body.itens).toEqual([{ descricao: expect.any(String), valor: 1500, multa: 150 }]);
    expect(await contagens()).toEqual({ ...antes, pagamentos: antes.pagamentos + 1, pagamento_itens: antes.pagamento_itens + 1,
      auditoria: antes.auditoria + 1, avisos: expect.any(Number) });
    const f = await ficha(a);
    expect(Object.keys(f).sort()).toEqual(['aluno', 'cobrancas', 'pagamentos', 'totais']);
    expect(Object.keys(f.pagamentos[0]).sort()).toEqual(CAMPOS_DO_PAGAMENTO);
    expect(await contar('rubricas', 'facturada_em IS NOT NULL')).toBe(0);
    const anulado = await ctx.como(a.contaDirector).post(`/pagamentos/${r.body.id}/anular`).send({ motivo: 'Engano' });
    expect([anulado.status, anulado.body.estado]).toEqual([200, 'anulado']);
  };

  it('desligado, o pagamento não cria factura, o JSON é o mesmo e anula-se como sempre', semFactura);

  it('ligado, mas ainda sem nenhuma série (ou só de formação), também', async () => {
    await ligar(a, true);
    await semFactura();
    await registarSerie(a, { codigo: 'FRFORMA', formacao: true });
    await semFactura();
  });

  it('desligado, mesmo com séries, também', async () => {
    await registarSerie(a);
    await ligar(a, false);
    await semFactura();
    expect(await serie('FRA1')).toMatchObject({ proximo: 1, estado: 'A' });
    await ligar(a, true);
  });
});

describe('Com o módulo ligado, o pagamento cria a factura-recibo', () => {
  it('com as linhas, o IVA de dentro do preço, o emissor e o cliente copiados, e a auditoria', async () => {
    const propina = await cobranca(a, { valor: 45000, descricao: 'Propina de teste', vencimento: HOJE });
    const uniforme = await cobranca(a, { valor: 100, descricao: 'Uniforme de teste', fiscalidade: ['TB', 'taxa_normal'], vencimento: `${ANO + 1}-01-10` });
    const r = await pagar(a, [uniforme, propina], { metodo: 'multicaixa', referencia: 'MCX-1' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ valorTotal: 45100, factura: { id: expect.any(String), numero: 'FR FRA1/1', estado: 'por_assinar', semValorFiscal: true } });
    const d = await documento(r.body.id);
    const aluno = await ctx.um('SELECT morada FROM alunos WHERE id = $1', [a.aluno]);
    expect(d).toMatchObject({ escola_id: a.id, sequencia: 1, numero: 'FR FRA1/1', tipo: 'FR', data: hojeEmAngola(), estabelecimento_id: a.sede, ambiente: 'simulado',
      contingencia: false, formacao: false, emissor_nif: '5000000001', emissor_nome: 'Colégio Fictício', emissor_morada: 'Rua Inventada, 1',
      cliente_nome: a.nomeEncarregado, cliente_morada: aluno.morada, cliente_nif: null, liquido: 45087.71, imposto: 12.29, total: 45100, estado: 'por_assinar',
      corrige_documento_id: null, referencia_documento_id: null });
    const linhas = await ctx.todos('SELECT *, preco_base::text AS base, preco_unitario::text AS unitario FROM fiscal_linhas WHERE documento_id = $1 ORDER BY ordem', [d.id]);
    expect(linhas).toMatchObject([
      { ordem: 1, descricao: 'Propina de teste', tipo_operacao: 'SE', quantidade: 1, taxa: 0, codigo_isencao: 'M21', mencao: expect.stringMatching(/artigo 12/),
        liquido: 45000, imposto: 0, cobranca_id: propina, data_servico: HOJE, ordem_original: null },
      { ordem: 2, descricao: 'Uniforme de teste', tipo_operacao: 'TB', taxa: 14, codigo_isencao: null, mencao: null, base: '87.719298', unitario: '87.7192980000',
        liquido: 87.71, imposto: 12.29, cobranca_id: uniforme },
    ]);
    expect(await serie('FRA1')).toMatchObject({ proximo: 2, estado: 'U', ultima_emissao_em: d.emitido_em });
    expect(await ctx.um(`SELECT escola_id, entidade_id, utilizador_id, depois FROM auditoria WHERE accao = 'emitir_factura_recibo'`)).toEqual({
      escola_id: a.id, entidade_id: a.aluno, utilizador_id: d.emitido_por,
      depois: { factura: 'FR FRA1/1', recibo: r.body.numeroTexto, total: 45100, iva: 12.29, ambiente: 'simulado' } });
    // As rubricas facturadas mantêm o nome
    const rub = (await ctx.um('SELECT rubrica_id AS id FROM cobrancas WHERE id = $1', [propina])).id;
    expect((await ctx.como(a.contaDirector).patch(`/financas/rubricas/${rub}`).send({ nome: 'Outro nome' })).status).toBe(422);
  });

  it('a ficha mostra a factura de cada pagamento e o que o ecrã precisa para a seguinte', async () => {
    const f = await ficha(a);
    expect(f.pagamentos.filter((p) => p.factura).map((p) => p.factura.numero)).toEqual(['FR FRA1/1']);
    expect(f.facturacao).toEqual({ estabelecimentos: [{ id: a.sede, nome: 'Sede' }], semValorFiscal: true,
      cliente: { nome: a.nomeEncarregado, nif: null, aceitaNif: true } });
  });

  it('no regime de exclusão não se liquida IVA', async () => {
    await ctx.um(`UPDATE fiscal_escolas SET regime_iva = 'exclusao' WHERE escola_id = $1`, [a.id]);
    const r = await pagar(a, [await cobranca(a, { valor: 100, fiscalidade: ['TB', 'taxa_normal'] })]);
    expect(await documento(r.body.id)).toMatchObject({ liquido: 100, imposto: 0, total: 100 });
    await ctx.um(`UPDATE fiscal_escolas SET regime_iva = 'geral' WHERE escola_id = $1`, [a.id]);
  });

  it('se a escola mudar de morada, a factura antiga mantém a que tinha', async () => {
    const r = await pagar(a, [await cobranca(a)]);
    await ctx.um(`UPDATE fiscal_escolas SET morada_fiscal = 'Rua Nova, 2' WHERE escola_id = $1`, [a.id]);
    expect((await documento(r.body.id)).emissor_morada).toBe('Rua Inventada, 1');
    expect((await documento((await pagar(a, [await cobranca(a)])).body.id)).emissor_morada).toBe('Rua Nova, 2');
  });
});

describe('Quem recebe a factura', () => {
  it('o primeiro NIF fica no encarregado e vale para as seguintes; outro NIF é recusado', async () => {
    const r = await pagar(a, [await cobranca(a)], { nifCliente: '5000 000 077' });
    expect(await documento(r.body.id)).toMatchObject({ cliente_nif: '5000000077', cliente_nome: a.nomeEncarregado });
    expect((await ficha(a)).facturacao.cliente).toEqual({ nome: a.nomeEncarregado, nif: '5000000077', aceitaNif: true });
    // O nome também fica o da factura, mesmo que a ficha do encarregado mude
    await ctx.um(`UPDATE encarregados SET nome = 'Outro Nome' WHERE id = $1`, [a.encarregado]);
    const outra = await pagar(a, [await cobranca(a)]);
    expect(await documento(outra.body.id)).toMatchObject({ cliente_nif: '5000000077', cliente_nome: a.nomeEncarregado });
    await recusado(a, [await cobranca(a)], { nifCliente: '5000000078' }, 422, /outro NIF/);
    await recusado(a, [await cobranca(a)], { nifCliente: '999999999X' }, 422, /NIF inválido/);
    expect((await pagar(a, [await cobranca(a)], { nifCliente: '5000000077' })).status).toBe(201);
    expect(await contar('fiscal_clientes')).toBe(1);
    await expect(ctx.bd.query(`UPDATE fiscal_clientes SET nif = '5000000078'`)).rejects.toThrow(/já tem documentos que contam/);
    await expect(ctx.bd.query('DELETE FROM fiscal_clientes')).rejects.toThrow(/já tem documentos que contam/);
  });

  it('sem encarregado, sai em nome do aluno, e com NIF pede para o registar', async () => {
    const sozinho = await ctx.um(`INSERT INTO alunos (escola_id, numero_processo, nome, data_nascimento, sexo)
      VALUES ($1, 'P-SOZINHO', 'Aluno Sem Encarregado', '2000-01-01', 'F') RETURNING id`, [a.id]);
    const c = await cobranca(a, { aluno: sozinho.id });
    expect((await pagar(a, [c], { nifCliente: '5000000079' }, null, sozinho.id)).body.mensagem).toMatch(/registe primeiro o encarregado/);
    const r = await pagar(a, [c], {}, null, sozinho.id);
    expect(await documento(r.body.id)).toMatchObject({ cliente_nome: 'Aluno Sem Encarregado', cliente_nif: null });
    expect((await ficha(a, sozinho.id)).facturacao.cliente).toEqual({ nome: 'Aluno Sem Encarregado', nif: null, aceitaNif: false });
  });
});

describe('Ficam gravados o pagamento e a factura, ou nenhum dos dois', () => {
  it('com uma rubrica sem IVA, recusa e não grava nada', async () => {
    const boa = await cobranca(a);
    await recusado(a, [boa, await cobranca(a, { fiscalidade: null })], {}, 422, /ainda não tem o tipo de operação e o IVA/);
    // O mês em curso não é adiantado, e uma rubrica com multa paga a tempo também não a leva
    const r = await pagar(a, [boa, await cobranca(a, { mes: `${HOJE.slice(0, 7)}-01`, multa: 10 })]);
    expect(r.status).toBe(201);
    expect(r.body.factura.numero).toMatch(/^FR FRA1/);
  });

  it('em Cabinda, o que leva IVA é recusado e o que é isento segue', async () => {
    const { provincia } = await ctx.um('SELECT provincia FROM escolas WHERE id = $1', [a.id]);
    await ctx.um(`UPDATE escolas SET provincia = 'Cabinda' WHERE id = $1`, [a.id]);
    await recusado(a, [await cobranca(a, { fiscalidade: ['TB', 'taxa_normal'] })], {}, 422, /Cabinda/);
    expect((await pagar(a, [await cobranca(a)])).status).toBe(201);
    await ctx.um('UPDATE escolas SET provincia = $2 WHERE id = $1', [a.id, provincia]);
  });

  it('com a escola por acabar de preparar, ou no modo factura e recibo, recusa', async () => {
    const mudar = (coluna, valor) => ctx.um(`UPDATE fiscal_escolas SET ${coluna} = $2 WHERE escola_id = $1`, [a.id, valor]);
    for (const [coluna, valor, bom, mensagem] of [['adesao_agt_em', null, '2026-01-01', /adesão à AGT/], ['codigo_actividade', null, '85200', /código de actividade/],
      ['modo', 'factura_e_recibo', 'factura_recibo', /só emite facturas-recibo/], ['nif', '5000000009', '5000000001', /Não há uma série de factura-recibo/],
      ['ambiente', 'testes', 'simulado', /Não há uma série de factura-recibo/]]) {
      await mudar(coluna, valor);
      await recusado(a, [await cobranca(a)], {}, 422, mensagem);
      await mudar(coluna, bom);
    }
  });

  it.each([
    ['a gravar o pagamento', 'pagamento_itens', 'true'],
    ['a gravar as linhas da factura', 'fiscal_linhas', 'NEW.ordem = 1'],
    ['na última escrita, a auditoria da factura', 'auditoria', "NEW.accao = 'emitir_factura_recibo'"],
  ])('se falhar %s, tudo volta atrás e o número sai no pagamento seguinte', async (_, tabela, quando) => {
    const c = await cobranca(a);
    const { proximo } = await serie('FRA1');
    await comFalhaEm(tabela, quando, () => recusado(a, [c], {}, 422, /.+/));
    expect((await pagar(a, [c])).body.factura.numero).toBe(`FR FRA1/${proximo}`);
  });

  it('todos os pagamentos com factura têm o mesmo total, e os números seguem sem saltos', async () => {
    const docs = await ctx.todos(`SELECT d.sequencia, d.total, p.valor_total FROM fiscal_documentos d JOIN pagamentos p ON p.id = d.pagamento_id
      WHERE d.escola_id = $1 ORDER BY d.sequencia`, [a.id]);
    expect(docs.map((d) => d.sequencia)).toEqual(docs.map((_, i) => i + 1));
    expect(docs.every((d) => d.total === d.valor_total)).toBe(true);
    expect((await serie('FRA1')).proximo).toBe(docs.length + 1);
  });
});

describe('Com multa ou com um mês adiantado, o pagamento regista-se sem factura', () => {
  const atrasada = () => cobranca(a, { multa: 10, vencimento: '2026-01-10' });
  const adiantada = () => cobranca(a, { mes: `${ANO + 1}-12-01` });
  const porFacturar = (id) => ctx.um('SELECT * FROM fiscal_por_facturar WHERE pagamento_id = $1', [id]);

  it('fica o pagamento inteiro por facturar, com o motivo guardado, na ficha e na auditoria, sem gastar número', async () => {
    for (const [cobrancas, motivos, total] of [[[await atrasada()], ['multa'], 1650], [[await cobranca(a), await adiantada()], ['adiantado'], 3000],
      [[await atrasada(), await adiantada()], ['multa', 'adiantado'], 3150]]) {
      const antes = [await contagens(), await serie('FRA1')];
      const r = await pagar(a, cobrancas);
      expect([r.status, r.body.valorTotal, r.body.semFactura]).toEqual([201, total, { motivos }]);
      expect(r.body).not.toHaveProperty('factura');
      expect(await porFacturar(r.body.id)).toMatchObject({ escola_id: a.id, motivos, nif: '5000000077', estabelecimento_id: null });
      expect((await ficha(a)).pagamentos.find((p) => p.id === r.body.id).semFactura).toEqual({ motivos });
      const depois = await contagens();
      expect(depois).toMatchObject({ pagamentos: antes[0].pagamentos + 1, fiscal_por_facturar: antes[0].fiscal_por_facturar + 1, auditoria: antes[0].auditoria + 2,
        fiscal_documentos: antes[0].fiscal_documentos, fiscal_linhas: antes[0].fiscal_linhas });
      expect(await serie('FRA1')).toEqual(antes[1]);
      expect((await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'pagamento_por_facturar' ORDER BY id DESC LIMIT 1`)).depois)
        .toEqual({ recibo: r.body.numeroTexto, total, motivos });
    }
  });

  it('guarda o estabelecimento e o NIF indicados para quando se puder facturar; um NIF errado ou o edifício de outra escola são recusados', async () => {
    const r = await pagar(a, [await atrasada()], { estabelecimento: a.sede });
    expect((await porFacturar(r.body.id)).estabelecimento_id).toBe(a.sede);
    await recusado(a, [await atrasada()], { nifCliente: '5000000078' }, 422, /outro NIF/);
    await recusado(a, [await atrasada()], { estabelecimento: b.sede }, 404, /Estabelecimento/);
  });

  it('não depende da série nem da rubrica, que só contam quando se facturar', async () => {
    await ctx.um(`UPDATE fiscal_escolas SET ambiente = 'testes' WHERE escola_id = $1`, [a.id]);
    const r = await pagar(a, [await cobranca(a, { multa: 10, vencimento: '2026-01-10', fiscalidade: null })]);
    await ctx.um(`UPDATE fiscal_escolas SET ambiente = 'simulado' WHERE escola_id = $1`, [a.id]);
    expect([r.status, r.body.semFactura]).toEqual([201, { motivos: ['multa'] }]);
  });

  it('sem factura, anula-se como sempre; o registo de que ficou sem ela não muda', async () => {
    const r = await pagar(a, [await atrasada()]);
    const x = await ctx.como(a.contaDirector).post(`/pagamentos/${r.body.id}/anular`).send({ motivo: 'Engano' });
    expect([x.status, x.body.estado]).toEqual([200, 'anulado']);
    await expect(ctx.bd.query('DELETE FROM fiscal_por_facturar WHERE pagamento_id = $1', [r.body.id])).rejects.toThrow(/só aceita inserções/);
  });

  it('se não der para guardar o motivo, o pagamento também não fica', async () => {
    await comFalhaEm('fiscal_por_facturar', 'true', async () => recusado(a, [await atrasada()], {}, 422, /.+/));
  });
});

describe('Pedidos repetidos', () => {
  it('o mesmo pedido enviado outra vez (telemóvel sem rede) devolve a mesma factura', async () => {
    const c = await cobranca(a);
    const chave = 'pagamento-repetido-0001';
    const r1 = await pagar(a, [c], {}, chave);
    const antes = [await contagens(), await serie('FRA1')];
    const r2 = await pagar(a, [c], {}, chave);
    expect([r1.status, r2.status, r2.headers['idempotent-replayed']]).toEqual([201, 201, 'true']);
    expect(r2.body).toEqual(r1.body);
    expect([await contagens(), await serie('FRA1')]).toEqual(antes);
  });

  it('pagar outra vez a mesma cobrança é recusado, e a base não aceita segunda factura do mesmo pagamento', async () => {
    const c = await cobranca(a);
    const r = await pagar(a, [c]);
    const antes = [await contagens(), await serie('FRA1')];
    expect((await pagar(a, [c])).status).toBe(409);
    expect([await contagens(), await serie('FRA1')]).toEqual(antes);
    const copia = (mudar) => ctx.bd.query(`INSERT INTO fiscal_documentos SELECT (jsonb_populate_record(d, $2::jsonb)).* FROM fiscal_documentos d WHERE d.pagamento_id = $1`,
      [r.body.id, JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', ...mudar })]);
    await expect(copia({ sequencia: 900, numero: 'FR FRA1/900' })).rejects.toThrow(/fiscal_documentos_um_por_pagamento/);
    await expect(copia({ estado: 'rejeitado', chave_id: '00000000-0000-4000-8000-000000000002', assinatura: 'a.b.c', assinado_em: '2026-12-27T00:00:00Z' })).rejects.toThrow(/serie_id_sequencia/); // o número de outro documento
  });
});

describe('Estabelecimentos', () => {
  it('com séries em dois, tem de se escolher em qual foi; um fechado ou sem série não serve', async () => {
    await registarSerie(a, { codigo: 'FRANEXO', estabelecimentoId: a.anexo });
    expect((await ficha(a)).facturacao.estabelecimentos.map((e) => e.nome).sort()).toEqual(['Anexo', 'Sede']);
    await recusado(a, [await cobranca(a)], {}, 422, /escolha em qual/);
    expect((await pagar(a, [await cobranca(a)], { estabelecimento: a.anexo })).body.factura.numero).toBe('FR FRANEXO/1');
    await recusado(a, [await cobranca(a)], { estabelecimento: b.sede }, 422, /não está em uso ou não tem uma série/);
    await ctx.um('UPDATE fiscal_estabelecimentos SET activo = false WHERE id = $1', [a.anexo]);
    await recusado(a, [await cobranca(a)], { estabelecimento: a.anexo }, 422, /não está em uso/);
    expect((await pagar(a, [await cobranca(a)])).body.factura.numero).toMatch(/^FR FRA1\//); // volta a haver só um
  });

});

describe('Anular um pagamento com factura', () => {
  // O resto está em facturacao-correccoes.test.js: aqui ninguém envia, e a AGT nunca responde
  it('é recusado enquanto a AGT não responder; desligado o módulo, uma factura de ensaio não o impede', async () => {
    const r = await pagar(a, [await cobranca(a)]);
    const antes = await contagens();
    const x = await ctx.como(a.contaDirector).post(`/pagamentos/${r.body.id}/anular`).send({ motivo: 'Engano' });
    expect([x.status, x.body.mensagem]).toEqual([409, expect.stringMatching(/ainda espera pela AGT/)]);
    expect(await contagens()).toEqual(antes);
    expect((await ctx.um('SELECT estado FROM pagamentos WHERE id = $1', [r.body.id])).estado).toBe('valido');
    await ligar(a, false);
    const y = await ctx.como(a.contaDirector).post(`/pagamentos/${r.body.id}/anular`).send({ motivo: 'Engano' });
    expect([y.status, y.body]).toEqual([200, { id: r.body.id, estado: 'anulado' }]);
    expect(await contar('fiscal_documentos')).toBe(antes.fiscal_documentos);
    await ligar(a, true);
  });
});

describe('Uma escola não vê nem usa os documentos de outra', () => {
  it('a B tem os seus números e não vê os da A; o que a A liga não muda a B', async () => {
    expect((await pagar(b, [await cobranca(b)])).body.factura).toBeUndefined(); // a B está desligada
    await ligar(b, true);
    await registarSerie(b, { codigo: 'FRB1' });
    const r = await pagar(b, [await cobranca(b)]);
    expect(r.body.factura.numero).toBe('FR FRB1/1');
    expect((await documento(r.body.id)).emissor_nif).toBe('5000000002');
    expect((await pagar(b, [await cobranca(a)])).status).toBe(404);
    expect((await ctx.como(b.secretaria).get(`/alunos/${a.aluno}/financas`)).status).toBe(404);
    const daA = await ctx.um('SELECT pagamento_id AS id FROM fiscal_documentos WHERE escola_id = $1 LIMIT 1', [a.id]);
    expect((await ctx.como(b.contaDirector).post(`/pagamentos/${daA.id}/anular`).send({ motivo: 'Intruso' })).status).toBe(404);
  });

  it('na base de dados, sem filtrar pela escola, a B não lê, não muda, não apaga e não cria nada da A', async () => {
    const daA = await ctx.um('SELECT * FROM fiscal_documentos WHERE escola_id = $1 LIMIT 1', [a.id]);
    await comContexto(ctx.bdApp, ContextoEscola.daEscola(b.id), async (l) => {
      expect((await l.query('SELECT DISTINCT escola_id FROM fiscal_documentos')).rows).toEqual([{ escola_id: b.id }]);
      expect((await l.query('SELECT DISTINCT escola_id FROM fiscal_linhas')).rows).toEqual([{ escola_id: b.id }]);
      expect((await l.query('SELECT 1 FROM fiscal_clientes')).rows).toEqual([]);
      expect((await l.query('SELECT 1 FROM fiscal_por_facturar')).rows).toEqual([]);
      for (const sql of [`UPDATE fiscal_documentos SET estado = 'anulado' WHERE escola_id = $1`, 'DELETE FROM fiscal_documentos WHERE escola_id = $1',
        'DELETE FROM fiscal_linhas WHERE escola_id = $1', 'DELETE FROM fiscal_clientes WHERE escola_id = $1']) {
        const r = await l.query(sql, [a.id]);
        expect(r.rowCount ?? r.affectedRows, sql).toBe(0);
      }
      const inserir = (escola) => l.query(`INSERT INTO fiscal_linhas (escola_id, documento_id, ordem, codigo, descricao, tipo_operacao, quantidade, unidade, preco_base,
        preco_unitario, desconto, taxa, liquido, imposto) VALUES ($1, $2, 99, 'x', 'Intrusa', 'SG', 1, 'UN', 1, 1, 0, 14, 1, 0.14)`, [escola, daA.id]);
      await expect(inserir(a.id)).rejects.toThrow(/row-level security/);
      await expect(inserir(b.id)).rejects.toThrow(/foreign key/);
    });
    await comContexto(ctx.bdApp, ContextoEscola.nenhum(), async (l) => expect((await l.query('SELECT 1 FROM fiscal_documentos')).rows).toEqual([]));
    await expect(ctx.bd.query('DELETE FROM fiscal_documentos')).rejects.toThrow(/só aceita inserções/);
    await expect(ctx.bd.query('DELETE FROM fiscal_linhas')).rejects.toThrow(/só aceita inserções/);
  });
});

describe('Na base de dados, o que já fica pronto para as entregas seguintes', () => {
  // Aqui as facturas passam a decididas sem ninguém as assinar; a regra da assinatura prova-se em facturacao-assinatura.test.js.
  // São os últimos testes do ficheiro, e a base de dados morre com ele.
  beforeAll(() => ctx.um('ALTER TABLE fiscal_documentos DROP CONSTRAINT fiscal_documentos_assinatura'));
  /** Copia a primeira factura, como se a AGT já a tivesse decidido, com outros dados e sem deixar nada gravado. */
  const inserir = async (d, estado = 'valido') => {
    await ctx.um('ALTER TABLE fiscal_documentos DISABLE TRIGGER fiscal_documentos_guardar');
    await ctx.um('UPDATE fiscal_documentos SET estado = $1', [estado]);
    await ctx.um('ALTER TABLE fiscal_documentos ENABLE TRIGGER fiscal_documentos_guardar');
    return copiar(d);
  };
  const copiar = (d) => ctx.bd.transaccao(async (tx) => {
    const base = (await tx.query(`SELECT * FROM fiscal_documentos WHERE escola_id = $1 ORDER BY sequencia LIMIT 1`, [a.id])).rows[0];
    for (const [i, x] of [d].flat().entries()) {
      await tx.query('INSERT INTO fiscal_documentos SELECT (jsonb_populate_record(x, $2::jsonb)).* FROM fiscal_documentos x WHERE x.id = $1',
        [base.id, JSON.stringify({ id: `00000000-0000-4000-8000-00000000000${i + 1}`, sequencia: 900 + i, numero: `${x.tipo ?? 'FR'} X/${900 + i}`, pagamento_id: null, ...x, ...(x.sobre ? { [x.sobre]: base.id } : {}) })]);
    }
    throw new Error('aceite');
  });
  const nc = { tipo: 'NC', sobre: 'referencia_documento_id', natureza: 'anulacao', motivo: 'Engano' };

  it('um rejeitado só se substitui uma vez; uma nota de crédito diz sempre a factura, a natureza e o motivo', async () => {
    const { pagamento_id: pagamento } = await ctx.um('SELECT pagamento_id FROM fiscal_documentos WHERE escola_id = $1 ORDER BY sequencia LIMIT 1', [a.id]);
    const outra = { sobre: 'corrige_documento_id', pagamento_id: pagamento, estado: 'rejeitado' };
    await expect(inserir(outra, 'rejeitado')).rejects.toThrow('aceite');
    await expect(inserir([outra, outra], 'rejeitado')).rejects.toThrow(/corrige_documento_id/);
    await expect(inserir(nc)).rejects.toThrow('aceite');
    await expect(inserir({ ...nc, motivo: null })).rejects.toThrow(/nota_de_credito/);
    await expect(inserir({ ...nc, tipo: 'FT' })).rejects.toThrow(/nota_de_credito/);
  });

  it('não aceita recibos (RG) ainda, nem totais que não batem, nem uma FR sem pagamento', async () => {
    await expect(inserir({ tipo: 'RG' })).rejects.toThrow(/tipo_check/);
    await expect(inserir({ tipo: 'FT', total: 1 })).rejects.toThrow(/fiscal_documentos_total/);
    await expect(inserir({ tipo: 'FR' })).rejects.toThrow(/fr_do_pagamento/);
    await expect(inserir({ tipo: 'FT', numero: 'FT X/7' })).rejects.toThrow(/fiscal_documentos_numero/);
  });
});
