import { naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { FolhasHorario, RegrasHorario, SABADO, TEMPOS_POR_DIA } from '../../dominio/horario/index.js';
import { ApresentadorTurma } from '../../vistas/turmas/ApresentadorTurma.js';

/**
 * Base dos casos de uso do horário. Dependências: repositorio (RepositorioHorario da ligação do pedido); para o PDF,
 * também ligacao, cabecalho { dadosEscola }, pdf { horario } e relogio { hoje }.
 */
class CasoDeUsoHorario {
  constructor({ repositorio, ligacao, cabecalho, pdf, relogio }) { Object.assign(this, { repositorio, ligacao, cabecalho, pdf, relogio }); }

  /** As turmas do ano com as disciplinas do plano, a carga, o professor e o que a disciplina pede ao horário. */
  async turmasComPlano(consultas, escolaId, anoId) {
    const turmas = (await consultas.turmas(escolaId, anoId)).map(ApresentadorTurma.json);
    const plano = turmas.length ? await consultas.plano(turmas.map((t) => t.id)) : [];
    const porTurma = new Map(turmas.map((t) => [t.id, []]));
    for (const { turma, ...d } of plano) porTurma.get(turma).push({ ...d, ...RegrasHorario.daDisciplina(d.nome) });
    return turmas.map((t) => ({ id: t.id, designacao: t.designacao, turno: t.turno, sala: t.sala, directorTurma: t.directorTurmaNome, disciplinas: porTurma.get(t.id) }));
  }
}

/** Tudo o que a página «Horário» precisa para gerar e mostrar: turmas, professores e o horário gravado. */
export class ObterHorario extends CasoDeUsoHorario {
  async executar(u, { anoLectivo }) {
    const c = this.repositorio.consultas;
    const ano = await c.ano(u.escolaId, anoLectivo);
    if (!ano) {
      if (anoLectivo) throw naoEncontrado('Ano lectivo');
      return { anoLectivo: null, aulasAoSabado: await c.aulasAoSabado(u.escolaId), turmas: [], professores: [], horarios: [] };
    }
    const turmas = await this.turmasComPlano(c, u.escolaId, ano.id);
    const horarios = new Map();
    for (const a of turmas.length ? await c.aulas(turmas.map((t) => t.id)) : []) {
      if (a.tempo > TEMPOS_POR_DIA) continue; // aulas do horário antigo, que tinha até dez tempos
      if (!horarios.has(a.turma_id)) horarios.set(a.turma_id, new Map());
      const disciplinas = horarios.get(a.turma_id);
      disciplinas.set(a.disciplina_id, [...(disciplinas.get(a.disciplina_id) ?? []), RegrasHorario.lugar(a.dia, a.tempo)]);
    }
    return {
      anoLectivo: ano,
      aulasAoSabado: await c.aulasAoSabado(u.escolaId),
      turmas,
      professores: await c.professores(u.escolaId),
      horarios: [...horarios].map(([turma, d]) => ({ turma, disciplinas: [...d].map(([disciplina, lugares]) => ({ disciplina, lugares })) })),
    };
  }
}

/** Grava o horário do ano inteiro, com os dias dos professores e o sábado com que foi gerado. */
export class GravarHorario extends CasoDeUsoHorario {
  async executar(u, { anoLectivo, aulasAoSabado, indisponibilidades, horarios }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const ano = await uow.ano(u.escolaId, anoLectivo);
      if (!ano) throw naoEncontrado('Ano lectivo');
      const daEscola = new Set((await uow.professores(u.escolaId)).map((p) => p.id));
      const indisponiveis = new Map(indisponibilidades.map((i) => [i.professor, new Set(i.dias)]));
      if (indisponiveis.size !== indisponibilidades.length) throw regra('Há professores repetidos nos dias em que não podem vir.');
      if ([...indisponiveis.keys()].some((id) => !daEscola.has(id))) throw naoEncontrado('Professor');

      const turmas = await this.turmasComPlano(uow, u.escolaId, ano.id);
      const aulas = RegrasHorario.exigirValido({ turmas, horarios, indisponiveis, aulasAoSabado });
      if (!aulas.length) throw regra('O horário não tem aulas para gravar.');

      const dias = [...indisponiveis].flatMap(([professor, d]) => [...d].map((dia) => ({ professor, dia })));
      await uow.gravarSabado(u.escolaId, aulasAoSabado);
      await uow.substituirIndisponiveis(u.escolaId, dias);
      await uow.substituirAulas(u.escolaId, ano.id, aulas);
      eventos.registar(new DadosAlterados(u, {
        entidade: 'ano_lectivo', entidadeId: ano.id, accao: 'gravar_horario',
        depois: { aulas: aulas.length, aulasAoSabado, aoSabado: aulas.filter((a) => a.dia === SABADO).length, diasIndisponiveis: dias.length },
      }));
      return { turmas: new Set(aulas.map((a) => a.turma)).size, aulas: aulas.length };
    });
  }
}

/** O horário gravado em PDF: uma folha por turma ou por professor (todas, ou só a do id). Fica na auditoria. */
export class HorarioPdf extends CasoDeUsoHorario {
  async executar(u, { anoLectivo, vista, id }) {
    const c = this.repositorio.consultas;
    const ano = await c.ano(u.escolaId, anoLectivo);
    if (!ano) throw naoEncontrado('Ano lectivo');
    const turmas = await this.turmasComPlano(c, u.escolaId, ano.id);
    const professores = await c.professores(u.escolaId);
    const deProfessor = vista === 'professores';
    const pedido = id && (deProfessor ? professores : turmas).find((x) => x.id === id);
    if (id && !pedido) throw naoEncontrado(deProfessor ? 'Professor' : 'Turma');
    const aulas = (turmas.length ? await c.aulas(turmas.map((t) => t.id)) : []).filter((a) => a.tempo <= TEMPOS_POR_DIA)
      .map((a) => ({ turma: a.turma_id, dia: a.dia, tempo: a.tempo, disciplina: a.disciplina_id, professor: a.professor_id }));
    const todas = new FolhasHorario({ turmas, professores, aulas });
    const folhas = deProfessor ? todas.porProfessor(id) : todas.porTurma(id);
    if (!folhas.length) throw regra('Ainda não há aulas gravadas para imprimir. Grave primeiro o horário.');
    await this.repositorio.publicar(new DadosAlterados(u, {
      entidade: 'ano_lectivo', entidadeId: ano.id, accao: 'exportar_horario', depois: { vista, folhas: folhas.length },
    }));
    const titulo = `Horário ${id ? folhas[0].titulo : deProfessor ? 'dos professores' : 'das turmas'} ${ano.designacao}`;
    return this.pdf.horario({ titulo, folhas, anoLectivo: ano.designacao, hoje: this.relogio.hoje(), escola: await this.cabecalho.dadosEscola(this.ligacao, u.escolaId) });
  }
}
