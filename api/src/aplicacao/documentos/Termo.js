import { naoEncontrado, regra } from '../../middleware/erros.js';
import { CasoDeUsoDocumentos } from './CasoDeUsoDocumentos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Termo de frequência e aproveitamento: o ano escolhido à esquerda e o anterior à direita (como no livro de termos).
 * Nos cursos técnicos (decisão 6 de 22/12/2026, TERMO_TECNICO do catálogo) leva o curso, as disciplinas por
 * componente de formação, sem a prova de exame, e na 13.ª a folha do estágio e da PAP; assinam o director de turma
 * e o coordenador do curso.
 */
export class TermoPdf extends CasoDeUsoDocumentos {
  async executar(u, alunoId, { anoLectivo }) {
    const aluno = await this.obterAluno(u, alunoId);
    const matriculas = await this.consultas.matriculasDoAluno(alunoId);
    if (!matriculas.length) throw regra('O aluno ainda não tem matrículas.');
    const i = anoLectivo ? matriculas.findIndex((m) => m.ano_lectivo_id === anoLectivo) : 0;
    if (i < 0) throw naoEncontrado('Matrícula nesse ano lectivo');
    const anos = [await this.bloco(u, matriculas[i]), matriculas[i + 1] ? await this.bloco(u, matriculas[i + 1]) : null];
    const encarregado = aluno.encarregados.find((e) => e.principal)?.encarregado ?? aluno.encarregados[0]?.encarregado;
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'emitir_termo' }));
    return this.pdf.termo({
      escola: await this.dadosEscola(u), aluno, encarregado, anos, hoje: this.cabecalho.hoje(),
      tecnico: anos[0].tecnico, curso: anos[0].curso,
      disciplinasVazias: anos[0].disciplinas.map((d) => ({ ...d, ct: [null, null, null], f: [0, 0, 0], cap: null, cpe: null, cf: null, obs: '' })),
    });
  }

  /** Uma metade do termo: um ano lectivo do aluno. */
  async bloco(u, m) {
    const c = this.consultas;
    const turma = await c.turmaDoTermo(m.turma_id);
    const tecnico = turma.ramo_classe === 'tecnico_profissional' || turma.curso_ramo === 'tecnico_profissional';
    const componentes = tecnico ? await c.componentesDisciplinas(u.escolaId, [turma.classe_codigo], turma.curso_id ?? null) : new Map();
    const estagio = tecnico && turma.apenas_estagio ? await c.estagioDaMatricula(m.id) : null;
    const numero = await c.numeroNaTurma(m.turma_id, m.id);
    const disciplinas = await this.disciplinasDe(turma);
    const [notas, faltas, finais] = await Promise.all([c.mtsDaMatricula(m.id), c.faltasDaMatricula(m.id), c.resultadosDaMatricula(m.id)]);
    const mt = new Map(notas.map((n) => [`${n.disciplina_id}|${n.trimestre}`, n.mt]));
    const f = new Map(faltas.map((n) => [`${n.disciplina_id}|${n.trimestre}`, n.n]));
    const fin = new Map(finais.map((n) => [n.disciplina_id, n]));
    const linhas = disciplinas.map((d) => {
      const r = fin.get(d.id);
      return {
        nome: d.nome, chave: d.chave, componente: componentes.get(d.id) ?? null,
        ct: [1, 2, 3].map((t) => mt.get(`${d.id}|${t}`) ?? null), f: [1, 2, 3].map((t) => f.get(`${d.id}|${t}`) ?? 0),
        cap: r?.mfd ?? null, cpe: r?.exame ?? null, cf: r?.nota_final ?? null,
        obs: r?.nota_final == null ? '' : r.nota_final >= turma.nota_minima_aprovacao ? 'Aprovado' : 'Reprovado',
      };
    });
    const situacao = disciplinas.length ? this.transicao.decidirTransicao({
      notaMinimaAprovacao: turma.nota_minima_aprovacao, minimoNegativa: turma.minimo_negativa,
      maxNegativas: turma.max_negativas, classeDeExame: turma.classe_de_exame,
    }, linhas.map((l) => ({ notaFinal: l.cf, chave: l.chave }))).situacao : null;
    return {
      anoLectivo: turma.ano, classe: turma.classe_codigo === 'INI' ? 'Iniciação' : `${turma.classe_codigo}.ª`, turma: turma.nome,
      numero, directorTurma: turma.dt, disciplinas: linhas, situacao,
      tecnico, curso: turma.curso_nome ?? null, coordenadorCurso: turma.coordenador_curso ?? null,
      estagio: estagio ? {
        entidade: estagio.entidade, tutor: estagio.orientador_entidade, professor: estagio.professor_acompanhante,
        inicio: estagio.inicio, fim: estagio.fim, nota: estagio.nota,
        pap: { tema: estagio.tfc_tema, juri: estagio.tfc_juri ?? [], data: estagio.tfc_data_defesa, nota: estagio.tfc_nota },
      } : null,
    };
  }
}

/**
 * Termo de exame (decisão 6 de 22/12/2026, TERMO_EXAME do catálogo): um termo por disciplina com nota de exame na
 * matrícula do ano escolhido (por omissão, a mais recente). O tipo, a chamada e a data vêm do pedido; sem data,
 * o termo deixa a linha para escrever à mão. Não é numerado (como o termo de frequência).
 */
export class TermoExamePdf extends CasoDeUsoDocumentos {
  async executar(u, alunoId, { anoLectivo, tipo = 'nacional', chamada = 1, data = null }) {
    const aluno = await this.obterAluno(u, alunoId);
    const matriculas = await this.consultas.matriculasDoAluno(alunoId);
    if (!matriculas.length) throw regra('O aluno ainda não tem matrículas.');
    const m = anoLectivo ? matriculas.find((x) => x.ano_lectivo_id === anoLectivo) : matriculas[0];
    if (!m) throw naoEncontrado('Matrícula nesse ano lectivo');
    const exames = await this.consultas.examesDaMatricula(m.id);
    if (!exames.length) throw regra('O aluno não tem notas de exame nesse ano lectivo.');
    const turma = await this.consultas.turmaDoTermo(m.turma_id);
    await this.repositorio.publicar(new DadosAlterados(u, {
      entidade: 'aluno', entidadeId: alunoId, accao: 'emitir_termo_exame', depois: { anoLectivo: turma.ano, tipo, chamada },
    }));
    return this.pdf.termoExame({
      escola: await this.dadosEscola(u), aluno, hoje: this.cabecalho.hoje(), tipo, chamada, data,
      anoLectivo: turma.ano, classe: turma.classe_codigo === 'INI' ? 'Iniciação' : `${turma.classe_codigo}.ª classe`, turma: turma.nome,
      exames: exames.map((x) => ({ disciplina: x.disciplina, nota: Number(x.nota) })),
    });
  }
}
