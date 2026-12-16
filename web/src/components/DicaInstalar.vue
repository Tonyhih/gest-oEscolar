<script setup>
import { useInstalar } from '@/composables/useInstalar.js';

// Convite para pôr o PJschool no ecrã inicial do telemóvel, como uma aplicação.
// `tu`: para o aluno, o texto trata-o por «tu».
defineProps({ tu: { type: Boolean, default: false } });
const { podeInstalar, instalada, instalar, sistema } = useInstalar();
</script>

<template>
  <div v-if="!instalada" class="dica-instalar">
    <strong class="d-block mb-1">{{ tu ? 'Tem o portal no teu telemóvel' : 'Tenha o portal no seu telemóvel' }}</strong>
    <template v-if="podeInstalar">
      <p class="small mb-2">{{ tu ? 'Instala o PJschool no ecrã inicial e abre-o como uma aplicação.' : 'Instale o PJschool no ecrã inicial e abra-o como uma aplicação.' }}</p>
      <button type="button" class="btn btn-sm btn-outline-primary" @click="instalar">Instalar a aplicação</button>
    </template>
    <p v-else-if="sistema === 'ios'" class="small mb-0">
      No Safari, {{ tu ? 'toca' : 'toque' }} em <strong>Partilhar</strong> e depois em <strong>Adicionar ao ecrã principal</strong>.
    </p>
    <p v-else-if="sistema === 'android'" class="small mb-0">
      No Chrome, {{ tu ? 'toca' : 'toque' }} no menu <strong>⋮</strong> e depois em <strong>Adicionar ao ecrã principal</strong> (ou <strong>Instalar aplicação</strong>).
    </p>
    <p v-else class="small mb-0">
      {{ tu ? 'Guarda esta página nos favoritos, ou abre-a no telemóvel e adiciona-a ao ecrã principal.'
        : 'Guarde esta página nos favoritos, ou abra-a no telemóvel e adicione-a ao ecrã principal.' }}
    </p>
  </div>
</template>

<style scoped>
.dica-instalar { padding: 0.85rem 1rem; border-radius: 0.75rem; background: #eef3fa; border: 1px solid #d5e0ef; }
</style>
