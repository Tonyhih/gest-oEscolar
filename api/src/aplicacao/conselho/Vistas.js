import { camel } from '../../util/sql.js';
import { naoEncontrado, regra } from '../../middleware/erros.js';
import { exigirLeituraDisciplina } from '../../dominio/avaliacao/AcessoNotas.js';
import { ehTecnico, nomeMedia, nomesProvas, soMac } from '../../util/regimes.js';
import { linhaPerfil as perfilLinha } from '../../util/perfilAproveitamento.js';
import { CasoDeUsoConselho } from './CasoDeUsoConselho.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

const percentagem = (parte, todo) => (todo ? Math.round((parte / todo) * 1000) / 10 : null);

/** Contagens por sexo: { total, M, F } */
const porSexo = (lista) => ({ total: lista.length, M: lista.filter((x) => x.sexo === 'M').length, F: lista.filter((x) => x.sexo === 'F').length });

/** Média de uma coluna (as notas que faltam não entram), com uma casa decimal. */
const mediaDe = (vs) => {
  const v = vs.filter((x) => x !== null && x !== undefined);
  return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null;
};

/**
 * Mini-pauta anual de uma disciplina, para o conselho: MT dos 3 trimestres, MFD, exame e CF,
 * nota calculada, votos e nota final. As notas são as do professor; com voto, `ajuste` traz ao lado as mesmas
 * colunas com o voto (acrescimo, trimestres, mfd e cf). Mesmas permissões que a grelha de notas.
 */
export class MiniPautaAnual extends CasoDeUsoConselho {
  async executar(u, turmaId, disciplinaId) {
    const turma = await this.turmaAcessivel(u, turmaId);
    exigirLeituraDisciplina(u, turma, disciplinaId);
    const disciplina = (await this.disciplinasDe(turma)).find((d) => d.id === disciplinaId);
    if (!disciplina) throw naoEncontrado('Disciplina da turma');
    const linhas = await this.consultas.miniPautaAnual(turmaId, disciplinaId);
    return {
      disciplina: { id: disciplina.id, sigla: disciplina.sigla, nome: disciplina.nome, chave: disciplina.chave },
      classeDeExame: turma.classe_de_exame, notaMinimaAprovacao: turma.nota_minima_aprovacao,
      tecnico: ehTecnico(turma), nomeMedia: nomeMedia(turma),
      linhas: camel(linhas),
    };
  }
}

/**
 * Mini-pauta em PDF no modelo da escola (o mesmo para o trimestre e para o fim do ano): N.º, nome e sexo;
 * MAC, provas e MT de cada trimestre; MFD (CAP, PF e CF nas classes de exame); e o Perfil de Aproveitamento
 * de cada trimestre (matriculados, sem avaliação, anulações, transferidos, avaliados, positivas e negativas, por sexo).
 * `ate` = último trimestre preenchido (1 a 3); sem `ate`, é a mini-pauta final.
 * A classificação final sai na do 3.º trimestre e na final (com os votos do conselho, marcada com (v)); nas do 1.º e
 * do 2.º a coluna fica por preencher, como os trimestres seguintes.
 * A mini-pauta final leva as avaliações com o voto do conselho (marcadas com (v)); a do trimestre, as do professor.
 * Mesmas permissões que a grelha de notas.
 */
export class MiniPautaModeloPdf extends MiniPautaAnual {
  async executar(u, turmaId, disciplinaId, ate) {
    const anual = await super.executar(u, turmaId, disciplinaId); // verifica o acesso
    const turma = await this.turmaAcessivel(u, turmaId);
    const final = !ate;
    const comClassificacao = final || ate === 3;
    const [ctx, professor, estados, ciclo] = await Promise.all([
      this.documentos.contexto(this.ligacao, u, turma),
      this.consultas.professorDaDisciplina(turmaId, disciplinaId),
      this.consultas.matriculasPorEstadoESexo(turmaId),
      this.consultas.cicloDaClasse(turma.classe_codigo),
    ]);
    const tecnico = ehTecnico(turma);
    const exame = Boolean(turma.classe_de_exame);
    // As designações de sempre, no modelo da escola. Colunas de cada trimestre:
    //   mini-pauta do trimestre: MAC, NPP, NPT e MT (como em «Lançar notas»);
    //   mini-pauta final: MAC, CPP e MT (como no mapa geral);
    //   técnico: MAC, CP1, CP2 e MT; no 3.º trimestre das classes de exame do ensino geral só MAC e MT.
    const [p1, p2] = nomesProvas(turma);
    const colunasTrimestre = [1, 2, 3].map((k) => {
      if (soMac(turma, k)) return [['mac', 'MAC'], ['mt', 'MT']];
      if (final && !tecnico) return [['mac', 'MAC'], ['cpp', 'CPP'], ['mt', 'MT']];
      return [['mac', 'MAC'], ['cpp', p1], ['cp2', p2], ['mt', 'MT']];
    });
    const minimo = Number(anual.notaMinimaAprovacao);
    const linhas = anual.linhas.map((l) => ({
      nome: l.aluno.nome, sexo: l.aluno.sexo,
      trimestres: [0, 1, 2].map((k) => (k < (ate ?? 3) ? (final && l.ajuste ? l.ajuste.trimestres : l.trimestres)?.[k] ?? null : null)),
      media: comClassificacao ? (exame ? (final ? l.ajuste?.mfd : null) ?? l.mfd : l.notaFinal) : null,
      pf: comClassificacao && exame ? l.exame : null,
      cf: comClassificacao && exame ? l.notaFinal : null,
      votos: comClassificacao && l.votos > 0,
    }));

    // Perfil de Aproveitamento: MF = todos (masculino e feminino), F = só o feminino
    const linhaPerfil = (rotulo, valor) => perfilLinha(rotulo, linhas, valor, minimo, estados);
    // Na mini-pauta, a classificação das classes normais do ensino geral chama-se CF (como no mapa geral)
    const media = anual.nomeMedia === 'MFD' ? 'CF' : anual.nomeMedia;
    const perfil = [1, 2, 3].slice(0, ate ?? 3).map((k) => ({
      trimestre: k,
      linhas: [
        ...colunasTrimestre[k - 1].map(([campo, rotulo]) => linhaPerfil(rotulo, (l) => l.trimestres[k - 1]?.[campo] ?? null)),
        ...(comClassificacao && k === 3 ? [linhaPerfil(media, (l) => l.media),
          ...(exame ? [linhaPerfil('PF', (l) => l.pf), linhaPerfil('CF', (l) => l.cf)] : [])] : []),
      ],
    }));

    return this.documentos.miniPautaModelo({
      ...ctx, final, comClassificacao, ate: ate ?? 3, disciplina: anual.disciplina, professor,
      classe: turma.classe_codigo, turmaNome: turma.nome + (turma.curso_sigla ? ` – ${turma.curso_sigla}` : ''),
      ciclo, tecnico, exame, escala: turma.escala_maxima, notaMinima: minimo, nomeMedia: media,
      provas: [p1, p2], colunasTrimestre: colunasTrimestre.map((g) => g.map(([campo, titulo]) => ({ campo, titulo }))),
      linhas, perfil,
    });
  }
}

/**
 * Visão única do mapa geral: todas as disciplinas da turma (o professor, só as que lecciona) numa tabela,
 * com as MT dos três trimestres e a nota final de cada aluno (CF nas classes de exame; MFD ou MF nas outras),
 * arredondada e com os votos do conselho.
 */
export class VisaoUnica extends CasoDeUsoConselho {
  async executar(u, turmaId) {
    const turma = await this.turmaAcessivel(u, turmaId);
    if (turma.avaliacao_qualitativa || turma.apenas_estagio) throw regra('Esta turma não tem notas numéricas por trimestre.');
    const todas = await this.disciplinasDe(turma);
    // O professor vê as disciplinas que lecciona (um director de turma sem aulas na turma vê todas)
    const disciplinas = u.perfil === 'professor' && !turma.ehDirectorTurma && turma.disciplinasDoProfessor.length
      ? todas.filter((d) => turma.disciplinasDoProfessor.includes(d.id))
      : todas;
    const ids = disciplinas.map((d) => d.id);
    const alunos = await this.consultas.alunosAvaliados(turmaId);
    const notas = await this.consultas.mtsDaTurma(turmaId, ids);
    const finais = await this.consultas.finaisDaTurma(turmaId, ids);
    const chave = (mat, d) => `${mat}|${d}`;
    const mts = new Map();
    for (const n of notas) {
      const k = chave(n.matricula_id, n.disciplina_id);
      if (!mts.has(k)) mts.set(k, [null, null, null]);
      mts.get(k)[n.trimestre - 1] = n.mt === null ? null : Number(n.mt);
    }
    const fim = new Map(finais.map((f) => [chave(f.matricula_id, f.disciplina_id), f]));
    const linhas = alunos.map((a) => ({
      matricula: a.matricula, aluno: a.aluno,
      notas: Object.fromEntries(ids.map((d) => {
        const f = fim.get(chave(a.matricula, d));
        return [d, { mts: mts.get(chave(a.matricula, d)) ?? [null, null, null], final: f?.nota_final ?? null, votos: f?.votos ?? 0 }];
      })),
    }));
    const medias = Object.fromEntries(ids.map((d) => [d, {
      mts: [0, 1, 2].map((k) => mediaDe(linhas.map((l) => l.notas[d].mts[k]))),
      final: mediaDe(linhas.map((l) => l.notas[d].final)),
    }]));
    return {
      turma: { id: turma.id, designacao: turma.designacao_curta + (turma.curso_sigla ? ` – ${turma.curso_sigla}` : '') },
      classeDeExame: turma.classe_de_exame, tecnico: ehTecnico(turma), notaMinimaAprovacao: Number(turma.nota_minima_aprovacao),
      escalaMaxima: turma.escala_maxima, nomeFinal: turma.classe_de_exame ? 'CF' : nomeMedia(turma),
      disciplinas: disciplinas.map((d) => ({ id: d.id, sigla: d.sigla, nome: d.nome, chave: d.chave })),
      linhas, medias,
    };
  }
}

/** A visão única em PDF (registada na auditoria). */
export class VisaoUnicaPdf extends VisaoUnica {
  async executar(u, turmaId) {
    const v = await super.executar(u, turmaId); // verifica o acesso
    const turma = await this.turmaAcessivel(u, turmaId);
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'turma', entidadeId: turmaId, accao: 'exportar_mapa_geral' }));
    // O contexto vem depois: a turma do PDF é a designação, não o objecto da visão única
    return this.documentos.mapaGeralUnico({ ...v, ...(await this.documentos.contexto(this.ligacao, u, turma)), escala: turma.escala_maxima,
      professor: u.perfil === 'professor' ? u.nome : null });
  }
}

/**
 * Relatório do conselho de notas: movimento de alunos (matriculados, desistentes, transferidos, avaliados),
 * aproveitamento (aprovados, reprovados, pendentes) por sexo, votos (alunos votados, valores votados,
 * aprovados graças aos votos), resultados por disciplina e lista de votos, com a nota do professor e a que ficou.
 * Diz também quem autorizou o conselho e quando, quem fechou a acta e as notas que o director de turma mudou com o
 * acesso mestre. É definitivo (autorizado) com a acta fechada; até lá sai como provisório.
 */
export class RelatorioConselho extends CasoDeUsoConselho {
  async executar(u, turmaId) {
    const turma = await this.turmaDoConselho(u, turmaId);
    const painel = await this.painel(u, turmaId);
    const [matriculas, cn, mudancas] = await Promise.all([
      this.consultas.matriculasDoRelatorio(turmaId), this.consultas.conselhoDaTurma(turmaId), this.consultas.alteracoesNoConselho(turmaId),
    ]);

    const { linhas, disciplinas, votos } = painel;
    const sexoDe = new Map(matriculas.map((m) => [m.id, m.sexo]));
    const comSexo = (ls) => ls.map((l) => ({ ...l, sexo: sexoDe.get(l.matricula) }));
    const com = (situacoes) => comSexo(linhas.filter((l) => situacoes.includes(l.situacao)));
    const aprovados = com(['transita']);
    const reprovados = com(['nao_transita']);
    const pendentes = com(['pendente']);
    const desistentes = matriculas.filter((m) => m.estado === 'desistente');
    const transferidos = matriculas.filter((m) => m.estado === 'transferida');
    const anuladas = matriculas.filter((m) => m.estado === 'anulada');
    const matriculados = matriculas.filter((m) => m.estado !== 'anulada');

    const alunosVotados = new Set(votos.map((v) => v.matricula));
    const aprovadosPorVoto = aprovados.filter((l) => l.situacaoSemVotos !== 'transita');

    const porDisciplina = disciplinas.map((d) => {
      const finais = linhas.map((l) => l.notas[d.sigla].final).filter((v) => v !== null);
      const positivas = finais.filter((v) => v >= turma.nota_minima_aprovacao).length;
      const votosD = votos.filter((v) => v.disciplina === d.id);
      return {
        sigla: d.sigla, nome: d.nome, chave: d.chave, avaliados: finais.length, positivas, negativas: finais.length - positivas,
        percentagemPositivas: percentagem(positivas, finais.length),
        alunosVotados: votosD.length, valoresVotados: votosD.reduce((s, v) => s + v.valores, 0),
      };
    });

    return {
      turma: painel.turma,
      conselho: painel.conselho,
      estado: painel.estado,
      autorizacao: this.autorizacao(cn),
      notasAlteradas: this.notasAlteradas(mudancas, turma, new Map(matriculas.map((m) => [m.id, m.nome]))),
      presentes: painel.professores.filter((p) => painel.conselho?.presentes.includes(p.id)).map((p) => p.nome),
      movimento: {
        matriculados: porSexo(matriculados),
        desistentes: porSexo(desistentes),
        transferidos: porSexo(transferidos),
        avaliados: porSexo(comSexo(linhas)),
        anuladas: anuladas.length,
      },
      aproveitamento: {
        aprovados: porSexo(aprovados),
        reprovados: porSexo(reprovados),
        pendentes: porSexo(pendentes),
        percentagemAprovados: percentagem(aprovados.length, linhas.length),
      },
      votos: {
        alunosVotados: alunosVotados.size,
        alunosVotadosPorSexo: porSexo([...alunosVotados].map((m) => ({ sexo: sexoDe.get(m) }))),
        disciplinasVotadas: votos.length,
        valoresVotados: votos.reduce((s, v) => s + v.valores, 0),
        aprovadosPorVoto: aprovadosPorVoto.map((l) => l.aluno.nome),
        lista: votos.map((v) => ({ aluno: v.aluno, sigla: v.sigla, notaCalculada: v.notaCalculada, valores: v.valores,
                                   acrescimo: v.acrescimo ?? null, notaFinal: v.notaFinal, justificacao: v.justificacao })),
      },
      porDisciplina,
      reprovados: reprovados.map((l) => ({ aluno: l.aluno.nome, motivos: l.motivos })),
      pendentes: pendentes.map((l) => l.aluno.nome),
      desistentes: desistentes.map((m) => ({ aluno: m.nome, motivo: m.motivo_desistencia })),
      transferidos: transferidos.map((m) => m.nome),
    };
  }

  /** Quem autorizou: a direcção que libertou o acesso ao director de turma ou, sem isso, a que fechou a acta. */
  autorizacao(cn) {
    if (!cn) return null;
    if (cn.mestre_por) return { por: cn.mestre_por_nome, perfil: cn.mestre_por_perfil, em: cn.mestre_em, dia: cn.mestre_dia };
    if (cn.fechado_por && this.perfis.ehPedagogica({ perfil: cn.fechado_por_perfil })) {
      return { por: cn.fechado_por_nome, perfil: cn.fechado_por_perfil, em: cn.fechado_em, dia: cn.data };
    }
    return null;
  }

  /** As notas mudadas no conselho, uma por linha, com o nome da coluna como na mini-pauta (AV1, NPP ou CP1, PF). */
  notasAlteradas(registos, turma, nomes) {
    const [p1, p2] = nomesProvas(turma);
    const coluna = (campo) => ({ npp: p1, npt: p2, exame: 'PF' })[campo] ?? campo.replace(/^ac/, 'AV');
    return registos.flatMap((r) => (r.depois?.alteracoes ?? []).map((a) => ({
      aluno: nomes.get(a.matricula) ?? '—', sigla: r.sigla ?? '', trimestre: r.depois.trimestre ?? null, campo: coluna(a.campo),
      de: a.de, para: a.para, justificacao: r.justificacao,
    })));
  }
}

/** O relatório em PDF (registado na auditoria). */
export class RelatorioConselhoPdf extends RelatorioConselho {
  async executar(u, turmaId) {
    const r = await super.executar(u, turmaId);
    const turma = await this.turmaAcessivel(u, turmaId);
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'turma', entidadeId: turmaId, accao: 'exportar_relatorio_conselho' }));
    // O contexto (cabeçalho) vem depois: a turma do PDF é a designação, não o objecto do relatório
    return this.documentos.relatorioConselho({ ...r, ...(await this.documentos.contexto(this.ligacao, u, turma)) });
  }
}
