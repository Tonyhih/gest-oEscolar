import { camel } from '../../util/sql.js';
import { ConselhoNotas } from '../../dominio/conselho/index.js';

// Conselho de notas (fim do ano lectivo). O director de turma (ou o director) abre o conselho depois de
// publicado o 3.º trimestre, regista os votos e fecha a acta. Um voto leva uma nota final negativa à nota mínima:
// ajusta as avaliações contínuas (votos.js) sem mudar as notas do professor; a vista v_resultados_disciplina já
// devolve a nota final com os votos, por isso a pauta final, a transição e os certificados usam-na sem mais nada.
// O director de turma só vota, e só edita as notas da turma, no dia que a direcção pedagógica libertou.

const regraClasse = (turma) => ({
  notaMinimaAprovacao: turma.nota_minima_aprovacao, minimoNegativa: turma.minimo_negativa,
  maxNegativas: turma.max_negativas, classeDeExame: turma.classe_de_exame,
});

const formatarConselho = (cn) => (cn ? camel({
  id: cn.id, estado: cn.estado, data: cn.data, presentes: cn.presentes, observacoes: cn.observacoes,
  fechado_em: cn.fechado_em, fechado_por: cn.fechado_por_nome ?? null, actualizado_em: cn.actualizado_em,
}) : null);

/**
 * Base dos casos de uso do conselho de notas (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioConselho da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido, para os serviços que ainda a pedem (turmas, cabeçalho dos documentos)
 *   turmas       { obterTurmaAcessivel(bd, u, id), disciplinasDaTurma(bd, turma) }
 *   transicao    { decidirTransicao(regras, notas) }
 *   documentos   { contexto(bd, u, turma), miniPautaModelo(d), mapaGeralUnico(d), relatorioConselho(d) }
 *   perfis       { ehPedagogica(u) }
 *   relogio      { hojeEmAngola() }  (AAAA-MM-DD, o dia do acesso mestre)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, nas exportações) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação; esta base junta as leituras que várias usam.
 * Inversão de dependências: sem SQL, sem Express; tudo chega pelo construtor.
 */
export class CasoDeUsoConselho {
  constructor({ repositorio, ligacao, turmas, transicao, documentos, perfis, relogio }) {
    Object.assign(this, { repositorio, ligacao, turmas, transicao, documentos, perfis, relogio });
  }

  get consultas() { return this.repositorio.consultas; }

  turmaAcessivel(u, turmaId) { return this.turmas.obterTurmaAcessivel(this.ligacao, u, turmaId); }
  disciplinasDe(turma) { return this.turmas.disciplinasDaTurma(this.ligacao, turma); }

  /** Turma acessível e com notas numéricas. Diz se o utilizador pode gerir o conselho. */
  async turmaDoConselho(u, turmaId) {
    const turma = await this.turmaAcessivel(u, turmaId);
    ConselhoNotas.exigirTurmaComVotos(turma);
    turma.podeGerir = ConselhoNotas.podeGerir(u, turma);
    return turma;
  }

  /** A turma, se o utilizador pode gerir o conselho dela. */
  async turmaParaGerir(u, turmaId) {
    const turma = await this.turmaDoConselho(u, turmaId);
    ConselhoNotas.exigirGestao(turma.podeGerir);
    return turma;
  }

  /** O conselho aberto da turma, bloqueado (dentro de uma transacção). */
  async exigirAberto(uow, turmaId) {
    const cn = await uow.conselhoDaTurma(turmaId, { bloquear: true });
    ConselhoNotas.abertoDe(cn);
    return cn;
  }

  /** O utilizador pode votar agora neste conselho (acta aberta e, no director de turma, acesso mestre do dia)? */
  podeVotar(u, turma, cn) {
    return cn?.estado === 'aberto' && ConselhoNotas.podeVotar(u, turma, ConselhoNotas.acessoMestreActivo(cn, this.relogio.hojeEmAngola()));
  }

  async professoresDaTurma(turma) {
    return camel(await this.consultas.professoresDaTurma(turma.id, turma.director_turma_id));
  }

  async validarPresentes(turma, presentes) {
    if (!presentes?.length) return;
    ConselhoNotas.exigirPresentes(presentes, (await this.professoresDaTurma(turma)).map((p) => p.id));
  }

  async listaVotos(conselhoId) {
    if (!conselhoId) return [];
    return camel(await this.consultas.listaVotos(conselhoId));
  }

  /**
   * Pauta geral com os votos: para cada aluno avaliado, a nota calculada, os votos e a nota final de cada
   * disciplina, e a situação com e sem os votos (para saber quem transitou por causa do conselho).
   */
  async pautaComVotos(turma, disciplinas) {
    const [alunos, resultados] = await Promise.all([
      this.consultas.alunosAvaliados(turma.id), this.consultas.resultadosDaTurma(turma.id),
    ]);
    const res = new Map(resultados.map((r) => [`${r.matricula_id}|${r.disciplina_id}`, r]));
    const regras = regraClasse(turma);
    return alunos.map((a) => {
      const notas = {};
      const comVotos = [];
      const semVotos = [];
      for (const d of disciplinas) {
        const r = res.get(`${a.matricula}|${d.id}`);
        notas[d.sigla] = { calculada: r?.nota_calculada ?? null, votos: r?.votos ?? 0, final: r?.nota_final ?? null };
        comVotos.push({ notaFinal: notas[d.sigla].final, chave: d.chave });
        semVotos.push({ notaFinal: notas[d.sigla].calculada, chave: d.chave });
      }
      const decisao = this.transicao.decidirTransicao(regras, comVotos);
      return {
        matricula: a.matricula, aluno: a.aluno, notas,
        negativas: decisao.negativas, situacao: decisao.situacao, motivos: decisao.motivos,
        situacaoSemVotos: this.transicao.decidirTransicao(regras, semVotos).situacao,
      };
    });
  }

  /** Painel do conselho de notas de uma turma: estado, presenças, pauta geral com votos e lista de votos. */
  async painel(u, turmaId) {
    const turma = await this.turmaDoConselho(u, turmaId);
    const disciplinas = await this.disciplinasDe(turma);
    const cn = await this.consultas.conselhoDaTurma(turmaId);
    const [publicado, professores, linhas, votos] = await Promise.all([
      this.consultas.terceiroTrimestrePublicado(turmaId), this.professoresDaTurma(turma), this.pautaComVotos(turma, disciplinas),
      this.listaVotos(cn?.id),
    ]);
    return {
      turma: { id: turma.id, designacao: turma.designacao_curta, escalaMaxima: turma.escala_maxima,
               notaMinimaAprovacao: turma.nota_minima_aprovacao, classeDeExame: turma.classe_de_exame,
               directorTurma: turma.director_turma_nome },
      estado: cn?.estado ?? 'por_abrir',
      conselho: formatarConselho(cn),
      terceiroTrimestrePublicado: publicado,
      podeGerir: turma.podeGerir,
      podeVotar: this.podeVotar(u, turma, cn),
      podeLibertar: this.perfis.ehPedagogica(u),
      acessoMestre: {
        dia: cn?.mestre_dia ?? null, libertadoPor: cn?.mestre_por_nome ?? null, libertadoEm: cn?.mestre_em ?? null,
        activo: ConselhoNotas.acessoMestreActivo(cn, this.relogio.hojeEmAngola()), hoje: this.relogio.hojeEmAngola(),
      },
      podeReabrir: this.perfis.ehPedagogica(u),
      professores,
      disciplinas: disciplinas.map((d) => ({ id: d.id, sigla: d.sigla, nome: d.nome, chave: d.chave })),
      linhas,
      votos,
    };
  }
}
