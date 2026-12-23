// Armazenamento persistente: pede ao browser que não apague os dados do PJschool neste aparelho (a cópia da
// aplicação, as listas guardadas e os registos por enviar) quando o telemóvel precisa de espaço ou o site não é
// usado há algum tempo. O Android costuma aceitar quando a aplicação está instalada no ecrã inicial; o iPhone
// protege as aplicações do ecrã inicial. Sem esta protecção, a fila por enviar pode perder-se.
import { reactive } from 'vue';

/** O estado mostrado em «Disponível sem internet». `persistente` é null quando o browser não suporta o pedido. */
export const armazenamento = reactive({ persistente: null, usadoMB: null, quotaMB: null });

const MB = 1024 * 1024;

/** Lê quanto espaço está a ser usado e se os dados estão protegidos, sem pedir nada. */
export async function lerArmazenamento() {
  const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (s?.persisted) armazenamento.persistente = await s.persisted().catch(() => null);
  if (s?.estimate) {
    const e = await s.estimate().catch(() => null);
    if (e) Object.assign(armazenamento, { usadoMB: Math.round((e.usage ?? 0) / MB * 10) / 10, quotaMB: Math.round((e.quota ?? 0) / MB) });
  }
  return armazenamento;
}

let pedido = null;
/**
 * Pede a protecção (uma vez por arranque, depois de entrar). O browser decide sozinho, sem janela na maior parte
 * dos casos. Devolve true se os dados ficaram protegidos.
 */
export function pedirArmazenamentoPersistente() {
  if (!pedido) {
    pedido = (async () => {
      const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
      if (!s?.persist) { await lerArmazenamento(); return null; }
      const ja = await s.persisted?.().catch(() => false);
      const ok = ja || await s.persist().catch(() => false);
      await lerArmazenamento();
      armazenamento.persistente = ok;
      return ok;
    })().finally(() => { setTimeout(() => { pedido = null; }, 60_000); });
  }
  return pedido;
}
