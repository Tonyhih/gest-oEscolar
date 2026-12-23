// Envio da fila sem a aplicação aberta (Background Sync, Android): o service worker corre isto quando a rede volta.
// Este ficheiro não importa nada: o build junta-o ao sw.js (sw-plugin.js). A página usa o mesmo envio em
// offline/fila.js; os dois podem correr ao mesmo tempo, porque cada registo leva a sua chave de envio
// (Idempotency-Key) e o servidor nunca o grava duas vezes.
//
// O que o service worker precisa para enviar (o token da sessão e o endereço da API) fica no armazém do aparelho,
// guardado pela página (offline/segundoPlano.js) com o utilizador: «Sair» apaga-o com o resto.

export const BD_OFFLINE = 'pjschool-offline';
export const CHAVE_ENVIO = '__envio__';
export const ETIQUETA_SYNC = 'pjschool-fila';

function pedidoIdb(r) {
  return new Promise((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
}

/** Abre o armazém do aparelho na versão que tiver (sem o criar nem mudar). */
export function abrirArmazem(idb) {
  return new Promise((ok, falha) => {
    const r = idb.open(BD_OFFLINE);
    r.onupgradeneeded = () => { r.transaction.abort(); }; // não existe: não há nada para enviar
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
}

/** As falhas que não são uma recusa do registo (igual a ComandoOffline): pára e tenta mais tarde. */
export const tentarMaisTarde = (estado, codigo) => estado === 0 || estado === 401 || estado === 429 || estado >= 500
  || codigo === 'EM_CURSO';

/**
 * Envia, pela ordem em que foram feitos, os registos por enviar de cada conta com dados de envio guardados.
 * Pára numa falha de rede, sessão expirada ou servidor em baixo (lança, para o browser voltar a tentar); um
 * registo recusado fica marcado com o motivo e os seguintes continuam.
 * @returns {Promise<number>} quantos foram enviados
 */
export async function enviarFilaGuardada(bd, pedirHttp) {
  if (!bd.objectStoreNames.contains('respostas') || !bd.objectStoreNames.contains('fila')) return 0;
  const ler = (loja, fn) => pedidoIdb(fn(bd.transaction(loja, 'readonly').objectStore(loja)));
  const escrever = (loja, fn) => new Promise((ok, falha) => {
    const t = bd.transaction(loja, 'readwrite');
    fn(t.objectStore(loja));
    t.oncomplete = () => ok();
    t.onerror = () => falha(t.error);
  });

  const envios = (await ler('respostas', (s) => s.getAll())).filter((r) => r.url === CHAVE_ENVIO && r.dados?.token);
  let enviados = 0;
  let maisTarde = false;
  for (const { uid, dados: { token, base } } of envios) {
    let estaFicaParaDepois = false; // só esta conta (outra conta do aparelho pode ter enviado tudo)
    const fila = (await ler('fila', (s) => s.index('uid').getAll(uid)))
      .filter((i) => i.estado !== 'erro').sort((a, b) => a.criadoEm - b.criadoEm);
    for (const item of fila) {
      const url = new URL(`${base}${item.caminho}`);
      for (const [k, v] of Object.entries(item.query ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
      const cabecalhos = { Authorization: `Bearer ${token}`, 'Idempotency-Key': item.id };
      if (item.corpo !== undefined && item.corpo !== null) cabecalhos['Content-Type'] = 'application/json';
      let estado = 0;
      let corpo = {};
      try {
        const r = await pedirHttp(url.href, {
          method: item.metodo, headers: cabecalhos,
          body: item.corpo === undefined || item.corpo === null ? undefined : JSON.stringify(item.corpo),
        });
        estado = r.status;
        if (!r.ok) corpo = await r.json().catch(() => ({}));
      } catch { estado = 0; }
      if (estado >= 200 && estado < 300) {
        await escrever('fila', (s) => s.delete(item.id));
        enviados += 1;
      } else if (estado === 401) {
        // A sessão acabou: o token já não serve e não volta a ser tentado (nem fica no aparelho). Os registos ficam
        // e seguem pela página quando a pessoa voltar a entrar, que guarda o token novo.
        break;
      } else if (tentarMaisTarde(estado, corpo.codigo)) {
        maisTarde = true;
        estaFicaParaDepois = true;
        break;
      } else {
        // Recusado (por exemplo, a turma ficou cheia): fica com o motivo, para a pessoa decidir na aplicação
        await escrever('fila', (s) => s.put({ ...item, estado: 'erro', erro: corpo.mensagem ?? 'O servidor recusou este registo.', codigo: corpo.codigo ?? null }));
      }
    }
    // Tudo enviado (ou recusado): o token desta conta já não é preciso aqui
    if (!estaFicaParaDepois) await escrever('respostas', (s) => s.delete(`${uid}|${CHAVE_ENVIO}`));
  }
  if (maisTarde) throw new Error('Ficaram registos por enviar: o browser volta a tentar.');
  return enviados;
}
