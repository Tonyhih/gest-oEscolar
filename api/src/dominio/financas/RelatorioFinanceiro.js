import { Dinheiro } from '../partilhado/Dinheiro.js';
import { regra, naoEncontrado, proibido } from '../partilhado/erros.js';

/**
 * Tesouraria (Fase 3, domínio das finanças): o preçário, as dívidas, o resumo e o relatório do mês e o recibo.
 * Valores em Kwanzas; as contas fazem-se com o Dinheiro, em cêntimos (os valores vêm do numeric(12,2), texto no pg
 * e número no PGlite). Responsabilidade única: as regras e as contas, sobre os dados já lidos.
 */
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** O mês anterior de 'aaaa-mm'. */
export function mesAnterior(m) {
  const [a, n] = m.split('-').map(Number);
  return n === 1 ? `${a - 1}-12` : `${a}-${String(n - 1).padStart(2, '0')}`;
}

/** 'aaaa-mm' → 'Março de 2027'. */
export function nomeMes(m) {
  const [a, n] = m.split('-').map(Number);
  return `${MESES[n - 1]} de ${a}`;
}

/**
 * Resume as descrições das cobranças em atraso, agrupando os meses da mesma rubrica:
 * 'Propina 7.ª classe – Setembro 2026, Propina 7.ª classe – Outubro 2026, Declaração'
 *   → 'Propina 7.ª classe: Set, Out 2026; Declaração'
 */
export function resumirDescricoes(descricoes) {
  const grupos = new Map();
  for (const d of descricoes) {
    const m = /^(.*) – (\p{L}+) (\d{4})$/u.exec(d);
    const chave = m ? m[1] : d;
    if (!grupos.has(chave)) grupos.set(chave, []);
    if (m) grupos.get(chave).push({ mes: m[2].slice(0, 3), ano: m[3] });
  }
  return [...grupos].map(([nome, meses]) => {
    if (!meses.length) return nome;
    const anos = [...new Set(meses.map((x) => x.ano))];
    const lista = anos.length === 1 ? `${meses.map((x) => x.mes).join(', ')} ${anos[0]}` : meses.map((x) => `${x.mes} ${x.ano}`).join(', ');
    return `${nome}: ${lista}`;
  }).join('; ');
}

const kz = (v) => Dinheiro.kwanzas(v).kwanzas;

export const RelatorioFinanceiro = {
  /** Uma propina tem de dizer em que meses se cobra. */
  exigirMesesDaPropina(d) {
    if (d.tipo === 'propina' && !d.meses?.length) throw regra('Indique os meses da propina.');
  },

  /** Os campos de uma rubrica nova, com os valores por omissão (vencimento ao dia 10, sem multa). */
  novaRubrica(d) {
    return {
      nome: d.nome, tipo: d.tipo, valor: d.valor, classe: d.classe ?? null, meses: d.tipo === 'propina' ? d.meses : null,
      diaVencimento: d.diaVencimento ?? 10, multaPercentagem: d.multaPercentagem ?? 0,
    };
  },

  /** Uma linha da lista de devedores: as descrições resumidas e o total em Kz. */
  devedor(linha, camel) {
    return { ...camel(linha), encarregado: linha.encarregado, descricoes: resumirDescricoes(linha.descricoes), total: kz(linha.total) };
  },

  /** O recebido no mês por método, já sem o que se devolveu com notas de crédito, e o que está em dívida. «devolvido» só aparece quando há notas. */
  resumo(mes, recebidoLinhas, divida, devolvido = { notas: 0, total: 0 }) {
    const recebido = recebidoLinhas.map((r) => ({ ...r, total: kz(r.total) }));
    return {
      mes, recebido, totalRecebido: Dinheiro.somarKwanzas(recebido.map((r) => r.total)).kwanzas,
      ...(devolvido.notas ? { devolvido: { notas: devolvido.notas, total: kz(devolvido.total) } } : {}),
      emAtraso: kz(divida.em_atraso), pendente: kz(divida.pendente),
    };
  },

  /**
   * Soma os itens pagos por classe (pela ordem das classes) ou por rubrica (do maior total para o menor), e depois
   * pelo nome.
   */
  agrupar(itens, chave, ordem) {
    const mapa = new Map();
    for (const r of itens) {
      const k = r[chave];
      if (!mapa.has(k)) mapa.set(k, { nome: k, ordem: ordem ? r[ordem] : 0, total: Dinheiro.ZERO });
      mapa.get(k).total = mapa.get(k).total.mais(Dinheiro.kwanzas(r.valor));
    }
    return [...mapa.values()].filter((g) => g.total.centimos !== 0).sort((a, b) => (ordem ? a.ordem - b.ordem : b.total.centimos - a.total.centimos) || a.nome.localeCompare(b.nome, 'pt'))
      .map(({ ordem: _o, ...x }) => ({ ...x, total: x.total.kwanzas }));
  },

  /**
   * O relatório do mês: recebido por método, por classe e por rubrica, comparado com o mês anterior, multas, recibos
   * anulados e o que está em dívida.
   */
  relatorio({ mes, anterior, base, totais, itens, anulados, alunosEmDivida }) {
    const doMes = (k) => totais.find((r) => r.mes === k);
    const totalMes = kz(doMes(mes)?.total ?? 0);
    const totalAnterior = kz(doMes(anterior)?.total ?? 0);
    return {
      mes, mesAnterior: anterior,
      totalRecebido: totalMes, pagamentos: doMes(mes)?.pagamentos ?? 0,
      anterior: { totalRecebido: totalAnterior, pagamentos: doMes(anterior)?.pagamentos ?? 0 },
      variacao: totalAnterior > 0 ? Math.round(((totalMes - totalAnterior) / totalAnterior) * 100) : null,
      porMetodo: base.recebido, porClasse: RelatorioFinanceiro.agrupar(itens, 'classe', 'ordem'), porRubrica: RelatorioFinanceiro.agrupar(itens, 'rubrica'),
      multas: Dinheiro.somarKwanzas(itens.map((r) => r.multa)).kwanzas,
      anulados: { recibos: anulados.n, total: kz(anulados.total) }, ...(base.devolvido ? { devolvido: base.devolvido } : {}),
      emAtraso: base.emAtraso, pendente: base.pendente, alunosEmDivida,
    };
  },

  /**
   * Quem pode ver um recibo: o encarregado e o aluno só os dos seus alunos (`permitidos`); o professor e o
   * coordenador nenhum.
   */
  exigirPodeVerRecibo(u, pagamento, permitidos) {
    if (!pagamento) throw naoEncontrado('Pagamento');
    if (permitidos && !permitidos.includes(pagamento.aluno_id)) throw naoEncontrado('Pagamento');
    if (u.perfil === 'professor' || u.perfil === 'coordenador') throw proibido();
  },

  /** Os dados do recibo; o pagador é o encarregado principal ou, sem encarregado, o próprio aluno. */
  recibo(p, itens, turma, encarregado) {
    return {
      numeroTexto: `${p.numero}/${p.ano}`, data: String(p.data_pagamento).slice(0, 10), metodo: p.metodo, referencia: p.referencia,
      valorTotal: kz(p.valor_total), anulado: p.estado === 'anulado', anuladoMotivo: p.anulado_motivo,
      registadoPor: p.registado_por_nome, aluno: { nome: p.aluno_nome, numeroProcesso: p.numero_processo, turma: turma ?? null },
      pagador: encarregado ?? p.aluno_nome, naoServeDeFactura: p.escola_factura === true,
      itens: itens.map((i) => ({ ...i, valor: kz(i.valor), multa: kz(i.multa) })),
    };
  },

  /** O nome do ficheiro do recibo: 'recibo-12-2026.pdf'. */
  nomeFicheiroRecibo(numeroTexto) { return `recibo-${numeroTexto.replace('/', '-')}.pdf`; },
};
