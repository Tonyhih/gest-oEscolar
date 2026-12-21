import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, turmaDe } from './contexto.js';

// Testes de caracterização (docs/REFACTOR_PLAN.md, F0.1): fixam o comportamento de hoje das rotas que nenhum
// teste chamava pelo caminho (CURRENT_STATE §11), antes de a refatoração lhes mexer. Se um destes testes
// falhar depois de uma refatoração, o comportamento visto de fora mudou.

let ctx, turmaA7, base;
beforeAll(async () => {
  ctx = await criarContexto();
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  base = await ctx.um('SELECT ano_lectivo_id, classe_id FROM turmas WHERE id = $1', [turmaA7]);
});

const dir = () => ctx.como(A.director);
const sec = () => ctx.como(A.secretaria);
const tri = (n, i, f) => ({ numero: n, inicio: i, fim: f });

describe('GET /catalogo/classes', () => {
  it('devolve as 14 classes do catálogo, por ordem, com código, designação e ciclo', async () => {
    const r = await dir().get('/catalogo/classes');
    expect(r.status).toBe(200);
    expect(r.body.map((c) => c.codigo)).toEqual(['INI', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13']);
    expect(r.body[0]).toEqual({ codigo: 'INI', designacao: 'Iniciação', ciclo: 'primario' });
    expect(r.body[13]).toEqual({ codigo: '13', designacao: '13.ª classe', ciclo: 'ii_ciclo' });
  });

  it('qualquer perfil da escola o lê; sem sessão, 401', async () => {
    expect((await ctx.como(A.adao).get('/catalogo/classes')).status).toBe(200);
    expect((await ctx.anonimo().get('/api/v1/catalogo/classes')).status).toBe(401);
  });
});

describe('POST /matriculas/confirmacoes', { timeout: 60000 }, () => {
  let anoNovo, turmaNova, turmaInferior, anterior;

  beforeAll(async () => {
    anoNovo = (await dir().post('/anos-lectivos').send({ designacao: '2031/2032',
      trimestres: [tri(1, '2031-09-01', '2031-12-15'), tri(2, '2032-01-05', '2032-04-10'), tri(3, '2032-04-20', '2032-07-15')] })).body;
    turmaNova = (await dir().post('/turmas').send({ anoLectivo: anoNovo.id, classe: base.classe_id, nome: 'CF', turno: 'manha', capacidade: 30 })).body;
    const classe6 = await ctx.um(`SELECT c.id FROM classes c JOIN escolas e ON e.id = c.escola_id
      WHERE e.codigo = 'LDA-101' AND c.codigo = '6' ORDER BY c.ramo LIMIT 1`);
    turmaInferior = (await dir().post('/turmas').send({ anoLectivo: anoNovo.id, classe: classe6.id, nome: 'CI', turno: 'manha', capacidade: 30 })).body;
    anterior = await ctx.um(`SELECT id, aluno_id FROM matriculas WHERE turma_id = $1 AND estado = 'activa' ORDER BY id LIMIT 1`, [turmaA7]);
  });

  it('prepara: ano lectivo e turmas novas criados', () => {
    expect(anoNovo.id).toBeTruthy();
    expect(turmaNova.id).toBeTruthy();
    expect(turmaInferior.id).toBeTruthy();
    expect(anterior.id).toBeTruthy();
  });

  it('recusa confirmar no mesmo ano lectivo (422)', async () => {
    const outra = (await dir().post('/turmas').send({ anoLectivo: base.ano_lectivo_id, classe: base.classe_id, nome: 'CM', turno: 'tarde', capacidade: 30 })).body;
    const r = await sec().post('/matriculas/confirmacoes').send({ matriculaAnterior: anterior.id, turma: outra.id });
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ codigo: 'REGRA', mensagem: 'A confirmação é para outro ano lectivo.' });
  });

  it('recusa confirmar numa classe inferior (422)', async () => {
    const r = await sec().post('/matriculas/confirmacoes').send({ matriculaAnterior: anterior.id, turma: turmaInferior.id });
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ codigo: 'REGRA', mensagem: 'A nova classe não pode ser inferior à anterior.' });
  });

  it('confirma no ano seguinte: matrícula nova activa, a anterior fica concluída, com histórico e auditoria', async () => {
    const r = await sec().post('/matriculas/confirmacoes').send({ matriculaAnterior: anterior.id, turma: turmaNova.id });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      turma: turmaNova.id, anoLectivo: anoNovo.id, tipo: 'confirmacao', estado: 'activa', matriculaAnteriorId: anterior.id,
      aluno: { id: anterior.aluno_id },
    });
    expect(r.body.historico.map((h) => h.accao)).toEqual(['confirmar']);

    const antiga = await ctx.um('SELECT estado FROM matriculas WHERE id = $1', [anterior.id]);
    expect(antiga.estado).toBe('concluida');
    const historicoAntiga = await ctx.todos('SELECT accao FROM matricula_historico WHERE matricula_id = $1', [anterior.id]);
    expect(historicoAntiga.map((h) => h.accao)).toContain('concluir');
    const auditoria = await ctx.um(`SELECT count(*)::int AS n FROM auditoria
      WHERE entidade = 'matricula' AND entidade_id = $1 AND accao = 'confirmar'`, [r.body.id]);
    expect(auditoria.n).toBe(1);
  });

  it('uma segunda confirmação do mesmo aluno no mesmo ano é recusada (409)', async () => {
    const r = await sec().post('/matriculas/confirmacoes').send({ matriculaAnterior: anterior.id, turma: turmaNova.id });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ codigo: 'CONFLITO', mensagem: 'O aluno já tem uma matrícula activa neste ano lectivo.' });
  });

  it('só a secretaria e o subdirector administrativo confirmam (o director e o professor não)', async () => {
    const corpo = { matriculaAnterior: anterior.id, turma: turmaNova.id };
    expect((await dir().post('/matriculas/confirmacoes').send(corpo)).status).toBe(403);
    expect((await ctx.como(A.adao).post('/matriculas/confirmacoes').send(corpo)).status).toBe(403);
  });
});
