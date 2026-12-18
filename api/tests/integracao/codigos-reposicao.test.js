import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, alunoPorNome } from './contexto.js';

// Revisão de segurança, etapa 17: um código para uma conta que já existe repõe a palavra-passe.
// Vale 72 horas e anula os códigos anteriores por usar; na primeira activação, 30 dias e vários válidos.
let ctx;
const post = (url, corpo) => ctx.anonimo().post(`/api/v1${url}`).send(corpo);
const horasAte = (iso) => (new Date(iso).getTime() - Date.now()) / 3600e3;

beforeAll(async () => { ctx = await criarContexto(); });

describe('Códigos do encarregado', { timeout: 60000 }, () => {
  let joana;
  let tel;
  const codigo = async () => (await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/codigo-acesso`)).body;

  beforeAll(async () => {
    joana = await ctx.um(`SELECT id, telefone_normalizado FROM encarregados WHERE nome = 'Joana Lukeny'`);
    tel = joana.telefone_normalizado.slice(3);
  });

  it('primeira activação: 30 dias, e o código anterior continua válido (papel e WhatsApp)', async () => {
    const papel = await codigo();
    const whatsapp = await codigo();
    expect(horasAte(papel.expiraEm)).toBeGreaterThan(29 * 24);
    expect(horasAte(whatsapp.expiraEm)).toBeGreaterThan(29 * 24);
    expect((await post('/auth/activar', { telefone: tel, codigo: papel.codigo, palavraPasse: 'Kilamba#2026' })).status).toBe(200);
  });

  it('com a conta já activa: o código novo vale 72 horas e anula o anterior', async () => {
    const perdido = await codigo();
    const novo = await codigo();
    expect(horasAte(novo.expiraEm)).toBeGreaterThan(71);
    expect(horasAte(novo.expiraEm)).toBeLessThanOrEqual(72);
    // O papel perdido já não abre a conta
    const roubo = await post('/auth/activar', { telefone: tel, codigo: perdido.codigo, palavraPasse: 'Ladrao#2026' });
    expect(roubo.status).toBe(400);
    expect(roubo.body.codigo).toBe('CODIGO_INVALIDO');
    expect((await post('/auth/activar', { telefone: tel, codigo: novo.codigo, palavraPasse: 'Nova#2026x' })).status).toBe(200);
  });
});

describe('Códigos do aluno', { timeout: 60000 }, () => {
  it('primeira activação a 30 dias; com conta, 72 horas e o anterior anulado', async () => {
    const aluno = await alunoPorNome(ctx, 'Isabel Ndala');
    const { numero_processo: processo } = await ctx.um('SELECT numero_processo FROM alunos WHERE id = $1', [aluno.id]);
    const codigo = async () => (await ctx.como(A.secretaria).post(`/alunos/${aluno.id}/codigo-acesso`)).body;
    const primeiro = await codigo();
    expect(horasAte(primeiro.expiraEm)).toBeGreaterThan(29 * 24);
    expect((await post('/auth/activar-aluno', { numeroProcesso: processo, codigo: primeiro.codigo, palavraPasse: 'Isabel#2026' })).status).toBe(200);

    const perdido = await codigo();
    const novo = await codigo();
    expect(horasAte(novo.expiraEm)).toBeLessThanOrEqual(72);
    expect((await post('/auth/activar-aluno', { numeroProcesso: processo, codigo: perdido.codigo, palavraPasse: 'Ladrao#2026' })).status).toBe(400);
    expect((await post('/auth/activar-aluno', { numeroProcesso: processo, codigo: novo.codigo, palavraPasse: 'Nova#2026x' })).status).toBe(200);
  });
});
