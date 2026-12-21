import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, turmaDe, alunoPorNome } from './contexto.js';
import { EstadoMatricula } from '../../src/dominio/matriculas/EstadoMatricula.js';
import { EstadoCobranca } from '../../src/dominio/financas/EstadoCobranca.js';
import { EstadoPagamento } from '../../src/dominio/financas/EstadoPagamento.js';

// As transições de estado do domínio (padrão State) e os gatilhos da migração 027 têm de dizer o mesmo
// (docs/REFACTOR_PLAN.md, F0.4; CURRENT_STATE P9). Se alguém mudar um lado sem o outro, este teste falha:
//  - uma transição que o domínio faz e a base de dados recusa partiria um caso de uso em produção;
//  - uma transição que só a base de dados aceita fica em DIFERENCAS_CONHECIDAS, com o motivo.
//
// O domínio é perguntado chamando cada método de cada estado; a base de dados, tentando cada UPDATE numa
// transacção que se desfaz no fim.

const DIFERENCAS_CONHECIDAS = [
  // O estado «transferida» existe (relatórios e ecrã das matrículas), mas a API não tem nenhuma operação que
  // transfira uma matrícula; o gatilho já a aceita. Registado no relatório da Fase 0 como dúvida.
  'matrícula: activa → transferida',
];

/** As transições (de → para, sem as que ficam no mesmo estado) que os métodos de cada estado do domínio fazem. */
function transicoesDoDominio(nome, Estado, valores, metodos) {
  const r = new Set();
  for (const de of valores) {
    for (const metodo of metodos) {
      let para;
      try { para = Estado.de(de)[metodo]('teste'); } catch { continue; }
      if (para && para.valor !== de) r.add(`${nome}: ${de} → ${para.valor}`);
    }
  }
  return r;
}

const RECUSA_DO_GATILHO = /Transição de estado inválida/;
const DESFAZER = Symbol('desfazer');

/**
 * Tenta, numa transacção que se desfaz, pôr a linha no estado `de` (pelo caminho `ate`) e depois em `para`.
 * Devolve true se a base de dados aceitar, false se o gatilho recusar; outro erro faz o teste falhar.
 */
async function bdAceita(ctx, { tabela, id, ate, actualizar }, de, para) {
  let aceita;
  try {
    await ctx.bd.transaccao(async (tx) => {
      for (const passo of ate[de]) await tx.query(`UPDATE ${tabela} SET ${actualizar(passo)} WHERE id = $1`, [id]);
      try {
        await tx.query(`UPDATE ${tabela} SET ${actualizar(para)} WHERE id = $1`, [id]);
        aceita = true;
      } catch (erro) {
        if (!RECUSA_DO_GATILHO.test(erro.message)) throw erro;
        aceita = false;
      }
      throw DESFAZER;
    });
  } catch (erro) {
    if (erro !== DESFAZER) throw erro;
  }
  return aceita;
}

async function transicoesDaBd(ctx, nome, valores, linha) {
  const r = new Set();
  for (const de of valores) {
    for (const para of valores) {
      if (de !== para && await bdAceita(ctx, linha, de, para)) r.add(`${nome}: ${de} → ${para}`);
    }
  }
  return r;
}

const ordenar = (s) => [...s].sort();

let ctx, matricula, cobranca, pagamento;
beforeAll(async () => {
  ctx = await criarContexto();
  const turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  matricula = (await ctx.um(`SELECT id FROM matriculas WHERE turma_id = $1 AND estado = 'activa' ORDER BY id LIMIT 1`, [turmaA7])).id;

  // Uma cobrança pendente e um pagamento válido, criados pela API como no uso normal
  const graca = await alunoPorNome(ctx, 'Graça Lukeny');
  const rubrica = (await ctx.como(A.director).post('/financas/rubricas').send({ nome: 'Emolumento de teste', tipo: 'emolumento', valor: 100 })).body;
  const paraPagar = (await ctx.como(A.secretaria).post(`/alunos/${graca.id}/cobrancas`).send({ rubrica: rubrica.id })).body;
  pagamento = (await ctx.como(A.secretaria).post(`/alunos/${graca.id}/pagamentos`).send({ cobrancas: [paraPagar.id], metodo: 'numerario' })).body.id;
  cobranca = (await ctx.como(A.secretaria).post(`/alunos/${graca.id}/cobrancas`).send({ rubrica: rubrica.id })).body.id;
});

describe('Transições de estado: domínio (State) e gatilhos da migração 027', { timeout: 120000 }, () => {
  it('prepara uma matrícula activa, uma cobrança pendente e um pagamento válido', async () => {
    expect((await ctx.um('SELECT estado FROM matriculas WHERE id = $1', [matricula])).estado).toBe('activa');
    expect((await ctx.um('SELECT estado FROM cobrancas WHERE id = $1', [cobranca])).estado).toBe('pendente');
    expect((await ctx.um('SELECT estado FROM pagamentos WHERE id = $1', [pagamento])).estado).toBe('valido');
  });

  it('matrícula: o domínio e a base de dados permitem as mesmas transições', async () => {
    const valores = ['activa', 'anulada', 'transferida', 'concluida', 'desistente'];
    const dominio = transicoesDoDominio('matrícula', EstadoMatricula, valores, ['mudarTurma', 'anular', 'desistir', 'concluir']);
    const bd = await transicoesDaBd(ctx, 'matrícula', valores, {
      tabela: 'matriculas', id: matricula,
      ate: { activa: [], anulada: ['anulada'], transferida: ['transferida'], concluida: ['concluida'], desistente: ['desistente'] },
      actualizar: (e) => `estado = '${e}'`,
    });
    expect(ordenar(dominio)).toEqual(['matrícula: activa → anulada', 'matrícula: activa → concluida', 'matrícula: activa → desistente']);
    expect(ordenar([...dominio].filter((t) => !bd.has(t))), 'O domínio faz transições que o gatilho recusa').toEqual([]);
    expect(ordenar([...bd].filter((t) => !dominio.has(t)))).toEqual(DIFERENCAS_CONHECIDAS.filter((d) => d.startsWith('matrícula')));
  });

  it('cobrança: o domínio e a base de dados permitem as mesmas transições', async () => {
    const valores = ['pendente', 'paga', 'anulada'];
    const dominio = transicoesDoDominio('cobrança', EstadoCobranca, valores, ['pagar', 'anular', 'reabrir']);
    const bd = await transicoesDaBd(ctx, 'cobrança', valores, {
      tabela: 'cobrancas', id: cobranca,
      ate: { pendente: [], paga: ['paga'], anulada: ['anulada'] },
      actualizar: (e) => `estado = '${e}', anulada_motivo = ${e === 'anulada' ? "'motivo de teste'" : 'NULL'}`,
    });
    expect(ordenar(dominio)).toEqual(['cobrança: paga → pendente', 'cobrança: pendente → anulada', 'cobrança: pendente → paga']);
    expect(ordenar(bd)).toEqual(ordenar(dominio));
  });

  it('pagamento: o domínio e a base de dados permitem as mesmas transições', async () => {
    const valores = ['valido', 'anulado'];
    const dominio = transicoesDoDominio('pagamento', EstadoPagamento, valores, ['anular']);
    const bd = await transicoesDaBd(ctx, 'pagamento', valores, {
      tabela: 'pagamentos', id: pagamento,
      ate: { valido: [], anulado: ['anulado'] },
      actualizar: (e) => (e === 'anulado'
        ? "estado = 'anulado', anulado_motivo = 'motivo de teste', anulado_por = registado_por"
        : "estado = 'valido', anulado_motivo = NULL, anulado_por = NULL"),
    });
    expect(ordenar(dominio)).toEqual(['pagamento: valido → anulado']);
    expect(ordenar(bd)).toEqual(ordenar(dominio));
  });

  it('as diferenças conhecidas ainda existem (as que deixarem de existir saem da lista)', () => {
    expect(DIFERENCAS_CONHECIDAS).toEqual(['matrícula: activa → transferida']);
  });
});
