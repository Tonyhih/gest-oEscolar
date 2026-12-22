import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';
import { semEspacos, textoPdf } from '../unit/apoio/textoPdf.js';

// Termo técnico (curso, componentes, folha do estágio na 13.ª) e termo de exame (decisão 6 de 22/12/2026).
let ctx;
const comoPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
const texto = async (pedido) => {
  const r = await comoPdf(pedido);
  expect(r.status).toBe(200);
  return semEspacos(textoPdf(r.body));
};

beforeAll(async () => { ctx = await criarContexto(); });

describe('Termo de frequência e aproveitamento', () => {
  it('no ensino geral continua como estava (com a prova de exame)', async () => {
    const graca = await alunoPorNome(ctx, 'Graça Lukeny');
    const t = await texto(ctx.como(A.secretaria).get(`/alunos/${graca.id}/termo`));
    expect(t).toContain(semEspacos('TERMO DE FREQUÊNCIA E APROVEITAMENTO'));
    expect(t).not.toContain('CURSOTÉCNICO');
    expect(t).toContain('CPE');
  });

  it('no técnico: curso, sem a prova de exame, folha do estágio na 13.ª e o coordenador do curso', async () => {
    const zacarias = await alunoPorNome(ctx, 'Zacarias Mbumba'); // 13.ª, estágio 15 e TFC 14
    const t = await texto(ctx.como(B.secretaria).get(`/alunos/${zacarias.id}/termo`));
    expect(t).toContain(semEspacos('TERMO DE FREQUÊNCIA E APROVEITAMENTO – CURSO TÉCNICO'));
    expect(t).toContain(semEspacos('CURSO / ESPECIALIDADE: Técnico de Informática'));
    expect(t).toContain(semEspacos('ESTÁGIO CURRICULAR E PAP'));
    expect(t).toContain(semEspacos('Nota do estágio'));
    expect(t).toContain(semEspacos('O COORDENADOR DO CURSO'));
    expect(t).not.toContain('CPE');
  });
});

describe('Termo de exame', () => {
  it('sem notas de exame → 422', async () => {
    const graca = await alunoPorNome(ctx, 'Graça Lukeny');
    expect((await ctx.como(A.secretaria).get(`/alunos/${graca.id}/termo-exame`)).status).toBe(422);
  });

  it('com o exame lançado: um termo por disciplina, com o tipo, a chamada, a data e a nota por extenso', async () => {
    const paula = await alunoPorNome(ctx, 'Paula Samakuva'); // 9.ª classe (classe de exame)
    const t9 = await turmaDe(ctx, 'LDA-101', '9');
    const mat = await disciplinaDe(ctx, 'LDA-101', 'MAT');
    expect((await ctx.como(A.secretaria).put(`/turmas/${t9}/disciplinas/${mat}/exame`).send([{ matricula: paula.matricula, exame: 12 }])).status).toBe(200);
    const t = await texto(ctx.como(A.secretaria).get(`/alunos/${paula.id}/termo-exame?tipo=recurso&chamada=2&data=2027-06-15`));
    expect(t).toContain(semEspacos('TERMO DE EXAME – EXAME DE RECURSO – 2.ª CHAMADA'));
    expect(t).toContain(semEspacos('Aos 15 dias do mês de Junho de 2027, perante o júri abaixo, realizou Paula Samakuva'));
    expect(t).toContain(semEspacos('o exame de recurso de Matemática, tendo obtido a classificação de 12 (Doze) valores'));
    expect(t).toContain(semEspacos('O(A) Presidente do Júri'));
  });

  it('um professor não emite; outra escola não vê o aluno; tipo desconhecido → 400', async () => {
    const paula = await alunoPorNome(ctx, 'Paula Samakuva');
    expect((await ctx.como(A.adao).get(`/alunos/${paula.id}/termo-exame`)).status).toBe(403);
    expect((await ctx.como(B.secretaria).get(`/alunos/${paula.id}/termo-exame`)).status).toBe(404);
    expect((await ctx.como(A.secretaria).get(`/alunos/${paula.id}/termo-exame?tipo=oral`)).status).toBe(400);
  });
});
