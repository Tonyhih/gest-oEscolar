import { camel, colunas } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { normalizarTelefone } from '../../util/telefone.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { Aluno, Encarregado } from '../../dominio/pessoas/index.js';
import { ConsultasPessoas } from '../../repositorios/RepositorioPessoas.js';

// O que outros módulos usam das pessoas (matrículas, acessos, documentos, histórico), sobre a ligação do
// pedido ou sobre o cliente de uma transacção já aberta. Num ficheiro à parte do index.js do módulo para
// não criar dependências circulares.

/**
 * Na mesma escola, o mesmo número de telemóvel é a mesma pessoa: devolve o encarregado com este número
 * (o que já tem conta, senão o mais antigo), para o ligar ao aluno em vez de criar outro.
 */
export async function encarregadoPorTelefone(c, escolaId, telefone, consultas = ConsultasPessoas.de(c)) {
  const n = normalizarTelefone(telefone);
  if (!n) return null;
  return consultas.encarregadoPorTelefoneNormalizado(escolaId, n);
}

/** A ficha do aluno que o utilizador pode ver (quem vê que campos está no domínio: Aluno). */
export async function obterAluno(bd, u, id, consultas = ConsultasPessoas.de(bd)) {
  const aluno = await consultas.fichaDoAluno(id, u.escolaId);
  if (!aluno) throw naoEncontrado('Aluno');
  Aluno.daLinha(aluno).exigirConsultaPor(u);
  const { turmas, utilizadorId, ...resto } = camel(aluno);
  return Aluno.fichaPara(u, resto);
}

/**
 * Insere um aluno dentro de uma transacção já aberta (usado também pelas matrículas).
 * Sem número de processo, gera o seguinte da escola: CODIGO-0001, CODIGO-0002…
 * `eventos` é a lista de eventos da unidade de trabalho de quem chama: a criação vai para a auditoria pelo
 * observador, na mesma transacção (Fase 4, F4.2). Com `consultas`, usa as da transacção do caso de uso.
 * @param {any} c
 * @param {any} u
 * @param {any} dados
 * @param {{ consultas?: any, eventos: import('../../dominio/partilhado/eventos.js').EventosDaOperacao }} opcoes
 */
export async function inserirAluno(c, u, dados, { consultas = ConsultasPessoas.de(c), eventos }) {
  if (!eventos) throw new TypeError('inserirAluno corre dentro de uma unidade de trabalho: falta a lista de eventos.');
  let { numeroProcesso } = dados;
  if (!numeroProcesso) {
    const e = await consultas.codigoEAlunosDaEscola(u.escolaId);
    numeroProcesso = Aluno.numeroProcessoSeguinte(e.codigo, e.n);
  }
  const aluno = await consultas.inserirAluno(colunas({ ...Aluno.camposDoPedido(dados), numeroProcesso, escolaId: u.escolaId }));
  eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: aluno.id, accao: 'criar' }));
  return aluno;
}

/** Insere um encarregado (ou reusa o do mesmo número) e liga-o ao aluno como principal (numa transacção). */
export async function inserirEncarregadoPrincipal(c, u, alunoId, { nome, telefone, parentesco = 'Encarregado(a)' },
  consultas = ConsultasPessoas.de(c)) {
  const ee = (await encarregadoPorTelefone(c, u.escolaId, telefone, consultas))
    ?? await consultas.inserirEncarregado(Encarregado.novo(u.escolaId, { nome, telefone: telefone ?? null }).paraLinha());
  await consultas.ligarEncarregado({ escola_id: u.escolaId, aluno_id: alunoId, encarregado_id: ee.id, parentesco, principal: true });
  return ee;
}
