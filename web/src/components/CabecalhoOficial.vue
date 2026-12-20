<script setup>
import { useAutenticacao } from '@/stores/autenticacao.js';
import insignia from '@/assets/insignia.png';

// Cabeçalho oficial das pautas, só na impressão: insígnia, República, Ministério, escola e título,
// como nos documentos em PDF. No ecrã não aparece (a página já tem o seu título).
defineProps({
  titulo: { type: String, required: true },
  /** Pares [rótulo, valor] numa linha por baixo do título (turma, trimestre, ano lectivo...). */
  dados: { type: Array, default: () => [] },
});
const auth = useAutenticacao();
</script>

<template>
  <header class="cabecalho-oficial d-none d-print-block">
    <img :src="insignia" alt="Insígnia da República de Angola" width="46" height="40" />
    <p class="mb-0 fw-bold">REPÚBLICA DE ANGOLA</p>
    <p class="mb-0 fw-bold">MINISTÉRIO DA EDUCAÇÃO</p>
    <p v-if="auth.utilizador?.escola?.nome" class="mb-1 fw-bold">{{ auth.utilizador.escola.nome.toUpperCase() }}</p>
    <p class="titulo">{{ titulo }}</p>
    <p v-if="dados.length" class="dados">
      <span v-for="[rotulo, valor] in dados" :key="rotulo"><strong>{{ rotulo }}:</strong> {{ valor || '—' }}</span>
    </p>
  </header>
</template>

<style scoped>
.cabecalho-oficial { text-align: center; margin-bottom: 4mm; font-size: 10pt; color: #000; }
.cabecalho-oficial img { display: block; margin: 0 auto 1mm; }
.titulo { margin: 2mm 0 1mm; font-size: 13pt; font-weight: 800; text-transform: uppercase; }
.dados { display: flex; justify-content: center; gap: 8mm; margin: 0; }
</style>
