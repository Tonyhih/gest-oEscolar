<script setup>
import { useRouter } from 'vue-router';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import AvisosPortal from '@/components/AvisosPortal.vue';

// Avisos do portal: notas publicadas, faltas, faltas vermelhas, propinas e recibos. «Ver» abre a página certa.
const { portal, r } = useDadosPortal();
portal.carregarAvisos();
const router = useRouter();
const PAGINAS = { notas: 'portal-notas', faltas: 'portal-faltas', propinas: 'portal-propinas' };
const abrir = (separador) => router.push({ name: PAGINAS[separador] ?? 'portal' });
</script>

<template>
  <AvisosPortal :aluno="r.aluno.id" @abrir="abrir" />
</template>
