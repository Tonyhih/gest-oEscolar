import { regra } from '../../middleware/erros.js';
import { CasoDeUsoDocumentos } from './CasoDeUsoDocumentos.js';

/** Mini-pauta de um trimestre: o modelo da escola preenchido até esse trimestre (o PDF é do conselho). */
export class MiniPautaTrimestre extends CasoDeUsoDocumentos {
  async executar(u, turmaId, disciplinaId, trimestre) {
    // Verifica o acesso e a disciplina do plano
    await this.notas.obterGrelha(u, { turmaId, disciplinaId, trimestre });
    return this.conselho.miniPautaModeloPdf(u, turmaId, disciplinaId, Number(trimestre));
  }
}

/** Pauta da turma em PDF: de um trimestre ou a final (sem trimestre). A Iniciação só tem a final, com texto. */
export class PautaPdf extends CasoDeUsoDocumentos {
  async executar(u, turmaId, trimestre) {
    const p = this.notas.apresentarPauta(trimestre
      ? await this.notas.pautaTrimestral(u, { turmaId, trimestre })
      : await this.notas.pautaFinal(u, { turmaId }));
    const turma = await this.turmas.obterTurmaAcessivel(this.ligacao, u, turmaId);
    if (turma.avaliacao_qualitativa) {
      if (trimestre) throw regra('A Iniciação não tem pauta com notas; use a avaliação descritiva.');
      return this.pdf.pautaDescritiva({
        ...(await this.cabecalho.contexto(this.ligacao, u, turma)),
        linhas: p.linhas.map((l) => ({ nome: l.aluno.nome, avaliacoes: l.avaliacoes, situacao: l.situacao })),
      });
    }
    return this.pdf.pauta({
      ...(await this.cabecalho.contexto(this.ligacao, u, turma)), final: !trimestre, trimestre,
      disciplinas: p.disciplinas.length ? p.disciplinas : Object.keys(p.linhas[0]?.notas ?? {}).map((s) => ({ sigla: s, chave: false })),
      notaMinima: p.turma.notaMinimaAprovacao, classeDeExame: p.turma.classeDeExame,
      linhas: p.linhas.map((l) => ({ nome: l.aluno.nome, notas: l.notas, votos: l.votos ?? {}, negativas: l.negativas, situacao: l.situacao })),
    });
  }
}
