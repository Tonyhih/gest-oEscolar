<script setup>
import { computed } from 'vue';
import { usePortal } from '@/stores/portal.js';
import ListaComunicados from '@/components/ListaComunicados.vue';

// Comunicados livres da direcção no portal: a escola escreve o texto e escolhe quem o recebe. Ao contrário dos
// avisos automáticos, aqui há quem pede confirmação de leitura. Os dados vêm do portal (stores/portal.js);
// a apresentação é a mesma do início da equipa (ListaComunicados).
const portal = usePortal();
const lista = computed(() => portal.comunicados?.comunicados ?? []);
const marcar = ({ ids, confirmar }) => portal.marcarComunicadosLidos(ids, confirmar);
</script>

<template>
  <ListaComunicados :comunicados="lista" :carregando="portal.carregandoComunicados" @marcar="marcar" />
</template>
