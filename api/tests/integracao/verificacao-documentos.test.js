import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { criarContexto, A, alunoPorNome } from './contexto.js';

// Verificação pública dos documentos (decisão 7; migração 046): o código impresso abre a página, sem sessão.
let ctx, graca;
const publico = (caminho) => request(ctx.app).get(`/api/v1${caminho}`);

beforeAll(async () => {
  ctx = await criarContexto();
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
});

describe('Verificação pública', () => {
  it('uma declaração emitida tem código, e a página sem sessão mostra o essencial', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${graca.id}/declaracoes`).send({ tipo: 'frequencia' });
    expect(r.status).toBe(201);
    expect(r.body.codigoVerificacao).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const { dados } = await ctx.um('SELECT dados FROM documentos WHERE id = $1', [r.body.id]);
    expect(dados.enderecoVerificacao).toMatch(new RegExp(`/#/verificar/${r.body.codigoVerificacao}$`));

    const v = await publico(`/verificar/${r.body.codigoVerificacao.toLowerCase().replaceAll('-', '')}`);
    expect(v.status).toBe(200);
    expect(v.body).toMatchObject({
      codigo: r.body.codigoVerificacao, documento: 'Declaração de frequência', numero: r.body.numeroTexto,
      aluno: 'Graça Lukeny', mediaFinal: null,
    });
    expect(v.body.escola).toBeTruthy();
    // Só o essencial: nada de B.I., filiação, morada ou identificadores internos
    expect(Object.keys(v.body).sort()).toEqual(['aluno', 'codigo', 'curso', 'documento', 'emitidoEm', 'escola', 'mediaFinal', 'municipio', 'numero']);
  });

  it('um código que não existe ou mal escrito dá 404', async () => {
    expect((await publico('/verificar/ABCD-EFGH-JKMN')).status).toBe(404);
    expect((await publico('/verificar/nao-e-um-codigo')).status).toBe(404);
  });

  it('um rascunho de certificado não tem código', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${graca.id}/certificados`).send({ ciclo: 'i_ciclo', rascunho: true });
    expect(r.status).toBe(201);
    expect(r.body.codigoVerificacao).toBeNull();
  });

  it('a ficha do aluno lista o código de cada documento', async () => {
    const lista = await ctx.como(A.secretaria).get(`/alunos/${graca.id}/documentos`);
    expect(lista.body.some((d) => /^[A-Z2-9]{4}-/.test(d.codigoVerificacao ?? ''))).toBe(true);
  });
});
