import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, ADMIN, A } from './contexto.js';

// Estatística anónima dos aparelhos: entrada pública, um contador por dia, browser e sistema; o resumo só para a plataforma
const chrome69 = { browser: 'Chrome', versao: '69', sistema: 'Android', versaoSistema: '8', movel: true, semGapFlex: true, comPolyfills: true };
const safari = { browser: 'Safari', versao: '17.4', sistema: 'iOS', versaoSistema: '17', movel: true, semGapFlex: false, comPolyfills: false };

describe('Estatística anónima dos aparelhos', () => {
  let ctx;
  beforeAll(async () => { ctx = await criarContexto(); });
  const enviar = (corpo) => ctx.anonimo().post('/api/v1/estatistica/aparelho').send(corpo);

  it('conta sem sessão e soma os aparelhos iguais do mesmo dia', async () => {
    expect((await enviar(chrome69)).status).toBe(204);
    expect((await enviar(chrome69)).status).toBe(204);
    expect((await enviar(safari)).status).toBe(204);
    const linhas = await ctx.todos('SELECT browser, versao, aparelhos FROM estatistica_aparelhos ORDER BY browser');
    expect(linhas).toEqual([{ browser: 'Chrome', versao: '69', aparelhos: 2 }, { browser: 'Safari', versao: '17.4', aparelhos: 1 }]);
  });

  it('não guarda nada que identifique a pessoa: só aceita os campos previstos, com os valores previstos', async () => {
    expect((await enviar({ ...chrome69, userAgent: 'Mozilla/5.0 …' })).status).toBe(400);
    expect((await enviar({ ...chrome69, browser: 'Navegador da Maria' })).status).toBe(400);
    expect((await enviar({ ...chrome69, versao: '69.0.3497.100' })).status).toBe(400);
    expect((await enviar({ ...chrome69, versaoSistema: 'abc' })).status).toBe(400);
    const colunas = (await ctx.todos(`SELECT column_name FROM information_schema.columns WHERE table_name = 'estatistica_aparelhos'`)).map((c) => c.column_name);
    expect(colunas.sort()).toEqual(['aparelhos', 'browser', 'com_polyfills', 'dia', 'movel', 'sem_gap_flex', 'sistema', 'versao', 'versao_sistema']);
  });

  it('o administrador da plataforma vê o resumo dos últimos dias; mais ninguém', async () => {
    const r = await ctx.como(ADMIN).get('/plataforma/estatistica/aparelhos?dias=30');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ dias: 30, total: 3, moveis: 3, semGapFlex: 2, comPolyfills: 2 });
    expect(r.body.browsers).toEqual([{ browser: 'Chrome', aparelhos: 2 }, { browser: 'Safari', aparelhos: 1 }]);
    expect(r.body.linhas[0]).toEqual({ ...chrome69, aparelhos: 2 });
    expect((await ctx.como(A.director).get('/plataforma/estatistica/aparelhos')).status).toBe(403);
    expect((await ctx.anonimo().get('/api/v1/plataforma/estatistica/aparelhos')).status).toBe(401);
  });

});
