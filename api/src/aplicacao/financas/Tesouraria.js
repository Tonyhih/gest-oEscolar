import { RelatorioFinanceiro, mesAnterior, nomeMes } from '../../dominio/financas/RelatorioFinanceiro.js';
import { naoEncontrado } from '../../dominio/partilhado/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso da tesouraria (Fase 3): preçário, dívidas, resumo, relatório e recibo. Dependências
 * (injecção manual pelo construtor):
 *   repositorio  RepositorioTesouraria da ligação do pedido (consultas)
 *   anos         { activo(escolaId) }  o ano lectivo activo (erro de regra se não houver)
 *   cabecalho    { escola(escolaId) }  os dados da escola para os PDF
 *   pdf          { listaDevedores, relatorioFinanceiro, recibo }
 *   portal       { alunosPermitidos(u), exigirPropinasVisiveis(u) }  para o recibo no portal
 *   camel, relogio { hoje() }
 *   facturas     { dosPagamentos(ids) }  as facturas do pagamento, para o recibo dizer o número (RF122)
 *
 * Auditoria (Fase 4, F4.2): o caso de uso publica o evento (repositorio.publicar) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoTesouraria {
  constructor({ repositorio, anos, cabecalho, pdf, portal, camel, relogio, facturas }) {
    Object.assign(this, { repositorio, anos, cabecalho, pdf, portal, camel, relogio, facturas });
  }

  get consultas() { return this.repositorio.consultas; }

  hoje() { return this.relogio.hoje(); }

  async anoOuActivo(u, anoLectivo) { return anoLectivo ?? (await this.anos.activo(u.escolaId)).id; }

  async devedores(u, turma) {
    return (await this.consultas.devedores(u.escolaId, this.hoje(), turma)).map((r) => RelatorioFinanceiro.devedor(r, this.camel));
  }

  async resumoDoMes(u, mes) {
    const m = mes ?? this.hoje().slice(0, 7);
    return RelatorioFinanceiro.resumo(m, await this.consultas.recebidoPorMetodo(u.escolaId, m), await this.consultas.divida(u.escolaId, this.hoje()));
  }

  async relatorioDoMes(u, mes) {
    const m = mes ?? this.hoje().slice(0, 7);
    const anterior = mesAnterior(m);
    const c = this.consultas;
    return RelatorioFinanceiro.relatorio({
      mes: m, anterior,
      base: await this.resumoDoMes(u, m),
      totais: await c.totaisDosMeses(u.escolaId, m, anterior),
      itens: await c.itensPagos(u.escolaId, m),
      anulados: await c.anulados(u.escolaId, m),
      alunosEmDivida: await c.alunosEmDivida(u.escolaId, this.hoje()),
    });
  }

  /** Os dados do recibo. O encarregado e o aluno só vêem os recibos dos seus alunos (`permitidos`). */
  async dadosRecibo(u, pagamentoId, permitidos) {
    const c = this.consultas;
    const p = await c.pagamento(pagamentoId, u.escolaId);
    RelatorioFinanceiro.exigirPodeVerRecibo(u, p, permitidos);
    const recibo = RelatorioFinanceiro.recibo(p, await c.itensDoPagamento(pagamentoId), await c.turmaDoAluno(p.aluno_id), await c.encarregadoPrincipal(p.aluno_id));
    const f = (await this.facturas?.dosPagamentos([pagamentoId]))?.get(pagamentoId);
    const facturas = (f?.documentos ?? []).filter((d) => d.estado !== 'recusado').map((d) => d.numero);
    return facturas.length ? { ...recibo, facturas } : recibo;
  }

  async reciboPdf(u, pagamentoId, permitidos) {
    const d = await this.dadosRecibo(u, pagamentoId, permitidos);
    return { nome: RelatorioFinanceiro.nomeFicheiroRecibo(d.numeroTexto), pdf: await this.pdf.recibo({ ...d, escola: await this.cabecalho.escola(u.escolaId) }) };
  }
}

export class ListarRubricas extends CasoDeUsoTesouraria {
  async executar(u, { anoLectivo } = {}) {
    return this.camel(await this.consultas.rubricas(u.escolaId, await this.anoOuActivo(u, anoLectivo)));
  }
}

export class CriarRubrica extends CasoDeUsoTesouraria {
  async executar(u, d) {
    const ano = await this.anoOuActivo(u, d.anoLectivo);
    RelatorioFinanceiro.exigirMesesDaPropina(d);
    const id = await this.consultas.inserirRubrica(u.escolaId, ano, RelatorioFinanceiro.novaRubrica(d));
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'criar_rubrica', depois: d }));
    return this.camel(await this.consultas.rubrica(id));
  }
}

/** Muda a rubrica para as cobranças futuras; as já geradas mantêm o valor. */
export class ActualizarRubrica extends CasoDeUsoTesouraria {
  async executar(u, id, d) {
    const antes = await this.consultas.rubricaDaEscola(id, u.escolaId);
    if (!antes) throw naoEncontrado('Rubrica');
    await this.consultas.actualizarRubrica(id, u.escolaId, d);
    await this.repositorio.publicar(new DadosAlterados(u, {
      entidade: 'escola', entidadeId: u.escolaId, accao: 'actualizar_rubrica', antes: this.camel(antes), depois: d,
    }));
    return this.camel(await this.consultas.rubrica(id));
  }
}

/** Alunos com cobranças vencidas e por pagar, com o encarregado principal para a secretaria ligar. */
export class ListarDividas extends CasoDeUsoTesouraria {
  executar(u, { turma } = {}) { return this.devedores(u, turma); }
}

/** Lista de devedores em PDF (toda a escola ou uma turma). Fica na auditoria. */
export class DividasPdf extends CasoDeUsoTesouraria {
  async executar(u, { turma } = {}) {
    const linhas = await this.devedores(u, turma);
    const nomeTurma = turma ? await this.consultas.designacaoTurma(turma, u.escolaId) : null;
    if (turma && !nomeTurma) throw naoEncontrado('Turma');
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'financas', accao: 'exportar_devedores' }));
    return this.pdf.listaDevedores({ escola: await this.cabecalho.escola(u.escolaId), hoje: this.hoje(), turma: nomeTurma, linhas });
  }
}

/** Recebido num mês (por método) e totais em dívida. */
export class ResumoFinanceiro extends CasoDeUsoTesouraria {
  executar(u, { mes } = {}) { return this.resumoDoMes(u, mes); }
}

export class RelatorioDoMes extends CasoDeUsoTesouraria {
  executar(u, { mes } = {}) { return this.relatorioDoMes(u, mes); }
}

/** Relatório financeiro do mês em PDF, para a direcção. Fica na auditoria. */
export class RelatorioDoMesPdf extends CasoDeUsoTesouraria {
  async executar(u, { mes } = {}) {
    const r = await this.relatorioDoMes(u, mes);
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'financas', accao: 'exportar_relatorio_mensal', depois: { mes: r.mes } }));
    return this.pdf.relatorioFinanceiro({
      escola: await this.cabecalho.escola(u.escolaId), hoje: this.hoje(), nomeMes: nomeMes(r.mes), nomeMesAnterior: nomeMes(r.mesAnterior), ...r,
    });
  }
}

/** O recibo em PDF, na secretaria. Devolve { nome, pdf }. */
export class ReciboPdf extends CasoDeUsoTesouraria {
  executar(u, pagamentoId) { return this.reciboPdf(u, pagamentoId); }
}

/** O recibo em PDF, no portal: só com as propinas visíveis e só dos alunos do utilizador. */
export class ReciboPdfDoPortal extends CasoDeUsoTesouraria {
  async executar(u, pagamentoId) {
    await this.portal.exigirPropinasVisiveis(u);
    const permitidos = (await this.portal.alunosPermitidos(u)).map((a) => a.id);
    return this.reciboPdf(u, pagamentoId, permitidos);
  }
}
