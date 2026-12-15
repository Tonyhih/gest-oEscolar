import { reactive } from 'vue';

// Avisos flutuantes (canto inferior direito): confirmações de sucesso que não obrigam a
// procurar a mensagem na página. Desaparecem sozinhos; ficam enquanto o rato estiver por cima.
export const notificacoes = reactive([]);
let proximo = 1;

export function notificar(texto, { tipo = 'sucesso', duracao = 6000 } = {}) {
  if (!texto) return;
  // O mesmo aviso já visível: recomeça a contagem em vez de o repetir
  const igual = notificacoes.find((n) => n.texto === texto);
  if (igual) { clearTimeout(igual.temporizador); igual.restante = igual.duracao; agendar(igual); return; }
  const n = { id: proximo++, texto, tipo, duracao, restante: duracao, inicio: Date.now(), temporizador: null };
  notificacoes.push(n);
  agendar(n);
}

function agendar(n) {
  n.inicio = Date.now();
  n.temporizador = setTimeout(() => fechar(n.id), n.restante);
}

export function pausar(n) {
  clearTimeout(n.temporizador);
  n.restante = Math.max(1500, n.restante - (Date.now() - n.inicio));
}
export const retomar = agendar;

export function fechar(id) {
  const i = notificacoes.findIndex((n) => n.id === id);
  if (i >= 0) {
    clearTimeout(notificacoes[i].temporizador);
    notificacoes.splice(i, 1);
  }
}
