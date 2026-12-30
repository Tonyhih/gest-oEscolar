<script setup>
import { useRouter } from 'vue-router';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import AvisosPortal from '@/components/AvisosPortal.vue';
import ComunicadosPortal from '@/components/ComunicadosPortal.vue';

// Avisos e comunicados do portal. Os avisos (notas, faltas, propinas, recibos) nascem de acontecimentos; os
// comunicados são mensagens escritas pela direcção. «Ver» abre a página certa; os comunicados leem-se aqui mesmo.
const { portal, r } = useDadosPortal();
portal.carregarAvisos();
portal.carregarComunicados();
const router = useRouter();
const PAGINAS = { notas: 'portal-notas', faltas: 'portal-faltas', propinas: 'portal-propinas' };
const abrir = (separador) => router.push({ name: PAGINAS[separador] ?? 'portal' });
</script>

<template>
  <div class="d-flex flex-column gap-3">
    <ComunicadosPortal />
    <AvisosPortal :aluno="r.aluno.id" @abrir="abrir" />
  </div>
</template>
