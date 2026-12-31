import { describe, expect, it } from 'vitest';
import { Perfil } from '../../src/dominio/utilizadores/index.js';

// F2.5: as páginas do front-end de cada perfil (perfil.painel().paginas) são as que o router do front-end
// abria a cada perfil antes da Fase 2 (meta.perfis em web/src/router/index.js, fixado aqui).
// Ninguém ganha nem perde páginas. O portal: as 8 páginas de /portal, para o encarregado e o aluno.

// [página (nome da rota), perfis que a abriam antes da Fase 2]
const PAGINAS = [
  ['escolas', ['admin_plataforma']],
  ['cobranca', ['admin_plataforma']],
  ['acesso-restrito', ['admin_plataforma']],
  ['aparelhos', ['admin_plataforma']],
  ['utilizadores', ['director']],
  ['configuracao', ['coordenador', 'director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['alunos', ['coordenador', 'director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['aluno', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['acessos-portal', ['director', 'secretaria', 'subdirector_administrativo']],
  ['matriculas', ['director', 'secretaria', 'subdirector_administrativo']],
  ['distribuicao', ['coordenador', 'director', 'subdirector_pedagogico']],
  // Horário automático (RF119): o director e os dois subdirectores
  ['horario', ['director', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['turmas', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['turma', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['notas', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['descritiva', ['director', 'professor']],
  ['mestre', ['director']],
  ['faltas', ['director', 'professor', 'subdirector_pedagogico']],
  ['conselho', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['lancar-notas', ['professor']],
  ['mapa-geral', ['professor']],
  ['perfil', ['admin_plataforma', 'coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['direccao-turma', ['professor']],
  ['quadro-honra-especial', ['director', 'secretaria', 'subdirector_pedagogico']],
  ['ranking', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['pautas', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['pagamentos', ['director', 'secretaria', 'subdirector_administrativo']],
  ['estagios', ['coordenador', 'director', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['acompanhamento', ['director', 'subdirector_pedagogico']],
  ['pedidos-documentos', ['director', 'secretaria', 'subdirector_administrativo']],
  ['mapa-turma', ['coordenador', 'director', 'professor', 'secretaria', 'subdirector_administrativo', 'subdirector_pedagogico']],
  ['auditoria', ['director']],
  // Comunicados livres (jan 2027): a lista/gestão, o editor e a página de um comunicado
  ['comunicados', ['director']],
  ['comunicado-novo', ['director']],
  ['comunicado', ['director']],
  // Passo 6 de «Criar uma turma» (dez 2026): as folhas de acesso ao portal de uma turma
  ['credenciais', ['director']],
  // Conselho de notas no menu (dez 2026): a direcção pedagógica liberta, o director de turma realiza
  ['conselhos', ['director', 'professor', 'subdirector_pedagogico']],
  // As alterações nas mini-pautas do próprio professor (dez 2026)
  ['auditoria-notas', ['professor']],
  // O horário de cada um (RF120)
  ['meu-horario', ['professor']],
  ['portal-horario', ['aluno', 'encarregado']],
  ['portal', ['aluno', 'encarregado']],
  ['portal-notas', ['aluno', 'encarregado']],
  ['portal-faltas', ['aluno', 'encarregado']],
  ['portal-propinas', ['aluno', 'encarregado']],
  ['portal-provas', ['aluno', 'encarregado']],
  ['portal-quadro-honra', ['aluno', 'encarregado']],
  ['portal-avisos', ['aluno', 'encarregado']],
  ['portal-escola', ['aluno', 'encarregado']],
];

const quemAbre = (pagina) => Perfil.codigos().filter((c) => Perfil.de(c).painel().paginas.includes(pagina)).sort();

describe('Páginas de cada perfil = meta.perfis do router antes da Fase 2 (F2.5)', () => {
  it.each(PAGINAS)('%s: os mesmos perfis de antes', (pagina, antes) => {
    expect(quemAbre(pagina)).toEqual([...antes].sort());
  });

  it('nenhum perfil tem páginas fora da lista', () => {
    const conhecidas = new Set(PAGINAS.map(([p]) => p));
    for (const c of Perfil.codigos()) {
      expect(Perfil.de(c).painel().paginas.filter((p) => !conhecidas.has(p)), c).toEqual([]);
    }
  });
});
