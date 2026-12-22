import { describe, it, expect } from 'vitest';
import { PAINEIS_ANTIGOS, painelDe } from '@/util/paineisAntigos.js';
import { gruposMenu } from '@/util/menu.js';
import { rotas } from '@/router/index.js';
import { Perfil } from '../../api/src/dominio/utilizadores/index.js';

// F2.5: o menu e as guardas usam o painel do perfil que vem da API. O recurso para sessões antigas
// (util/paineisAntigos.js) tem de ser igual ao do domínio da API, e cada página tem de ser uma rota.

const CODIGOS = ['admin_plataforma', 'director', 'subdirector_pedagogico', 'subdirector_administrativo',
  'secretaria', 'coordenador', 'professor', 'encarregado', 'aluno'];

const nomesRotas = rotas.flatMap((r) => [r.name, ...(r.children ?? []).map((c) => c.name)]).filter(Boolean);

describe('painel do perfil no front-end', () => {
  it.each(CODIGOS)('%s: o recurso para sessões antigas é igual ao painel da API', (codigo) => {
    const api = Perfil.de(codigo).painel();
    expect(PAINEIS_ANTIGOS[codigo].vista).toBe(api.vista);
    expect([...PAINEIS_ANTIGOS[codigo].paginas].sort()).toEqual([...api.paginas].sort());
  });

  it('todas as páginas dos painéis são rotas do router', () => {
    for (const codigo of CODIGOS) {
      for (const p of Perfil.de(codigo).painel().paginas) expect(nomesRotas, `${codigo}: ${p}`).toContain(p);
    }
  });

  it('o menu com o painel da API é o mesmo que com o recurso', () => {
    for (const codigo of CODIGOS) {
      for (const ehDirectorTurma of [false, true]) {
        expect(gruposMenu(codigo, { ehDirectorTurma, painel: Perfil.de(codigo).painel() }))
          .toEqual(gruposMenu(codigo, { ehDirectorTurma }));
      }
    }
  });

  it('o menu só mostra as páginas do painel', () => {
    const painel = { vista: 'escola', blocos: [], paginas: ['turmas', 'pagamentos'] };
    const itens = gruposMenu('secretaria', { painel }).flatMap((g) => g.itens.map((i) => i.nome));
    expect(itens).toEqual(['inicio', 'turmas', 'pagamentos']);
  });

  it('painelDe: o da sessão quando vem da API; senão o do perfil; sem sessão, nada', () => {
    const daApi = { vista: 'escola', blocos: [], paginas: ['turmas'] };
    expect(painelDe({ perfil: 'director', painel: daApi })).toBe(daApi);
    expect(painelDe({ perfil: 'professor' })).toBe(PAINEIS_ANTIGOS.professor);
    expect(painelDe({ perfil: 'outro' })).toEqual({ vista: null, paginas: [] });
    expect(painelDe(null)).toEqual({ vista: null, paginas: [] });
  });
});
