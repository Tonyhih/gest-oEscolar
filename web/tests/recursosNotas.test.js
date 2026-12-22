import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// F5.4: o módulo de recursos das notas e das pautas. Cada função faz o mesmo pedido que as vistas faziam antes
// (o mesmo caminho, a mesma query, as mesmas opções), para a fila sem rede e a chave de envio não mudarem.
vi.mock('@/api/cliente.js', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  descarregar: vi.fn(),
}));

const { api, descarregar } = await import('@/api/cliente.js');
const { notas, pautas } = await import('@/api/recursos/notas.js');

describe('Recursos das notas e das pautas (F5.4)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('as notas: grelha, gravar, exames, correcção e descritivas', async () => {
    notas.grelha('t1', 'd1', 2);
    expect(api.get).toHaveBeenCalledWith('/turmas/t1/disciplinas/d1/notas', { trimestre: 2 });
    notas.gravarGrelha('t1', 'd1', [{ matricula: 'm1' }], { trimestre: 2, versao: 'v' }, { fila: false });
    expect(api.put).toHaveBeenCalledWith('/turmas/t1/disciplinas/d1/notas', [{ matricula: 'm1' }], { trimestre: 2, versao: 'v' }, { fila: false });
    notas.gravarExames('t1', 'd1', [], undefined, { fila: false });
    expect(api.put).toHaveBeenLastCalledWith('/turmas/t1/disciplinas/d1/exame', [], undefined, { fila: false });
    notas.corrigir('n9', { campo: 'npt', valor: 12, justificacao: 'Erro de cópia' });
    expect(api.post).toHaveBeenCalledWith('/notas/n9/correccoes', { campo: 'npt', valor: 12, justificacao: 'Erro de cópia' });
    notas.gravarDescritivas('t1', [{ matricula: 'm1', texto: 'Bom' }], { trimestre: 1 });
    expect(api.put).toHaveBeenLastCalledWith('/turmas/t1/avaliacoes-descritivas', [{ matricula: 'm1', texto: 'Bom' }], { trimestre: 1 });
  });

  it('as mini-pautas em PDF', () => {
    notas.miniPautaPdf('t1', 'd1', 'mini-pauta-MAT-1-trimestre.pdf', 1);
    expect(descarregar).toHaveBeenCalledWith('/turmas/t1/disciplinas/d1/mini-pauta', 'mini-pauta-MAT-1-trimestre.pdf', { trimestre: 1 });
    notas.miniPautaFinalPdf('t1', 'd1', 'mini-pauta-final-MAT.pdf');
    expect(descarregar).toHaveBeenLastCalledWith('/turmas/t1/disciplinas/d1/mini-pauta-final', 'mini-pauta-final-MAT.pdf');
  });

  it('as pautas e a publicação dos trimestres', () => {
    pautas.trimestral('t1', 3);
    expect(api.get).toHaveBeenCalledWith('/turmas/t1/pautas/trimestres/3');
    pautas.final('t1');
    expect(api.get).toHaveBeenLastCalledWith('/turmas/t1/pautas/final');
    pautas.descarregar('t1', 2, 'pauta.pdf', 'pdf');
    expect(descarregar).toHaveBeenCalledWith('/turmas/t1/pautas/trimestres/2', 'pauta.pdf', { formato: 'pdf' });
    pautas.descarregar('t1', 'final', 'pauta-final.csv', 'csv');
    expect(descarregar).toHaveBeenLastCalledWith('/turmas/t1/pautas/final', 'pauta-final.csv', { formato: 'csv' });
    pautas.publicarTrimestre('t1', 1);
    expect(api.post).toHaveBeenCalledWith('/turmas/t1/trimestres/1/publicar');
    pautas.publicarVariasTurmas(1, ['t1', 't2'], { fila: false });
    expect(api.post).toHaveBeenLastCalledWith('/trimestres/1/publicar', { turmas: ['t1', 't2'] }, undefined, { fila: false });
  });

  it('as vistas e os componentes já não pedem as notas e as pautas pelos URLs', () => {
    const ficheiros = (pasta) => readdirSync(pasta).flatMap((f) => {
      const c = join(pasta, f);
      return statSync(c).isDirectory() ? ficheiros(c) : f.endsWith('.vue') ? [c] : [];
    });
    const proibidos = /(api\.\w+|descarregar)\(\s*`[^`]*\/(notas|exame|mini-pauta|mini-pauta-final|correccoes|avaliacoes-descritivas|pautas\/[^`]*|trimestres\/[^`]*\/publicar|publicar)`/;
    const comUrl = ['src/views', 'src/components'].flatMap((p) => ficheiros(p))
      .filter((f) => proibidos.test(readFileSync(f, 'utf8')));
    expect(comUrl).toEqual([]);
  });
});
