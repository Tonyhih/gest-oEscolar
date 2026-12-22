import { Acompanhamento, trimestreCorrente } from '../../dominio/acompanhamento/index.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso do acompanhamento pedagógico (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioAcompanhamento da ligação do pedido (consultas)
 *   risco        { motivosDeRisco(regras, mts, faltas, limite) }  as regras do director de turma
 *   relogio      { hoje() }  (AAAA-MM-DD)
 *   camel        converte as linhas para camelCase
 *   ligacao, cabecalho { dadosEscola }, pdf { aproveitamentoEscola }  (o relatório em PDF)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso publicam o evento com repositorio.publicar (sem transacção) e o
 * observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoAcompanhamento {
  constructor({ repositorio, risco, relogio, camel, ligacao, cabecalho, pdf }) {
    Object.assign(this, { repositorio, risco, relogio, camel, ligacao, cabecalho, pdf });
  }

  get consultas() { return this.repositorio.consultas; }
}

/**
 * Num trimestre (o pedido, ou o em curso), o lançamento de notas de cada turma e disciplina, o aproveitamento por
 * classe e disciplina e os alunos em risco de todas as turmas da escola.
 */
export class ObterAcompanhamento extends CasoDeUsoAcompanhamento {
  async executar(u, { trimestre: pedido } = {}) {
    const c = this.consultas;
    const ano = await c.anoActivo(u.escolaId);
    if (!ano) return Acompanhamento.semAno();
    const hoje = this.relogio.hoje();
    const trimestres = await c.trimestres(ano.id);
    const n = pedido ?? trimestreCorrente(trimestres, hoje);
    const tr = trimestres.find((t) => t.numero === n) ?? null;

    const turmas = Acompanhamento.prepararTurmas(this.camel(await c.turmas(u.escolaId, ano.id, n)));
    const porId = new Map(turmas.map((t) => [t.id, t]));
    const numericas = turmas.filter((t) => !t.semNotas);
    const idsNum = numericas.map((t) => t.id);
    const ids = turmas.map((t) => t.id);

    const lancamento = Acompanhamento.lancamento(numericas, this.camel(await c.celulasDoLancamento(idsNum, n)), tr, hoje);
    const mts = this.camel(await c.mts(idsNum, n)).map((r) => ({ ...r, mt: Number(r.mt) }));
    const aproveitamento = Acompanhamento.aproveitamento(numericas, mts, porId);
    const emRisco = Acompanhamento.emRisco({
      alunos: this.camel(await c.alunosActivos(ids)), porId, mts, chaves: await c.chaves(idsNum),
      faltas: this.camel(await c.faltas(ids, n)), limiteFaltas: await c.limiteFaltas(u.escolaId),
    }, this.risco.motivosDeRisco);
    return { anoLectivo: ano, trimestres, trimestre: n, lancamento, aproveitamento, emRisco };
  }
}

/** Relatório de aproveitamento da escola num trimestre, para a reunião pedagógica (PDF). Fica na auditoria. */
export class AproveitamentoPdf extends CasoDeUsoAcompanhamento {
  async executar(u, { trimestre } = {}) {
    const a = await new ObterAcompanhamento(this).executar(u, { trimestre });
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'exportar_aproveitamento' }));
    return this.pdf.aproveitamentoEscola({
      escola: await this.cabecalho.dadosEscola(this.ligacao, u.escolaId), hoje: this.relogio.hoje(), anoLectivo: a.anoLectivo?.designacao,
      trimestre: a.trimestre, aproveitamento: a.aproveitamento, emRisco: a.emRisco.length, lancamento: a.lancamento,
    });
  }
}
