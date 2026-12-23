// Envio da fila com a aplicação fechada (Background Sync: Android, com o Chrome e os browsers baseados nele; o
// iPhone não o permite e aí a fila segue quando a aplicação for aberta). A página guarda o que o service worker
// precisa para enviar (o token desta sessão e o endereço da API) e pede ao browser que o acorde quando houver rede.
import { CHAVE_ENVIO, ETIQUETA_SYNC } from '@/offline/envioFila.js';
import * as armazem from '@/offline/armazem.js';

/** O browser deixa acordar o service worker quando a rede volta? */
export async function temEnvioEmSegundoPlano() {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker?.getRegistration) return null;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
  return reg?.sync ? reg : null;
}

/**
 * Com registos por enviar: guarda o token e o endereço da API para o service worker e regista o envio. Sem service
 * worker (desenvolvimento) ou sem Background Sync (iPhone), não faz nada: a página envia quando estiver aberta.
 * @returns {Promise<boolean>} se ficou registado
 */
export async function pedirEnvioEmSegundoPlano({ uid, token, base }) {
  if (!uid || !token) return false;
  const reg = await temEnvioEmSegundoPlano();
  if (!reg) return false;
  const pendentes = (await armazem.filaDe(uid).catch(() => [])).filter((i) => i.estado !== 'erro');
  if (!pendentes.length) return false;
  await armazem.guardarResposta(uid, CHAVE_ENVIO, { token, base: new URL(base, globalThis.location?.href).href.replace(/\/+$/, '') });
  await reg.sync.register(ETIQUETA_SYNC);
  return true;
}

/**
 * Sem registos por enviar, o service worker já não precisa do token: sai do armazém (só fica no aparelho enquanto
 * houver alguma coisa para enviar).
 */
export async function esquecerEnvioEmSegundoPlano(uid) {
  if (!uid) return;
  const pendentes = (await armazem.filaDe(uid).catch(() => [])).filter((i) => i.estado !== 'erro');
  if (!pendentes.length) await armazem.apagarResposta(uid, CHAVE_ENVIO).catch(() => {});
}

/** O service worker enviou registos com a aplicação fechada (ou noutra janela): a página actualiza o aviso. */
export function ouvirEnvioEmSegundoPlano(aoEnviar) {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.tipo === 'pjschool:fila-enviada') aoEnviar(e.data.enviados ?? 0);
  });
}
