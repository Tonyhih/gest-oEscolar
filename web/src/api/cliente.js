// Cliente HTTP único: nenhum componente usa fetch directamente.
// Sem internet: as consultas respondem com a última resposta guardada no aparelho e os registos
// (pagamentos, faltas, matrículas…) ficam numa fila, enviada quando a ligação volta (offline/fila.js).
import * as armazem from '@/offline/armazem.js';
import { ligacao, marcarComLigacao, marcarRedeLenta, marcarSemLigacao } from '@/offline/estado.js';
import { procurarAlunosGuardados } from '@/offline/alternativas.js';
import { ComandoOffline } from '@/offline/comandos.js';

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/+$/, '');
/** O endereço da API (relativo na VPS): o service worker precisa dele para enviar a fila com a aplicação fechada. */
export const BASE_API = BASE;

export class ErroApi extends Error {
  /**
   * @param {string} mensagem
   * @param {number} estado   código HTTP (0 = sem ligação)
   * @param {string} [codigo] código estável da API (VALIDACAO, REGRA, ...)
   * @param {Array}  [detalhes]
   */
  constructor(mensagem, estado, codigo, detalhes) {
    super(mensagem);
    this.estado = estado;
    this.codigo = codigo;
    this.detalhes = detalhes ?? [];
  }
}

/** Registo guardado no aparelho para enviar mais tarde (não é um erro: a interface mostra-o a verde). */
export class ErroPendente extends ErroApi {
  constructor() {
    super('Sem internet: ficou guardado neste telemóvel e será enviado automaticamente quando a ligação voltar.', 0, 'PENDENTE');
  }
}

let obterToken = () => null;
let aoFalharSessao = () => {};
let esperarPeloPin = () => null;

/**
 * A store de autenticação regista aqui como obter o token, o que fazer com um 401 de sessão e, com o PIN pedido, a
 * promessa que se cumpre quando ele deixa de o estar (null se não estiver pedido).
 */
export function configurarCliente({ token, sessaoInvalida, pinPedido = () => null }) {
  obterToken = token;
  aoFalharSessao = sessaoInvalida;
  esperarPeloPin = pinPedido;
}

/** A única consulta que não espera pelo PIN: confirma a sessão e dá o nome e o perfil que o ecrã do PIN mostra. */
const SEM_ESPERAR_PELO_PIN = '/auth/eu';

function montarUrl(caminho, query) {
  // Na VPS, BASE é relativo (/api/v1, no mesmo endereço do site): resolve-se a partir da página
  const url = new URL(`${BASE}${caminho}`, globalThis.location?.href);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  }
  return url;
}

const semRede = () => new ErroApi('Sem ligação ao servidor. Verifique a internet e tente de novo.', 0, 'SEM_LIGACAO');

/**
 * Quanto se espera pela rede (ms). Rede lenta ou «ligada sem dados» (comum com o saldo a zero): com dados guardados
 * neste aparelho, a página mostra-os ao fim de `guardado` e a resposta, quando chegar, fica guardada para a próxima
 * vez. Sem nada guardado, espera-se até `consulta`. Um registo que não tem resposta em `registo` fica na fila, com a
 * mesma chave de envio: se afinal chegou ao servidor, o reenvio não o grava outra vez.
 */
export const ESPERA = { guardado: 5000, consulta: 30000, registo: 60000, grande: 180000 };

/**
 * Um registo maior do que isto (a lista de utilizadores em Excel, o logótipo) não fica na fila sem rede: enviado de novo
 * a cada tentativa gastava o saldo da pessoa. Tem mais tempo para chegar e, sem rede, a pessoa é avisada logo.
 */
export const LIMITE_FILA = 200 * 1024;

/**
 * Dinheiro: com a rede só lenta, estas consultas esperam pela resposta em vez de mostrarem os dados guardados (uma
 * propina já paga não pode aparecer como em dívida a quem está a receber um pagamento). Sem rede nenhuma, continuam a
 * mostrar o que está guardado, com o aviso «Sem internet» e a data desses dados.
 */
export const SEMPRE_ACTUAIS = [/^\/financas(\/|$)/, /^\/alunos\/[^/]+\/financas$/];

/** fetch com limite de tempo (o AbortController falta no Chrome < 66 e no iOS < 12.1: aí só se deixa de esperar). */
async function comLimite(url, opcoes, limite) {
  const controlo = typeof AbortController === 'function' ? new AbortController() : null;
  let temporizador;
  const tempo = new Promise((_, falha) => {
    temporizador = setTimeout(() => { controlo?.abort(); falha(new Error('Tempo esgotado')); }, limite);
  });
  try {
    return await Promise.race([fetch(url, { ...opcoes, signal: controlo?.signal }), tempo]);
  } finally {
    clearTimeout(temporizador);
  }
}

async function enviar(caminho, { metodo = 'GET', corpo, query, chaveEnvio } = {}) {
  const cabecalhos = {};
  const token = obterToken();
  if (token) cabecalhos.Authorization = `Bearer ${token}`;
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  if (chaveEnvio) cabecalhos['Idempotency-Key'] = chaveEnvio;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw semRede();
  const texto = corpo === undefined ? undefined : JSON.stringify(corpo);
  let limite = ESPERA.consulta;
  if (metodo !== 'GET') limite = texto && texto.length > LIMITE_FILA ? ESPERA.grande : ESPERA.registo;
  try {
    const r = await comLimite(montarUrl(caminho, query), { method: metodo, headers: cabecalhos, body: texto }, limite);
    marcarComLigacao();
    return r;
  } catch {
    throw semRede();
  }
}

// «Sair» sem rede: guarda-se só o identificador da sessão (jti), que não serve para entrar, e é
// enviado quando a ligação voltar. O token em si é apagado do telemóvel logo ao sair.
const SAIDAS = 'pjschool.saidas-pendentes';
const lerSaidas = () => { try { return JSON.parse(localStorage.getItem(SAIDAS)) ?? []; } catch { return []; } };
const gravarSaidas = (l) => (l.length ? localStorage.setItem(SAIDAS, JSON.stringify(l)) : localStorage.removeItem(SAIDAS));

function jtiDoToken(token) {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).jti ?? null;
  } catch {
    return null;
  }
}

/** Envia um pedido de saída; devolve false se não houve ligação ao servidor. */
async function pedirSaida(caminho, { token, jti }) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    await fetch(montarUrl(caminho), {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : { 'Content-Type': 'application/json' },
      body: token ? undefined : JSON.stringify({ jti }),
    });
    return true; // 204, ou 401 se a sessão já tinha expirado: em ambos os casos já não vale
  } catch {
    return false;
  }
}

/** «Sair»: termina a sessão no servidor; sem rede, guarda o jti para quando a ligação voltar. */
export async function terminarSessao(token) {
  if (!token || (await pedirSaida('/auth/sair', { token }))) return;
  const jti = jtiDoToken(token);
  if (jti) gravarSaidas([...lerSaidas().filter((x) => x !== jti), jti].slice(-20));
}

/** Envia as saídas feitas sem rede (no arranque e quando a ligação volta). */
export async function enviarSaidasPendentes() {
  const pendentes = lerSaidas();
  if (!pendentes.length) return;
  const falharam = [];
  for (const jti of pendentes) if (!(await pedirSaida('/auth/sair-pendente', { jti }))) falharam.push(jti);
  gravarSaidas(falharam);
}

/** Utilizador da sessão, lido do token (só para separar os dados guardados de cada conta). */
export function utilizadorDoToken(token = obterToken()) {
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b64)).sub ?? null;
  } catch {
    return null;
  }
}

/** Chave de uma consulta guardada: caminho e parâmetros por ordem alfabética. */
export function chaveConsulta(caminho, query) {
  const p = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return p.length ? `${caminho}?${p.join('&')}` : caminho;
}

const novaChave = () => (globalThis.crypto?.randomUUID?.()
  ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);

/** Nome do registo na lista «por enviar». */
export const descreverEnvio = (metodo, caminho) => ComandoOffline.descrever(metodo, caminho);

/** O que está guardado no aparelho para esta consulta (a própria resposta, ou alunos de listas guardadas). */
const lerGuardada = async (uid, caminho, query) => await armazem.lerResposta(uid, chaveConsulta(caminho, query)).catch(() => undefined)
  ?? await procurarAlunosGuardados(uid, caminho, query).catch(() => undefined);

/** Responde a uma consulta com o que está guardado no aparelho (ou lança o erro de falta de rede). */
async function respostaGuardada(uid, caminho, query) {
  const guardada = await lerGuardada(uid, caminho, query);
  if (!guardada) {
    throw new ErroApi('Sem internet, e esta página ainda não foi aberta neste telemóvel com internet.', 0, 'SEM_LIGACAO');
  }
  marcarSemLigacao(guardada.em);
  return guardada.dados;
}

async function verificar(resposta) {
  if (resposta.ok) return resposta;
  const dados = await resposta.json().catch(() => ({}));
  const erro = new ErroApi(dados.mensagem ?? 'Erro inesperado.', resposta.status, dados.codigo, dados.detalhes);
  if (resposta.status === 401) aoFalharSessao(erro);
  throw erro;
}

/**
 * Pedido JSON. Devolve o corpo da resposta (ou null para 204).
 * Opções: metodo, corpo, query; fila: false para não guardar um registo sem rede; chaveEnvio (reenvio da fila).
 */
export async function pedido(caminho, opcoes = {}) {
  const metodo = opcoes.metodo ?? 'GET';
  const uid = utilizadorDoToken();
  if (metodo === 'GET') {
    // Com o PIN pedido não se consulta nada, nem na API nem no que está guardado no aparelho: fica à espera do PIN
    const pin = caminho === SEM_ESPERAR_PELO_PIN ? null : esperarPeloPin();
    if (pin) {
      await pin;
      if (utilizadorDoToken() !== uid) throw new ErroApi('A sessão terminou. Entre de novo.', 401, 'SESSAO_TERMINADA');
    }
    const rede = enviar(caminho, opcoes).then(verificar).then((r) => r.json()).then((dados) => {
      if (uid) armazem.guardarResposta(uid, chaveConsulta(caminho, opcoes.query), dados).catch(() => {});
      return dados;
    });
    const semRedeOuGuardada = (e) => {
      if (e.codigo === 'SEM_LIGACAO' && uid) return respostaGuardada(uid, caminho, opcoes.query);
      throw e;
    };
    // Rede lenta: com dados guardados, a página não fica à espera (a preparação do aparelho espera sempre)
    if (!uid || ligacao.aPreparar || SEMPRE_ACTUAIS.some((re) => re.test(caminho))) return rede.catch(semRedeOuGuardada);
    // Acabou de tocar em «Actualizar»: a resposta que chegou entretanto já está guardada e serve sem esperar
    if (ligacao.recentesAte > Date.now()) {
      const recente = await lerGuardada(uid, caminho, opcoes.query);
      if (recente && recente.em >= ligacao.recentesDesde) { rede.catch(() => {}); return recente.dados; }
    }
    // A rede já se mostrou lenta nesta página: os pedidos seguintes (por exemplo, as turmas depois dos anos lectivos)
    // não voltam a esperar 5 segundos cada um
    if (ligacao.lenta) {
      const ja = await lerGuardada(uid, caminho, opcoes.query);
      if (ja) {
        marcarRedeLenta(ja.em);
        rede.then(() => { if (ligacao.lenta) ligacao.novosDados = true; }, () => {});
        return ja.dados;
      }
    }
    let temporizador;
    const LENTA = Symbol('lenta');
    const primeiro = await Promise.race([
      rede.then((dados) => ({ dados }), (erro) => ({ erro })),
      new Promise((ok) => { temporizador = setTimeout(() => ok(LENTA), ESPERA.guardado); }),
    ]);
    clearTimeout(temporizador);
    if (primeiro !== LENTA) return primeiro.erro ? semRedeOuGuardada(primeiro.erro) : primeiro.dados;
    const guardada = await lerGuardada(uid, caminho, opcoes.query);
    if (!guardada) return rede.catch(semRedeOuGuardada);
    marcarRedeLenta(guardada.em);
    // A resposta continua a caminho: quando chegar fica guardada, e o aviso oferece «Actualizar»
    rede.then(() => { if (ligacao.lenta) ligacao.novosDados = true; }, () => {});
    return guardada.dados;
  }
  // Registos: cada envio leva uma chave única, para o servidor nunca o gravar duas vezes
  const chaveEnvio = opcoes.chaveEnvio ?? novaChave();
  let resposta;
  try {
    resposta = await enviar(caminho, { ...opcoes, chaveEnvio });
  } catch (e) {
    if (e.codigo !== 'SEM_LIGACAO' || !uid || opcoes.fila === false || caminho.startsWith('/auth/')) throw e;
    if (opcoes.corpo !== undefined && JSON.stringify(opcoes.corpo).length > LIMITE_FILA) {
      throw new ErroApi('Este envio é grande e precisa de uma ligação estável: não ficou guardado para depois. Tente de novo com boa rede.', 0, 'SEM_LIGACAO');
    }
    // A mesma chave: se o pedido chegou ao servidor e só a resposta se perdeu, o reenvio não o grava outra vez
    await porNaFila(uid, { id: chaveEnvio, metodo, caminho, query: opcoes.query, corpo: opcoes.corpo });
    throw new ErroPendente();
  }
  await verificar(resposta);
  if (resposta.status === 204) return null;
  return resposta.json();
}

let ultimoCriadoEm = 0;

/** Guarda um registo na fila (um registo igual ainda por enviar não se repete). */
async function porNaFila(uid, { id, metodo, caminho, query: q, corpo: c }) {
  // A fila é enviada por ordem de «criadoEm»: dois registos no mesmo milissegundo (a matrícula e logo o
  // pagamento) não podem empatar, senão o pagamento podia seguir antes da matrícula
  const criadoEm = Math.max(Date.now(), ultimoCriadoEm + 1);
  ultimoCriadoEm = criadoEm;
  const comando = ComandoOffline.novo({ id: id ?? novaChave(), uid, metodo, caminho, query: q, corpo: c, criadoEm });
  const fila = [];
  for (const antigo of await armazem.filaDe(uid).catch(() => [])) {
    if (antigo.id !== comando.chave && comando.substitui(ComandoOffline.doRegisto(antigo))) await armazem.tirarDaFila(antigo.id).catch(() => {});
    else fila.push(antigo);
  }
  if (!fila.some((i) => i.assinatura === comando.assinatura && i.estado !== 'erro')) {
    await armazem.porNaFila(comando.paraRegisto())
      .catch(() => { throw new ErroApi('Sem internet e não foi possível guardar no telemóvel. Tente de novo com ligação.', 0, 'SEM_LIGACAO'); });
  }
  window.dispatchEvent(new Event('pjschool:fila'));
}

/**
 * Descarrega um ficheiro (por exemplo, a pauta em CSV) com o token de sessão. Com `corpo`, o pedido é um POST: serve para o
 * que fica registado por ter saído, como o original de uma factura. Nunca vai para a fila nem se repete sozinho.
 */
export async function descarregar(caminho, nomeFicheiro, query, corpo) {
  const resposta = await verificar(await enviar(caminho, { query, ...(corpo ? { metodo: 'POST', corpo } : {}) }).catch((e) => {
    if (e.codigo === 'SEM_LIGACAO') throw new ErroApi('Os documentos em PDF precisam de internet. Tente de novo quando houver ligação.', 0, 'SEM_LIGACAO');
    throw e;
  }));
  const url = URL.createObjectURL(await resposta.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: nomeFicheiro });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  get: (c, query) => pedido(c, { query }),
  post: (c, corpo, query, opcoes) => pedido(c, { ...opcoes, metodo: 'POST', corpo: corpo ?? {}, query }),
  put: (c, corpo, query, opcoes) => pedido(c, { ...opcoes, metodo: 'PUT', corpo, query }),
  patch: (c, corpo, opcoes) => pedido(c, { ...opcoes, metodo: 'PATCH', corpo }),
  // Apagar nunca fica na fila sem rede: quem apaga precisa de saber já se foi apagado ou porque não foi
  delete: (c, opcoes) => pedido(c, { fila: false, ...opcoes, metodo: 'DELETE' }),
};
