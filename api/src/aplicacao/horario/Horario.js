import { naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { CoresDisciplinas, FolhasHorario, HorasTempos, RegrasHorario, SABADO, TEMPOS_POR_DIA } from '../../dominio/horario/index.js';
import { ApresentadorTurma } from '../../vistas/turmas/ApresentadorTurma.js';

/**
 * Base dos casos de uso do horário. Dependências: repositorio (RepositorioHorario da ligação do pedido); para o PDF,
 * também ligacao, cabecalho { dadosEscola }, pdf { horario } e relogio { hoje }; para o horário do aluno, portal
 * { alunosPermitidos(u), matriculaActiva(alunoId) }.
 */
class CasoDeUsoHorario {
  constructor({ repositorio, ligacao, cabecalho, pdf, relogio, portal }) { Object.assign(this, { repositorio, ligacao, cabecalho, pdf, relogio, portal }); }

  /** As turmas do ano que podem ter horário. */
  async turmas(consultas, escolaId, anoId) {
    return (await consultas.turmas(escolaId, anoId)).map((linha) => {
      const t = ApresentadorTurma.json(linha);
      return { id: t.id, designacao: t.designacao, turno: t.turno, ciclo: linha.classe_ciclo, sala: t.sala, directorTurma: t.directorTurmaNome, trancada: linha.horario_trancado };
    });
  }

  /** As turmas do ano com as disciplinas do plano, a carga, o professor e o que a disciplina pede ao horário. */
  async turmasComPlano(consultas, escolaId, anoId) {
    const turmas = await this.turmas(consultas, escolaId, anoId);
    const plano = turmas.length ? await consultas.plano(turmas.map((t) => t.id)) : [];
    const porTurma = new Map(turmas.map((t) => [t.id, []]));
    const ciclos = new Map(turmas.map((t) => [t.id, t.ciclo]));
    for (const { turma, horario_fim: fim, ...d } of plano) porTurma.get(turma).push({ ...d, ...RegrasHorario.daDisciplina(d.nome, ciclos.get(turma), fim) });
    return turmas.map((t) => ({ ...t, disciplinas: porTurma.get(t.id) }));
  }

  /** A cor de cada disciplina da escola (RF125). */
  async cores(consultas, escolaId) { return new CoresDisciplinas(await consultas.disciplinas(escolaId)); }

  /**
   * As folhas com as horas da escola, as cores das disciplinas e o espaço de cada aula: nas publicadas, os espaços de quando
   * se publicou; nas gravadas, os de agora. filtro: as opções de aulasComNomes.
   */
  async folhas(consultas, escolaId, anoId, turmas, filtro) {
    const horas = new HorasTempos(await consultas.horasTempos(escolaId));
    const espacos = filtro.publicadas ? await consultas.espacosPublicados(escolaId, anoId) : await consultas.espacos(escolaId);
    return new FolhasHorario({ turmas, horas, espacos, cores: await this.cores(consultas, escolaId), aulas: await consultas.aulasComNomes(escolaId, anoId, filtro) });
  }

  /** O horário gravado das turmas, no formato do gerador: os lugares de cada disciplina. */
  async gravado(consultas, turmas) {
    const horarios = new Map();
    for (const a of turmas.length ? await consultas.aulas(turmas.map((t) => t.id)) : []) {
      if (a.tempo > TEMPOS_POR_DIA) continue; // aulas do horário antigo, que tinha até dez tempos
      if (!horarios.has(a.turma_id)) horarios.set(a.turma_id, new Map());
      const disciplinas = horarios.get(a.turma_id);
      disciplinas.set(a.disciplina_id, [...(disciplinas.get(a.disciplina_id) ?? []), RegrasHorario.lugar(a.dia, a.tempo, a.oposto)]);
    }
    return [...horarios].map(([turma, d]) => ({ turma, disciplinas: [...d].map(([disciplina, lugares]) => ({ disciplina, lugares })) }));
  }
}

/** Tudo o que a página «Horário» precisa para gerar e mostrar: turmas, professores e o horário gravado. */
export class ObterHorario extends CasoDeUsoHorario {
  async executar(u, { anoLectivo }) {
    const c = this.repositorio.consultas;
    const guardadas = await c.horasTempos(u.escolaId);
    const horas = { horas: new HorasTempos(guardadas).json(), horasSugeridas: !guardadas };
    const ano = await c.ano(u.escolaId, anoLectivo);
    if (!ano) {
      if (anoLectivo) throw naoEncontrado('Ano lectivo');
      return { anoLectivo: null, aulasAoSabado: await c.aulasAoSabado(u.escolaId), turmas: [], professores: [], espacos: [], horarios: [], publicado: null, ...horas };
    }
    const turmas = await this.turmasComPlano(c, u.escolaId, ano.id);
    const cores = await this.cores(c, u.escolaId);
    return {
      anoLectivo: ano,
      aulasAoSabado: await c.aulasAoSabado(u.escolaId),
      turmas: turmas.map((t) => ({ ...t, disciplinas: t.disciplinas.map((d) => ({ ...d, cor: cores.de(d.nome) })) })),
      professores: await c.professores(u.escolaId),
      espacos: await c.espacos(u.escolaId),
      horarios: await this.gravado(c, turmas),
      publicado: await c.publicacao(u.escolaId, ano.id),
      ...horas,
    };
  }
}

/**
 * Grava o horário do ano inteiro, com os dias dos professores e o sábado com que foi gerado, e as turmas trancadas (RF130).
 * Uma app antiga não envia as trancadas: ficam como estavam.
 */
export class GravarHorario extends CasoDeUsoHorario {
  async executar(u, { anoLectivo, aulasAoSabado, indisponibilidades, horarios, trancadas }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const ano = await uow.ano(u.escolaId, anoLectivo);
      if (!ano) throw naoEncontrado('Ano lectivo');
      const professores = await uow.professores(u.escolaId);
      const daEscola = new Set(professores.map((p) => p.id));
      const indisponiveis = new Map(indisponibilidades.map((i) => [i.professor, new Set(i.dias)]));
      if (indisponiveis.size !== indisponibilidades.length) throw regra('Há professores repetidos nos dias em que não podem vir.');
      if ([...indisponiveis.keys()].some((id) => !daEscola.has(id))) throw naoEncontrado('Professor');

      const turmas = await this.turmasComPlano(uow, u.escolaId, ano.id);
      const aulas = RegrasHorario.exigirValido({ turmas, horarios, indisponiveis, aulasAoSabado, professores, espacos: await uow.espacos(u.escolaId) });
      if (!aulas.length) throw regra('O horário não tem aulas para gravar.');
      const comAulas = new Set(aulas.map((a) => a.turma));
      if (trancadas?.some((id) => !comAulas.has(id))) throw regra('Há turmas trancadas que não têm aulas neste horário. Actualize a página.');

      const dias = [...indisponiveis].flatMap(([professor, d]) => [...d].map((dia) => ({ professor, dia })));
      await uow.gravarSabado(u.escolaId, aulasAoSabado);
      await uow.substituirIndisponiveis(u.escolaId, dias);
      await uow.substituirAulas(u.escolaId, ano.id, aulas);
      if (trancadas) await uow.trancar(u.escolaId, ano.id, trancadas);
      eventos.registar(new DadosAlterados(u, {
        entidade: 'ano_lectivo', entidadeId: ano.id, accao: 'gravar_horario',
        depois: { aulas: aulas.length, aulasAoSabado, aoSabado: aulas.filter((a) => a.dia === SABADO).length, diasIndisponiveis: dias.length, ...(trancadas ? { turmasTrancadas: trancadas.length } : {}) },
      }));
      return { turmas: comAulas.size, aulas: aulas.length, publicado: await uow.publicacao(u.escolaId, ano.id) };
    });
  }
}

/** Grava as horas dos tempos da escola (RF121). Aparecem logo no portal, na área do professor e no PDF. */
export class GravarHoras extends CasoDeUsoHorario {
  async executar(u, turnos) {
    const horas = new HorasTempos(turnos).exigirValidas().json();
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.horasTempos(u.escolaId);
      await uow.gravarHorasTempos(u.escolaId, horas);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'gravar_horas_tempos', antes, depois: horas }));
      return { horas, horasSugeridas: false };
    });
  }
}

/**
 * Grava o que a escola quer no último tempo do dia, por disciplina (RF131). Vale para o próximo horário que se gerar,
 * mudar ou gravar: as aulas gravadas e o horário publicado ficam como estão. Escolher a regra de origem apaga a escolha.
 */
export class GravarRegrasDisciplinas extends CasoDeUsoHorario {
  async executar(u, { disciplinas }) {
    const pedidas = new Map(disciplinas.map((d) => [d.id, d.fimDoDia]));
    if (pedidas.size !== disciplinas.length) throw regra('Há disciplinas repetidas nas regras do horário.');
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const actuais = await uow.regrasDisciplinas(u.escolaId, [...pedidas.keys()]);
      if (actuais.length !== pedidas.size) throw naoEncontrado('Disciplina');
      const mudam = actuais.map(({ id, nome, fim }) => {
        const { fimDoDia: antes, fimDeOrigem } = RegrasHorario.daDisciplina(nome, undefined, fim);
        const depois = pedidas.get(id);
        return { id, nome, antes, depois, fim: depois === fimDeOrigem ? null : depois };
      }).filter((d) => d.antes !== d.depois);
      await uow.gravarRegrasDisciplinas(u.escolaId, mudam);
      const lista = (campo) => mudam.map((d) => ({ disciplina: d.nome, fimDoDia: d[campo] }));
      eventos.registar(new DadosAlterados(u, {
        entidade: 'escola', entidadeId: u.escolaId, accao: 'gravar_regras_horario', antes: { disciplinas: lista('antes') }, depois: { disciplinas: lista('depois') },
      }));
      return { disciplinas: actuais.map(({ id }) => ({ id, fimDoDia: pedidas.get(id) })) };
    });
  }
}

/**
 * Grava os espaços da escola (RF132): a lista que chega substitui a que havia. Como as regras das disciplinas, vale para o
 * próximo horário que se gerar, mudar, gravar ou publicar; as aulas gravadas e o horário publicado ficam como estão.
 */
export class GravarEspacos extends CasoDeUsoHorario {
  async executar(u, { espacos }) {
    const nomes = espacos.map((e) => RegrasHorario.pessoa(e.nome));
    const repetido = espacos.find((_, i) => nomes.indexOf(nomes[i]) < i);
    if (repetido) throw regra(`Há dois espaços com o nome ${repetido.nome}. Se forem iguais, registe só um e diga quantas turmas lá cabem ao todo.`);
    const ids = espacos.flatMap((e) => e.disciplinas.map((d) => d.id));
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const disciplinas = new Map((await uow.regrasDisciplinas(u.escolaId, [...new Set(ids)])).map((d) => [d.id, d.nome]));
      if (ids.some((id) => !disciplinas.has(id))) throw naoEncontrado('Disciplina');
      const emDois = ids.find((id, i) => ids.indexOf(id) < i);
      if (emDois) throw regra(`${disciplinas.get(emDois)} está em dois espaços. Cada disciplina usa só um.`);
      const antes = await uow.espacos(u.escolaId);
      await uow.substituirEspacos(u.escolaId, espacos);
      const depois = await uow.espacos(u.escolaId);
      const lista = (l) => l.map((e) => ({ nome: e.nome, turmas: e.capacidade, disciplinas: e.disciplinas.map((d) => ({ disciplina: d.nome, tempos: d.tempos })) }));
      eventos.registar(new DadosAlterados(u, {
        entidade: 'escola', entidadeId: u.escolaId, accao: 'gravar_espacos_horario', antes: { espacos: lista(antes) }, depois: { espacos: lista(depois) },
      }));
      return { espacos: depois };
    });
  }
}

/**
 * Publica o horário gravado: a partir daqui os professores, os alunos e os encarregados vêem-no (RF120). Só um horário
 * que ainda cumpre as regras, com a distribuição de hoje. Mudar e gravar depois não altera o que eles vêem.
 */
export class PublicarHorario extends CasoDeUsoHorario {
  async executar(u, { anoLectivo }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const ano = await uow.ano(u.escolaId, anoLectivo);
      if (!ano) throw naoEncontrado('Ano lectivo');
      const turmas = await this.turmasComPlano(uow, u.escolaId, ano.id);
      const horarios = await this.gravado(uow, turmas);
      if (!horarios.length) throw regra('Ainda não há aulas gravadas para publicar. Grave primeiro o horário.');
      const professores = await uow.professores(u.escolaId);
      const indisponiveis = new Map(professores.map((p) => [p.id, new Set(p.indisponivel)]));
      const aulas = RegrasHorario.exigirValido({ turmas, horarios, indisponiveis, professores, espacos: await uow.espacos(u.escolaId), aulasAoSabado: await uow.aulasAoSabado(u.escolaId) });
      await uow.publicar(u.escolaId, ano.id, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'ano_lectivo', entidadeId: ano.id, accao: 'publicar_horario', depois: { aulas: aulas.length } }));
      return uow.publicacao(u.escolaId, ano.id);
    });
  }
}

/** Retira o horário publicado: deixa de se ver no portal e na área do professor. O gravado fica. */
export class RetirarHorario extends CasoDeUsoHorario {
  async executar(u, { anoLectivo }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      if (!(await uow.retirarPublicacao(u.escolaId, anoLectivo)).length) throw naoEncontrado('Horário publicado');
      eventos.registar(new DadosAlterados(u, { entidade: 'ano_lectivo', entidadeId: anoLectivo, accao: 'retirar_horario' }));
    });
  }
}

/** O horário gravado em PDF: uma folha por turma ou por professor (todas, ou só a do id). Fica na auditoria. */
export class HorarioPdf extends CasoDeUsoHorario {
  async executar(u, { anoLectivo, vista, id }) {
    const c = this.repositorio.consultas;
    const ano = await c.ano(u.escolaId, anoLectivo);
    if (!ano) throw naoEncontrado('Ano lectivo');
    const turmas = await this.turmas(c, u.escolaId, ano.id);
    const deProfessor = vista === 'professores';
    if (id && !(deProfessor ? await c.professores(u.escolaId) : turmas).some((x) => x.id === id)) throw naoEncontrado(deProfessor ? 'Professor' : 'Turma');
    const todas = await this.folhas(c, u.escolaId, ano.id, turmas, id && !deProfessor ? { turma: id } : {}); // de um professor, todas: pode ter mais de uma ficha
    const folhas = deProfessor ? todas.porProfessor(id) : todas.porTurma(id);
    if (!folhas.length) throw regra('Ainda não há aulas gravadas para imprimir. Grave primeiro o horário.');
    await this.repositorio.publicar(new DadosAlterados(u, {
      entidade: 'ano_lectivo', entidadeId: ano.id, accao: 'exportar_horario', depois: { vista, folhas: folhas.length },
    }));
    const titulo = `Horário ${id ? folhas[0].titulo : deProfessor ? 'dos professores' : 'das turmas'} ${ano.designacao}`;
    return this.pdf.horario({ titulo, folhas, anoLectivo: ano.designacao, hoje: this.relogio.hoje(), escola: await this.cabecalho.dadosEscola(this.ligacao, u.escolaId) });
  }
}

/** Uma semana para o portal: só o que se mostra, ou null se a escola ainda não publicou o horário. */
const semana = (folha) => (folha ? { dias: folha.dias, blocos: folha.blocos } : null);

/**
 * O horário do próprio professor no ano activo (RF120): as aulas dele, em todas as turmas. Quem tem duas fichas na escola
 * com o mesmo nome (uma por disciplina, por exemplo) vê as aulas das duas em qualquer das contas. Só junta o horário
 * publicado: as notas, as turmas e as permissões continuam a ser as de cada ficha.
 */
export class HorarioDoProfessor extends CasoDeUsoHorario {
  async executar(u) {
    const c = this.repositorio.consultas;
    const ano = await c.ano(u.escolaId);
    if (!ano || !u.professorId) return { anoLectivo: ano?.designacao ?? null, horario: null };
    const folhas = await this.folhas(c, u.escolaId, ano.id, await this.turmas(c, u.escolaId, ano.id), { professores: await this.#fichas(c, u), publicadas: true });
    return { anoLectivo: ano.designacao, horario: semana(folhas.porProfessor()[0]) }; // as fichas são de uma pessoa: uma folha só
  }

  /** As fichas da escola que são a mesma pessoa, pela regra do horário (RegrasHorario.pessoa). A dele vem sempre. */
  async #fichas(consultas, u) {
    const professores = await consultas.professores(u.escolaId);
    const eu = professores.find((p) => p.id === u.professorId);
    if (!eu) return [u.professorId];
    return professores.filter((p) => RegrasHorario.pessoa(p.nome) === RegrasHorario.pessoa(eu.nome)).map((p) => p.id);
  }
}

/** O horário da turma do aluno (RF120), para o próprio e para o encarregado. 404 para um aluno que não é da conta. */
export class HorarioDoAluno extends CasoDeUsoHorario {
  async executar(u, alunoId) {
    if (!(await this.portal.alunosPermitidos(u)).some((a) => a.id === alunoId)) throw naoEncontrado('Aluno');
    const m = await this.portal.matriculaActiva(alunoId);
    if (!m) return { anoLectivo: null, horario: null };
    const c = this.repositorio.consultas;
    const folhas = await this.folhas(c, u.escolaId, m.ano_id, await this.turmas(c, u.escolaId, m.ano_id), { turma: m.turma_id, publicadas: true });
    return { anoLectivo: m.ano, horario: semana(folhas.porTurma(m.turma_id)[0]) };
  }
}
