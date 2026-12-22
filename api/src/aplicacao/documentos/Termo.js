import { naoEncontrado, regra } from '../../middleware/erros.js';
import { CasoDeUsoDocumentos } from './CasoDeUsoDocumentos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Termo de frequência e aproveitamento: o ano escolhido à esquerda e o anterior à direita (como no livro de termos). */
export class TermoPdf extends CasoDeUsoDocumentos {
  async executar(u, alunoId, { anoLectivo }) {
    const aluno = await this.obterAluno(u, alunoId);
    const matriculas = await this.consultas.matriculasDoAluno(alunoId);
    if (!matriculas.length) throw regra('O aluno ainda não tem matrículas.');
    const i = anoLectivo ? matriculas.findIndex((m) => m.ano_lectivo_id === anoLectivo) : 0;
    if (i < 0) throw naoEncontrado('Matrícula nesse ano lectivo');
    const anos = [await this.bloco(matriculas[i]), matriculas[i + 1] ? await this.bloco(matriculas[i + 1]) : null];
    const encarregado = aluno.encarregados.find((e) => e.principal)?.encarregado ?? aluno.encarregados[0]?.encarregado;
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'emitir_termo' }));
    return this.pdf.termo({
      escola: await this.dadosEscola(u), aluno, encarregado, anos, hoje: this.cabecalho.hoje(),
      disciplinasVazias: anos[0].disciplinas.map((d) => ({ ...d, ct: [null, null, null], f: [0, 0, 0], cap: null, cpe: null, cf: null, obs: '' })),
    });
  }

  /** Uma metade do termo: um ano lectivo do aluno. */
  async bloco(m) {
    const c = this.consultas;
    const turma = await c.turmaDoTermo(m.turma_id);
    const numero = await c.numeroNaTurma(m.turma_id, m.id);
    const disciplinas = await this.disciplinasDe(turma);
    const [notas, faltas, finais] = await Promise.all([c.mtsDaMatricula(m.id), c.faltasDaMatricula(m.id), c.resultadosDaMatricula(m.id)]);
    const mt = new Map(notas.map((n) => [`${n.disciplina_id}|${n.trimestre}`, n.mt]));
    const f = new Map(faltas.map((n) => [`${n.disciplina_id}|${n.trimestre}`, n.n]));
    const fin = new Map(finais.map((n) => [n.disciplina_id, n]));
    const linhas = disciplinas.map((d) => {
      const r = fin.get(d.id);
      return {
        nome: d.nome, chave: d.chave,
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
    };
  }
}
