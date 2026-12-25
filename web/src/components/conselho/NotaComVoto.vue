<script setup>
import { nota1 } from '@/util/formatar.js';

// Uma nota da mini-pauta: a do professor e, por baixo, a que ficou com o voto do conselho (se o voto a mudou).
defineProps({ nota: { type: Number, default: null }, comVoto: { type: Number, default: null }, minima: { type: Number, default: 10 } });
</script>

<template>
  <span class="nota-lida" :class="{ negativa: nota !== null && nota < minima, vazio: nota === null }">{{ nota1(nota) }}</span>
  <span v-if="comVoto !== null" class="com-voto"><span class="visually-hidden">com o voto: </span>{{ nota1(comVoto) }}</span>
</template>

<style scoped>
.nota-lida { line-height: 1.6rem !important; }
.com-voto {
  display: block; margin-top: 0.15rem; border-radius: 0.4rem; text-align: center; font-weight: 700; font-size: var(--ge-fs-14);
  background: var(--bs-primary-bg-subtle); color: var(--bs-primary-text-emphasis);
}
</style>
