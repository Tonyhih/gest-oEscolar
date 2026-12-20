import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, ADMIN } from './contexto.js';

// Local da escola escolhido da lista oficial e logótipo da escola
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64')}`;
const escolaId = async (ctx, codigo) => (await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo])).id;

describe('Registar e corrigir o local da escola', () => {
  let ctx;
  beforeAll(async () => { ctx = await criarContexto(); });

  it('regista com o nome oficial da província e do município', async () => {
    const r = await ctx.como(ADMIN).post('/plataforma/escolas')
      .send({ nome: 'Instituto Politécnico de Teste', codigo: 'HL-01', provincia: 'HUILA', municipio: 'lubango', natureza: 'privada', ciclos: ['ii_ciclo_tecnico'] });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ provincia: 'Huíla', municipio: 'Lubango' });
  });

  it('recusa um município que não é da província escolhida', async () => {
    const r = await ctx.como(ADMIN).post('/plataforma/escolas')
      .send({ nome: 'Escola Errada', codigo: 'ER-01', provincia: 'Huíla', municipio: 'Lobito', natureza: 'publica', ciclos: ['i_ciclo'] });
    expect(r.status).toBe(400);
    expect(r.body.detalhes).toEqual([{ campo: 'body.municipio', mensagem: 'Escolha um município da província Huíla.' }]);
  });

  it('o administrador corrige o local de uma escola e fica na auditoria', async () => {
    const id = await escolaId(ctx, 'LDA-101');
    const r = await ctx.como(ADMIN).patch(`/plataforma/escolas/${id}/local`).send({ provincia: 'Icolo e Bengo', municipio: 'Catete' });
    expect(r.status).toBe(200);
    expect(await ctx.um('SELECT provincia, municipio FROM escolas WHERE id = $1', [id])).toEqual({ provincia: 'Icolo e Bengo', municipio: 'Catete' });
    const a = await ctx.um(`SELECT antes, depois FROM auditoria WHERE entidade_id = $1 AND accao = 'actualizar_local'`, [id]);
    expect(a.antes).toEqual({ provincia: 'Luanda', municipio: 'Viana' });
    expect((await ctx.como(A.director).patch(`/plataforma/escolas/${id}/local`).send({ provincia: 'Luanda', municipio: 'Viana' })).status).toBe(403);
  });
});

describe('Logótipo da escola', () => {
  let ctx;
  beforeAll(async () => { ctx = await criarContexto(); });

  it('sem logótipo, devolve imagem vazia', async () => {
    const r = await ctx.como(A.lurdes).get('/escola/logotipo');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ imagem: null });
  });

  it('o director envia, a equipa vê, e outra escola não', async () => {
    expect((await ctx.como(A.director).put('/escola/logotipo').send({ imagem: PNG })).status).toBe(200);
    expect((await ctx.como(A.lurdes).get('/escola/logotipo')).body.imagem).toBe(PNG);
    expect((await ctx.como(B.director).get('/escola/logotipo')).body.imagem).toBeNull();
    const lista = (await ctx.como(ADMIN).get('/plataforma/escolas')).body.dados;
    expect(lista.find((e) => e.codigo === 'LDA-101').temLogotipo).toBe(true);
    expect(lista.find((e) => e.codigo === 'HBO-201').temLogotipo).toBe(false);
  });

  it('só a direcção administrativa muda o logótipo; só imagens verdadeiras', async () => {
    expect((await ctx.como(A.lurdes).put('/escola/logotipo').send({ imagem: PNG })).status).toBe(403);
    expect((await ctx.como(A.secretaria).delete('/escola/logotipo')).status).toBe(403);
    const falso = `data:image/png;base64,${Buffer.from('<svg/>').toString('base64')}`;
    expect((await ctx.como(A.subAdministrativo).put('/escola/logotipo').send({ imagem: falso })).status).toBe(422);
  });

  it('o administrador da plataforma troca e retira o logótipo de qualquer escola', async () => {
    const id = await escolaId(ctx, 'HBO-201');
    expect((await ctx.como(ADMIN).put(`/plataforma/escolas/${id}/logotipo`).send({ imagem: PNG })).status).toBe(200);
    expect((await ctx.como(B.rui).get('/escola/logotipo')).body.imagem).toBe(PNG);
    expect((await ctx.como(ADMIN).get(`/plataforma/escolas/${id}/logotipo`)).body.imagem).toBe(PNG);
    expect((await ctx.como(ADMIN).delete(`/plataforma/escolas/${id}/logotipo`)).status).toBe(200);
    expect((await ctx.como(B.rui).get('/escola/logotipo')).body.imagem).toBeNull();
  });

  it('o director retira o logótipo', async () => {
    expect((await ctx.como(A.director).delete('/escola/logotipo')).body).toEqual({ logotipo: false });
    expect((await ctx.como(A.lurdes).get('/escola/logotipo')).body.imagem).toBeNull();
  });
});
