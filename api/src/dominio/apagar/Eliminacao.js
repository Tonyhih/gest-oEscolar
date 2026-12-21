import { conflito, naoEncontrado, proibido, regra } from '../partilhado/erros.js';

/**
 * Regras para apagar o que se criou nos painéis da direcção (Fase 3, domínio). Só se apaga o que ainda não tem
 * dados da escola associados (alunos, notas, faltas, pagamentos…): esses dados são o histórico da escola e não
 * podem ficar órfãos. Nesse caso o erro diz porquê e o que fazer. Responsabilidade única: as mensagens e as
 * condições; quem conta e apaga é o repositório.
 */

/** O que impede apagar, pela tabela que ainda usa o registo (chave estrangeira). */
export const MOTIVOS = {
  matriculas: 'alunos matriculados', matricula_historico: 'alunos matriculados', notas: 'notas lançadas',
  exames: 'notas de exame', avaliacoes_descritivas: 'avaliações descritivas', faltas: 'faltas registadas',
  turmas: 'turmas', atribuicoes: 'turmas atribuídas', aulas: 'aulas no horário', publicacoes: 'trimestres publicados',
  planos_curriculares: 'planos curriculares', plano_disciplinas: 'planos curriculares', cobrancas: 'propinas geradas',
  pagamentos: 'pagamentos', auditoria: 'registos no histórico do sistema', cursos: 'cursos que coordena',
  estagios: 'estágios', documentos: 'documentos emitidos', historico_escolar: 'histórico escolar',
  conselhos_notas: 'conselhos de notas', votos_conselho: 'conselhos de notas', datas_provas: 'datas de provas',
  rubricas: 'preçário', avisos: 'avisos', pedidos_documentos: 'pedidos de documentos', encarregados: 'uma ficha de encarregado',
  alunos: 'uma ficha de aluno', professores: 'uma ficha de professor',
};

export const qtd = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const Eliminacao = {
  /** Um registo ainda usado noutra tabela: o motivo e a sugestão (409). */
  emUso(nome, tabela, sugestao) {
    return conflito(`Não é possível apagar ${nome}: já tem ${MOTIVOS[tabela] ?? 'outros registos associados'}. ${sugestao}`.trim());
  },

  existe(registo, entidade) { if (!registo) throw naoEncontrado(entidade); },

  turma(nome, alunos) {
    if (alunos) {
      throw conflito(`Não é possível apagar ${nome}: tem ${qtd(alunos, 'aluno matriculado', 'alunos matriculados')} (incluindo transferidos ou anulados). `
        + 'Mude os alunos de outra turma primeiro; uma turma que já teve alunos fica no histórico da escola.');
    }
  },

  naoAPropria(executorId, id) { if (id === executorId) throw regra('Não pode apagar a sua própria conta.'); },

  /** A conta pode ser apagada aqui? (não alunos nem encarregados, que têm o seu caminho, nem a do director) */
  conta(alvo) {
    if (!alvo || ['aluno', 'encarregado'].includes(alvo.perfil)) throw naoEncontrado('Utilizador');
    if (alvo.perfil === 'director') throw proibido('A conta do director não se apaga aqui.');
  },

  professor(nome, { turmas, dirige }) {
    if (turmas) {
      throw conflito(`Não é possível apagar ${nome}: dá aulas em ${qtd(turmas, 'turma', 'turmas')}. `
        + 'Atribua essas disciplinas a outro professor primeiro, ou desactive a conta.');
    }
    if (dirige) throw conflito(`Não é possível apagar ${nome}: é director(a) de ${qtd(dirige, 'turma', 'turmas')}. Escolha outro director de turma primeiro, ou desactive a conta.`);
  },

  ano(ano, turmas) {
    if (ano.activo) throw regra(`O ano lectivo ${ano.designacao} está activo: active outro ano antes de o apagar.`);
    if (turmas) throw conflito(`Não é possível apagar o ano lectivo ${ano.designacao}: tem ${qtd(turmas, 'turma', 'turmas')}. Apague as turmas primeiro.`);
  },

  classe(nome, turmas) {
    if (turmas) throw conflito(`Não é possível apagar ${nome}: tem ${qtd(turmas, 'turma', 'turmas')}. Apague as turmas desta classe primeiro.`);
  },

  curso(nome, turmas) {
    if (turmas) throw conflito(`Não é possível apagar ${nome}: tem ${qtd(turmas, 'turma', 'turmas')}. Apague as turmas deste curso primeiro.`);
  },

  disciplina(nome, planos) {
    if (planos) throw conflito(`Não é possível apagar ${nome}: faz parte de ${qtd(planos, 'plano curricular', 'planos curriculares')}. Retire-a dos planos curriculares primeiro.`);
  },

  nomeDoPlano(p) { return `o plano da ${p.classe_nome}${p.curso_sigla ? ` (${p.curso_sigla})` : ''}`; },

  plano(nome, turmas) {
    if (turmas) throw conflito(`Não é possível apagar ${nome}: ${qtd(turmas, 'turma usa-o', 'turmas usam-no')} (as disciplinas da turma vêm do plano). Altere as disciplinas do plano em vez de o apagar.`);
  },

  rubrica(nome, cobrancas) {
    if (cobrancas) throw conflito(`Não é possível apagar ${nome}: já tem ${qtd(cobrancas, 'cobrança gerada', 'cobranças geradas')} para os alunos. Desactive-a para não gerar mais.`);
  },
};
