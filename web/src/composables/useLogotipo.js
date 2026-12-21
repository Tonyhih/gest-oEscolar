import { ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { useAutenticacao } from '@/stores/autenticacao.js';

// Logótipo da escola de quem entrou (cartão do Início e cabeçalho das pautas impressas): pede-se uma vez por sessão do
// navegador e fica guardado; quando a direcção o troca na página Dados da escola, actualiza-se logo.
const imagem = ref(null);
let escolaCarregada = null;
const chave = (id) => `pjschool:logotipo:${id}`;

async function carregar(escolaId) {
  if (escolaId === escolaCarregada) return;
  escolaCarregada = escolaId;
  imagem.value = null;
  if (!escolaId) return;
  const guardada = sessionStorage.getItem(chave(escolaId));
  if (guardada !== null) { imagem.value = guardada || null; return; }
  try {
    const r = await api.get('/escola/logotipo');
    if (escolaCarregada !== escolaId) return;
    imagem.value = r?.imagem ?? null;
    sessionStorage.setItem(chave(escolaId), imagem.value ?? '');
  } catch {
    escolaCarregada = null; // sem rede: tenta-se de novo na próxima vez
  }
}

export function useLogotipo() {
  const auth = useAutenticacao();
  watch(() => (auth.autenticado && !auth.trocaPendente ? auth.utilizador?.escola?.id ?? null : null), carregar, { immediate: true });
  /** Depois de enviar ou retirar o logótipo da própria escola. */
  function definir(nova) {
    imagem.value = nova ?? null;
    const id = auth.utilizador?.escola?.id;
    if (id) sessionStorage.setItem(chave(id), nova ?? '');
  }
  return { imagem, definir };
}
