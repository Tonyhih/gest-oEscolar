import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { casosDeUsoFacturacao, verificacaoDiaria, verificarFacturas, VerificarFacturas } from '../../src/aplicacao/facturacao/index.js';
import { resumir } from '../../src/aplicacao/facturacao/resumir.js';
import { ConsultasIntegridadeFiscal } from '../../src/repositorios/RepositorioIntegridadeFiscal.js';
import { ConteudoFiscal, EstadoDocumentoFiscal } from '../../src/dominio/facturacao/index.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 6: a base recusa mudar ou apagar uma factura emitida; se alguém o fizer por fora, com os
// gatilhos desligados, a verificação encontra e a emissão da escola pára. NIF e nomes inventados. As emissões em simultâneo
// provam-se num PostgreSQL verdadeiro (tests/bd/cadeia-concorrente.js).

const ANO = Number(hojeEmAngola().slice(0, 4));
const HOJE = new Date().toISOString().slice(0, 10);
let ctx, a, b;

const naEscola = (escola, fn) => comContexto(ctx.bdApp, ContextoEscola.daEscola(escola.id), fn);
const verificar = (escola) => naEscola(escola, (l) => verificarFacturas(l).executar(escola.id));
const resumo = ({ problemas }) => problemas.map((p) => `${p.tipo} ${p.serie}/${p.de}${p.ate === p.de ? '' : `-${p.ate}`}`);
const documentos = (escola) => ctx.todos('SELECT * FROM fiscal_documentos WHERE escola_id = $1 ORDER BY serie_id, sequencia', [escola.id]);

let seguinte = 0;
async function pagar(escola, { valor = 1500, multa = 0, vencimento = HOJE } = {}) {
  const { id: rubrica } = await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, multa_percentagem, tipo_operacao, tratamento_iva)
    VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), $2, 'outro', $3, $4, 'TB', 'taxa_normal') RETURNING id`, [escola.id, `Rubrica ${++seguinte}`, valor, multa]);
  const { id } = await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
    VALUES ($1, $2, $3, 'Uniforme', $4, $5, $6) RETURNING id`, [escola.id, escola.aluno, rubrica, valor, vencimento, escola.director.id]);
  const r = await ctx.como(escola.secretaria).post(`/alunos/${escola.aluno}/pagamentos`).send({ cobrancas: [id], metodo: 'numerario' });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
}

/** Como quem tem acesso total à base: desliga os gatilhos, altera e volta a ligá-los. */
async function porFora(sql, p) {
  const tabelas = ['fiscal_documentos', 'fiscal_linhas', 'fiscal_series'];
  for (const t of tabelas) await ctx.um(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
  try { await ctx.um(sql, p); } finally { for (const t of tabelas) await ctx.um(`ALTER TABLE ${t} ENABLE TRIGGER USER`); }
}
/** Altera uma coluna por fora, vê o que a verificação diz e repõe-na. */
async function alterar(tabela, id, coluna, valor) {
  const chave = tabela === 'fiscal_linhas' ? 'documento_id' : 'id';
  const { antes } = await ctx.um(`SELECT ${coluna}::text AS antes FROM ${tabela} WHERE ${chave} = $1`, [id]);
  await porFora(`UPDATE ${tabela} SET ${coluna} = $2 WHERE ${chave} = $1`, [id, valor]);
  const r = await verificar(a);
  await porFora(`UPDATE ${tabela} SET ${coluna} = $2 WHERE ${chave} = $1`, [id, antes]);
  return resumo(r);
}

beforeAll(async () => {
  ctx = await criarContexto();
  const preparar = async (codigo, nif, contas, serie) => {
    const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
    const director = { id: (await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id])).id, perfil: 'director', escolaId: id };
    const { aluno } = await ctx.um('SELECT aluno_id AS aluno FROM aluno_encarregados WHERE escola_id = $1 ORDER BY aluno_id LIMIT 1', [id]);
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
    await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em)
      VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral', '85200', '2026-01-01')`, [id, nif]);
    const sede = (await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Sede', 'Rua Inventada, 1', '1') RETURNING id`, [id])).id;
    const escola = { id, codigo, director, secretaria: contas.secretaria, contaDirector: contas.director, aluno, sede };
    await naEscola(escola, (l) => casosDeUsoFacturacao(l).registarSerie.executar(director, { estabelecimentoId: sede, tipo: 'FR', ano: ANO, codigo: serie, ultimo: 1000 }));
    return escola;
  };
  a = await preparar('LDA-101', '5000000001', A, 'FRA1');
  b = await preparar('HBO-201', '5000000002', B, 'FRB1');
}, 60000);

describe('Cada factura sai fechada e ligada à anterior', () => {
  it('a primeira não tem anterior; as outras levam o resumo da que têm antes, em cada escola', async () => {
    expect(resumo(await verificar(a))).toEqual([]); // ainda sem nenhuma
    for (let i = 0; i < 5; i++) await pagar(a, { valor: 100 + i });
    for (let i = 0; i < 2; i++) await pagar(b);
    for (const escola of [a, b]) {
      const docs = await documentos(escola);
      expect(docs.map((d) => d.resumo_anterior)).toEqual([null, ...docs.slice(0, -1).map((d) => d.resumo)]);
      expect(new Set(docs.map((d) => d.resumo)).size).toBe(docs.length);
      for (const d of docs) expect(d.resumo).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(await verificar(a)).toEqual({ integra: true, documentos: 5, problemas: [] });
    expect(await verificar(b)).toEqual({ integra: true, documentos: 2, problemas: [] });
  });

  it('todas as colunas entram no resumo, menos o estado, a assinatura e os resumos; uma coluna nova obriga a decidir', async () => {
    const colunas = async (t) => (await ctx.todos(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, [t])).map((r) => r.c).sort();
    expect(await colunas('fiscal_documentos')).toEqual([...ConteudoFiscal.COLUNAS, 'estado', 'resumo', 'resumo_anterior', 'chave_id', 'assinatura', 'assinado_em'].sort());
    expect(await colunas('fiscal_linhas')).toEqual([...ConteudoFiscal.COLUNAS_LINHA].sort());
  });

  it('o resumo não depende do fuso nem do formato das datas da ligação', async () => {
    await naEscola(a, async (l) => {
      await l.query(`SET TIME ZONE 'Asia/Tokyo'`);
      await l.query(`SET DateStyle = 'SQL, DMY'`);
      try { expect(await verificarFacturas(l).executar(a.id)).toMatchObject({ integra: true, documentos: 5 }); }
      finally { await l.query('RESET TIME ZONE'); await l.query('RESET DateStyle'); }
    });
  });
});

describe('A base de dados recusa', () => {
  const RECUSA = /não se altera|só aceita inserções/;

  it('mudar qualquer coluna de uma factura ou de uma linha, e apagar qualquer das duas, mesmo ao dono das tabelas', async () => {
    const [d] = await documentos(a);
    const antes = await ctx.todos('SELECT * FROM fiscal_linhas WHERE documento_id = $1', [d.id]);
    const valor = (tipo) => ({ uuid: 'gen_random_uuid()', integer: '77', smallint: '7', numeric: '7', boolean: 'true', date: `'2020-01-01'`, 'timestamp with time zone': 'now()' })[tipo] ?? `'x'`;
    for (const [tabela, chave] of [['fiscal_documentos', 'id'], ['fiscal_linhas', 'documento_id']]) {
      const colunas = await ctx.todos(`SELECT column_name AS c, data_type AS t FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name <> 'estado'`, [tabela]);
      for (const { c, t } of colunas) {
        await expect(ctx.um(`UPDATE ${tabela} SET ${c} = ${valor(t)} WHERE ${chave} = $1`, [d.id]), `${tabela}.${c}`).rejects.toThrow(RECUSA);
      }
      await expect(ctx.um(`DELETE FROM ${tabela} WHERE ${chave} = $1`, [d.id])).rejects.toThrow(RECUSA);
      await expect(ctx.um(`TRUNCATE ${tabela} CASCADE`)).rejects.toThrow(/não se esvazia/);
    }
    // Nem pela API: o papel dela tem as mesmas recusas
    await naEscola(a, async (l) => {
      await expect(l.query('UPDATE fiscal_documentos SET total = 1 WHERE id = $1', [d.id])).rejects.toThrow(RECUSA);
      await expect(l.query('ALTER TABLE fiscal_documentos DISABLE TRIGGER USER')).rejects.toThrow(/must be owner/);
    });
    expect((await documentos(a))[0]).toEqual(d);
    expect(await ctx.todos('SELECT * FROM fiscal_linhas WHERE documento_id = $1', [d.id])).toEqual(antes);
  });

  it('acrescentar uma linha a uma factura emitida', async () => {
    const [d] = await documentos(a);
    await expect(ctx.um(`INSERT INTO fiscal_linhas SELECT (jsonb_populate_record(l, '{"ordem": 9}')).* FROM fiscal_linhas l WHERE l.documento_id = $1`, [d.id])).rejects.toThrow(/não se alteram/);
  });

  it('gravar uma factura sem resumo, sem linhas ou que não continue a anterior', async () => {
    const [ultimo] = (await documentos(a)).slice(-1);
    const gravar = (mudar, { linhas = true } = {}) => ctx.bd.transaccao(async (tx) => {
      const n = mudar.sequencia ?? ultimo.sequencia + 1;
      const { rows: [d] } = await tx.query(`INSERT INTO fiscal_documentos SELECT (jsonb_populate_record(d, $2::jsonb)).* FROM fiscal_documentos d WHERE d.id = $1 RETURNING id`,
        [ultimo.id, JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', tipo: 'FT', pagamento_id: null, sequencia: n, numero: `FT FRA1/${n}`, resumo: null, resumo_anterior: null })]);
      if (linhas) await tx.query(`INSERT INTO fiscal_linhas SELECT (jsonb_populate_record(l, $2::jsonb)).* FROM fiscal_linhas l WHERE l.documento_id = $1`, [ultimo.id, JSON.stringify({ documento_id: d.id })]);
      if (mudar.resumo) await tx.query('UPDATE fiscal_documentos SET resumo = $2, resumo_anterior = $3 WHERE id = $1', [d.id, mudar.resumo, mudar.anterior ?? null]);
    });
    const certo = { resumo: 'f'.repeat(64), anterior: ultimo.resumo };
    await expect(gravar({})).rejects.toThrow(/não ficou fechado/);
    await expect(gravar(certo, { linhas: false })).rejects.toThrow(/não ficou fechado/);
    await expect(gravar({ ...certo, anterior: null })).rejects.toThrow(/não continua a cadeia/);
    await expect(gravar({ ...certo, anterior: 'e'.repeat(64) })).rejects.toThrow(/não continua a cadeia/);
    await expect(gravar({ ...certo, sequencia: 900, anterior: null })).rejects.toThrow(/não continua a cadeia/);
    expect(await documentos(a)).toHaveLength(5);
  });

  it('só deixa avançar o estado, pelas mesmas transições do domínio, e isso não estraga o resumo', async () => {
    const [d] = await documentos(a);
    // Assinado primeiro: sem assinatura não se sai de «por assinar» (facturacao-chaves.test.js)
    const { id: chave } = await ctx.um(`INSERT INTO fiscal_chaves (escola_id, nif, ambiente, publica, impressao_digital, cofre, chave_envolvida, vetor, marca, cifrado)
      VALUES ($1, '5000000001', 'simulado', 'x', repeat('a', 64), repeat('b', 64), '\\x00', repeat('v', 12)::bytea, repeat('m', 16)::bytea, '\\x00') RETURNING id`, [a.id]);
    const ASSINAR = `chave_id = CASE WHEN estado = 'por_assinar' THEN '${chave}'::uuid ELSE chave_id END,
      assinatura = CASE WHEN estado = 'por_assinar' THEN 'a.b.c' ELSE assinatura END, assinado_em = CASE WHEN estado = 'por_assinar' THEN now() ELSE assinado_em END`;
    const mudar = (tx, estado) => tx.query(`UPDATE fiscal_documentos SET estado = $2, ${ASSINAR} WHERE id = $1`, [d.id, estado]);
    // Só uma nota de crédito válida, da factura toda, a anula (069): aqui faz-se de conta que há uma
    const comNotaValida = (tx) => tx.query(`INSERT INTO fiscal_documentos SELECT (jsonb_populate_record(x, $2::jsonb)).* FROM fiscal_documentos x WHERE x.id = $1`, [d.id, JSON.stringify({
      id: '00000000-0000-4000-8000-000000000009', sequencia: 900, numero: 'NC X/900', tipo: 'NC', pagamento_id: null, referencia_documento_id: d.id, natureza: 'anulacao', motivo: 'Engano' })]);
    const metodos = ['assinar', 'enviar', 'parar', 'retomar', 'validar', 'rejeitar', 'anular'];
    const estados = EstadoDocumentoFiscal.valores;
    const dominio = estados.flatMap((de) => metodos.flatMap((m) => { try { return [`${de} → ${EstadoDocumentoFiscal.de(de)[m]().valor}`]; } catch { return []; } }));
    const caminho = { por_assinar: [], por_enviar: ['por_enviar'], parado: ['por_enviar', 'parado'], enviado: ['por_enviar', 'enviado'],
      valido: ['por_enviar', 'enviado', 'valido'], rejeitado: ['por_enviar', 'enviado', 'rejeitado'], anulado: ['por_enviar', 'enviado', 'valido', 'anulado'] };
    const aceites = [];
    for (const de of estados) {
      for (const para of estados.filter((e) => e !== de)) {
        const erro = await ctx.bd.transaccao(async (tx) => {
          for (const e of caminho[de]) {
            if (e === 'anulado') await comNotaValida(tx);
            await mudar(tx, e);
          }
          if (de === 'valido') await comNotaValida(tx);
          await mudar(tx, para);
          throw new Error('aceite');
        }).catch((e) => e);
        if (erro.message === 'aceite') aceites.push(`${de} → ${para}`);
        else expect(erro.message).toMatch(/Transição de estado inválida \(documento fiscal\)/);
      }
    }
    expect(aceites.sort()).toEqual(dominio.sort());
    // Avançar não toca no resumo: a verificação só estranha a assinatura inventada
    await ctx.bd.transaccao(async (tx) => {
      await mudar(tx, 'por_enviar');
      const v = await new VerificarFacturas({ consultas: ConsultasIntegridadeFiscal.de(tx), resumir, assinaturaConfere: () => true }).executar(a.id);
      expect(v).toMatchObject({ integra: true });
      throw new Error('desfazer');
    }).catch((e) => { if (e.message !== 'desfazer') throw e; });
  });
});

describe('Alterada por fora, a verificação encontra', () => {
  it('o valor, o cliente, a data, a hora, o pagamento ou uma linha, por pouco que seja', async () => {
    const [, d] = await documentos(a);
    const outro = (await documentos(a))[3];
    for (const [coluna, valor] of [['cliente_nome', `${d.cliente_nome} `], ['cliente_nif', '5000000099'], ['data', '2020-01-01'], ['numero', 'FR FRA2/2'],
      ['emitido_em', new Date(d.emitido_em.getTime() + 1)], ['emitido_por', (await ctx.um('SELECT id FROM utilizadores WHERE escola_id = $1 AND id <> $2 LIMIT 1', [a.id, d.emitido_por])).id]]) {
      expect(await alterar('fiscal_documentos', d.id, coluna, valor), coluna).toEqual(['alterado FRA1/2']);
    }
    await porFora('UPDATE fiscal_documentos SET liquido = liquido - 1, total = total - 1 WHERE id = $1', [d.id]);
    expect(resumo(await verificar(a))).toEqual(['alterado FRA1/2']);
    await porFora('UPDATE fiscal_documentos SET liquido = liquido + 1, total = total + 1 WHERE id = $1', [d.id]);
    for (const [coluna, valor] of [['descricao', 'Outra coisa'], ['preco_base', '1.000001'], ['liquido', '0.01'], ['cobranca_id', null]]) {
      expect(await alterar('fiscal_linhas', outro.id, coluna, valor), coluna).toEqual(['alterado FRA1/4']);
    }
    expect(await verificar(a)).toEqual({ integra: true, documentos: 5, problemas: [] });
  });

  it('uma factura apagada, a meio ou a última, mesmo recuando a série', async () => {
    const guardado = async (id) => [await ctx.um('SELECT to_jsonb(d) AS d FROM fiscal_documentos d WHERE id = $1', [id]), await ctx.todos('SELECT to_jsonb(l) AS l FROM fiscal_linhas l WHERE documento_id = $1', [id])];
    const apagar = async (id) => { await porFora('DELETE FROM fiscal_linhas WHERE documento_id = $1', [id]); await porFora('DELETE FROM fiscal_documentos WHERE id = $1', [id]); };
    // A ordem de fora: sem gatilhos, o de fecho (adiado) também não corre
    const repor = async ([d, linhas]) => {
      await porFora('INSERT INTO fiscal_documentos SELECT (jsonb_populate_record(NULL::fiscal_documentos, $1::jsonb)).*', [JSON.stringify(d.d)]);
      for (const { l } of linhas) await porFora('INSERT INTO fiscal_linhas SELECT (jsonb_populate_record(NULL::fiscal_linhas, $1::jsonb)).*', [JSON.stringify(l)]);
    };
    const docs = await documentos(a);
    for (const [i, esperado] of [[2, ['em_falta FRA1/3']], [4, ['em_falta FRA1/5']]]) {
      const copia = await guardado(docs[i].id);
      await apagar(docs[i].id);
      expect(resumo(await verificar(a))).toEqual(esperado);
      if (i === 4) {
        await porFora(`UPDATE fiscal_series SET proximo = 5 WHERE codigo = 'FRA1'`);
        expect(resumo(await verificar(a))).toEqual(esperado);
        await porFora(`UPDATE fiscal_series SET proximo = 6 WHERE codigo = 'FRA1'`);
      }
      await repor(copia);
      expect(await verificar(a)).toMatchObject({ integra: true, documentos: 5 });
    }
  });

  it('a cadeia inteira refeita com os resumos certos, porque a verificação anterior guardou o último', async () => {
    const antes = await ctx.todos('SELECT id, liquido, total, resumo, resumo_anterior FROM fiscal_documentos WHERE escola_id = $1 ORDER BY sequencia', [a.id]);
    const { CadeiaFiscal } = await import('../../src/dominio/facturacao/index.js');
    const consultas = new ConsultasIntegridadeFiscal(ctx.todos);
    let anterior = null;
    for (const [i, { id }] of antes.entries()) {
      if (i === 1) await porFora('UPDATE fiscal_documentos SET liquido = liquido - 1, total = total - 1 WHERE id = $1', [id]);
      const novo = CadeiaFiscal.resumoDe(await consultas.documento(id, a.id), anterior, resumir);
      await porFora('UPDATE fiscal_documentos SET resumo = $2, resumo_anterior = $3 WHERE id = $1', [id, novo, anterior]);
      anterior = novo;
    }
    expect(resumo(await verificar(a))).toEqual(['refeito FRA1/5']);
    // Uma verificação com problemas não passa a ser a referência
    expect(resumo(await verificar(a))).toEqual(['refeito FRA1/5']);
    for (const d of antes) await porFora('UPDATE fiscal_documentos SET liquido = $2, total = $3, resumo = $4, resumo_anterior = $5 WHERE id = $1', [d.id, d.liquido, d.total, d.resumo, d.resumo_anterior]);
    expect(await verificar(a)).toMatchObject({ integra: true });
  });
});

describe('Com uma alteração encontrada, a emissão da escola pára', () => {
  const dadosFiscais = async (escola) => (await ctx.como(escola.contaDirector).get('/facturacao/dados-fiscais')).body;
  const fichaDe = async (escola) => (await ctx.como(escola.secretaria).get(`/alunos/${escola.aluno}/financas`)).body;

  it('os pagamentos registam-se sem factura, a direcção vê o que foi, e volta tudo ao normal quando a verificação passar', async () => {
    const [d] = await documentos(a);
    const nome = d.cliente_nome;
    await porFora(`UPDATE fiscal_documentos SET cliente_nome = 'Outro' WHERE id = $1`, [d.id]);
    // Só depois de verificar é que se sabe
    expect((await pagar(a)).factura.numero).toBe('FR FRA1/6');
    expect((await fichaDe(a)).facturacao).not.toHaveProperty('emissaoParada');
    await verificar(a);

    const p = await pagar(a);
    expect(p.semFactura).toEqual({ motivos: ['emissao_parada'] });
    expect(p).not.toHaveProperty('factura');
    expect((await pagar(a, { multa: 10, vencimento: '2026-01-10' })).semFactura).toEqual({ motivos: ['multa', 'emissao_parada'] });
    expect((await fichaDe(a)).facturacao).toMatchObject({ emissaoParada: true });
    expect(await ctx.um(`SELECT proximo FROM fiscal_series WHERE codigo = 'FRA1'`)).toEqual({ proximo: 7 });
    expect((await dadosFiscais(a)).verificacao).toEqual({ verificadaEm: expect.any(String), documentos: 6, integra: false, totalProblemas: 1,
      problemas: [{ tipo: 'alterado', serie: 'FRA1', de: 1, ate: 1 }] });

    // A outra escola não é afectada, nem vê nada disto
    expect((await pagar(b)).factura.numero).toBe('FR FRB1/3');
    expect((await dadosFiscais(b)).verificacao).toMatchObject({ integra: true, documentos: 2 });

    await porFora('UPDATE fiscal_documentos SET cliente_nome = $2 WHERE id = $1', [d.id, nome]);
    await verificar(a);
    expect((await pagar(a)).factura.numero).toBe('FR FRA1/7');
    expect(await verificar(a)).toMatchObject({ integra: true, documentos: 7 });
  });

  it('nenhum outro caminho emite: a numeração também o recusa', async () => {
    const { Numeracao } = await import('../../src/aplicacao/facturacao/index.js');
    const { RepositorioFacturacao } = await import('../../src/repositorios/RepositorioFacturacao.js');
    const uow = (l) => new RepositorioFacturacao(l, l.contexto).consultas;
    await ctx.um(`INSERT INTO fiscal_verificacoes (escola_id, documentos, total_problemas, problemas, pontas) VALUES ($1, 0, 1, '[]', '[]')`, [b.id]);
    await expect(naEscola(b, (l) => new Numeracao(uow(l)).comNumero(b.id, { tipo: 'FR', estabelecimentoId: b.sede }, async () => {}))).rejects.toThrow(/emissão está parada/);
    await verificar(b);
  });
});

describe('Uma escola não vê a verificação nem as facturas de outra', () => {
  it('cada verificação lê e grava só a sua escola', async () => {
    await naEscola(b, async (l) => {
      expect((await l.query('SELECT DISTINCT escola_id FROM fiscal_verificacoes')).rows).toEqual([{ escola_id: b.id }]);
      await expect(l.query(`INSERT INTO fiscal_verificacoes (escola_id, documentos, total_problemas, problemas, pontas) VALUES ($1, 0, 0, '[]', '[]')`, [a.id])).rejects.toThrow(/row-level security/);
      // Pedir a verificação da outra escola não a lê: não há nada para ver nem onde gravar
      await expect(verificarFacturas(l).executar(a.id)).rejects.toThrow(/row-level security/);
    });
    await expect(ctx.um('UPDATE fiscal_verificacoes SET documentos = 0')).rejects.toThrow(/só aceita inserções/);
    await expect(ctx.um('DELETE FROM fiscal_verificacoes')).rejects.toThrow(/só aceita inserções/);
  });

  it('a verificação diária passa por todas as que têm facturas, mesmo com o módulo desligado', async () => {
    await ctx.um('UPDATE escolas SET facturacao_electronica = false WHERE id = $1', [b.id]);
    const [d] = await documentos(b);
    await porFora('UPDATE fiscal_documentos SET cliente_morada = $2 WHERE id = $1', [d.id, 'Outra']);
    const r = await verificacaoDiaria(ctx.bdApp).executar();
    expect(r.map(({ codigo, integra, documentos: n }) => ({ codigo, integra, n }))).toEqual([
      { codigo: b.codigo, integra: false, n: 3 }, { codigo: a.codigo, integra: true, n: 7 }]);
  });
});
