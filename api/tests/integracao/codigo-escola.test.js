import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, ADMIN } from './contexto.js';

// Código da escola gerado ao criar: sigla da província e o número seguinte dessa província (HLA-01, HLA-02…)
const nova = (nome, provincia, municipio, extra = {}) => ({ nome, provincia, municipio, natureza: 'privada', ciclos: ['i_ciclo'], ...extra });

describe('Código automático da escola', () => {
  let ctx;
  beforeAll(async () => { ctx = await criarContexto(); });
  const criar = (corpo) => ctx.como(ADMIN).post('/plataforma/escolas').send(corpo);

  it('a primeira escola da Huíla é HLA-01 e a seguinte HLA-02; outra província conta à parte', async () => {
    const a = await criar(nova('Complexo Escolar Fictício A', 'Huíla', 'Lubango'));
    expect(a.status).toBe(201);
    expect(a.body.codigo).toBe('HLA-01');
    expect((await criar(nova('Complexo Escolar Fictício B', 'Huíla', 'Matala'))).body.codigo).toBe('HLA-02');
    expect((await criar(nova('Escola Fictícia de Cabinda', 'Cabinda', 'Cabinda'))).body.codigo).toBe('CAB-01');
  });

  it('ignora um código enviado no pedido (cliente antigo)', async () => {
    const r = await criar(nova('Escola Fictícia com Código', 'Huíla', 'Chibia', { codigo: 'XYZ-77' }));
    expect(r.status).toBe(201);
    expect(r.body.codigo).toBe('HLA-03');
    expect(await ctx.um(`SELECT count(*)::int AS n FROM escolas WHERE codigo = 'XYZ-77'`)).toEqual({ n: 0 });
  });

  it('duas escolas criadas ao mesmo tempo recebem números diferentes', async () => {
    const [x, y] = await Promise.all([
      criar(nova('Escola Fictícia Simultânea X', 'Namibe', 'Moçâmedes')),
      criar(nova('Escola Fictícia Simultânea Y', 'Namibe', 'Tômbwa')),
    ]);
    expect([x.status, y.status]).toEqual([201, 201]);
    expect([x.body.codigo, y.body.codigo].sort()).toEqual(['NMB-01', 'NMB-02']);
  });

  it('não repete um código já gravado com a mesma sigla (códigos escritos antes)', async () => {
    // Os dados de teste já têm LDA-101 (e LDA-1): a escola nova de Luanda continua a partir do maior
    expect((await criar(nova('Escola Fictícia de Luanda', 'Luanda', 'Belas'))).body.codigo).toBe('LDA-102');
  });

  it('passa a 3 algarismos depois de 99', async () => {
    await ctx.um(`INSERT INTO codigos_escola_provincia (sigla, ultimo) VALUES ('UIG', 99) RETURNING sigla`);
    expect((await criar(nova('Escola Fictícia do Uíge', 'Uíge', 'Negage'))).body.codigo).toBe('UIG-100');
  });

  it('mudar a província de uma escola não muda o código', async () => {
    const { id } = await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HLA-01'`);
    const r = await ctx.como(ADMIN).patch(`/plataforma/escolas/${id}/local`).send({ provincia: 'Benguela', municipio: 'Lobito' });
    expect(r.status).toBe(200);
    expect(await ctx.um('SELECT codigo, provincia FROM escolas WHERE id = $1', [id])).toEqual({ codigo: 'HLA-01', provincia: 'Benguela' });
    // O número da Huíla não volta atrás
    expect((await criar(nova('Escola Fictícia Seguinte', 'Huíla', 'Lubango'))).body.codigo).toBe('HLA-04');
  });
});
