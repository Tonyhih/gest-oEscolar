// Armazém NESTE aparelho (IndexedDB) para o modo sem internet:
//  - respostas: a última resposta de cada consulta à API (turmas, alunos, pautas…), por utilizador;
//  - fila: os registos feitos sem rede (pagamentos, faltas, matrículas…), enviados quando a ligação volta.
// Tudo fica separado por utilizador e é apagado quando ele toca em «Sair».

const NOME = 'pjschool-offline';
const VERSAO = 1;
let ligacao;

function abrir() {
  if (!ligacao) {
    ligacao = new Promise((ok, falha) => {
      if (typeof indexedDB === 'undefined') { falha(new Error('Sem IndexedDB')); return; }
      const r = indexedDB.open(NOME, VERSAO);
      r.onupgradeneeded = () => {
        const bd = r.result;
        bd.createObjectStore('respostas', { keyPath: 'chave' }).createIndex('uid', 'uid');
        bd.createObjectStore('fila', { keyPath: 'id' }).createIndex('uid', 'uid');
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => falha(r.error);
    });
    ligacao.catch(() => { ligacao = undefined; });
  }
  return ligacao;
}

/** Uma operação numa loja; `fn` recebe a loja e devolve o pedido IndexedDB cujo resultado interessa. */
async function operar(loja, modo, fn) {
  const bd = await abrir();
  return new Promise((ok, falha) => {
    const t = bd.transaction(loja, modo);
    let resultado;
    const pedido = fn(t.objectStore(loja));
    if (pedido) pedido.onsuccess = () => { resultado = pedido.result; };
    t.oncomplete = () => ok(resultado);
    t.onerror = () => falha(t.error);
    t.onabort = () => falha(t.error);
  });
}

const doUtilizador = (loja, uid) => operar(loja, 'readonly', (s) => s.index('uid').getAll(uid));

// ---------------------------------------------------------------- Respostas guardadas

export async function guardarResposta(uid, url, dados) {
  await operar('respostas', 'readwrite', (s) => s.put({ chave: `${uid}|${url}`, uid, url, dados, em: Date.now() }));
}

/** @returns {Promise<{ dados: any, em: number } | undefined>} */
export async function lerResposta(uid, url) {
  return operar('respostas', 'readonly', (s) => s.get(`${uid}|${url}`));
}

// O registo com o que o service worker precisa para enviar a fila (offline/segundoPlano.js) não é uma resposta
export const respostasDe = async (uid) => (await doUtilizador('respostas', uid)).filter((r) => r.url !== '__envio__');

// ---------------------------------------------------------------- Fila de envios

export async function apagarResposta(uid, url) { await operar('respostas', 'readwrite', (s) => s.delete(`${uid}|${url}`)); }

export async function porNaFila(item) { await operar('fila', 'readwrite', (s) => s.put(item)); }
export async function tirarDaFila(id) { await operar('fila', 'readwrite', (s) => s.delete(id)); }
/** Registos por enviar de um utilizador, pela ordem em que foram feitos. */
export async function filaDe(uid) {
  return (await doUtilizador('fila', uid)).sort((a, b) => a.criadoEm - b.criadoEm);
}

// ---------------------------------------------------------------- Limpeza

async function apagarDe(loja, filtro) {
  const bd = await abrir();
  await new Promise((ok, falha) => {
    const t = bd.transaction(loja, 'readwrite');
    const s = t.objectStore(loja);
    const r = s.openCursor();
    r.onsuccess = () => {
      const c = r.result;
      if (!c) return;
      if (filtro(c.value)) c.delete();
      c.continue();
    };
    t.oncomplete = () => ok();
    t.onerror = () => falha(t.error);
  });
}

/** «Sair»: apaga tudo o que este utilizador guardou no aparelho. */
export async function apagarUtilizador(uid) {
  await apagarDe('respostas', (v) => v.uid === uid);
  await apagarDe('fila', (v) => v.uid === uid);
}

/** Dados guardados há mais de 30 dias deixam o aparelho (com rede: a preparação volta a guardar os actuais). */
export const VALIDADE_RESPOSTAS = 30 * 24 * 60 * 60 * 1000;

/**
 * Sessão expirada, inválida ou terminada sem «Sair»: os dados consultados (e o token do envio com a aplicação fechada)
 * deixam o aparelho; os registos por enviar ficam, para seguirem quando a pessoa voltar a entrar.
 */
export async function apagarRespostasDe(uid) {
  await apagarDe('respostas', (v) => v.uid === uid);
}

/** Ao abrir a aplicação, com ou sem sessão e com ou sem rede: nada consultado há mais de 30 dias fica no aparelho. */
export async function apagarRespostasAntigasDeTodos(agora = Date.now()) {
  await apagarDe('respostas', (v) => !(v.em >= agora - VALIDADE_RESPOSTAS));
}

/** Entrou outra pessoa neste aparelho: os dados consultados pelas outras contas deixam de ficar guardados. */
export async function apagarRespostasDosOutros(uid) {
  await apagarDe('respostas', (v) => v.uid !== uid);
}
