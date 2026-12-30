import { describe, expect, it } from 'vitest';
import { Comunicado, EstadoComunicado } from '../../src/dominio/comunicados/index.js';
import { Conflito, NaoEncontrado, RegraViolada } from '../../src/dominio/partilhado/erros.js';
import {
  CriarComunicado, ComunicadosDoPortal, PublicarComunicado, EditarComunicado,
} from '../../src/aplicacao/comunicados/Comunicados.js';

const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('EstadoComunicado (padrão State)', () => {
  it('a Factory dá o estado pelo valor e recusa um desconhecido', () => {
    expect(EstadoComunicado.de('rascunho').valor).toBe('rascunho');
    expect(erro(() => EstadoComunicado.de('x'))).toBeInstanceOf(TypeError);
  });

  it('rascunho publica-se e arquiva-se; é editável e não está publicado', () => {
    const r = EstadoComunicado.de('rascunho');
    expect([r.editavel, r.publicado]).toEqual([true, false]);
    expect(r.publicar().valor).toBe('publicado');
    expect(r.arquivar().valor).toBe('arquivado');
  });

  it('publicado arquiva-se mas não se volta a publicar', () => {
    const p = EstadoComunicado.de('publicado');
    expect([p.editavel, p.publicado]).toEqual([true, true]);
    expect(p.arquivar().valor).toBe('arquivado');
    expect(erro(() => p.publicar())).toBeInstanceOf(Conflito);
  });

  it('arquivado é final: não se edita, não se publica, não se arquiva', () => {
    const a = EstadoComunicado.de('arquivado');
    expect(a.editavel).toBe(false);
    expect(erro(() => a.publicar())).toBeInstanceOf(Conflito);
    expect(erro(() => a.arquivar())).toBeInstanceOf(Conflito);
  });
});

describe('Comunicado (regras do domínio)', () => {
  it('existe: lança NaoEncontrado quando não há comunicado', () => {
    expect(erro(() => Comunicado.existe(null))).toBeInstanceOf(NaoEncontrado);
    expect(() => Comunicado.existe({ id: '1' })).not.toThrow();
  });

  it('publicar e arquivar delegam no estado', () => {
    expect(Comunicado.publicar({ estado: 'rascunho' })).toBe('publicado');
    expect(Comunicado.arquivar({ estado: 'publicado' })).toBe('arquivado');
    expect(erro(() => Comunicado.publicar({ estado: 'publicado' }))).toBeInstanceOf(Conflito);
  });

  it('exigirEditavel recusa um arquivado', () => {
    expect(() => Comunicado.exigirEditavel({ estado: 'publicado' })).not.toThrow();
    expect(erro(() => Comunicado.exigirEditavel({ estado: 'arquivado' }))).toBeInstanceOf(RegraViolada);
  });

  it('exigirDestinosValidos recusa turmas ou níveis de fora da escola', () => {
    expect(() => Comunicado.exigirDestinosValidos({})).not.toThrow();
    expect(erro(() => Comunicado.exigirDestinosValidos({ turmasEmFalta: ['t'] }))).toBeInstanceOf(RegraViolada);
    expect(erro(() => Comunicado.exigirDestinosValidos({ niveisEmFalta: ['n'] }))).toBeInstanceOf(RegraViolada);
  });
});

// Casos de uso com um repositório e um portal falsos (sem base de dados): injecção pelo construtor.
const camel = (x) => x;
function fakeDeps(estadoInicial = {}) {
  const guardado = { destinos: null, estado: null, inserido: null, lidos: [] };
  const consultas = {
    turmasEmFalta: async (refs) => refs.filter((r) => r === 'má'),
    niveisEmFalta: async () => [],
    inserir: async (_e, _a, d) => { guardado.inserido = d; return 'novo-id'; },
    gravarDestinos: async (_id, destinos) => { guardado.destinos = destinos; },
    apagarDestinos: async () => {},
    obter: async () => ({ id: 'novo-id', estado: 'rascunho', ...estadoInicial.obter }),
    linha: async () => ({ id: 'c1', estado: estadoInicial.estado ?? 'rascunho' }),
    mudarEstado: async (_id, estado) => { guardado.estado = estado; },
    actualizar: async () => {},
    contextoDoPortal: async () => ({ turmas: ['t1'], niveis: ['n1'] }),
    feed: async () => estadoInicial.feed ?? [],
    marcarLidos: async (...a) => { guardado.lidos.push(a); },
  };
  const repositorio = { consultas, emTransaccao: async (fn) => fn(consultas, { registar() {} }) };
  const portal = { alunosPermitidos: async () => [{ id: 'a1' }] };
  return { deps: { repositorio, portal, camel }, guardado };
}

describe('Casos de uso dos comunicados', () => {
  it('criar valida os destinos e grava o comunicado e os destinos', async () => {
    const { deps, guardado } = fakeDeps();
    await new CriarComunicado(deps).executar({ id: 'u', escolaId: 'e' },
      { titulo: 'T', mensagem: 'M', destinos: [{ tipo: 'turma', ref: 't1' }] });
    expect(guardado.inserido).toMatchObject({ titulo: 'T' });
    expect(guardado.destinos).toEqual([{ tipo: 'turma', ref: 't1' }]);
  });

  it('criar recusa uma turma de fora da escola', async () => {
    const { deps } = fakeDeps();
    await expect(new CriarComunicado(deps).executar({ id: 'u', escolaId: 'e' },
      { titulo: 'T', mensagem: 'M', destinos: [{ tipo: 'turma', ref: 'má' }] })).rejects.toBeInstanceOf(RegraViolada);
  });

  it('publicar muda o estado para publicado', async () => {
    const { deps, guardado } = fakeDeps({ estado: 'rascunho', obter: { estado: 'publicado' } });
    await new PublicarComunicado(deps).executar({ id: 'u', escolaId: 'e' }, 'c1');
    expect(guardado.estado).toBe('publicado');
  });

  it('editar um arquivado é recusado', async () => {
    const { deps } = fakeDeps({ estado: 'arquivado' });
    await expect(new EditarComunicado(deps).executar({ id: 'u', escolaId: 'e' }, 'c1', { titulo: 'Novo' }))
      .rejects.toBeInstanceOf(RegraViolada);
  });

  it('o feed do portal conta os não lidos', async () => {
    const { deps } = fakeDeps({ feed: [{ id: '1', lido: false }, { id: '2', lido: true }] });
    const r = await new ComunicadosDoPortal(deps).executar({ id: 'u', escolaId: 'e', perfil: 'encarregado' });
    expect(r).toEqual({ naoLidos: 1, comunicados: [{ id: '1', lido: false }, { id: '2', lido: true }] });
  });
});
