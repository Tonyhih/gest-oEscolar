import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nota1, data, lerNota, notaInteira } from '@/util/formatar.js';
import { macPonderada, mtDe } from '@/util/avaliacao.js';
import { api, configurarCliente, ErroApi } from '@/api/cliente.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { guarda, rotas, separadorAntigo } from '@/router/index.js';
import { itensMenu } from '@/util/menu.js';

describe('avaliação contínua (previsão no ecrã)', () => {
  it('MAC = média ponderada das AC lançadas, com os pesos reajustados', () => {
    expect(macPonderada([10, 12, 14, 16, 18])).toBe(14);
    expect(macPonderada([10, null, 15, null, null], [20, 20, 60, 0, 0])).toBe(13.75);
    expect(macPonderada([null, null, null, null, null])).toBeNull();
    expect(macPonderada([null, null, null, null, 12], [25, 25, 25, 25, 0])).toBeNull();
  });
  it('MT só com MAC, NPP e NPT', () => {
    expect(mtDe(12, 14, 10)).toBe(12);
    expect(mtDe(null, 14, 10)).toBeNull();
  });
});

describe('formatar (RNF10)', () => {
  it('usa vírgula decimal e travessão para notas em falta', () => {
    expect(nota1(12.5)).toBe('12,5');
    expect(nota1(12)).toBe('12,0');
    expect(nota1(null)).toBe('—');
    expect(notaInteira(null)).toBe('—');
  });
  it('mostra as datas como dd/mm/aaaa', () => {
    expect(data('2026-11-08')).toBe('08/11/2026');
    expect(data(null)).toBe('—');
  });
  it('aceita a vírgula ao ler notas escritas pelo professor', () => {
    expect(lerNota('12,5')).toBe(12.5);
    expect(lerNota(' ')).toBeNull();
    expect(Number.isNaN(lerNota('doze'))).toBe(true);
  });
});

describe('cliente HTTP', () => {
  let sessaoInvalida;
  beforeEach(() => {
    sessaoInvalida = vi.fn();
    configurarCliente({ token: () => 'abc', sessaoInvalida });
  });
  const responder = (estado, corpo) => vi.fn().mockResolvedValue(new Response(corpo === undefined ? null : JSON.stringify(corpo), { status: estado }));

  it('envia o token e os parâmetros de consulta, ignorando os vazios', async () => {
    global.fetch = responder(200, []);
    await api.get('/alunos', { pesquisa: 'ana', turma: '' });
    const [url, opcoes] = global.fetch.mock.calls[0];
    expect(String(url)).toMatch(/\/alunos\?pesquisa=ana$/);
    expect(opcoes.headers.Authorization).toBe('Bearer abc');
  });

  it('converte o erro da API em ErroApi, com código e detalhes', async () => {
    global.fetch = responder(422, { mensagem: 'Trimestre fechado.', codigo: 'REGRA' });
    await expect(api.put('/x', [])).rejects.toMatchObject({ estado: 422, codigo: 'REGRA', message: 'Trimestre fechado.' });
    expect(sessaoInvalida).not.toHaveBeenCalled();
  });

  it('avisa a sessão em caso de 401', async () => {
    global.fetch = responder(401, { mensagem: 'Sessão inválida ou expirada.', codigo: 'NAO_AUTENTICADO' });
    await expect(api.get('/turmas')).rejects.toBeInstanceOf(ErroApi);
    expect(sessaoInvalida).toHaveBeenCalledOnce();
  });

  it('sem rede → ErroApi com estado 0 e mensagem clara', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(api.get('/turmas')).rejects.toMatchObject({ estado: 0, codigo: 'SEM_LIGACAO' });
  });

  it('204 → null', async () => {
    global.fetch = responder(204);
    expect(await api.post('/auth/palavra-passe', {})).toBeNull();
  });
});

describe('guarda de rotas', () => {
  let auth;
  beforeEach(() => {
    setActivePinia(createPinia());
    auth = useAutenticacao();
    auth.iniciado = true; // sem pedido à API
  });
  const rota = (meta, fullPath = '/x') => ({ meta, fullPath });
  const sessao = (perfil, extra = {}) => {
    auth.token = 't';
    auth.utilizador = { perfil, turmasDirigidas: [], trocarPalavraPasse: false, ...extra };
  };

  it('sem sessão → página de entrada, guardando o destino', async () => {
    expect(await guarda(auth)(rota({}, '/turmas'))).toEqual({ name: 'entrar', query: { r: '/turmas' } });
  });
  it('com sessão, a página de entrada leva ao início', async () => {
    sessao('secretaria');
    expect(await guarda(auth)(rota({ publica: true }))).toEqual({ name: 'inicio' });
  });
  it('ninguém é obrigado a trocar a palavra-passe ao entrar, nem com uma sessão guardada que ainda o peça', async () => {
    sessao('professor', { trocarPalavraPasse: true });
    expect(await guarda(auth)(rota({}))).toBe(true);
  });
  it('todos os perfis abrem o perfil e a página da palavra-passe', async () => {
    const comRota = (nome) => { const r = rotas.find((x) => x.name === nome); return { name: nome, meta: r.meta, fullPath: r.path }; };
    for (const perfil of ['admin_plataforma', 'director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria',
      'coordenador', 'professor', 'encarregado', 'aluno']) {
      sessao(perfil);
      expect(await guarda(auth)(comRota('perfil')), perfil).toBe(true);
      expect(await guarda(auth)(comRota('trocar-palavra-passe')), perfil).toBe(true);
    }
  });
  it('a política de privacidade abre com ou sem sessão', async () => {
    expect(await guarda(auth)(rota({ publica: true, sempre: true }))).toBe(true);
    sessao('professor');
    expect(await guarda(auth)(rota({ publica: true, sempre: true }))).toBe(true);
  });
  it('o encarregado e o aluno ficam nas páginas do portal', async () => {
    sessao('encarregado');
    const portal = { restrita: true, portal: true };
    expect(await guarda(auth)({ name: 'inicio', meta: {}, fullPath: '/' })).toEqual({ name: 'portal' });
    expect(await guarda(auth)({ name: 'portal', meta: portal, fullPath: '/portal' })).toBe(true);
    expect(await guarda(auth)({ name: 'portal-notas', meta: { ...portal, titulo: 'Notas' }, fullPath: '/portal/notas' })).toBe(true);
    expect(await guarda(auth)({ name: 'turmas', meta: { restrita: true }, fullPath: '/turmas' })).toEqual({ name: 'portal' });
  });
  it('as ligações antigas com ?separador= abrem a página nova do portal', () => {
    expect(separadorAntigo({ query: { separador: 'propinas', aluno: 'a1' } })).toEqual({ name: 'portal-propinas', query: { aluno: 'a1' } });
    expect(separadorAntigo({ query: { separador: 'notas' } })).toEqual({ name: 'portal-notas', query: {} });
    expect(separadorAntigo({ query: { separador: 'resumo' } })).toBe(true);
    expect(separadorAntigo({ query: {} })).toBe(true);
  });
  it('cada item do menu do portal tem a sua rota, dentro do portal', () => {
    const filhos = rotas.find((r) => r.path === '/portal').children.map((r) => r.name);
    for (const perfil of ['aluno', 'encarregado']) {
      for (const item of itensMenu(perfil)) expect(filhos).toContain(item.nome);
    }
  });
  it('perfil sem acesso → início', async () => {
    const utilizadores = { name: 'utilizadores', meta: { restrita: true }, fullPath: '/utilizadores' };
    sessao('professor');
    expect(await guarda(auth)(utilizadores)).toEqual({ name: 'inicio' });
    sessao('director');
    expect(await guarda(auth)(utilizadores)).toBe(true);
  });
  it('as páginas vêm do painel da sessão (API); sem ele, do perfil', async () => {
    const auditoria = { name: 'auditoria', meta: { restrita: true }, fullPath: '/auditoria' };
    sessao('director', { painel: { vista: 'escola', blocos: [], paginas: ['turmas'] } });
    expect(await guarda(auth)(auditoria)).toEqual({ name: 'inicio' });
    sessao('secretaria', { painel: { vista: 'escola', blocos: [], paginas: ['auditoria'] } });
    expect(await guarda(auth)(auditoria)).toBe(true);
    sessao('encarregado', { painel: { vista: 'portal', blocos: [], paginas: ['portal'] } });
    expect(await guarda(auth)({ name: 'inicio', meta: {}, fullPath: '/' })).toEqual({ name: 'portal' });
  });
  it('todas as rotas com sessão e sem página livre (início, trocar palavra-passe) são restritas', () => {
    // «Disponível sem internet» é sobre o aparelho: serve a todas as contas com sessão, também às do portal
    const livres = ['inicio', 'trocar-palavra-passe', 'painel', 'sem-internet'];
    for (const r of rotas.filter((x) => x.name && !x.meta?.publica && !livres.includes(x.name))) {
      expect(r.meta?.restrita, r.name).toBe(true);
    }
  });
});

describe('pesquisa rápida (realce sem acentos)', async () => {
  const { semAcentos, partesRealce } = await import('@/util/pesquisa.js');
  it('tira acentos e maiúsculas sem mudar o comprimento', () => {
    expect(semAcentos('João da Conceição')).toBe('joao da conceicao');
    expect(semAcentos('João').length).toBe(4);
  });
  it('realça o termo mesmo escrito sem acentos', () => {
    expect(partesRealce('Beatriz da Conceição Chilombo', 'conceicao')).toEqual([
      { texto: 'Beatriz da ', realce: false }, { texto: 'Conceição', realce: true }, { texto: ' Chilombo', realce: false }]);
    expect(partesRealce('Ana Ana', 'ana').filter((p) => p.realce)).toHaveLength(2);
    expect(partesRealce('Bruno Manuel Kiala', 'bruno  KIALA')).toEqual([
      { texto: 'Bruno', realce: true }, { texto: ' Manuel ', realce: false }, { texto: 'Kiala', realce: true }]);
    expect(partesRealce('DEM-0001', '')).toEqual([{ texto: 'DEM-0001', realce: false }]);
    expect(partesRealce('DEM-0001', 'xyz')).toEqual([{ texto: 'DEM-0001', realce: false }]);
  });
});
