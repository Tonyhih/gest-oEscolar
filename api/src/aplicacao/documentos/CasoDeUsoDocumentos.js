import { camel } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { CodigoVerificacao } from '../../dominio/documentos/index.js';

/**
 * Base dos casos de uso dos documentos oficiais (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioDocumentos da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido, para os serviços que ainda a pedem (alunos, turmas, histórico, portal)
 *   alunos       { obterAluno(bd, u, id) }
 *   turmas       { obterTurmaAcessivel(bd, u, id), disciplinasDaTurma(bd, turma) }
 *   notas        { obterGrelha(u, args), pautaTrimestral(u, args), pautaFinal(u, args), apresentarPauta(p) }
 *   conselho     { miniPautaModeloPdf(u, turmaId, disciplinaId, ate) }
 *   historico    { notasDaClasse(bd, alunoId, classe) }
 *   portal       { resumoMatricula(bd, u, aluno, m) }
 *   transicao    { decidirTransicao(regras, notas) }
 *   cabecalho    { contexto(bd, u, turma), dadosEscola(bd, escolaId), hoje() }
 *   pdf          { pauta(d), termo(d), termoExame(d), certificado(d), declaracao(d), finalistasDiploma(d) }
 *   catalogo     CatalogoDocumentos (modelos do DE 479/18: visto de cada ciclo, cursos)
 *   verificacao  { aleatorio(n) (bytes), endereco(codigo) } para o código de verificação e o QR (decisão 7)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, no termo) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação; esta base junta o que várias usam.
 * Inversão de dependências: sem SQL nem Express; tudo chega pelo construtor.
 */
export class CasoDeUsoDocumentos {
  constructor({ repositorio, ligacao, alunos, turmas, notas, conselho, historico, portal, transicao, cabecalho, pdf, catalogo, verificacao }) {
    Object.assign(this, { repositorio, ligacao, alunos, turmas, notas, conselho, historico, portal, transicao, cabecalho, pdf, catalogo, verificacao });
  }

  /**
   * O código de verificação e o endereço da página de verificação de um documento numerado (os rascunhos não
   * têm). Sem a dependência (testes antigos), o documento sai sem código.
   */
  verificacaoNova() {
    if (!this.verificacao) return { codigoVerificacao: null, enderecoVerificacao: null };
    const codigo = CodigoVerificacao.gerar(this.verificacao.aleatorio);
    return { codigoVerificacao: codigo, enderecoVerificacao: this.verificacao.endereco(codigo) };
  }

  get consultas() { return this.repositorio.consultas; }

  obterAluno(u, alunoId) { return this.alunos.obterAluno(this.ligacao, u, alunoId); }
  disciplinasDe(turma) { return this.turmas.disciplinasDaTurma(this.ligacao, turma); }
  dadosEscola(u) { return this.cabecalho.dadosEscola(this.ligacao, u.escolaId); }

  /** Um documento emitido da escola (resumo, sem os dados). */
  async documento(u, id) {
    const d = await this.consultas.documento(id, u.escolaId);
    if (!d) throw naoEncontrado('Documento');
    return camel(d);
  }
}
