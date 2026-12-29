<script setup>
import { professores } from '@/api/recursos/academico.js';
import { usePedido } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import SemanaHorario from '@/components/SemanaHorario.vue';

// O horário do próprio professor (RF120), em todas as turmas, tal como a escola o publicou.
const { dados, carregando, erro, executar } = usePedido(() => professores.horario());
</script>

<template>
  <h1 class="h4 mb-0">O meu horário</h1>
  <p class="text-body-secondary small mb-3">{{ dados?.anoLectivo ? `Ano lectivo ${dados.anoLectivo}` : '' }}</p>
  <EstadoPedido :carregando="carregando && !dados" :erro="erro" :vazio="!dados?.horario"
                texto-vazio="Ainda não tem aulas no horário. Quando a escola publicar o horário, aparece aqui." @repetir="executar()">
    <SemanaHorario :horario="dados.horario" />
  </EstadoPedido>
</template>
