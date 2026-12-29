import { camel } from '../../util/sql.js';
import { Portal } from '../../dominio/portal/index.js';
import { SituacaoDaFactura } from '../../dominio/facturacao/index.js';
import { CasoDeUsoPortal } from './CasoDeUsoPortal.js';

/** Os alunos que a conta vê: os educandos do encarregado, ou o próprio aluno. */
export class Educandos extends CasoDeUsoPortal {
  executar(u) { return this.alunosPermitidos(u); }
}

/**
 * Resumo de um aluno no portal: turma, notas publicadas (com «quanto preciso?»), faltas e alertas, contactos
 * da escola, próximas provas e, se a escola o mostrar a esta conta, os pagamentos.
 */
export class ResumoAluno extends CasoDeUsoPortal {
  async executar(u, alunoId) {
    const aluno = await this.alunoPermitido(u, alunoId);
    const c = this.consultas;
    const m = await c.matriculaActiva(alunoId);
    if (!m) return { aluno, matricula: null };
    const r = await this.resumoMatricula(u, aluno, m);
    // «Não transita» só aparece (aqui, na página Notas e no boletim) depois do conselho de notas
    if (r.situacao?.situacao === 'nao_transita') {
      r.situacao = Portal.situacaoVisivel(r.situacao, { conselhoFechado: await c.conselhoFechado(m.turma_id), anoActivo: m.ano_activo });
    }
    r.faltasLista = camel(await c.faltasUmaAUma(m.id));
    const { propinas_no_portal_aluno: propinasAluno, limite_aviso_faltas: limiteFaltas, ...escola } = await c.escolaDoPortal(u.escolaId);
    r.escola = camel(escola);
    // «Quanto preciso?»: a nota mínima no que falta para cada disciplina ficar positiva
    if (r.tipo === 'notas') {
      for (const l of r.disciplinas) {
        l.alvo = this.avaliacao.notaNecessaria({
          mts: l.trimestres, classeDeExame: r.classeDeExame, notaMinima: r.matricula.notaMinimaAprovacao,
          escalaMaxima: r.matricula.escalaMaxima, exame: l.exame,
        });
      }
    }
    const t = Portal.trimestreEmCurso(await c.trimestresDoAno(m.ano_id));
    r.alertasFaltas = Portal.alertasFaltas(r.faltas, t, limiteFaltas);
    r.trimestreEmCurso = t;
    r.proximasProvas = await this.provas.proximas(this.ligacao, m.turma_id);
    // Pagamentos: o que está em dívida e os últimos recibos (a escola pode guardá-los só para o encarregado)
    if (u.perfil === 'aluno' && !propinasAluno) { r.financas = null; return r; }
    const f = await this.financas.fichaFinanceira(this.ligacao, u, alunoId);
    r.financas = {
      totais: f.totais,
      pendentes: f.cobrancas.filter((x) => x.estado === 'pendente'),
      pagamentos: f.pagamentos.filter((p) => p.estado === 'valido').slice(0, 12)
        .map(({ id, numeroTexto, dataPagamento, valorTotal, itens, facturacao }) => ({ id, numeroTexto, dataPagamento, valorTotal, itens,
          ...(facturacao ? { facturacao: SituacaoDaFactura.paraFora(facturacao) } : {}) })),
    };
    return r;
  }
}

/** Boletim do trimestre em PDF: as MT publicadas até ao trimestre pedido (por omissão, o último publicado). */
export class BoletimPdf extends CasoDeUsoPortal {
  async executar(u, alunoId, { trimestre } = {}) {
    const r = await new ResumoAluno(this).executar(u, alunoId);
    const publicados = r.matricula && r.tipo === 'notas' ? r.trimestresPublicados : [];
    const n = Portal.trimestreDoBoletim(trimestre, publicados);
    const trimestres = [1, 2, 3].filter((x) => x <= n && publicados.includes(x));
    const faltas = (sigla) => r.faltas.filter((f) => f.sigla === sigla && f.trimestre <= n)
      .reduce((s, f) => ({ justificadas: s.justificadas + f.justificadas, injustificadas: s.injustificadas + f.injustificadas }),
        { justificadas: 0, injustificadas: 0 });
    const buffer = await this.pdf.boletim({
      escola: await this.cabecalho.dadosEscola(this.ligacao, u.escolaId), aluno: r.aluno, matricula: r.matricula, trimestre: n, trimestres,
      notaMinima: r.matricula.notaMinimaAprovacao,
      disciplinas: r.disciplinas.map((d) => ({ sigla: d.sigla, nome: d.nome, mts: trimestres.map((x) => d.trimestres[x - 1]), ...faltas(d.sigla) })),
      situacao: n === 3 ? r.situacao : null,
      finais: n === 3 ? r.disciplinas.map((d) => d.notaFinal) : null,
    });
    return { nome: Portal.nomeDoBoletim(n, r.aluno.nome), pdf: buffer };
  }
}
