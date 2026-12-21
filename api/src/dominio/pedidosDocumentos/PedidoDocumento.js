import { naoEncontrado, regra } from '../partilhado/erros.js';

/**
 * Pedidos de documentos à secretaria (Fase 3, domínio): declarações, certificados, termos e outros, numa fila com
 * o estado de cada pedido (pendente → pronto → entregue, ou cancelado). Responsabilidade única: os tipos, as
 * mudanças de estado permitidas e o que um pedido tem de dizer.
 */
export const TIPOS = {
  declaracao_frequencia: 'Declaração de frequência', declaracao_notas: 'Declaração com notas',
  certificado: 'Certificado', termo: 'Termo de frequência', historico: 'Histórico escolar', outro: 'Outro',
};

export const ESTADOS = ['pendente', 'pronto', 'entregue', 'cancelado'];

/** Mudanças de estado permitidas. */
const SEGUINTES = { pendente: ['pronto', 'cancelado'], pronto: ['entregue', 'pendente'], entregue: [], cancelado: [] };

export const PedidoDocumento = {
  existe(registo, entidade) { if (!registo) throw naoEncontrado(entidade); },

  /** Um pedido de «outro» documento diz que documento é (pelo menos três letras). */
  exigirDescricao(d) {
    if (d.tipo === 'outro' && !(d.descricao?.trim().length >= 3)) throw regra('Diga que documento foi pedido.');
  },

  exigirTransicao(de, para) {
    if (!SEGUINTES[de].includes(para)) throw regra(`Um pedido ${de} não pode passar a ${para}.`);
  },

  /** O filtro pedido: por omissão (ou «abertos») os pendentes e os prontos; «todos» não filtra. */
  filtroDeEstado(estado) {
    if (estado === 'abertos' || !estado) return { abertos: true };
    return estado === 'todos' ? {} : { estado };
  },

  /** A contagem por estado, com zero nos que não aparecem. */
  contagem(linhas) {
    return Object.fromEntries(ESTADOS.map((e) => [e, linhas.find((c) => c.estado === e)?.n ?? 0]));
  },

  /** Os campos de texto gravados sem espaços à volta (vazio passa a null). */
  limpo(d) {
    return { ...d, descricao: d.descricao?.trim() || null, requerente: d.requerente?.trim() || null, telefone: d.telefone?.trim() || null, prazo: d.prazo ?? null };
  },
};
