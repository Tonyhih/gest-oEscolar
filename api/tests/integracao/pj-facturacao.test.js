import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { A, ADMIN, B, CAL, alunoPorNome, criarContexto, mesLectivo, turmaDe } from './contexto.js';
import { PjFacturacaoFalsa } from './pjFacturacaoFalsa.js';

// RF122: a ligação à PJ Facturação. Do outro lado está uma PJ Facturação falsa, por HTTP a sério, que confere as assinaturas.

let ctx, pjf, escolaA, escolaB, graca, isabel, rubrica, alunos;
const director = () => ctx.como(A.director);
const secretaria = () => ctx.como(A.secretaria);
const ficha = async (aluno) => (await secretaria().get(`/alunos/${aluno.id}/financas`)).body;
const pagamentoDe = async (aluno, id) => (await ficha(aluno)).pagamentos.find((p) => p.id === id);
const trabalhar = (opcoes) => ctx.facturacao.trabalhador.correr(opcoes);
const pedidos = (pagamento) => ctx.todos('SELECT tipo, estado, tentativas, falha, falha_codigo, conteudo, proxima_em, ultima_tentativa FROM facturacao_pedidos WHERE pagamento_id = $1 ORDER BY tipo DESC', [pagamento.id]);
/** Faz chegar a hora de repetir. */
const jaEHora = () => ctx.todos(`UPDATE facturacao_pedidos SET proxima_em = now() WHERE estado = 'por_enviar'`);
const binario = (pedido) => pedido.buffer(true).parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });

/** Cobra um emolumento a um aluno e recebe-o. */
async function pagar(aluno, { como = A.secretaria, rubricaId = rubrica.id, ...resto } = {}) {
  const c = await ctx.como(como).post(`/alunos/${aluno.id}/cobrancas`).send({ rubrica: rubricaId });
  const r = await ctx.como(como).post(`/alunos/${aluno.id}/pagamentos`).send({ cobrancas: [c.body.id], metodo: 'transferencia', ...resto });
  expect(r.status).toBe(201);
  return r.body;
}
const anular = async (pagamento, motivo = 'Pagou duas vezes') => {
  const r = await director().post(`/pagamentos/${pagamento.id}/anular`).send({ motivo });
  expect(r.status).toBe(200);
};
const interruptor = (escola, activa) => ctx.como(ADMIN).patch(`/plataforma/escolas/${escola}/facturacao`).send({ activa });

beforeAll(async () => {
  pjf = await new PjFacturacaoFalsa().iniciar();
  ctx = await criarContexto({ facturacao: pjf.config });
  [escolaA, escolaB] = (await ctx.todos(`SELECT id FROM escolas WHERE codigo IN ('LDA-101', 'HBO-201') ORDER BY codigo DESC`)).map((e) => e.id);
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
  isabel = await alunoPorNome(ctx, 'Isabel Ndala');
  alunos = await ctx.todos(`SELECT id, nome FROM alunos WHERE escola_id = $1 ORDER BY nome`, [escolaA]);
  rubrica = (await director().post('/financas/rubricas').send({ nome: 'Declaração', tipo: 'emolumento', valor: 1500.5 })).body;
});
afterAll(() => pjf.parar());
beforeEach(() => { pjf.avaria = null; pjf.aoNascer = 'aceite'; });

describe('Com o interruptor desligado, o PJschool é o de sempre', () => {
  it('um pagamento não deixa pedido nenhum, não chama ninguém e responde o mesmo', async () => {
    const pago = await pagar(graca);
    await anular(pago);
    await pagar(isabel);
    expect(await trabalhar()).toBeNull();
    expect(pjf.pedidosFeitos).toEqual([]);
    expect(await ctx.todos('SELECT * FROM facturacao_pedidos')).toEqual([]);
    expect(Object.keys(pago).sort()).toEqual(['ano', 'anuladoMotivo', 'dataPagamento', 'estado', 'id', 'itens', 'metodo', 'numero', 'numeroTexto', 'referencia', 'registadoPor', 'valorTotal']);
    expect((await ficha(graca)).pagamentos[0]).not.toHaveProperty('facturacao');
  });

  it('a sessão do director não fala de facturação, e as rotas recusam', async () => {
    const { body } = await director().get('/auth/eu');
    const eu = body.utilizador ?? body;
    expect(JSON.stringify(eu)).not.toContain('facturacao');
    for (const r of [director().get('/facturacao'), secretaria().get('/facturacao/aviso'), director().post('/facturacao/ligacao').send({ codigo: 'ABCD-2345' }), director().delete('/facturacao/ligacao')]) {
      expect((await r).status).toBe(403);
    }
  });
});

describe('Ligar a escola', () => {
  it('só a administração da plataforma liga o interruptor, e fica na auditoria da escola', async () => {
    expect((await director().patch(`/plataforma/escolas/${escolaA}/facturacao`).send({ activa: true })).status).toBe(403);
    expect((await interruptor('00000000-0000-4000-8000-000000000000', true)).status).toBe(404);
    expect((await interruptor(escolaA, true)).body).toEqual({ id: escolaA, facturacao: true });
    const lista = (await ctx.como(ADMIN).get('/plataforma/escolas?limite=50')).body.dados;
    expect(lista.find((e) => e.id === escolaA).facturacao).toBe(true);
    expect(lista.find((e) => e.id === escolaB).facturacao).toBe(false);
    const [linha] = await ctx.todos(`SELECT escola_id, depois FROM auditoria WHERE accao = 'interruptor_facturacao'`);
    expect(linha).toMatchObject({ escola_id: escolaA, depois: { activa: true } });
  });

  it('o director passa a ver a página; a secretaria não', async () => {
    const de = async (quem) => { const { body } = await ctx.como(quem).get('/auth/eu'); return body.utilizador ?? body; };
    expect((await de(A.director)).painel.paginas).toContain('facturacao');
    expect((await de(A.secretaria)).painel.paginas).not.toContain('facturacao');
    expect((await de(A.secretaria)).escola.facturacao).toBe(true);
    expect((await de(B.director)).escola).not.toHaveProperty('facturacao');
    expect((await secretaria().get('/facturacao')).status).toBe(403);
    expect((await director().get('/facturacao')).body).toMatchObject({ configurada: true, estado: 'por_ligar', empresa: null, espera: { porEnviar: 0, itens: [] } });
  });

  it('por ligar, os pagamentos ainda não deixam pedidos', async () => {
    expect(await pedidos(await pagar(graca))).toEqual([]);
  });

  it('um código errado não liga; o certo traz a empresa, a loja, e leva as rubricas', async () => {
    const mau = await director().post('/facturacao/ligacao').send({ codigo: 'ZZZZ-9999' });
    expect(mau.status).toBe(422);
    expect(mau.body.mensagem).toMatch(/não serve/);
    const r = await director().post('/facturacao/ligacao').send({ codigo: pjf.novoCodigo() });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: 'ligada', empresa: { nome: 'Colégio de Ensaio, Lda.', nif: '5000000009' }, estabelecimento: { nome: 'Sede' }, falha: null, situacao: { podeFacturar: true, ensaio: true } });
    const [l] = [...pjf.ligacoes.values()];
    expect(l.referencia).toBe(escolaA);
    expect(l.rubricas).toContainEqual({ codigo: `R-${rubrica.id.replaceAll('-', '').slice(0, 12).toUpperCase()}`, nome: 'Declaração' });
    expect((await director().post('/facturacao/ligacao').send({ codigo: pjf.novoCodigo() })).status).toBe(409);
    expect((await ctx.todos(`SELECT 1 FROM auditoria WHERE accao = 'ligar_facturacao' AND escola_id = $1`, [escolaA])).length).toBe(1);
  });
});

describe('Um pagamento sai facturado sem ninguém escrever duas vezes', () => {
  let pago;
  it('o pedido grava-se com o pagamento, e a factura vem a seguir', async () => {
    pago = await pagar(graca);
    expect(pago).not.toHaveProperty('facturacao'); // a resposta ao balcão não espera por ninguém
    expect(await pedidos(pago)).toMatchObject([{ tipo: 'factura', estado: 'por_enviar', tentativas: 0 }]);
    expect((await pagamentoDe(graca, pago.id)).facturacao).toEqual({ estado: 'a_espera', falha: null, documentos: [] });
    const antes = pjf.documentos.length;
    await trabalhar();
    expect(pjf.documentos.length).toBe(antes + 1);
    expect(await pedidos(pago)).toMatchObject([{ estado: 'feito', tentativas: 1 }]);
    expect((await pagamentoDe(graca, pago.id)).facturacao).toMatchObject({ estado: 'facturado', documentos: [{ tipo: 'FR', estado: 'aceite', numero: pjf.documentos.at(-1).numero }] });
  });

  it('leva o encarregado, quem recebeu e o valor certo, e não leva o aluno nem um NIF', async () => {
    const { corpo } = pjf.chamadas('POST', '/documentos').at(-1);
    expect(corpo).toMatchObject({ codigo: `pagamento:${pago.id}`, estabelecimento: pjf.estabelecimentos[0].id, cliente: { nome: 'Joana Lukeny', nif: null },
      linhas: [{ quantidade: '1.000', precoComIva: '1500.50', multa: false, mes: null }], pagamentos: [{ meio: 'transferencia', valor: '1500.50' }] });
    expect(corpo.registadoPor).toBeTruthy();
    expect(JSON.stringify(corpo)).not.toContain('Graça');
  });

  it('uma propina atrasada leva o mês, a multa numa linha à parte e o meio de pagamento', async () => {
    const classe = (await ctx.um('SELECT classe_id FROM turmas WHERE id = $1', [await turmaDe(ctx, 'LDA-101', '7')])).classe_id;
    const propina = (await director().post('/financas/rubricas').send({ nome: 'Propina 7.ª classe', tipo: 'propina', valor: 5000, classe, meses: [CAL.mes(0).numero, CAL.mes(1).numero], diaVencimento: 10, multaPercentagem: 10 })).body;
    await director().post(`/financas/rubricas/${propina.id}/gerar`);
    const devida = (await ficha(isabel)).cobrancas.find((c) => c.estado === 'pendente' && c.descricao.endsWith(mesLectivo(0)));
    expect((await secretaria().post(`/alunos/${isabel.id}/pagamentos`).send({ cobrancas: [devida.id], metodo: 'deposito' })).status).toBe(201);
    await trabalhar();
    const { corpo } = pjf.chamadas('POST', '/documentos').at(-1);
    const mes = CAL.mes(0).iso;
    expect(corpo.linhas).toMatchObject([{ precoComIva: '5000.00', mes, multa: false }, { precoComIva: '500.00', mes, multa: true }]);
    expect(corpo.pagamentos).toEqual([{ meio: 'outro', valor: '5500.00' }]);
    // A rubrica nova seguiu antes do pagamento dela
    expect(pjf.chamadas('PUT', '/rubricas').at(-1).corpo.rubricas.map((r) => r.nome)).toContain('Propina 7.ª classe');
  });

  it('o número vai no recibo e o PDF abre-se na secretaria', async () => {
    const { documentos: [d] } = (await pagamentoDe(graca, pago.id)).facturacao;
    const papel = await binario(secretaria().get(`/facturacao/documentos/${d.id}/pdf`));
    expect(papel.status).toBe(200);
    expect(papel.headers['content-type']).toMatch('application/pdf');
    expect(papel.body.toString()).toContain(d.numero);
    expect((await binario(secretaria().get(`/pagamentos/${pago.id}/recibo`))).status).toBe(200);
    expect((await ctx.como(B.secretaria).get(`/facturacao/documentos/${d.id}/pdf`)).status).toBe(404);
    expect((await ctx.como(A.adao).get(`/facturacao/documentos/${d.id}/pdf`)).status).toBe(403);
  });

  it('o encarregado vê e abre a factura dele, e nunca a de outro', async () => {
    const { id: joana } = await ctx.um(`SELECT id FROM encarregados WHERE nome = 'Joana Lukeny'`);
    const conta = await secretaria().post(`/encarregados/${joana}/acesso-portal`).send({ email: 'joana@familia.test' });
    const portal = ctx.como('joana@familia.test');
    await ctx.token('joana@familia.test', conta.body.palavraPasseProvisoria);
    const { financas } = (await portal.get(`/portal/alunos/${graca.id}`)).body;
    const { facturacao } = financas.pagamentos.find((p) => p.id === pago.id);
    expect(facturacao).toMatchObject({ estado: 'facturado', documentos: [{ tipo: 'FR' }] });
    expect(facturacao).not.toHaveProperty('falha');
    expect((await binario(portal.get(`/portal/facturas/${facturacao.documentos[0].id}/pdf`))).status).toBe(200);
    const deIsabel = (await ficha(isabel)).pagamentos.find((p) => p.facturacao).facturacao.documentos[0];
    expect((await portal.get(`/portal/facturas/${deIsabel.id}/pdf`)).status).toBe(404);
  });

  it('a outra escola, sem o interruptor, continua sem facturas', async () => {
    const [aluno] = await ctx.todos('SELECT id FROM alunos WHERE escola_id = $1 LIMIT 1', [escolaB]);
    const r = (await ctx.como(B.director).post('/financas/rubricas').send({ nome: 'Cartão', tipo: 'emolumento', valor: 500 })).body;
    expect(await pedidos(await pagar(aluno, { como: B.secretaria, rubricaId: r.id }))).toEqual([]);
  });
});

describe('A PJ Facturação em baixo', () => {
  it('os pagamentos registam-se na mesma e facturam-se quando ela voltar, uma vez cada um', async () => {
    pjf.avaria = 'cair';
    const lista = [];
    for (const a of alunos.slice(0, 3)) lista.push(await pagar(a));
    await trabalhar();
    const esperam = await Promise.all(lista.map(pedidos));
    // Tentou um, viu que não respondia e deixou os outros para depois
    expect(esperam.flat().reduce((s, p) => s + p.tentativas, 0)).toBe(1);
    expect(esperam.flat().every((p) => p.estado === 'por_enviar' && p.proxima_em > new Date())).toBe(true);
    const pagina = (await director().get('/facturacao')).body;
    expect(pagina.falha).toMatch(/não está a responder/);
    expect(pagina.espera).toMatchObject({ porEnviar: 3, atrasados: 0 });
    pjf.avaria = null;
    const antes = pjf.documentos.length;
    await jaEHora();
    await trabalhar();
    expect(pjf.documentos.length).toBe(antes + 3);
    expect((await director().get('/facturacao')).body).toMatchObject({ falha: null, espera: { porEnviar: 0 } });
  });

  it('uma resposta que se perde não dá duas facturas', async () => {
    const pago = await pagar(graca);
    const antes = pjf.documentos.length;
    pjf.avaria = 'perder';
    await trabalhar();
    expect(await pedidos(pago)).toMatchObject([{ estado: 'por_enviar', tentativas: 1 }]);
    expect(pjf.documentos.length).toBe(antes + 1);
    pjf.avaria = null;
    await jaEHora();
    await trabalhar();
    expect(pjf.documentos.length).toBe(antes + 1);
    expect((await pagamentoDe(graca, pago.id)).facturacao.documentos).toHaveLength(1);
  });

  it('dois servidores ao mesmo tempo não pedem o mesmo duas vezes', async () => {
    for (const a of alunos.slice(0, 4)) await pagar(a);
    const [feitos, antes] = [pjf.chamadas('POST', '/documentos').length, pjf.documentos.length];
    await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
    expect(pjf.documentos.length).toBe(antes + 4);
    expect(pjf.chamadas('POST', '/documentos').length).toBe(feitos + 4);
  });

  it('uma rubrica sem IVA segura só o pagamento dela, e diz o que falta', async () => {
    const cartao = (await director().post('/financas/rubricas').send({ nome: 'Cartão de aluno', tipo: 'emolumento', valor: 700 })).body;
    pjf.semIva.add('Cartão de aluno');
    const preso = await pagar(graca, { rubricaId: cartao.id });
    const livre = await pagar(isabel);
    await trabalhar();
    expect((await pagamentoDe(isabel, livre.id)).facturacao.estado).toBe('facturado');
    expect((await pagamentoDe(graca, preso.id)).facturacao).toMatchObject({ estado: 'a_espera', falha: 'Falta escolher o IVA de «Cartão de aluno».' });
    pjf.semIva.clear();
    const r = await director().post('/facturacao/tentar');
    expect(r.body.espera.porEnviar).toBe(0);
    expect((await pagamentoDe(graca, preso.id)).facturacao.estado).toBe('facturado');
  });

  it('ao fim de 3 dias avisa quem trata dos pagamentos', async () => {
    pjf.avaria = 'cair';
    const pago = await pagar(graca);
    expect((await secretaria().get('/facturacao/aviso')).body).toEqual({ estado: 'ligada', porEnviar: 1, atrasados: 0 });
    await ctx.todos(`UPDATE facturacao_pedidos SET criado_em = now() - interval '3 days 1 minute' WHERE pagamento_id = $1`, [pago.id]);
    expect((await secretaria().get('/facturacao/aviso')).body.atrasados).toBe(1);
    expect((await director().get('/facturacao')).body.espera).toMatchObject({ atrasados: 1, itens: [{ recibo: pago.numeroTexto, aluno: 'Graça Lukeny', atrasado: true }] });
    pjf.avaria = null;
    await jaEHora();
    await trabalhar();
  });
});

describe('Anular um pagamento', () => {
  it('com o pedido ainda por sair, retira-o e não há factura', async () => {
    const pago = await pagar(graca);
    const antes = pjf.pedidosFeitos.length;
    await anular(pago);
    expect(await pedidos(pago)).toMatchObject([{ tipo: 'factura', estado: 'retirado' }]);
    await trabalhar();
    expect(pjf.pedidosFeitos.length).toBe(antes);
    expect((await pagamentoDe(graca, pago.id)).facturacao).toMatchObject({ estado: 'anulado', documentos: [] });
  });

  it('já facturado, pede a nota de crédito', async () => {
    const pago = await pagar(graca);
    await trabalhar();
    await anular(pago, 'O encarregado pagou duas vezes a mesma declaração');
    expect((await pagamentoDe(graca, pago.id)).facturacao.estado).toBe('por_anular');
    await trabalhar();
    const f = (await pagamentoDe(graca, pago.id)).facturacao;
    expect(f).toMatchObject({ estado: 'anulado' });
    expect(f.documentos.map((d) => [d.tipo, d.estado]).sort()).toEqual([['FR', 'aceite'], ['NC', 'por_enviar']]);
    pjf.mudar(pjf.documentos.at(-1), 'aceite');
    await trabalhar({ avisadas: new Set(pjf.ligacoes.keys()) });
    expect((await pagamentoDe(graca, pago.id)).facturacao).toMatchObject({ estado: 'anulado', documentos: [{ estado: 'anulado' }, { estado: 'aceite' }] });
    expect(pjf.pedidosFeitos.filter((p) => p.caminho.endsWith('/notas-credito'))).toHaveLength(1);
    const { corpo } = pjf.pedidosFeitos.findLast((p) => p.caminho.endsWith('/notas-credito'));
    expect(corpo.motivo.length).toBeLessThanOrEqual(46);
    expect(corpo.motivo).toMatch(/^O encarregado pagou duas vezes/);
  });

  it('enquanto a AGT não responde à factura, a nota de crédito espera; o aviso da PJ Facturação fá-la sair', async () => {
    pjf.aoNascer = 'enviado';
    const pago = await pagar(graca);
    await trabalhar();
    await anular(pago);
    await trabalhar();
    expect((await pagamentoDe(graca, pago.id)).facturacao).toMatchObject({ estado: 'por_anular', falha: expect.stringMatching(/espera pela resposta da AGT/) });
    pjf.mudar(pjf.documentos.findLast((d) => d.tipo === 'FR'), 'aceite');
    await trabalhar({ avisadas: new Set(pjf.ligacoes.keys()) });
    expect((await pagamentoDe(graca, pago.id)).facturacao.estado).toBe('anulado');
  });

  it('com o pedido saído e sem resposta, só pergunta depois de ele caducar, e corrige a factura que afinal existe', async () => {
    const pago = await pagar(graca);
    pjf.avaria = 'perder';
    await trabalhar();
    pjf.avaria = null;
    await anular(pago);
    const [factura, anulacao] = await pedidos(pago);
    expect(factura.estado).toBe('retirado');
    expect(anulacao.proxima_em - factura.ultima_tentativa).toBe(5.5 * 60 * 1000);
    await director().post('/facturacao/tentar'); // nem com pressa
    expect((await pedidos(pago))[1].estado).toBe('por_enviar');
    await ctx.todos(`UPDATE facturacao_pedidos SET proxima_em = now(), ultima_tentativa = CASE WHEN tipo = 'factura' THEN now() - interval '6 minutes' ELSE ultima_tentativa END WHERE pagamento_id = $1`, [pago.id]);
    await trabalhar();
    expect((await pagamentoDe(graca, pago.id)).facturacao).toMatchObject({ estado: 'anulado' });
    expect(pjf.documentos.at(-1)).toMatchObject({ tipo: 'NC' });
  });

  it('com o pedido saído que nunca lá chegou, fica tudo como se não tivesse havido', async () => {
    const pago = await pagar(graca);
    pjf.avaria = 'cair';
    await trabalhar();
    pjf.avaria = null;
    await anular(pago);
    const antes = pjf.documentos.length;
    await jaEHora();
    await trabalhar();
    expect(await pedidos(pago)).toMatchObject([{ estado: 'retirado' }, { tipo: 'anulacao', estado: 'feito' }]);
    expect(pjf.documentos.length).toBe(antes);
  });

  it('uma factura que substituiu a recusada depois da anulação também se corrige', async () => {
    pjf.aoNascer = 'recusado';
    const pago = await pagar(graca);
    await trabalhar();
    expect((await pagamentoDe(graca, pago.id)).facturacao.estado).toBe('recusado');
    await anular(pago);
    await trabalhar();
    expect((await pagamentoDe(graca, pago.id)).facturacao.estado).toBe('anulado');
    pjf.aoNascer = 'aceite';
    pjf.juntar(`pagamento:${pago.id}`, { tipo: 'FR', total: 1500.5 });
    await trabalhar({ avisadas: new Set(pjf.ligacoes.keys()) });
    expect((await pagamentoDe(graca, pago.id)).facturacao).toMatchObject({ estado: 'anulado' });
    expect(pjf.documentos.at(-1).tipo).toBe('NC');
  });
});

describe('O que muda na PJ Facturação chega cá', () => {
  const avisar = ({ caminho, corpo, cabecalhos }) => request(ctx.app).post(caminho).set(cabecalhos).send(corpo);

  it('o aviso assinado aceita-se; um falso, um antigo ou um para outro caminho, não', async () => {
    const [ligacao] = pjf.ligacoes.keys();
    expect((await avisar(pjf.aviso(ligacao))).status).toBe(204);
    expect((await avisar(pjf.aviso(ligacao, { instante: new Date(Date.now() - 6 * 60 * 1000).toISOString() }))).status).toBe(401);
    expect((await avisar(pjf.aviso(ligacao, { privada: pjf.config.privada }))).status).toBe(401);
    const bom = pjf.aviso(ligacao);
    expect((await avisar({ ...bom, corpo: bom.corpo.replace('ha_novidades', 'ha_novidade5') })).status).toBe(401);
    expect((await avisar({ ...bom, caminho: `${bom.caminho}?a=1` })).status).toBe(401);
    expect((await request(ctx.app).post(bom.caminho).send({})).status).toBe(401);
  });

  it('o mês pago adiantado mostra a factura-recibo quando ele começa', async () => {
    const pago = await pagar(isabel);
    await trabalhar();
    const fa = pjf.documentos.findLast((d) => d.tipo === 'FR');
    Object.assign(fa, { tipo: 'FA' });
    pjf.juntar(`pagamento:${pago.id}`, { tipo: 'NC', total: fa.total, factura: fa.id });
    pjf.juntar(`pagamento:${pago.id}`, { tipo: 'FR', total: fa.total });
    pjf.mudar(fa, 'anulado');
    await trabalhar({ avisadas: new Set(pjf.ligacoes.keys()) });
    const f = (await pagamentoDe(isabel, pago.id)).facturacao;
    expect(f.estado).toBe('facturado');
    expect(f.documentos).toHaveLength(3);
  });

  it('a conferência do dia seguinte vai buscar o que se perdeu', async () => {
    const pago = await pagar(isabel);
    await trabalhar();
    const d = pjf.documentos.findLast((x) => x.tipo === 'FR');
    d.data = new Date(Date.now() + 3600000 - 86400000).toISOString().slice(0, 10); // foi ontem
    await ctx.todos('DELETE FROM facturacao_documentos WHERE id = $1', [d.id]);
    await ctx.todos('UPDATE facturacao_escolas SET conferencia = NULL');
    await trabalhar({ avisadas: new Set(pjf.ligacoes.keys()) });
    expect((await pagamentoDe(isabel, pago.id)).facturacao.documentos).toMatchObject([{ numero: d.numero }]);
    expect((await director().get('/facturacao')).body.conferencia).toEqual({ dia: d.data, documentos: 1, emFalta: [] });
  });
});

describe('Desligar', () => {
  it('desligada do lado de lá, os pagamentos continuam a guardar o pedido até se voltar a ligar', async () => {
    const [[ligacao, l]] = pjf.ligacoes;
    l.activa = false;
    const pago = await pagar(graca);
    await trabalhar();
    expect((await director().get('/facturacao')).body).toMatchObject({ estado: 'cortada', espera: { porEnviar: 1 } });
    const outro = await pagar(isabel);
    expect(await pedidos(outro)).toMatchObject([{ estado: 'por_enviar' }]);
    expect((await director().post('/facturacao/ligacao').send({ codigo: pjf.novoCodigo() })).body).toMatchObject({ estado: 'ligada', espera: { porEnviar: 0 } });
    expect([...pjf.ligacoes.keys()]).toEqual([ligacao]);
    expect((await pagamentoDe(graca, pago.id)).facturacao.estado).toBe('facturado');
  });

  it('com duas lojas, espera que o director escolha a desta escola', async () => {
    await director().delete('/facturacao/ligacao');
    pjf.ligacoes.get([...pjf.ligacoes.keys()][0]).referencia = 'outra'; // para nascer uma ligação nova
    pjf.estabelecimentos.push({ id: '3f0c1f5e-0f55-4b1f-9d7c-0d5a5f7c1a11', nome: 'Viana', pronto: true });
    expect((await director().post('/facturacao/ligacao').send({ codigo: pjf.novoCodigo() })).body).toMatchObject({ estabelecimento: null, estabelecimentos: [{ nome: 'Sede' }, { nome: 'Viana' }] });
    const pago = await pagar(graca);
    await trabalhar();
    expect(await pedidos(pago)).toMatchObject([{ estado: 'por_enviar', tentativas: 0 }]);
    expect((await director().patch('/facturacao/ligacao').send({ estabelecimento: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    const r = await director().patch('/facturacao/ligacao').send({ estabelecimento: pjf.estabelecimentos[1].id });
    expect(r.body).toMatchObject({ estabelecimento: { nome: 'Viana' }, espera: { porEnviar: 0 } });
    expect(pjf.chamadas('POST', '/documentos').at(-1).corpo.estabelecimento).toBe(pjf.estabelecimentos[1].id);
  });

  it('desligada pelo director, os pagamentos novos deixam de pedir factura e as antigas continuam à vista', async () => {
    const antiga = (await ficha(graca)).pagamentos.find((p) => p.facturacao?.estado === 'facturado');
    expect((await director().delete('/facturacao/ligacao')).body.estado).toBe('desligada');
    expect((await director().delete('/facturacao/ligacao')).status).toBe(409);
    expect(await pedidos(await pagar(graca))).toEqual([]);
    expect((await pagamentoDe(graca, antiga.id)).facturacao.estado).toBe('facturado');
    expect((await secretaria().get(`/facturacao/documentos/${antiga.facturacao.documentos[0].id}/pdf`)).status).toBe(422);
  });
});

describe('Um servidor sem a PJ Facturação configurada', () => {
  it('não tem trabalho por trás, não mostra o interruptor e recusa avisos', async () => {
    const outro = await criarContexto();
    expect(outro.facturacao).toBeNull();
    const [escola] = (await outro.como(ADMIN).get('/plataforma/escolas')).body.dados;
    expect(escola).not.toHaveProperty('facturacao');
    expect((await request(outro.app).post('/api/v1/facturacao/avisos').send({})).status).toBe(401);
  });
});
