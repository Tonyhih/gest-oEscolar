<script setup>
import { computed } from 'vue';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido } from '@/composables/usePedido.js';
import { resumoCurto } from '@/util/direccaoTurma.js';

// Cartão de uma turma dirigida, com o essencial do painel (Início e escolha da turma):
// estado do trimestre, faltas por justificar e alunos em risco. Abre o painel da turma.
const props = defineProps({ turma: { type: Object, required: true } });
const painel = usePedido(() => recursoTurmas.direccao(props.turma.id));
const itens = computed(() => resumoCurto(painel.dados.value));
const ICONES = { ok: '✓', aviso: '!', perigo: '!', neutro: '·' };
</script>

<template>
  <RouterLink class="cartao-dt" :to="{ name: 'direccao-turma', query: { turma: turma.id } }" :data-direccao-turma="turma.designacao">
    <span class="d-flex justify-content-between align-items-start gap-2">
      <span class="fw-bold fs-5">{{ turma.designacao }}</span>
      <span class="abrir small fw-semibold">Abrir →</span>
    </span>
    <span class="d-block text-body-secondary small mb-2">{{ turma.totalAlunos }} alunos</span>
    <span v-if="painel.carregando.value && !painel.dados.value" class="d-block small text-body-secondary">A carregar…</span>
    <span v-else-if="painel.erro.value" class="d-block small text-danger">{{ painel.erro.value.message }}</span>
    <ul v-else class="list-unstyled mb-0 small">
      <li v-for="i in itens" :key="i.texto" class="item" :class="`nivel-${i.nivel}`">
        <span class="sinal" aria-hidden="true">{{ ICONES[i.nivel] }}</span>{{ i.texto }}
      </li>
    </ul>
  </RouterLink>
</template>

<style scoped>
.cartao-dt {
  display: block; height: 100%; padding: 1rem 1.1rem; border: 1px solid var(--ge-borda); border-radius: 0.9rem;
  background: var(--bs-body-bg); color: inherit; text-decoration: none; box-shadow: 0 1px 2px rgb(0 0 0 / 4%);
  transition: border-color 0.15s, box-shadow 0.15s, transform 0.15s;
}
.cartao-dt:hover, .cartao-dt:focus-visible { border-color: var(--ge-azul); box-shadow: 0 6px 18px rgb(0 0 0 / 8%); transform: translateY(-1px); }
.abrir { color: var(--bs-primary); white-space: nowrap; }
.item { display: flex; align-items: baseline; gap: 0.45rem; padding: 0.12rem 0; }
.sinal {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 1.1rem; height: 1.1rem;
  border-radius: 50%; font-size: 0.7rem; font-weight: 800; transform: translateY(0.1rem);
}
.nivel-ok .sinal { background: var(--bs-success-bg-subtle); color: var(--bs-success-text-emphasis); }
.nivel-aviso .sinal { background: var(--bs-warning-bg-subtle); color: var(--bs-warning-text-emphasis); }
.nivel-perigo .sinal { background: var(--bs-danger-bg-subtle); color: var(--bs-danger-text-emphasis); }
.nivel-perigo { color: var(--bs-danger-text-emphasis); font-weight: 600; }
.nivel-neutro .sinal { background: var(--bs-secondary-bg); color: var(--bs-secondary-color); }
</style>
