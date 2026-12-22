<script setup>
import { useRoute } from 'vue-router';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido } from '@/composables/usePedido.js';
import RankingTurma from '@/components/RankingTurma.vue';

// Ranking completo da turma, a partir do botão «Ver ranking completo» da página da turma.
const props = defineProps({ id: { type: String, required: true } });
const route = useRoute();
const inicial = [1, 2, 3].includes(Number(route.query.trimestre)) ? Number(route.query.trimestre) : null;
const turma = usePedido(() => recursoTurmas.obter(props.id));
</script>

<template>
  <RouterLink :to="{ name: 'turma', params: { id } }" class="small">&larr; {{ turma.dados.value?.designacao ?? 'Turma' }}</RouterLink>
  <h1 class="h4 my-2">Ranking</h1>
  <p class="text-body-secondary">Os alunos ordenados pela média das MT de todas as disciplinas no trimestre. Empates ficam na mesma posição.</p>
  <RankingTurma :turma="id" :trimestre-inicial="inicial" completo />
</template>
