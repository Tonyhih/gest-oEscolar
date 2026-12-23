// Os tipos de registo da fila sem rede (padrão Command, Fase 4, F4.4). Cada um sabe descrever-se (o nome na lista
// «por enviar») e reagir a uma recusa do servidor; a grelha de notas sabe ainda que, depois de um conflito de versão
// (409 CONFLITO_VERSAO, F0.10), a pessoa pode gravar por cima. Um tipo novo é uma classe nova, registada aqui.
//
// A ordem do registo conta: o primeiro caminho que reconhece o pedido ganha (por exemplo, a anulação de um
// pagamento antes do pagamento, e as notas de exame antes das notas).
import { ComandoOffline } from '@/offline/ComandoOffline.js';
import { CONFLITO_VERSAO } from '@/util/versaoGrelha.js';

export { ComandoOffline };

export class ComandoAnularPagamento extends ComandoOffline { static DESCRICAO = 'Anulação de um pagamento'; }
export class ComandoRegistarPagamento extends ComandoOffline { static DESCRICAO = 'Pagamento'; }
export class ComandoImportarAlunos extends ComandoOffline { static DESCRICAO = 'Importação de uma lista de alunos'; }
export class ComandoMatricularNovo extends ComandoOffline { static DESCRICAO = 'Matrícula de um aluno novo'; }
export class ComandoMatricula extends ComandoOffline { static DESCRICAO = 'Matrícula'; }
/** As faltas de uma aula: depois de um conflito de versão, a pessoa escolhe gravar por cima; a mais recente substitui a anterior. */
export class ComandoMarcarFaltas extends ComandoOffline {
  static DESCRICAO = 'Faltas';
  get podeGravarPorCima() { return this.recusado && this.codigo === CONFLITO_VERSAO; }
  substitui(outro) {
    return this.metodo === 'PUT' && outro.metodo === 'PUT' && !outro.recusado && outro.caminho === this.caminho
      && outro.query?.data === this.query?.data;
  }
}
export class ComandoLancarExame extends ComandoOffline { static DESCRICAO = 'Notas de exame'; }

/** A grelha de notas de um trimestre: depois de um conflito de versão, a pessoa escolhe gravar por cima. */
export class ComandoGravarGrelha extends ComandoOffline {
  static DESCRICAO = 'Notas';
  get podeGravarPorCima() { return this.recusado && this.codigo === CONFLITO_VERSAO; }
}

export class ComandoAvaliacaoDescritiva extends ComandoOffline { static DESCRICAO = 'Avaliação descritiva'; }
export class ComandoEncarregadosDoAluno extends ComandoOffline { static DESCRICAO = 'Encarregados de um aluno'; }
export class ComandoNovoAluno extends ComandoOffline { static DESCRICAO = 'Novo aluno'; }
export class ComandoFichaDoAluno extends ComandoOffline { static DESCRICAO = 'Ficha de um aluno'; }
export class ComandoEncarregado extends ComandoOffline { static DESCRICAO = 'Encarregado'; }
export class ComandoPedidoDocumento extends ComandoOffline { static DESCRICAO = 'Pedido de documento'; }
export class ComandoFinancas extends ComandoOffline { static DESCRICAO = 'Finanças'; }
export class ComandoTurma extends ComandoOffline { static DESCRICAO = 'Turma'; }
export class ComandoProfessor extends ComandoOffline { static DESCRICAO = 'Professor'; }
export class ComandoUtilizador extends ComandoOffline { static DESCRICAO = 'Utilizador'; }

for (const [caminho, Tipo] of [
  [/\/pagamentos\/[^/]+\/anular$/, ComandoAnularPagamento],
  [/\/pagamentos$/, ComandoRegistarPagamento],
  [/^\/matriculas\/importacao$/, ComandoImportarAlunos],
  [/^\/matriculas\/novas$/, ComandoMatricularNovo],
  [/^\/matriculas/, ComandoMatricula],
  [/\/faltas/, ComandoMarcarFaltas],
  [/\/exame$/, ComandoLancarExame],
  [/\/notas/, ComandoGravarGrelha],
  [/\/descritiva/, ComandoAvaliacaoDescritiva],
  [/^\/alunos\/[^/]+\/encarregados$/, ComandoEncarregadosDoAluno],
  [/^\/alunos$/, ComandoNovoAluno],
  [/^\/alunos/, ComandoFichaDoAluno],
  [/^\/encarregados/, ComandoEncarregado],
  [/pedidos-documentos|documentos/, ComandoPedidoDocumento],
  [/^\/financas/, ComandoFinancas],
  [/^\/turmas/, ComandoTurma],
  [/^\/professores/, ComandoProfessor],
  [/^\/utilizadores/, ComandoUtilizador],
]) ComandoOffline.registar(caminho, Tipo);
