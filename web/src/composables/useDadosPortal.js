import { computed } from 'vue';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { usePortal } from '@/stores/portal.js';
import { primeiroNome } from '@/util/portal.js';

/**
 * O que as páginas do portal usam: o resumo do educando escolhido, se quem lê é o aluno,
 * e o «leitor» para os textos na primeira pessoa (aluno) ou sobre o educando (encarregado).
 */
export function useDadosPortal() {
  const auth = useAutenticacao();
  const portal = usePortal();
  const ehAluno = computed(() => auth.perfil === 'aluno');
  const r = computed(() => portal.resumo);
  const leitor = computed(() => ({ aluno: ehAluno.value, nome: r.value ? primeiroNome(r.value.aluno.nome) : '' }));
  const negativa = (v) => v !== null && v !== undefined && !!r.value?.matricula && v < r.value.matricula.notaMinimaAprovacao;
  return { portal, r, ehAluno, leitor, negativa };
}
