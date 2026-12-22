import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// F5.4: os módulos de recursos gerados por caminho (src/api/recursos/*.js com CAMINHOS). Para cada função: o pedido
// sai por api/cliente.js com o mesmo método, o mesmo caminho e o resto dos argumentos sem mudanças; e nenhuma vista
// ou componente volta a escrever esses caminhos.
vi.mock('@/api/cliente.js', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  descarregar: vi.fn(),
}));
const { api, descarregar } = await import('@/api/cliente.js');

const MODULOS = {
  turmas: await import('@/api/recursos/turmas.js'),
  conselho: await import('@/api/recursos/conselho.js'),
  faltas: await import('@/api/recursos/faltas.js'),
  alunos: await import('@/api/recursos/alunos.js'),
  financas: await import('@/api/recursos/financas.js'),
  plataforma: await import('@/api/recursos/plataforma.js'),
  escola: await import('@/api/recursos/escola.js'),
  academico: await import('@/api/recursos/academico.js'),
  estrutura: await import('@/api/recursos/estrutura.js'),
  acessos: await import('@/api/recursos/acessos.js'),
  verificacao: await import('@/api/recursos/verificacao.js'),
};

describe('Módulos de recursos da API (F5.4)', () => {
  beforeEach(() => vi.clearAllMocks());

  for (const [nome, modulo] of Object.entries(MODULOS)) {
    it(`${nome}: cada função faz o pedido do seu caminho e passa o resto tal como está`, () => {
      const funcoes = Object.entries(modulo).filter(([k]) => k !== 'CAMINHOS')
        .flatMap(([, obj]) => Object.values(obj));
      expect(funcoes.length).toBe(modulo.CAMINHOS.length);
      modulo.CAMINHOS.forEach(([metodo, molde], i) => {
        vi.clearAllMocks();
        const ids = (molde.match(/:/g) ?? []).map((_, k) => `id${k}`);
        funcoes[i](...ids, 'resto-1', { resto: 2 });
        let n = 0;
        const caminho = molde.replace(/:/g, () => `id${n++}`);
        const alvo = metodo === 'ficheiro' ? descarregar : api[metodo];
        expect(alvo).toHaveBeenCalledWith(caminho, 'resto-1', { resto: 2 });
      });
    });
  }

  it('as vistas e os componentes já não escrevem os caminhos destes módulos', () => {
    const ficheiros = (pasta) => readdirSync(pasta).flatMap((f) => {
      const c = join(pasta, f);
      return statSync(c).isDirectory() ? ficheiros(c) : /\.(vue|js)$/.test(f) ? [c] : [];
    });
    const proibidos = new Set(Object.values(MODULOS).flatMap((m) => m.CAMINHOS.map(([metodo, molde]) => `${metodo} ${molde}`)));
    const chamada = /(api\.(get|post|put|patch|delete)|descarregar)\(\s*(`([^`]*)`|'([^']*)')/g;
    const achados = [];
    for (const f of ['src/views', 'src/components'].flatMap(ficheiros)) {
      for (const m of readFileSync(f, 'utf8').matchAll(chamada)) {
        const molde = (m[4] ?? m[5]).replace(/\$\{[^}]*\}/g, ':');
        if (proibidos.has(`${m[2] ?? 'ficheiro'} ${molde}`)) achados.push(`${f}: ${m[0]}`);
      }
    }
    expect(achados).toEqual([]);
  });
});
