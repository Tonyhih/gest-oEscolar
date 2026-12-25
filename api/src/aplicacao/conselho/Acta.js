import { naoEncontrado, regra } from '../../middleware/erros.js';
import { ConselhoNotas } from '../../dominio/conselho/index.js';
import { CasoDeUsoConselho } from './CasoDeUsoConselho.js';
import { gravarVotoAjustado, registoDoVoto } from './votos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Painel do conselho de notas de uma turma. */
export class ObterConselho extends CasoDeUsoConselho {
  executar(u, turmaId) { return this.painel(u, turmaId); }
}

/** Abre o conselho, depois de publicado o 3.º trimestre. */
export class AbrirConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, { data, presentes = [] }) {
    const turma = await this.turmaParaGerir(u, turmaId);
    ConselhoNotas.exigirAbertura({ terceiroTrimestrePublicado: await this.consultas.terceiroTrimestrePublicado(turmaId) });
    await this.validarPresentes(turma, presentes);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      ConselhoNotas.exigirAbertura({ terceiroTrimestrePublicado: true, jaExiste: Boolean(await uow.conselhoDaTurma(turmaId, { bloquear: true })) });
      const cn = await uow.inserirConselho({ escolaId: u.escolaId, turmaId, data, presentes, abertoPor: u.id });
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'abrir', depois: { turma: turmaId, data, presentes } }));
    });
    return this.painel(u, turmaId);
  }
}

/**
 * As turmas com conselho de notas do ano activo e o estado de cada uma: a direcção pedagógica vê todas (para
 * libertar o acesso); um professor, as que dirige.
 */
export class ListarConselhos extends CasoDeUsoConselho {
  async executar(u) {
    const direccao = this.perfis.ehPedagogica(u);
    const turmas = direccao ? null : u.turmasDirigidas ?? [];
    const hoje = this.relogio.hojeEmAngola();
    const linhas = turmas && !turmas.length ? [] : await this.consultas.conselhosDoAno(u.escolaId, turmas);
    return {
      podeLibertar: direccao, hoje,
      turmas: linhas.map((l) => ({
        id: l.id, designacao: [l.designacao, l.curso_sigla].filter(Boolean).join(' – '), directorTurma: l.director_turma,
        terceiroTrimestrePublicado: l.terceiro_trimestre_publicado, estado: l.estado, data: l.data, fechadoEm: l.fechado_em, votos: l.votos,
        acessoMestre: { dia: l.mestre_dia, activo: ConselhoNotas.acessoMestreActivo(l, hoje) },
      })),
    };
  }
}

/**
 * A direcção pedagógica liberta o acesso mestre do director de turma para o dia do conselho (hoje, por omissão). Se
 * o conselho ainda não foi aberto, abre-o com essa data, com as mesmas condições de sempre.
 */
export class LibertarConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, { dia } = {}) {
    ConselhoNotas.exigirLibertacao(u);
    await this.turmaDoConselho(u, turmaId);
    const hoje = this.relogio.hojeEmAngola();
    const doConselho = dia ?? hoje;
    ConselhoNotas.exigirDiaPorVir(doConselho, hoje);
    const terceiroTrimestrePublicado = await this.consultas.terceiroTrimestrePublicado(turmaId);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      let cn = await uow.conselhoDaTurma(turmaId, { bloquear: true });
      if (cn) ConselhoNotas.abertoDe(cn);
      else {
        ConselhoNotas.exigirAbertura({ terceiroTrimestrePublicado });
        cn = await uow.inserirConselho({ escolaId: u.escolaId, turmaId, data: doConselho, presentes: [], abertoPor: u.id });
        eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'abrir', depois: { turma: turmaId, data: doConselho, presentes: [] } }));
      }
      await uow.libertarAcessoMestre(cn.id, { dia: doConselho, por: u.id });
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'libertar_mestre',
        antes: { dia: cn.mestre_dia ?? null }, depois: { turma: turmaId, dia: doConselho } }));
    });
    return this.painel(u, turmaId);
  }
}

/** Retira o acesso mestre libertado (os votos e as notas já gravados ficam). */
export class RetirarLibertacao extends CasoDeUsoConselho {
  async executar(u, turmaId) {
    ConselhoNotas.exigirLibertacao(u);
    await this.turmaDoConselho(u, turmaId);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await uow.conselhoDaTurma(turmaId, { bloquear: true });
      if (!cn?.mestre_dia) return;
      await uow.retirarAcessoMestre(cn.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'retirar_mestre', antes: { dia: cn.mestre_dia } }));
    });
    return this.painel(u, turmaId);
  }
}

/** Data, presenças e observações da acta. */
export class ActualizarConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, dados) {
    const turma = await this.turmaParaGerir(u, turmaId);
    await this.validarPresentes(turma, dados.presentes);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await this.exigirAberto(uow, turmaId);
      await uow.actualizarConselho(cn.id, dados);
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'actualizar',
        antes: { data: cn.data, presentes: cn.presentes, observacoes: cn.observacoes }, depois: dados }));
    });
    return this.painel(u, turmaId);
  }
}

/** Fecha a acta. */
export class FecharConselho extends CasoDeUsoConselho {
  async executar(u, turmaId) {
    await this.turmaParaGerir(u, turmaId);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await this.exigirAberto(uow, turmaId);
      const totais = await uow.totaisVotos(cn.id);
      const { estado } = ConselhoNotas.daLinha(cn).fechar();
      await uow.fecharConselho(cn.id, u.id, estado);
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'fechar',
        depois: { votos: totais.n, valores: totais.valores } }));
    });
    return this.painel(u, turmaId);
  }
}

/** Reabre a acta (direcção pedagógica), com o motivo. */
export class ReabrirConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, { motivo }) {
    ConselhoNotas.exigirReabertura(u);
    await this.turmaDoConselho(u, turmaId);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await uow.conselhoDaTurma(turmaId, { bloquear: true });
      if (!cn) throw naoEncontrado('Conselho de notas');
      const { estado } = ConselhoNotas.daLinha(cn).reabrir();
      await uow.reabrirConselho(cn.id, estado);
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'reabrir',
        antes: { fechadoEm: cn.fechado_em }, justificacao: motivo }));
    });
    return this.painel(u, turmaId);
  }
}

/**
 * Regista os votos em lote. valores = 0 retira o voto. O voto é o que falta à nota final calculada (que tem de
 * existir: as 3 MT e, nas classes de exame, o exame) para a nota mínima; entra nas avaliações contínuas dos três
 * trimestres (votos.js), nunca na média nem nas provas do professor.
 */
export class VotarConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, itens) {
    const turma = await this.turmaParaGerir(u, turmaId);
    const disciplinas = new Map((await this.disciplinasDe(turma)).map((d) => [d.id, d]));
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await this.exigirAberto(uow, turmaId);
      ConselhoNotas.exigirVotacao(this.podeVotar(u, turma, cn));
      const alteracoes = [];
      for (const [i, it] of itens.entries()) {
        const d = disciplinas.get(it.disciplina);
        if (!d) throw regra(`Voto ${i + 1}: a disciplina não pertence ao plano da turma.`);
        if (!(await uow.matriculaAvaliada(it.matricula, turmaId))) {
          throw regra(`Voto ${i + 1}: a matrícula não é de um aluno avaliado nesta turma.`);
        }
        const r = await uow.notaCalculada(it.matricula, it.disciplina);
        const antes = await uow.voto(it.matricula, it.disciplina);
        let ajuste = null;
        if (it.valores === 0) {
          if (!antes) continue;
          await uow.apagarVoto(it.matricula, it.disciplina);
        } else {
          ConselhoNotas.exigirVoto(i + 1, { sigla: d.sigla, notaCalculada: r?.nota_calculada, valores: it.valores,
            notaMinima: Number(turma.nota_minima_aprovacao) });
          ajuste = await gravarVotoAjustado(uow, turma, { escolaId: u.escolaId, conselhoId: cn.id, matriculaId: it.matricula,
            disciplinaId: it.disciplina, valores: it.valores, justificacao: it.justificacao ?? null, registadoPor: u.id }, `Voto ${i + 1} (${d.sigla})`);
        }
        alteracoes.push(registoDoVoto({ matricula: it.matricula, disciplina: d, notaCalculada: r?.nota_calculada,
          antes: antes?.valores ?? 0, depois: it.valores, ajuste }));
      }
      if (alteracoes.length) {
        eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'votar', depois: { votos: alteracoes } }));
      }
    });
    return this.painel(u, turmaId);
  }
}
