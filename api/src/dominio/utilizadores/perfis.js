import { Perfil } from './Perfil.js';

// Os perfis do PJschool (ARCHITECTURE §1.3). Dois grupos com uma relação "é um" estável:
// a equipa da escola (PerfilEquipa) e o portal (PerfilPortal). Nunca mais de dois níveis abaixo de Perfil.
//
// As acções de cada perfil reproduzem as listas de perfis que as rotas usavam até à Fase 2;
// o teste tests/unit/perfis-rotas.test.js compara-as rota a rota.

/** Blocos do início da escola para quem trata da secretaria e dos pagamentos. */
const BLOCOS_SECRETARIA = ['resumoFinancas', 'pedidosAcesso', 'pedidosDocumentos'];

/** Administrador da plataforma: gere as escolas, não entra nos dados de nenhuma. */
export class PerfilAdminPlataforma extends Perfil {
  get codigo() { return 'admin_plataforma'; }
  get nome() { return 'Administrador da plataforma'; }
  accoes() { return ['plataforma.gerir']; }
  get vista() { return 'plataforma'; }
  paginas() { return ['escolas', 'cobranca', 'acesso-restrito', 'aparelhos', 'perfil']; }
}

/** Membro da equipa de uma escola: o que todos vêem. */
export class PerfilEquipa extends Perfil {
  get daEquipa() { return true; }
  accoes() { return ['escola.consultar', 'escola.verLogotipo', 'alunos.ver', 'avisosEquipa.ver', 'comunicados.ver']; }
  get vista() { return 'escola'; }
  paginas() { return ['aluno', 'turmas', 'turma', 'notas', 'conselho', 'ranking', 'pautas', 'mapa-turma', 'perfil']; }
}

export class PerfilDirector extends PerfilEquipa {
  get codigo() { return 'director'; }
  get nome() { return 'Director'; }
  accoes() {
    return [
      ...super.accoes(),
      // Só o director
      'utilizadores.gerir', 'auditoria.ver', 'anosLectivos.activar', 'escola.autorizarTurmas', 'comunicados.gerir',
      // Direcção pedagógica
      'anosLectivos.gerir', 'cursos.gerir', 'distribuicao.gerir', 'horario.gerir', 'turmas.gerir', 'professores.ver',
      'direccaoTurma.ver', 'encarregadosTurma.ver', 'quadroHonraEspecial.gerir', 'matriculas.ver',
      'notas.lancar', 'exames.lancar', 'notas.publicarTrimestre', 'notas.publicarVarias', 'notas.corrigir',
      'conselho.gerir', 'conselho.reabrir', 'conselho.libertar', 'faltas.verTurma', 'faltas.anular',
      'estagios.gerir', 'estagios.tfc', 'painel.ver', 'acompanhamento.ver', 'inicioEscola.ver',
      // Direcção administrativa
      'escola.editar', 'professores.gerir', 'documentos.emitir', 'historico.gerir', 'pedidosDocumentos.gerir',
      'financas.ver', 'financas.registar', 'financas.anular', 'rubricas.gerir',
      'portal.darAcesso', 'pedidosAcesso.gerir', 'codigosAcesso.gerar',
    ];
  }
  blocos() { return BLOCOS_SECRETARIA; }
  paginas() {
    return [
      ...super.paginas(), 'utilizadores', 'auditoria', 'configuracao', 'alunos', 'acessos-portal', 'matriculas',
      'distribuicao', 'horario', 'descritiva', 'mestre', 'faltas', 'quadro-honra-especial', 'pagamentos', 'estagios',
      'acompanhamento', 'pedidos-documentos', 'conselhos',
      // Passo 6 de «Criar uma turma»: as folhas de acesso ao portal de uma turma (mesmas acções da página da turma)
      'credenciais',
      // Comunicados livres: a lista/gestão, o editor e a página de um comunicado (as três são rotas do front-end)
      'comunicados', 'comunicado-novo', 'comunicado',
    ];
  }
}

/** Subdirector pedagógico: notas, pautas, turmas e plano de estudos. */
export class PerfilSubdirectorPedagogico extends PerfilEquipa {
  get codigo() { return 'subdirector_pedagogico'; }
  get nome() { return 'Subdirector pedagógico'; }
  accoes() {
    return [
      ...super.accoes(),
      'anosLectivos.gerir', 'cursos.gerir', 'distribuicao.gerir', 'horario.gerir', 'turmas.gerir', 'professores.ver',
      'direccaoTurma.ver', 'encarregadosTurma.ver', 'quadroHonraEspecial.gerir', 'matriculas.ver',
      'notas.publicarTrimestre', 'notas.publicarVarias', 'notas.corrigir', 'conselho.gerir', 'conselho.reabrir', 'conselho.libertar',
      'faltas.verTurma', 'faltas.anular', 'estagios.gerir', 'estagios.tfc', 'painel.ver', 'acompanhamento.ver',
      'inicioEscola.ver', 'comunicados.gerir',
    ];
  }
  paginas() {
    return [
      ...super.paginas(), 'configuracao', 'alunos', 'distribuicao', 'horario', 'faltas', 'quadro-honra-especial', 'estagios',
      'acompanhamento', 'conselhos',
    ];
  }
}

/** Subdirector administrativo: matrículas, propinas e documentos. */
export class PerfilSubdirectorAdministrativo extends PerfilEquipa {
  get codigo() { return 'subdirector_administrativo'; }
  get nome() { return 'Subdirector administrativo'; }
  accoes() {
    return [
      ...super.accoes(),
      'alunos.gerir', 'encarregados.gerir', 'matriculas.ver', 'matriculas.gerir', 'turmas.gerir', 'horario.gerir',
      'professores.ver', 'professores.gerir', 'encarregadosTurma.ver', 'estagios.gerir', 'inicioEscola.ver',
      'escola.editar', 'documentos.emitir', 'historico.gerir', 'pedidosDocumentos.gerir',
      'financas.ver', 'financas.registar', 'financas.anular', 'rubricas.gerir',
      'portal.darAcesso', 'pedidosAcesso.gerir', 'codigosAcesso.gerar',
    ];
  }
  blocos() { return BLOCOS_SECRETARIA; }
  paginas() {
    return [
      ...super.paginas(), 'configuracao', 'alunos', 'acessos-portal', 'matriculas', 'pagamentos', 'estagios',
      'pedidos-documentos', 'horario',
    ];
  }
}

export class PerfilSecretaria extends PerfilEquipa {
  get codigo() { return 'secretaria'; }
  get nome() { return 'Secretaria'; }
  accoes() {
    return [
      ...super.accoes(),
      'alunos.gerir', 'encarregados.gerir', 'matriculas.ver', 'matriculas.gerir', 'turmas.gerir',
      'professores.ver', 'professores.gerir', 'encarregadosTurma.ver', 'quadroHonraEspecial.gerir',
      'exames.lancar', 'estagios.gerir', 'inicioEscola.ver',
      'documentos.emitir', 'historico.gerir', 'pedidosDocumentos.gerir', 'financas.ver', 'financas.registar',
      'portal.darAcesso', 'pedidosAcesso.gerir', 'codigosAcesso.gerar',
    ];
  }
  blocos() { return BLOCOS_SECRETARIA; }
  paginas() {
    return [
      ...super.paginas(), 'alunos', 'acessos-portal', 'matriculas', 'quadro-honra-especial', 'pagamentos', 'estagios',
      'pedidos-documentos',
    ];
  }
}

/** Coordenador de curso: cursos, disciplinas, distribuição e estágios. */
export class PerfilCoordenador extends PerfilEquipa {
  get codigo() { return 'coordenador'; }
  get nome() { return 'Coordenador'; }
  accoes() {
    return [
      ...super.accoes(),
      'cursos.gerir', 'distribuicao.gerir', 'professores.ver', 'estagios.gerir', 'estagios.tfc', 'inicioEscola.ver',
    ];
  }
  paginas() { return [...super.paginas(), 'configuracao', 'alunos', 'distribuicao', 'estagios']; }
}

/**
 * Professor. O "director de turma" é um professor com turmas dirigidas: não é outro perfil. Que turmas
 * dirige vê-se no Utilizador (`dirigeTurma`), porque depende dos dados.
 */
export class PerfilProfessor extends PerfilEquipa {
  get codigo() { return 'professor'; }
  get nome() { return 'Professor'; }
  accoes() {
    return [
      ...super.accoes(),
      'areaProfessor.ver', 'direccaoTurma.ver', 'encarregadosTurma.ver', 'matriculas.ver',
      'provas.marcar', 'notas.lancar', 'exames.lancar', 'notas.publicarTrimestre', 'conselho.gerir',
      'faltas.marcar', 'faltas.verTurma', 'faltas.justificar', 'faltas.disciplinar', 'codigosAcesso.gerar',
    ];
  }
  get vista() { return 'professor'; }
  /**
   * A «Direcção de turma» e o «Conselho de notas» só aparecem no menu a quem dirige uma turma (o front-end vê as
   * turmas dirigidas).
   */
  paginas() {
    return [...super.paginas(), 'descritiva', 'faltas', 'lancar-notas', 'mapa-geral', 'direccao-turma', 'conselhos', 'auditoria-notas', 'meu-horario'];
  }
}

/** Quem entra no portal: vê o próprio percurso (aluno) ou o dos educandos (encarregado). */
export class PerfilPortal extends Perfil {
  accoes() { return ['escola.verLogotipo', 'portal.ver', 'comunicados.ver']; }
  get vista() { return 'portal'; }
  paginas() {
    return ['portal', 'portal-notas', 'portal-faltas', 'portal-propinas', 'portal-provas', 'portal-quadro-honra',
      'portal-avisos', 'portal-escola', 'portal-horario'];
  }
}

export class PerfilEncarregado extends PerfilPortal {
  get codigo() { return 'encarregado'; }
  get nome() { return 'Encarregado de educação'; }
}

export class PerfilAluno extends PerfilPortal {
  get codigo() { return 'aluno'; }
  get nome() { return 'Aluno'; }
}

/** Código de perfil desconhecido: não pode nada (objecto nulo, para não ser preciso testar null). */
export class PerfilSemAcesso extends Perfil {
  get codigo() { return null; }
  get nome() { return 'Sem acesso'; }
}
