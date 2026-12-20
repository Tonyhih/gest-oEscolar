import { describe, it, expect } from 'vitest';
import { gruposMenu, itensMenu } from '@/util/menu.js';

const nomes = (perfil, opcoes) => itensMenu(perfil, opcoes).map((i) => i.texto);

// O menu é definido num só sítio: os mesmos itens e nomes em todas as páginas, por grupos
describe('menu lateral', () => {
  it('professor: turmas, notas e mapa geral, e o perfil em «Conta»', () => {
    expect(nomes('professor')).toEqual(['As minhas turmas', 'Lançar notas', 'Mapa geral', 'Perfil']);
    expect(gruposMenu('professor').map((g) => g.titulo)).toEqual(['Turmas e avaliação', 'Conta']);
  });

  it('professor director de turma: «Direcção de turma» logo a seguir às turmas', () => {
    expect(nomes('professor', { ehDirectorTurma: true })).toEqual(['As minhas turmas', 'Direcção de turma', 'Lançar notas', 'Mapa geral', 'Perfil']);
  });

  it('director: tudo, com contas e auditoria em «Administração»', () => {
    const grupos = gruposMenu('director');
    expect(grupos.map((g) => g.titulo)).toEqual(['Início', 'Turmas e avaliação', 'Secretaria', 'Administração']);
    expect(grupos.at(-1).itens.map((i) => i.texto)).toEqual(['Configuração', 'Acesso mestre', 'Utilizadores', 'Auditoria']);
  });

  it('cada subdirector só vê a sua área', () => {
    const sp = nomes('subdirector_pedagogico');
    expect(sp).toEqual(expect.arrayContaining(['Painel', 'Acompanhamento', 'Turmas', 'Configuração']));
    expect(sp).not.toEqual(expect.arrayContaining(['Pagamentos']));
    const sa = nomes('subdirector_administrativo');
    expect(sa).toEqual(expect.arrayContaining(['Matrículas', 'Pagamentos', 'Documentos', 'Alunos']));
    for (const item of ['Painel', 'Utilizadores', 'Auditoria']) expect(sa).not.toContain(item);
  });

  it('família e plataforma: um só item, sem título de grupo', () => {
    expect(gruposMenu('encarregado')).toEqual([{ titulo: null, itens: [{ nome: 'portal', texto: 'Os meus educandos' }] }]);
    expect(nomes('aluno')).toEqual(['O meu portal']);
    expect(nomes('admin_plataforma')).toEqual(['Escolas']);
    expect(gruposMenu(undefined)).toEqual([]);
  });

  it('nenhum item aparece duas vezes', () => {
    for (const p of ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor']) {
      const n = itensMenu(p, { ehDirectorTurma: true }).map((i) => i.nome);
      expect(new Set(n).size).toBe(n.length);
    }
  });
});
