<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import VisaoUnica from '@/components/VisaoUnica.vue';

// Mapa geral de uma turma, aberto a partir da página da turma (direcção, secretaria, coordenação e director de turma):
// a visão única com todas as disciplinas, a MT dos três trimestres e a nota final de cada aluno, com PDF.
const props = defineProps({ id: { type: String, required: true } });
const router = useRouter();
const turma = usePedido(() => api.get(`/turmas/${props.id}`));
const t = computed(() => turma.dados.value);
const voltar = () => router.push({ name: 'turma', params: { id: props.id } });
</script>

<template>
  <EstadoPedido :carregando="turma.carregando.value" :erro="turma.erro.value" @repetir="turma.executar()">
    <VisaoUnica v-if="t" :turma="{ id: t.id, designacao: t.designacao }" @voltar="voltar" />
  </EstadoPedido>
</template>
