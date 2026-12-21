import { Dinheiro } from '../../dominio/partilhado/Dinheiro.js';
import { NotaCobrancaEscola } from '../../dominio/financas/NotaCobrancaEscola.js';

// O PostgreSQL devolve numeric como texto (no pg); os testes (PGlite) já o convertem em número. Um valor em
// falta fica null; as contas fazem-se com o Dinheiro, em cêntimos.
export const kz = (v) => Dinheiro.opcional(v)?.kwanzas ?? null;

/**
 * A cobrança como a API a devolve (Fase 3, saiu de services/cobranca.js): definições, linha de escola e
 * nota de cobrança. Responsabilidade única: só formata; não lê nem decide.
 */
export const ApresentadorCobranca = {
  definicoes(d) {
    return {
      precoAluno: kz(d?.preco_aluno ?? 0),
      pedidoAssinadoObrigatorio: Boolean(d?.pedido_assinado_obrigatorio),
      actualizadoEm: d?.actualizado_em ?? null,
      actualizadoPor: d?.actualizado_por ?? null,
    };
  },

  /** Uma escola do resumo; `precoPlataforma` vale quando a escola não tem preço próprio. */
  escola(r, precoPlataforma) {
    const precoAluno = r.preco_proprio === null ? precoPlataforma : kz(r.preco_proprio);
    const ultima = r.ultima_nota && (typeof r.ultima_nota === 'string' ? JSON.parse(r.ultima_nota) : r.ultima_nota);
    return {
      id: r.id, nome: r.nome, codigo: r.codigo, estado: r.estado, anoLectivo: r.ano_lectivo ?? null,
      alunosMatriculados: r.alunos_matriculados,
      precoProprio: kz(r.preco_proprio), precoAluno,
      valor: Dinheiro.kwanzas(precoAluno).vezes(r.alunos_matriculados).kwanzas,
      porPagar: kz(r.por_pagar), notasPorPagar: r.notas_por_pagar,
      ultimaNota: ultima ? { id: ultima.id, numeroTexto: NotaCobrancaEscola.numeroTexto(ultima), estado: ultima.estado, total: kz(ultima.total), emitidaEm: ultima.emitida_em } : null,
    };
  },

  nota(r) {
    return {
      id: r.id, escolaId: r.escola_id, escola: r.escola, escolaCodigo: r.escola_codigo,
      numero: r.numero, ano: r.ano, numeroTexto: NotaCobrancaEscola.numeroTexto(r),
      referencia: r.referencia, anoLectivo: r.ano_lectivo, alunos: r.alunos, precoAluno: kz(r.preco_aluno), total: kz(r.total),
      observacao: r.observacao, estado: r.estado, pagoEm: r.pago_em ? String(r.pago_em).slice(0, 10) : null,
      pagamentoRegistadoPor: r.pagamento_registado_por_nome ?? null, pagamentoRegistadoEm: r.pagamento_registado_em,
      emitidaPor: r.emitida_por_nome ?? null, emitidaEm: r.emitida_em,
    };
  },
};
