// Envio dos registos feitos sem internet, pela ordem em que foram feitos, quando a ligação volta.
import { pedido, utilizadorDoToken } from '@/api/cliente.js';
import * as armazem from '@/offline/armazem.js';
import { ligacao } from '@/offline/estado.js';
import { ComandoOffline } from '@/offline/comandos.js';
import { esquecerEnvioEmSegundoPlano } from '@/offline/segundoPlano.js';

let aCorrer = null;

/** Actualiza os números do aviso (por enviar / recusados). */
export async function contarFila() {
  const uid = utilizadorDoToken();
  const fila = uid ? await armazem.filaDe(uid).catch(() => []) : [];
  ligacao.pendentes = fila.length;
  ligacao.comErro = fila.filter((i) => i.estado === 'erro').length;
  return fila;
}

/**
 * Envia a fila. Pára sem rede, com a sessão expirada (401) ou com o servidor em baixo (5xx), e tenta
 * mais tarde. Um registo recusado (por exemplo, a turma ficou cheia) fica marcado com o motivo, para
 * a pessoa o ver e decidir; os seguintes continuam a ser enviados.
 */
export function sincronizar() {
  if (!aCorrer) aCorrer = correr().finally(() => { aCorrer = null; });
  return aCorrer;
}

async function correr() {
  const fila = (await contarFila()).filter((i) => i.estado !== 'erro');
  if (!fila.length) return 0;
  ligacao.aEnviar = true;
  let enviados = 0;
  try {
    for (const item of fila) {
      const comando = ComandoOffline.doRegisto(item);
      try {
        await pedido(comando.caminho, comando.opcoesDeEnvio());
        await armazem.tirarDaFila(comando.chave);
        enviados += 1;
      } catch (e) {
        // Cada registo decide (Command, F4.4): tentar mais tarde pára a fila; recusado fica marcado e a fila continua
        if (comando.reagirA(e) === 'mais_tarde') break;
        await armazem.porNaFila(comando.recusar(e).paraRegisto());
      }
    }
  } finally {
    ligacao.aEnviar = false;
    await contarFila();
    await esquecerEnvioEmSegundoPlano(utilizadorDoToken());
    if (enviados) {
      ligacao.enviados = enviados;
      window.dispatchEvent(new CustomEvent('pjschool:sincronizado', { detail: { enviados } }));
    }
  }
  return enviados;
}

/** Volta a pôr na fila um registo recusado (depois de a pessoa corrigir o que faltava, por exemplo). */
export async function tentarDeNovo(item) {
  await armazem.porNaFila(ComandoOffline.doRegisto(item).porEnviar().paraRegisto());
  await contarFila();
  return sincronizar();
}

/**
 * Grava por cima um registo recusado por conflito de versão (F0.10): volta a enviá-lo sem a versão, e o servidor
 * aceita-o como antes. Só a pessoa decide isto, depois de ver que outra pessoa gravou as mesmas notas.
 */
export function gravarPorCima(item) {
  return tentarDeNovo(ComandoOffline.doRegisto(item).semVersao().paraRegisto());
}

export async function descartar(item) {
  await armazem.tirarDaFila(item.id);
  await contarFila();
  await esquecerEnvioEmSegundoPlano(item.uid);
}

/**
 * Quanto esperar antes da próxima tentativa automática, depois de `falhas` tentativas seguidas sem enviar tudo: 30 s,
 * 1 min, 2 min, 4 min… até 15 min. Com rede fraca, não se gasta o saldo a enviar o mesmo de 30 em 30 segundos.
 */
export const esperaDepoisDe = (falhas) => Math.min(30_000 * 2 ** Math.max(0, falhas - 1), 15 * 60_000);

/**
 * Liga o envio automático: ao abrir a aplicação, quando a rede volta (logo, sem esperar) e depois de cada falha a
 * intervalos cada vez maiores (esperaDepoisDe). «Enviar agora» no aviso envia sempre.
 */
export function ligarSincronizacao() {
  let falhas = 0;
  let proxima = 0;
  const tentar = async () => {
    if (navigator.onLine === false) return;
    await sincronizar().catch(() => {});
    if (ligacao.pendentes > ligacao.comErro) { falhas += 1; proxima = Date.now() + esperaDepoisDe(falhas); }
    else { falhas = 0; proxima = 0; }
  };
  const recomecar = () => { falhas = 0; tentar(); };
  window.addEventListener('online', recomecar);
  window.addEventListener('pjschool:ligacao', recomecar);
  window.addEventListener('pjschool:fila', () => contarFila().catch(() => {}));
  setInterval(() => { if (ligacao.pendentes > ligacao.comErro && Date.now() >= proxima) tentar(); }, 30_000);
  tentar();
}
