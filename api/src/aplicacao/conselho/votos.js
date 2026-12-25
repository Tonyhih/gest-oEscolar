import { AjusteVoto, ConselhoNotas } from '../../dominio/conselho/index.js';
import { regra } from '../../middleware/erros.js';
import { ConsultasConselho } from '../../repositorios/RepositorioConselho.js';

// O voto do conselho nas avaliações contínuas, partilhado pelo conselho (votar) e pelas notas (quando uma nota
// com voto muda). Num ficheiro à parte do index.js do módulo para não criar dependências circulares.

/** Quantos passos a mais se tentam quando a base de dados, por um arredondamento, ainda não dá a nota mínima. */
const TENTATIVAS = 3;

/**
 * Grava o voto de um aluno numa disciplina com as avaliações ajustadas, e confirma na base de dados (a fonte
 * oficial das médias) que a nota final chega à mínima.
 * @param {ConsultasConselho} uow  a unidade de trabalho do conselho
 * @param {any} turma  a turma, com as regras da classe
 * @param {{ escolaId: string, conselhoId: string, matriculaId: string, disciplinaId: string, valores: number, justificacao: string|null, registadoPor: string }} voto
 * @param {string} rotulo  como começa a mensagem se não chegar («Voto 1 (MAT)»)
 */
export async function gravarVotoAjustado(uow, turma, voto, rotulo) {
  const { trimestres, exame } = await uow.notasDoVoto(voto.matriculaId, voto.disciplinaId);
  const num = (v) => (v === null || v === undefined ? null : Number(v));
  const minima = Number(turma.nota_minima_aprovacao);
  const dados = {
    trimestres: trimestres.map((n) => ({ ac: [n.ac1, n.ac2, n.ac3, n.ac4, n.ac5].map(num), mac: num(n.mac), npp: num(n.npp), npt: num(n.npt), soMac: n.so_mac })),
    pesos: turma.pesos_ac.map(Number), escala: Number(turma.escala_maxima), minima, classeDeExame: turma.classe_de_exame, exame: num(exame),
  };
  for (let folga = 0; folga < TENTATIVAS; folga += 1) {
    const ajuste = AjusteVoto.calcular(dados, folga);
    if (!ajuste) break;
    await uow.gravarVoto({ ...voto, ajuste, pesosAc: turma.pesos_ac });
    if ((await uow.notaCalculada(voto.matriculaId, voto.disciplinaId))?.nota_final >= minima) return ajuste;
  }
  throw regra(`${rotulo}: mesmo com as avaliações no máximo da escala, a nota final não chega a ${minima}.`);
}

/**
 * Mudaram notas com voto: com a acta aberta, o voto refaz-se com as notas novas (ou sai, se a nota já é positiva);
 * com a acta fechada, recusa. Corre na transacção que gravou as notas.
 * @param {any} cliente  o cliente da transacção
 * @param {{ turma: any, disciplinaId: string, matriculas: string[], utilizador: { id: string, escolaId: string } }} dados
 * @returns {Promise<{ conselhoId: string, votos: any[] } | null>}  o que mudou, para a auditoria
 */
export async function refazerVotos(cliente, { turma, disciplinaId, matriculas, utilizador }) {
  const uow = new ConsultasConselho(async (sql, p) => (await cliente.query(sql, p)).rows, cliente);
  const votos = await uow.votosDasMatriculas(disciplinaId, matriculas);
  if (!votos.length) return null;
  if (votos.some((v) => v.estado !== 'aberto')) {
    throw regra('Há notas com voto do conselho e a acta está fechada. Para as alterar, a direcção tem de reabrir a acta.');
  }
  const mudados = [];
  for (const v of votos) {
    const r = await uow.notaCalculada(v.matricula_id, disciplinaId);
    const valores = ConselhoNotas.valoresDoVoto(r?.nota_calculada, Number(turma.nota_minima_aprovacao));
    let ajuste = null;
    if (valores === null) await uow.apagarVoto(v.matricula_id, disciplinaId);
    else {
      ajuste = await gravarVotoAjustado(uow, turma, {
        escolaId: utilizador.escolaId, conselhoId: v.conselho_id, matriculaId: v.matricula_id, disciplinaId, valores,
        justificacao: v.justificacao, registadoPor: utilizador.id,
      }, `${v.aluno}, ${v.sigla}`);
    }
    if (valores !== v.valores || ajuste) {
      mudados.push(registoDoVoto({ matricula: v.matricula_id, disciplina: { id: disciplinaId, sigla: v.sigla }, notaCalculada: r?.nota_calculada,
        antes: v.valores, depois: valores ?? 0, ajuste }));
    }
  }
  return mudados.length ? { conselhoId: votos[0].conselho_id, votos: mudados } : null;
}

/** Um voto como fica na auditoria (disciplina é a sigla, como nos registos antigos). */
export const registoDoVoto = ({ matricula, disciplina, notaCalculada, antes, depois, ajuste }) => ({
  matricula, disciplina: disciplina.sigla, disciplinaId: disciplina.id, notaCalculada: notaCalculada ?? null, antes, depois,
  ...(ajuste ? { acrescimo: ajuste.acrescimo } : {}),
});

/** O director de turma tem hoje o acesso mestre do conselho desta turma? */
export async function acessoMestreDaTurma(ligacao, turmaId, hoje) {
  const consultas = new ConsultasConselho(async (sql, p) => (await ligacao.query(sql, p)).rows);
  return ConselhoNotas.acessoMestreActivo(await consultas.libertacaoDaTurma(turmaId), hoje);
}
