<script setup>
import { portal } from '@/api/recursos/acessos.js';
import { usePedido } from '@/composables/usePedido.js';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import SemanaHorario from '@/components/SemanaHorario.vue';

// O horário da turma do aluno (RF120). A moldura (PortalView) volta a criar a página quando se troca de educando.
const { r } = useDadosPortal();
const { dados, carregando, erro, executar } = usePedido(() => portal.horario(r.value.aluno.id));
</script>

<template>
  <EstadoPedido :carregando="carregando && !dados" :erro="erro" :vazio="!dados?.horario"
                texto-vazio="A escola ainda não publicou o horário desta turma. Quando o publicar, aparece aqui." @repetir="executar()">
    <SemanaHorario :horario="dados.horario" />
  </EstadoPedido>
</template>
