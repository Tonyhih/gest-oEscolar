// Entrada própria da administração da plataforma (#/plataforma/entrar). Este aparelho lembra se a última conta
// entrou por ela, para a sessão terminada, o bloqueio e o «Sair» voltarem para lá e não para o ecrã da escola.
// Só guarda um sim ou não: nem a conta nem o email.
const CHAVE = 'pjschool:entrada-plataforma';

export function lembrarEntradaPlataforma(sim, armazenamento = globalThis.localStorage) {
  try {
    if (sim) armazenamento.setItem(CHAVE, '1');
    else armazenamento.removeItem(CHAVE);
  } catch { /* sem armazenamento: volta ao ecrã da escola */ }
}

export function entradaPlataformaLembrada(armazenamento = globalThis.localStorage) {
  try { return armazenamento.getItem(CHAVE) === '1'; } catch { return false; }
}

/**
 * Para onde vai um pedido do ecrã de entrada. Os regressos da aplicação (sessão terminada, «Sair», bloqueio,
 * página que pedia sessão) levam à entrada da administração quando foi ela a última a entrar neste aparelho. O
 * «Entrar» da página pública (sem estes parâmetros) abre sempre o ecrã da escola.
 */
export function entradaDoRegresso(para, lembrada) {
  if (para.name !== 'entrar' || !lembrada) return true;
  const { passo, expirou, bloqueio, r } = para.query;
  return passo || expirou || bloqueio || r ? { name: 'entrar-plataforma', query: para.query } : true;
}

/** Os motores de busca não indexam as páginas com meta.semIndexar. */
export function marcarIndexacao(doc, semIndexar) {
  let meta = doc.querySelector('meta[name="robots"][data-rota]');
  if (!semIndexar) { meta?.remove(); return; }
  if (!meta) {
    meta = doc.createElement('meta');
    meta.setAttribute('name', 'robots');
    meta.setAttribute('data-rota', '');
    doc.head.appendChild(meta);
  }
  meta.setAttribute('content', 'noindex, nofollow');
}
