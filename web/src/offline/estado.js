import { getCurrentInstance, onBeforeUnmount, reactive } from 'vue';

/** Estado da ligação e da fila de envios, mostrado no aviso do topo (EstadoLigacao.vue). */
export const ligacao = reactive({
  /** O último pedido falhou por falta de rede */
  semLigacao: typeof navigator !== 'undefined' && navigator.onLine === false,
  /** Data (ms) dos dados guardados mais antigos mostrados desde que a rede caiu */
  dadosDe: null,
  /** Registos por enviar e, desses, os que o servidor recusou */
  pendentes: 0,
  comErro: 0,
  aEnviar: false,
  /** Quantos registos foram enviados na última sincronização (para a mensagem de confirmação) */
  enviados: 0,
  /** Rede lenta: a página mostra dados guardados enquanto a resposta não chega; novosDados: já chegou */
  lenta: false,
  novosDados: false,
  /** Quando a página começou a mostrar dados guardados por a rede estar lenta (ms) */
  lentaDesde: null,
  /** «Actualizar»: sobe para a página se refazer (App.vue) sem recarregar a aplicação */
  refazer: 0,
  /** Depois de «Actualizar», até `recentesAte`, as respostas guardadas desde `recentesDesde` (as que chegaram) servem já */
  recentesDesde: null,
  recentesAte: 0,
  /** A preparar o aparelho (offline/preparar.js): esses pedidos esperam pela rede, não pelos dados guardados */
  aPreparar: false,
});

/** A rede está lenta e a página mostra os dados guardados neste aparelho (de `em`). */
export function marcarRedeLenta(em) {
  if (!ligacao.lenta) ligacao.lentaDesde = Date.now();
  ligacao.lenta = true;
  ligacao.novosDados = false;
  if (em && (!ligacao.dadosDe || em < ligacao.dadosDe)) ligacao.dadosDe = em;
}

/** Mudou de página: o aviso da rede lenta é sobre a página anterior. */
export function esquecerRedeLenta() {
  ligacao.lenta = false;
  ligacao.lentaDesde = null;
  ligacao.novosDados = false;
  if (!ligacao.semLigacao) ligacao.dadosDe = null;
}

// ---------------------------------------------------------------- Alterações por gravar e «Actualizar»

const porGravar = new Set();

/**
 * A página tem alterações que ainda não gravou (`fn` diz se tem): «Actualizar» pergunta antes de refazer a página.
 * Chamado no setup de uma página: deixa de contar quando a página sai.
 */
export function vigiarPorGravar(fn) {
  porGravar.add(fn);
  if (getCurrentInstance()) onBeforeUnmount(() => porGravar.delete(fn));
  return () => porGravar.delete(fn);
}

export const haAlteracoesPorGravar = () => [...porGravar].some((fn) => { try { return Boolean(fn()); } catch { return false; } });

/**
 * «Actualizar» no aviso da rede lenta: refaz a página aberta, sem recarregar a aplicação, com os dados que entretanto
 * chegaram (já guardados no aparelho), sem voltar a esperar pela rede. Com alterações por gravar, pergunta primeiro.
 * @returns {boolean} se refez
 */
export function refazerPagina(confirmar = (m) => globalThis.confirm(m), agora = Date.now()) {
  if (haAlteracoesPorGravar() && !confirmar('Há alterações por gravar nesta página. Actualizar na mesma? As que não gravou perdem-se.')) return false;
  ligacao.recentesDesde = ligacao.lentaDesde ?? agora;
  ligacao.recentesAte = agora + 10_000;
  esquecerRedeLenta();
  ligacao.refazer += 1;
  return true;
}

export function marcarSemLigacao(em) {
  ligacao.semLigacao = true;
  if (em && (!ligacao.dadosDe || em < ligacao.dadosDe)) ligacao.dadosDe = em;
}

export function marcarComLigacao() {
  const voltou = ligacao.semLigacao;
  ligacao.semLigacao = false;
  if (!ligacao.lenta) ligacao.dadosDe = null;
  if (voltou && typeof window !== 'undefined') window.dispatchEvent(new Event('pjschool:ligacao'));
}
