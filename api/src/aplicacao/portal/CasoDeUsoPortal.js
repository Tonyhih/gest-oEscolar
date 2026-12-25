import { naoEncontrado } from '../../middleware/erros.js';
import { alunosPermitidos, resumoMatricula } from './partilhado.js';

/**
 * Base dos casos de uso do portal (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioPortal da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido (para os serviços que ainda a pedem)
 *   credenciais  { gerarHash(texto), gerarPalavraPasseProvisoria() }
 *   avaliacao    { notaNecessaria(dados) }
 *   provas       { proximas(bd, turmaId) }
 *   financas     { fichaFinanceira(bd, u, alunoId) }
 *   cabecalho    { dadosEscola(bd, escolaId) }
 *   pdf          { boletim(d) }
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoPortal {
  constructor({ repositorio, ligacao, credenciais, avaliacao, provas, financas, cabecalho, pdf }) {
    Object.assign(this, { repositorio, ligacao, credenciais, avaliacao, provas, financas, cabecalho, pdf });
  }

  get consultas() { return this.repositorio.consultas; }

  alunosPermitidos(u) { return alunosPermitidos(null, u, this.consultas); }

  /** O aluno, se a conta tem acesso a ele (404 também para alunos que não são seus). */
  async alunoPermitido(u, alunoId) {
    const aluno = (await this.alunosPermitidos(u)).find((a) => a.id === alunoId);
    if (!aluno) throw naoEncontrado('Aluno');
    return aluno;
  }

  resumoMatricula(u, aluno, m) { return resumoMatricula(this.ligacao, u, aluno, m, this.consultas, { votosSoNoFim: true }); }
}
