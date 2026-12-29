import { describe, expect, it } from 'vitest';
import {
  Perfil, Utilizador, ACCOES, PerfilEquipa, PerfilPortal, PerfilDirector, PerfilProfessor, PerfilAluno,
  PerfilEncarregado, PerfilAdminPlataforma, PerfilSemAcesso, PerfilSecretaria, PerfilCoordenador,
  PerfilSubdirectorPedagogico, PerfilSubdirectorAdministrativo,
} from '../../src/dominio/utilizadores/index.js';
import { exigirPermissao } from '../../src/middleware/autorizacao.js';

// F2.1: Utilizador tem um Perfil; Perfil.de(utilizador) é a Factory; cada perfil responde a tudo (Liskov).

const CODIGOS = ['admin_plataforma', 'director', 'subdirector_pedagogico', 'subdirector_administrativo',
  'secretaria', 'coordenador', 'professor', 'encarregado', 'aluno'];
const todos = () => [...CODIGOS.map((c) => Perfil.de(c)), Perfil.de('desconhecido')];
const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('Perfil.de (Factory)', () => {
  it('escolhe a subclasse pelo código, a partir do texto ou do utilizador', () => {
    const esperado = {
      admin_plataforma: PerfilAdminPlataforma, director: PerfilDirector,
      subdirector_pedagogico: PerfilSubdirectorPedagogico, subdirector_administrativo: PerfilSubdirectorAdministrativo,
      secretaria: PerfilSecretaria, coordenador: PerfilCoordenador, professor: PerfilProfessor,
      encarregado: PerfilEncarregado, aluno: PerfilAluno,
    };
    for (const [codigo, Classe] of Object.entries(esperado)) {
      expect(Perfil.de(codigo)).toBeInstanceOf(Classe);
      expect(Perfil.de({ perfil: codigo }).codigo).toBe(codigo);
    }
    expect(Perfil.codigos().sort()).toEqual([...CODIGOS].sort());
  });

  it('um código desconhecido ou em falta dá um perfil que não pode nada', () => {
    for (const p of [Perfil.de('hacker'), Perfil.de({}), Perfil.de(undefined)]) {
      expect(p).toBeInstanceOf(PerfilSemAcesso);
      expect(p.permissoes()).toEqual([]);
      expect(p.pode('escola.consultar')).toBe(false);
    }
  });

  it('Perfil é abstracto: não se cria directamente', () => {
    expect(erro(() => new Perfil())).toBeInstanceOf(TypeError);
  });
});

describe('Liskov: todos os perfis respondem a tudo', () => {
  it('código, nome, equipa, permissões e painel, sem lançar erros', () => {
    for (const p of todos()) {
      expect(p).toBeInstanceOf(Perfil);
      expect(typeof p.nome).toBe('string');
      expect(typeof p.daEquipa).toBe('boolean');
      expect(Array.isArray(p.permissoes())).toBe(true);
      const painel = p.painel();
      expect(Object.keys(painel).sort()).toEqual(['blocos', 'paginas', 'vista']);
      expect(Array.isArray(painel.blocos)).toBe(true);
      expect(Array.isArray(painel.paginas)).toBe(true);
      for (const accao of Object.keys(ACCOES)) expect(typeof p.pode(accao)).toBe('boolean');
    }
  });

  it('uma acção fora do catálogo é um erro de programação em qualquer perfil', () => {
    for (const p of todos()) expect(erro(() => p.pode('notas.apagarTudo'))).toBeInstanceOf(TypeError);
  });

  it('as permissões são as do catálogo, por ordem e imutáveis; o perfil também é imutável', () => {
    for (const p of todos()) {
      const lista = p.permissoes();
      expect(lista).toEqual([...lista].sort());
      expect(lista.every((a) => Object.hasOwn(ACCOES, a))).toBe(true);
      expect(Object.isFrozen(lista)).toBe(true);
      expect(Object.isFrozen(p)).toBe(true);
      expect(Object.isFrozen(p.painel().blocos)).toBe(true);
      expect(Object.isFrozen(p.painel().paginas)).toBe(true);
    }
  });
});

describe('Polimorfismo: quem chama pergunta ao perfil', () => {
  it('a equipa e o portal são grupos com o que têm em comum', () => {
    const equipa = ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor'];
    for (const c of equipa) {
      const p = Perfil.de(c);
      expect(p).toBeInstanceOf(PerfilEquipa);
      expect(p.daEquipa).toBe(true);
      expect(p.pode('escola.consultar')).toBe(true);
      expect(p.pode('portal.ver')).toBe(false);
    }
    for (const c of ['encarregado', 'aluno']) {
      const p = Perfil.de(c);
      expect(p).toBeInstanceOf(PerfilPortal);
      expect(p.daEquipa).toBe(false);
      expect(p.permissoes()).toEqual(['escola.verLogotipo', 'portal.ver']);
    }
    expect(Perfil.de('admin_plataforma').permissoes()).toEqual(['plataforma.gerir']);
  });

  it('o painel diz a vista do início e os blocos de quem trata da secretaria', () => {
    const painel = (c) => Perfil.de(c).painel();
    const secretaria = ['resumoFinancas', 'pedidosAcesso', 'pedidosDocumentos'];
    expect(painel('director')).toMatchObject({ vista: 'escola', blocos: [...secretaria, 'facturasPorResolver'] });
    expect(painel('subdirector_administrativo').blocos).toEqual(secretaria);
    expect(painel('secretaria').blocos).toEqual(secretaria);
    expect(painel('subdirector_pedagogico')).toMatchObject({ vista: 'escola', blocos: [] });
    expect(painel('coordenador')).toMatchObject({ vista: 'escola', blocos: [] });
    expect(painel('professor')).toMatchObject({ vista: 'professor', blocos: [] });
    expect(painel('aluno').vista).toBe('portal');
    expect(painel('admin_plataforma').vista).toBe('plataforma');
    expect(Perfil.de('x').painel()).toEqual({ vista: null, blocos: [], paginas: [] });
  });

  it('as páginas da equipa incluem as da turma; cada perfil acrescenta as suas, sem repetir', () => {
    const daTurma = ['aluno', 'turmas', 'turma', 'notas', 'conselho', 'ranking', 'pautas', 'mapa-turma', 'perfil'];
    for (const c of ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor']) {
      const paginas = Perfil.de(c).painel().paginas;
      expect(paginas).toEqual(expect.arrayContaining(daTurma));
      expect(new Set(paginas).size).toBe(paginas.length);
    }
    expect(Perfil.de('professor').painel().paginas).toContain('lancar-notas');
    expect(Perfil.de('director').painel().paginas).not.toContain('lancar-notas');
    expect(Perfil.de('aluno').painel().paginas).not.toContain('turmas');
  });

  it('só o director gere contas; só o professor marca faltas; o director lança notas (acesso mestre)', () => {
    const quem = (accao) => CODIGOS.filter((c) => Perfil.de(c).pode(accao));
    expect(quem('utilizadores.gerir')).toEqual(['director']);
    expect(quem('faltas.marcar')).toEqual(['professor']);
    expect(quem('notas.lancar')).toEqual(['director', 'professor']);
    expect(quem('financas.anular')).toEqual(['director', 'subdirector_administrativo']);
  });
});

describe('Utilizador (composição com o Perfil)', () => {
  const sessao = { id: 'u1', escolaId: 'e1', nome: 'Lurdes', perfil: 'professor', turmasDirigidas: ['t1'], estado: 'activo' };

  it('tem um perfil e delega nele as permissões e o painel', () => {
    const u = Utilizador.daSessao(sessao);
    expect(u.perfil).toBeInstanceOf(PerfilProfessor);
    expect(u.pode('faltas.marcar')).toBe(true);
    expect(u.pode('utilizadores.gerir')).toBe(false);
    expect(u.permissoes()).toEqual(Perfil.de('professor').permissoes());
    expect(u.painel().vista).toBe('professor');
    expect([u.id, u.escolaId, u.nome]).toEqual(['u1', 'e1', 'Lurdes']);
  });

  it('o director de turma é um professor com turmas dirigidas, não outro perfil', () => {
    const dt = Utilizador.daSessao(sessao);
    const outro = Utilizador.daSessao({ ...sessao, turmasDirigidas: [] });
    expect(dt.ehDirectorDeTurma).toBe(true);
    expect(dt.dirigeTurma('t1')).toBe(true);
    expect(dt.dirigeTurma('t2')).toBe(false);
    expect(outro.ehDirectorDeTurma).toBe(false);
    expect(outro.permissoes()).toEqual(dt.permissoes());
  });

  it('é imutável e precisa de id', () => {
    const u = Utilizador.daSessao(sessao);
    expect(Object.isFrozen(u)).toBe(true);
    expect(Object.isFrozen(u.turmasDirigidas)).toBe(true);
    expect(erro(() => new Utilizador({ perfil: 'director' }))).toBeInstanceOf(TypeError);
  });
});

describe('exigirPermissao', () => {
  const pedido = (perfil) => ({ utilizador: { id: 'u', perfil } });

  it('deixa passar quem tem a acção e recusa (403) quem não tem', () => {
    const m = exigirPermissao('financas.anular');
    let passou = false;
    m(pedido('subdirector_administrativo'), {}, () => { passou = true; });
    expect(passou).toBe(true);
    const e = erro(() => m(pedido('secretaria'), {}, () => {}));
    expect(e.estado).toBe(403);
    expect(erro(() => m(pedido('desconhecido'), {}, () => {})).message).toBe('Não tem permissão para esta operação.');
  });

  it('uma acção fora do catálogo falha logo ao montar a rota', () => {
    expect(erro(() => exigirPermissao('notas.lancr'))).toBeInstanceOf(TypeError);
    expect(exigirPermissao('notas.lancar').accao).toBe('notas.lancar');
  });
});
