<script setup>
import { ref, useId } from 'vue';
import IconeMenu from '@/components/IconeMenu.vue';

// Barra de filtros que se recolhe: fechada, mostra numa linha o que está escolhido («9.ª A · Matemática · 1.º trimestre»).
const props = defineProps({
  resumo: { type: String, default: '' },
  titulo: { type: String, default: 'Filtro' },
  aberto: { type: Boolean, default: true },
});
const aberta = ref(props.aberto);
const id = useId();
</script>

<template>
  <section class="filtro-recolhivel card shadow-sm mb-3" :aria-label="titulo">
    <button type="button" class="filtro-cabeca" :aria-expanded="aberta" :aria-controls="id" @click="aberta = !aberta">
      <IconeMenu nome="filtro" :tamanho="16" />
      <span class="filtro-titulo">{{ titulo }}</span>
      <span v-if="resumo" class="filtro-resumo">{{ resumo }}</span>
      <span class="filtro-seta" aria-hidden="true">{{ aberta ? 'Fechar' : 'Mudar' }}</span>
    </button>
    <div v-show="aberta" :id="id" class="card-body pt-2">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.filtro-cabeca {
  display: flex; align-items: center; gap: 0.5rem; width: 100%; min-height: 48px; padding: 0.5rem 1rem;
  border: 0; background: var(--ge-cabecalho-tabela); color: var(--ge-cabecalho-tabela-texto); text-align: left;
  border-radius: calc(0.875rem - 1px);
}
.filtro-cabeca[aria-expanded='true'] { border-radius: calc(0.875rem - 1px) calc(0.875rem - 1px) 0 0; }
.filtro-titulo { font-size: var(--ge-fs-14); font-weight: 700; flex: none; }
.filtro-resumo {
  flex: 1; min-width: 0; font-size: var(--ge-fs-14); font-weight: 500;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.filtro-resumo::before { content: '·'; margin-right: 0.5rem; }
.filtro-seta { flex: none; margin-left: auto; font-size: var(--ge-fs-14); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
.filtro-recolhivel :slotted(.form-label) { font-size: var(--ge-fs-14); font-weight: 500; margin-bottom: 0.25rem; }
</style>
