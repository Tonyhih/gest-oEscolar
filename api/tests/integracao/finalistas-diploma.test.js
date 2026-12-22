import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe } from './contexto.js';

// Lista dos finalistas para o pedido dos diplomas (GET /turmas/:id/finalistas).
let ctx;
const comoPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });

beforeAll(async () => { ctx = await criarContexto(); });

describe('Finalistas para os diplomas', () => {
  it('na 13.ª do técnico médio: cada aluno com o curso, o nível do QNQ e o que falta', async () => {
    const t13 = await turmaDe(ctx, 'HBO-201', '13');
    const r = await ctx.como(B.secretaria).get(`/turmas/${t13}/finalistas`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ciclo: 'ii_ciclo_tecnico', curso: 'Técnico de Informática' });
    expect(r.body.finalistas.length).toBeGreaterThan(0);
    const z = r.body.finalistas.find((f) => f.aluno.nome === 'Zacarias Mbumba');
    expect(z).toMatchObject({ nivelQnq: '5 (Técnico Médio)', pronto: false });
    expect(z.emFalta).toContain('certificado emitido');
    const pdf = await comoPdf(ctx.como(B.secretaria).get(`/turmas/${t13}/finalistas?formato=pdf`));
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
  });

  it('uma turma que não é de fim de curso → 422; outra escola → 404; um professor → 403', async () => {
    const t7 = await turmaDe(ctx, 'LDA-101', '7');
    expect((await ctx.como(A.secretaria).get(`/turmas/${t7}/finalistas`)).status).toBe(422);
    expect((await ctx.como(B.secretaria).get(`/turmas/${t7}/finalistas`)).status).toBe(404);
    expect((await ctx.como(A.adao).get(`/turmas/${t7}/finalistas`)).status).toBe(403);
  });
});
