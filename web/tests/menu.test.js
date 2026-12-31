import { describe, it, expect } from 'vitest';
import { chaveItem, gruposMenu, itemActivo, itensMenu } from '@/util/menu.js';

const nomes = (perfil, opcoes) => itensMenu(perfil, opcoes).map((i) => i.texto);

// O menu é definido num só sítio: os mesmos itens e nomes em todas as páginas, por grupos
describe('menu lateral', () => {
  it('professor: turmas, notas e mapa geral, e o perfil em «Conta»', () => {
    expect(nomes('professor')).toEqual(['As minhas turmas', 'O meu horário', 'Lançar notas', 'Mapa geral', 'Auditoria', 'Perfil']);
    expect(gruposMenu('professor').map((g) => g.titulo)).toEqual(['Turmas e avaliação', 'Conta']);
  });

  it('professor director de turma: «Direcção de turma» e «Conselho de notas» logo a seguir às turmas', () => {
    expect(nomes('professor', { ehDirectorTurma: true })).toEqual(['As minhas turmas', 'O meu horário', 'Direcção de turma', 'Conselho de notas', 'Lançar notas', 'Mapa geral', 'Auditoria', 'Perfil']);
  });

  it('director: o Início no topo, o Perfil em «Conta» e, por baixo, «Escola» com contas e auditoria', () => {
    const grupos = gruposMenu('director');
    expect(grupos.map((g) => g.titulo)).toEqual([null, 'Criar uma turma', 'Avaliação', 'Secretaria', 'Conta', 'Escola']);
    expect(grupos[0].itens.map((i) => i.texto)).toEqual(['Início']);
    // Distribuição e Matrículas passaram para «Criar uma turma»
    expect(grupos[2].itens.map((i) => i.texto)).toEqual(['Acompanhamento', 'Conselho de notas', 'Horário', 'Acesso mestre']);
    expect(grupos[3].itens.map((i) => i.texto)).toEqual(['Alunos', 'Pedidos de acesso', 'Pagamentos', 'Documentos', 'Estágios']);
    expect(grupos[4].itens.map((i) => i.texto)).toEqual(['Perfil']);
    expect(grupos.at(-1).itens.map((i) => i.texto)).toEqual(['Configuração', 'Utilizadores', 'Comunicados', 'Auditoria']);
    expect(nomes('director')).not.toContain('Painel');
  });

  it('cada subdirector só vê a sua área', () => {
    const sp = nomes('subdirector_pedagogico');
    expect(sp).toEqual(expect.arrayContaining(['Início', 'Acompanhamento', 'Turmas', 'Configuração']));
    expect(sp).toContain('Conselho de notas');
    for (const p of ['subdirector_administrativo', 'secretaria', 'coordenador']) expect(nomes(p), p).not.toContain('Conselho de notas');
    expect(sp).not.toContain('Painel');
    expect(sp).not.toEqual(expect.arrayContaining(['Pagamentos']));
    const sa = nomes('subdirector_administrativo');
    expect(sa).toEqual(expect.arrayContaining(['Matrículas', 'Pagamentos', 'Documentos', 'Alunos']));
    for (const item of ['Painel', 'Utilizadores', 'Auditoria', 'Acesso mestre']) expect(sa).not.toContain(item);
    expect(sa).toContain('Pedidos de acesso');
    // O Perfil (email e palavra-passe) à vista no menu dos dois subdirectores, logo antes de «Escola»
    expect(sp.indexOf('Perfil')).toBe(sp.indexOf('Configuração') - 1);
    expect(sa).toContain('Perfil');
  });

  it('família: o Início (dashboard) e uma página para cada parte da informação do aluno', () => {
    expect(gruposMenu('encarregado').map((g) => g.titulo)).toEqual([null, 'O educando', 'Escola']);
    expect(gruposMenu('aluno').map((g) => g.titulo)).toEqual([null, 'O meu percurso', 'Escola']);
    expect(nomes('aluno')).toEqual(['Início', 'Notas', 'Horário', 'Faltas', 'Propinas', 'Provas', 'Quadro de honra', 'Avisos', 'Contactos']);
    expect(itensMenu('encarregado')[0]).toEqual({ nome: 'portal', texto: 'Início' });
  });

  it('família: sem Propinas quando a escola não as mostra; «Avaliação» ou «Estágio» em vez de Notas', () => {
    expect(nomes('aluno', { propinas: false })).not.toContain('Propinas');
    expect(nomes('aluno', { avaliacao: 'descritiva' })[1]).toBe('Avaliação');
    expect(nomes('encarregado', { avaliacao: 'estagio' })[1]).toBe('Estágio');
    // As opções do portal não mudam o menu da equipa
    expect(nomes('director', { propinas: false })).toEqual(nomes('director'));
  });

  it('plataforma: Escolas, Cobrança, Acesso restrito e Aparelhos, sem título de grupo', () => {
    expect(nomes('admin_plataforma')).toEqual(['Escolas', 'Cobrança', 'Acesso restrito', 'Aparelhos']);
    expect(gruposMenu(undefined)).toEqual([]);
  });

  it('nenhum item aparece duas vezes', () => {
    for (const p of ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor']) {
      const n = itensMenu(p, { ehDirectorTurma: true }).map(chaveItem);
      expect(new Set(n).size).toBe(n.length);
    }
  });
});

describe('Turmas do director na Configuração', () => {
  it('só o director perde «Turmas» no menu; os outros perfis ficam como estavam', () => {
    expect(nomes('director')).not.toContain('Turmas');
    expect(nomes('director')).toContain('Configuração');
    expect(nomes('subdirector_pedagogico')).toContain('Turmas');
    expect(nomes('secretaria')).toContain('Turmas');
    expect(nomes('professor')).toContain('As minhas turmas');
  });
});

describe('«Conta» antes de «Escola»', () => {
  it('em todos os painéis da escola, o Perfil vem antes de Configuração, Utilizadores e Auditoria', () => {
    for (const perfil of ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor']) {
      const titulos = gruposMenu(perfil).map((g) => g.titulo);
      const conta = titulos.indexOf('Conta'), escola = titulos.indexOf('Escola');
      expect(conta, perfil).toBeGreaterThan(-1);
      if (escola > -1) expect(escola, perfil).toBe(conta + 1);
    }
  });
});


describe('«Criar uma turma» no menu do director', () => {
  const passos = () => gruposMenu('director').find((g) => g.titulo === 'Criar uma turma').itens;

  it('os seis passos, numerados pela ordem em que se fazem, logo a seguir ao Início', () => {
    expect(passos().map((i) => [i.passo, i.texto])).toEqual([
      [1, 'Ano lectivo'], [2, 'Nova turma'], [3, 'Director de turma'], [4, 'Distribuição'], [5, 'Matrículas'], [6, 'Credenciais'],
    ]);
    expect(passos().map((i) => [i.nome, i.query])).toEqual([
      ['configuracao', { separador: 'anos' }], ['configuracao', { separador: 'turmas' }],
      ['configuracao', { separador: 'turmas', filtro: 'sem-dt' }], ['distribuicao', undefined], ['matriculas', undefined],
      ['credenciais', undefined],
    ]);
    // A Configuração continua no grupo «Escola», com os outros separadores
    expect(nomes('director')).toContain('Configuração');
  });

  it('só o director tem o grupo; os outros perfis ficam como estavam', () => {
    for (const p of ['subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor']) {
      expect(gruposMenu(p).map((g) => g.titulo), p).not.toContain('Criar uma turma');
    }
    expect(nomes('secretaria')).toContain('Matrículas');
    expect(nomes('subdirector_pedagogico')).toContain('Distribuição');
  });

  it('um passo cuja página o painel não tem fica de fora, sem mudar o número dos outros', () => {
    const painel = { vista: 'escola', paginas: ['configuracao', 'matriculas'] };
    const g = gruposMenu('director', { painel }).find((x) => x.titulo === 'Criar uma turma');
    expect(g.itens.map((i) => i.passo)).toEqual([1, 2, 3, 5]);
  });

  it('só um item fica activo, mesmo com vários a abrir a Configuração', () => {
    const g = gruposMenu('director');
    expect(itemActivo(g, { name: 'configuracao', query: { separador: 'anos' } })).toBe('passo-ano');
    expect(itemActivo(g, { name: 'configuracao', query: { separador: 'turmas' } })).toBe('passo-turma');
    expect(itemActivo(g, { name: 'configuracao', query: { separador: 'turmas', filtro: 'cheias' } })).toBe('passo-turma');
    expect(itemActivo(g, { name: 'configuracao', query: { separador: 'turmas', filtro: 'sem-dt' } })).toBe('passo-dt');
    expect(itemActivo(g, { name: 'configuracao', query: { separador: 'planos' } })).toBe('configuracao');
    expect(itemActivo(g, { name: 'configuracao', query: {} })).toBe('configuracao');
    expect(itemActivo(g, { name: 'matriculas', query: {} })).toBe('passo-matriculas');
    expect(itemActivo(g, { name: 'turma', query: {} })).toBeNull();
  });
});
