import { Perfil } from './Perfil.js';

// Os perfis do PJschool (ARCHITECTURE §1.3). Dois grupos com uma relação "é um" estável:
// a equipa da escola (PerfilEquipa) e o portal (PerfilPortal). Nunca mais de dois níveis abaixo de Perfil.
//
// As acções de cada perfil reproduzem as listas de perfis que as rotas usavam até à Fase 2;
// o teste tests/unit/perfis-rotas.test.js compara-as rota a rota.

const vazio = Object.freeze([]);
const painel = (vista, blocos = vazio) => Object.freeze({ vista, blocos: Object.freeze([...blocos]) });

/** Blocos do início da escola para quem trata da secretaria e dos pagamentos. */
const BLOCOS_SECRETARIA = ['resumoFinancas', 'pedidosAcesso', 'pedidosDocumentos'];

/** Administrador da plataforma: gere as escolas, não entra nos dados de nenhuma. */
export class PerfilAdminPlataforma extends Perfil {
  get codigo() { return 'admin_plataforma'; }
  get nome() { return 'Administrador da plataforma'; }
  accoes() { return ['plataforma.gerir']; }
  painel() { return painel('plataforma'); }
}

/** Membro da equipa de uma escola: o que todos vêem. */
export class PerfilEquipa extends Perfil {
  get daEquipa() { return true; }
  accoes() { return ['escola.consultar', 'escola.verLogotipo', 'alunos.ver', 'avisosEquipa.ver']; }
  painel() { return painel('escola'); }
}

export class PerfilDirector extends PerfilEquipa {
  get codigo() { return 'director'; }
  get nome() { return 'Director'; }
  accoes() {
    return [
      ...super.accoes(),
      // Só o director
      'utilizadores.gerir', 'auditoria.ver', 'anosLectivos.activar', 'escola.autorizarTurmas',
      // Direcção pedagógica
      'anosLectivos.gerir', 'cursos.gerir', 'distribuicao.gerir', 'turmas.gerir', 'professores.ver',
      'direccaoTurma.ver', 'encarregadosTurma.ver', 'quadroHonraEspecial.gerir', 'matriculas.ver',
      'notas.lancar', 'exames.lancar', 'notas.publicarTrimestre', 'notas.publicarVarias', 'notas.corrigir',
      'conselho.gerir', 'conselho.reabrir', 'faltas.verTurma', 'faltas.anular',
      'estagios.gerir', 'estagios.tfc', 'painel.ver', 'acompanhamento.ver', 'inicioEscola.ver',
      // Direcção administrativa
      'escola.editar', 'professores.gerir', 'documentos.emitir', 'historico.gerir', 'pedidosDocumentos.gerir',
      'financas.ver', 'financas.registar', 'financas.anular', 'rubricas.gerir',
      'portal.darAcesso', 'pedidosAcesso.gerir', 'codigosAcesso.gerar',
    ];
  }
  painel() { return painel('escola', BLOCOS_SECRETARIA); }
}

/** Subdirector pedagógico: notas, pautas, turmas e plano de estudos. */
export class PerfilSubdirectorPedagogico extends PerfilEquipa {
  get codigo() { return 'subdirector_pedagogico'; }
  get nome() { return 'Subdirector pedagógico'; }
  accoes() {
    return [
      ...super.accoes(),
      'anosLectivos.gerir', 'cursos.gerir', 'distribuicao.gerir', 'turmas.gerir', 'professores.ver',
      'direccaoTurma.ver', 'encarregadosTurma.ver', 'quadroHonraEspecial.gerir', 'matriculas.ver',
      'notas.publicarTrimestre', 'notas.publicarVarias', 'notas.corrigir', 'conselho.gerir', 'conselho.reabrir',
      'faltas.verTurma', 'faltas.anular', 'estagios.gerir', 'estagios.tfc', 'painel.ver', 'acompanhamento.ver',
      'inicioEscola.ver',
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
      'alunos.gerir', 'encarregados.gerir', 'matriculas.ver', 'matriculas.gerir', 'turmas.gerir',
      'professores.ver', 'professores.gerir', 'encarregadosTurma.ver', 'estagios.gerir', 'inicioEscola.ver',
      'escola.editar', 'documentos.emitir', 'historico.gerir', 'pedidosDocumentos.gerir',
      'financas.ver', 'financas.registar', 'financas.anular', 'rubricas.gerir',
      'portal.darAcesso', 'pedidosAcesso.gerir', 'codigosAcesso.gerar',
    ];
  }
  painel() { return painel('escola', BLOCOS_SECRETARIA); }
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
  painel() { return painel('escola', BLOCOS_SECRETARIA); }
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
  painel() { return painel('professor'); }
}

/** Quem entra no portal: vê o próprio percurso (aluno) ou o dos educandos (encarregado). */
export class PerfilPortal extends Perfil {
  accoes() { return ['escola.verLogotipo', 'portal.ver']; }
  painel() { return painel('portal'); }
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
