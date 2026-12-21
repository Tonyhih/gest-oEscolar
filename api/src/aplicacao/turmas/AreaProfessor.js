import { regra } from '../../middleware/erros.js';
import { Ranking, RegrasTurma } from '../../dominio/turmas/index.js';
import { CasoDeUsoTurmas } from './CasoDeUsoTurmas.js';

const agrupar = (linhas, chave, valor) => {
  const m = new Map();
  for (const r of linhas) {
    if (!m.has(r[chave])) m.set(r[chave], []);
    m.get(r[chave]).push(valor(r));
  }
  return m;
};

/**
 * Área do professor (o próprio): ficha, turmas do ano activo onde lecciona ou que dirige, as disciplinas
 * que lecciona em cada uma, o estado de cada trimestre, o que falta lançar e os totais para o início.
 */
export class AreaDoProfessor extends CasoDeUsoTurmas {
  async executar(u) {
    const c = this.consultas;
    const ficha = u.professorId ? await c.fichaDoProfessor(u.professorId, u.escolaId) : undefined;
    const base = {
      nome: u.nome, email: u.email, escola: u.escola ? { id: u.escola.id, nome: u.escola.nome } : null,
      temFicha: Boolean(ficha), numeroAgente: ficha?.numero_agente ?? null, habilitacoes: ficha?.habilitacoes ?? null,
    };
    if (!ficha) return { ...base, turmas: [], pendentes: [], totais: { turmas: 0, disciplinas: 0, alunos: 0 } };

    const turmas = await this.listarTurmas(u, {});
    const ids = turmas.map((t) => t.id);
    const porTurma = agrupar(await c.disciplinasDoProfessor(u.professorId, u.escolaId), 'turma_id',
      (r) => ({ id: r.id, sigla: r.sigla, nome: r.nome }));
    // Classe de cada turma, para o filtro do lançamento de notas
    const classeDe = new Map((await c.classesDasTurmas(u.escolaId, ids)).map((x) => [x.id, { codigo: x.codigo, designacao: x.designacao, ordem: x.ordem }]));
    // Estado de cada trimestre em cada turma: publicado (pauta publicada), aberto (aceita notas) ou fechado
    const trimestresDe = agrupar(await c.trimestresDasTurmas(u.escolaId, ids), 'turma_id',
      (r) => ({ numero: r.numero, estado: r.publicado ? 'publicado' : r.aberto ? 'aberto' : 'fechado' }));
    const lista = turmas.map((t) => ({
      id: t.id, designacao: t.designacao, turno: t.turno, totalAlunos: t.totalAlunos, classe: classeDe.get(t.id),
      avaliacao: RegrasTurma.tipoDeAvaliacao(t.avaliacao),
      minimaAprovacao: t.avaliacao.notaMinimaAprovacao,
      classeDeExame: t.avaliacao.classeDeExame, tecnico: t.avaliacao.tecnico,
      ehDirectorTurma: u.turmasDirigidas.includes(t.id), disciplinas: porTurma.get(t.id) ?? [],
      trimestres: trimestresDe.get(t.id) ?? [],
    }));
    const disciplinas = new Set(lista.flatMap((t) => t.disciplinas.map((d) => d.id)));
    return {
      ...base,
      turmas: lista,
      pendentes: await this.porLancar(u, lista),
      totais: { turmas: lista.length, disciplinas: disciplinas.size, alunos: lista.reduce((s, t) => s + t.totalAlunos, 0) },
    };
  }

  /**
   * O que falta lançar: em cada disciplina do professor, nos trimestres abertos e ainda não publicados,
   * quantos alunos (matrículas activas) ainda não têm a média do trimestre (MT). Inclui a data de fecho.
   */
  async porLancar(u, turmas) {
    const numericas = new Map(turmas.filter((t) => t.avaliacao === 'numerica').map((t) => [t.id, t]));
    if (!numericas.size) return [];
    const linhas = await this.consultas.mediasPorLancar(u.professorId, u.escolaId, [...numericas.keys()]);
    return linhas.map((r) => {
      const t = numericas.get(r.turma_id);
      const d = t.disciplinas.find((x) => x.id === r.disciplina_id);
      return {
        turma: { id: t.id, designacao: t.designacao }, disciplina: d, trimestre: r.trimestre, fecha: r.fim,
        alunos: r.alunos, comMedia: r.com_media, emFalta: r.alunos - r.com_media,
      };
    }).filter((p) => p.disciplina && p.alunos > 0);
  }
}

/**
 * Ranking da turma num trimestre: média das MT de todas as disciplinas de cada aluno (matrículas activas).
 * Sem trimestre, usa o último com notas. Só entram os alunos com pelo menos uma MT no trimestre.
 */
export class RankingTurma extends CasoDeUsoTurmas {
  async executar(u, turmaId, { trimestre } = {}) {
    const t = await this.turmaAcessivel(u, turmaId);
    if (t.avaliacao_qualitativa || t.apenas_estagio) throw regra('Esta turma não tem notas numéricas por trimestre: não há ranking.');
    const comNotas = await this.consultas.trimestresComMedias(turmaId);
    const n = Ranking.trimestre(trimestre, comNotas);
    return {
      trimestre: n, trimestresComNotas: comNotas, totalAlunos: t.total_alunos,
      minimaAprovacao: t.nota_minima_aprovacao, escalaMaxima: t.escala_maxima,
      alunos: Ranking.posicoes(await this.consultas.mediasDosAlunos(turmaId, n)),
    };
  }
}
