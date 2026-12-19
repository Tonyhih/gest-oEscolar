import { describe, it, expect, afterEach } from 'vitest';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { PoolPdf, opcoesDoAmbiente } from '../../src/pdf/PoolPdf.js';

const FALSO = new URL('./apoio/trabalhador-falso.js', import.meta.url);
const pools = [];
const novo = (opcoes) => { const p = new PoolPdf({ ficheiro: FALSO, ...opcoes }); pools.push(p); return p; };

afterEach(async () => { await Promise.all(pools.splice(0).map((p) => p.fechar())); });

describe('PoolPdf (fase 3: PDFs em worker threads)', () => {
  it('lê as opções do ambiente com valores por omissão seguros', () => {
    expect(opcoesDoAmbiente({ PDF_TRABALHADORES: '2', PDF_FILA_MAX: '10', PDF_TEMPO_MAX_MS: '5000' }))
      .toEqual({ trabalhadores: 2, filaMax: 10, tempoMaxMs: 5000 });
    const omissao = opcoesDoAmbiente({ PDF_TRABALHADORES: 'x', PDF_FILA_MAX: '-1', PDF_TEMPO_MAX_MS: '5' });
    expect(omissao.trabalhadores).toBeGreaterThanOrEqual(1);
    expect(omissao.filaMax).toBe(50);
    expect(omissao.tempoMaxMs).toBe(30000);
  });

  it('devolve o Buffer gerado no trabalhador e reutiliza-o', async () => {
    const p = novo({ trabalhadores: 1 });
    const a = await p.gerar('pauta', { turma: '7.ª A', data: new Date('2026-01-02') });
    expect(Buffer.isBuffer(a)).toBe(true);
    expect(a.toString()).toContain('%PDF pauta');
    await p.gerar('boletim', {});
    expect(p.estado).toMatchObject({ trabalhadores: 1, ocupados: 0, emFila: 0, gerados: 2 });
  });

  it('põe em fila acima do número de trabalhadores e recusa com 503 quando a fila está cheia', async () => {
    const p = novo({ trabalhadores: 2, filaMax: 2 });
    const aceites = [1, 2, 3, 4].map(() => p.gerar('pauta', { ms: 80 }));
    expect(p.estado).toMatchObject({ trabalhadores: 2, ocupados: 2, emFila: 2 });
    const recusa = await p.gerar('pauta', {}).catch((e) => e);
    expect(recusa).toMatchObject({ estado: 503, codigo: 'OCUPADO', repetirEm: 5 });
    expect((await Promise.all(aceites)).length).toBe(4);
    expect(p.estado).toMatchObject({ gerados: 4, recusados: 1, emFila: 0 });
  });

  it('um erro do documento falha só esse pedido', async () => {
    const p = novo({ trabalhadores: 1 });
    await expect(p.gerar('falhar', {})).rejects.toThrow('falhou de propósito');
    expect((await p.gerar('pauta', {})).toString()).toContain('pauta');
  });

  it('termina um trabalhador preso ao fim do tempo máximo e continua a fila com outro', async () => {
    const p = novo({ trabalhadores: 1, tempoMaxMs: 150 });
    const preso = p.gerar('preso', {});
    const seguinte = p.gerar('pauta', {});
    await expect(preso).rejects.toMatchObject({ estado: 503 });
    expect((await seguinte).toString()).toContain('pauta');
    expect(p.estado).toMatchObject({ trabalhadores: 1, tempoEsgotado: 1 });
  });

  it('substitui um trabalhador que termina sem responder', async () => {
    const p = novo({ trabalhadores: 1 });
    await expect(p.gerar('sair', {})).rejects.toThrow(/código 3/);
    expect((await p.gerar('pauta', {})).toString()).toContain('pauta');
  });

  it('não bloqueia a thread principal enquanto gera', async () => {
    const p = novo({ trabalhadores: 1 });
    const atraso = monitorEventLoopDelay({ resolution: 10 });
    atraso.enable();
    await Promise.all([1, 2, 3].map(() => p.gerar('pauta', { ms: 200 }))); // 600 ms de processador no trabalhador
    atraso.disable();
    expect(atraso.max / 1e6).toBeLessThan(150);
  });

  it('gera os documentos reais no trabalhador (recibo)', async () => {
    const p = new PoolPdf({ trabalhadores: 1 });
    pools.push(p);
    const pdf = await p.gerar('recibo', DADOS_RECIBO);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

const DADOS_RECIBO = {
  escola: { nome: 'Escola de Teste', municipio: 'Luanda' },
  numeroTexto: '1/2026', pagador: 'Encarregado de Teste',
  aluno: { nome: 'Aluno de Teste', numeroProcesso: '1', turma: '7.ª A' },
  itens: [{ descricao: 'Propina de Janeiro', valor: 5000, multa: 0 }], valorTotal: 5000, metodo: 'numerario',
  data: '2026-01-05', registadoPor: 'Secretaria',
};
