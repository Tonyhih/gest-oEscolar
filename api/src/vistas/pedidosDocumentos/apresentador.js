import { camel } from '../../util/sql.js';
import { TIPOS } from '../../dominio/pedidosDocumentos/index.js';

/** Um pedido como a API o devolve: o nome do tipo, o prazo como data (AAAA-MM-DD) e o aluno num objecto. */
export function apresentarPedido(r) {
  const { alunoId, alunoNome, numeroProcesso, ...p } = camel(r);
  const prazo = p.prazo ? String(p.prazo).slice(0, 10) : null;
  return { ...p, prazo, tipoNome: TIPOS[p.tipo], aluno: { id: alunoId, nome: alunoNome, numeroProcesso } };
}
