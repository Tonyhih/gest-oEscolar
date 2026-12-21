import { proibido, regra } from '../partilhado/erros.js';

/** Regras de criar e alterar turmas e de atribuir professores. Princípio: responsabilidade única. */
export class RegrasTurma {
  /** Classe e curso: o técnico-profissional tem curso, e o curso é do ramo da classe. */
  static exigirCursoDoRamo(classe, curso) {
    if (classe.ramo === 'tecnico_profissional' && !curso) throw regra('Uma turma do técnico-profissional tem de ter curso.');
    if (curso && curso.ramo !== classe.ramo) throw regra('O curso não pertence ao ramo da classe.');
  }

  static exigirDirectorActivo(estado) {
    if (estado !== 'activo') throw regra('O professor escolhido para director de turma está inactivo.');
  }

  static exigirAutorizacaoParaCriar(autorizado) {
    if (!autorizado) throw proibido('O director não autorizou o seu perfil a criar turmas. Peça-lhe a autorização ou que crie a turma.');
  }

  static exigirCapacidade(capacidade, totalAlunos) {
    if (capacidade !== undefined && capacidade < totalAlunos) {
      throw regra(`A turma já tem ${totalAlunos} alunos; a capacidade não pode ser menor.`);
    }
  }

  /** Só disciplinas do plano, e um professor por disciplina. */
  static exigirAtribuicoesValidas(lista, idsDoPlano) {
    for (const a of lista) if (!idsDoPlano.has(a.disciplina)) throw regra('Há disciplinas que não fazem parte do plano curricular da turma.');
    if (new Set(lista.map((a) => a.disciplina)).size !== lista.length) throw regra('Só pode haver um professor por disciplina.');
  }

  /** A avaliação da turma na área do professor: grelha de notas, descritiva (Iniciação) ou só estágio. */
  static tipoDeAvaliacao(avaliacao) {
    return avaliacao.apenasEstagio ? 'estagio' : avaliacao.avaliacaoQualitativa ? 'descritiva' : 'numerica';
  }
}
