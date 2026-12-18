// Cliente HTTP único: nenhum componente usa fetch directamente.
// Sem internet: as consultas respondem com a última resposta guardada no aparelho e os registos
// (pagamentos, faltas, matrículas…) ficam numa fila, enviada quando a ligação volta (offline/fila.js).
import * as armazem from '@/offline/armazem.js';
import { marcarComLigacao, marcarSemLigacao } from '@/offline/estado.js';
import { procurarAlunosGuardados } from '@/offline/alternativas.js';

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/+$/, '');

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

/** A store de autenticação regista aqui como obter o token e o que fazer com 401/403 de sessão. */
export function configurarCliente({ token, sessaoInvalida }) {
  obterToken = token;
  aoFalharSessao = sessaoInvalida;
}

function montarUrl(caminho, query) {
  // Na VPS, BASE é relativo (/api/v1, no mesmo endereço do site): resolve-se a partir da página
  const url = new URL(`${BASE}${caminho}`, globalThis.location?.href);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  }
  return url;
}

const semRede = () => new ErroApi('Sem ligação ao servidor. Verifique a internet e tente de novo.', 0, 'SEM_LIGACAO');

async function enviar(caminho, { metodo = 'GET', corpo, query, chaveEnvio } = {}) {
  const cabecalhos = {};
  const token = obterToken();
  if (token) cabecalhos.Authorization = `Bearer ${token}`;
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  if (chaveEnvio) cabecalhos['Idempotency-Key'] = chaveEnvio;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw semRede();
  try {
    const r = await fetch(montarUrl(caminho, query), {
      method: metodo,
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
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
export function descreverEnvio(metodo, caminho) {
  const regras = [
    [/\/pagamentos\/[^/]+\/anular$/, 'Anulação de um pagamento'],
    [/\/pagamentos$/, 'Pagamento'],
    [/^\/matriculas\/importacao$/, 'Importação de uma lista de alunos'],
    [/^\/matriculas\/novas$/, 'Matrícula de um aluno novo'],
    [/^\/matriculas/, 'Matrícula'],
    [/\/faltas/, 'Faltas'],
    [/\/exame$/, 'Notas de exame'],
    [/\/notas/, 'Notas'],
    [/\/descritiva/, 'Avaliação descritiva'],
    [/^\/alunos\/[^/]+\/encarregados$/, 'Encarregados de um aluno'],
    [/^\/alunos$/, 'Novo aluno'],
    [/^\/alunos/, 'Ficha de um aluno'],
    [/^\/encarregados/, 'Encarregado'],
    [/pedidos-documentos|documentos/, 'Pedido de documento'],
    [/^\/financas/, 'Finanças'],
    [/^\/turmas/, 'Turma'],
    [/^\/professores/, 'Professor'],
    [/^\/utilizadores/, 'Utilizador'],
  ];
  const r = regras.find(([re]) => re.test(caminho));
  return r ? r[1] : metodo === 'POST' ? 'Novo registo' : 'Alteração';
}

/** Responde a uma consulta com o que está guardado no aparelho (ou lança o erro de falta de rede). */
async function respostaGuardada(uid, caminho, query) {
  const guardada = await armazem.lerResposta(uid, chaveConsulta(caminho, query)).catch(() => undefined)
    ?? await procurarAlunosGuardados(uid, caminho, query).catch(() => undefined);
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
  if (resposta.status === 401 || erro.codigo === 'TROCAR_PALAVRA_PASSE') aoFalharSessao(erro);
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
    let resposta;
    try {
      resposta = await enviar(caminho, opcoes);
    } catch (e) {
      if (e.codigo === 'SEM_LIGACAO' && uid) return respostaGuardada(uid, caminho, opcoes.query);
      throw e;
    }
    const dados = await (await verificar(resposta)).json();
    if (uid) armazem.guardarResposta(uid, chaveConsulta(caminho, opcoes.query), dados).catch(() => {});
    return dados;
  }
  // Registos: cada envio leva uma chave única, para o servidor nunca o gravar duas vezes
  const chaveEnvio = opcoes.chaveEnvio ?? novaChave();
  let resposta;
  try {
    resposta = await enviar(caminho, { ...opcoes, chaveEnvio });
  } catch (e) {
    if (e.codigo !== 'SEM_LIGACAO' || !uid || opcoes.fila === false || caminho.startsWith('/auth/')) throw e;
    await porNaFila(uid, { metodo, caminho, query: opcoes.query, corpo: opcoes.corpo });
    throw new ErroPendente();
  }
  await verificar(resposta);
  if (resposta.status === 204) return null;
  return resposta.json();
}

let ultimoCriadoEm = 0;

/** Guarda um registo na fila (um registo igual ainda por enviar não se repete). */
async function porNaFila(uid, { metodo, caminho, query: q, corpo: c }) {
  // A fila é enviada por ordem de «criadoEm»: dois registos no mesmo milissegundo (a matrícula e logo o
  // pagamento) não podem empatar, senão o pagamento podia seguir antes da matrícula
  const criadoEm = Math.max(Date.now(), ultimoCriadoEm + 1);
  ultimoCriadoEm = criadoEm;
  // Cópia simples: os dados dos formulários são objectos reactivos do Vue, que o IndexedDB não guarda
  const query = q == null ? null : JSON.parse(JSON.stringify(q));
  const corpo = c == null ? null : JSON.parse(JSON.stringify(c));
  const assinatura = JSON.stringify([metodo, caminho, query ?? null, corpo ?? null]);
  const fila = await armazem.filaDe(uid).catch(() => []);
  if (!fila.some((i) => i.assinatura === assinatura && i.estado !== 'erro')) {
    await armazem.porNaFila({
      id: novaChave(), uid, metodo, caminho, query: query ?? null, corpo: corpo ?? null, assinatura,
      descricao: descreverEnvio(metodo, caminho), criadoEm, estado: 'pendente', erro: null,
    }).catch(() => { throw new ErroApi('Sem internet e não foi possível guardar no telemóvel. Tente de novo com ligação.', 0, 'SEM_LIGACAO'); });
  }
  window.dispatchEvent(new Event('pjschool:fila'));
}

/** Descarrega um ficheiro (por exemplo, a pauta em CSV) com o token de sessão. */
export async function descarregar(caminho, nomeFicheiro, query) {
  const resposta = await verificar(await enviar(caminho, { query }).catch((e) => {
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
