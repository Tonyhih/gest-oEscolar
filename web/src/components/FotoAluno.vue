<script setup>
import { ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { iniciais } from '@/util/disciplinas.js';

// Fotografia de um aluno do quadro de honra especial; sem fotografia (ou enquanto carrega), as iniciais.
const props = defineProps({
  // Endereço da API que devolve { imagem }; vazio quando o aluno não tem fotografia
  url: { type: String, default: '' },
  nome: { type: String, required: true },
  tamanho: { type: Number, default: 64 },
  // Muda quando a fotografia é trocada, para a pedir de novo
  versao: { type: [Number, String], default: 0 },
});
const imagem = ref('');
async function carregar() {
  imagem.value = '';
  if (!props.url) return;
  try { imagem.value = (await api.get(props.url)).imagem; } catch { imagem.value = ''; }
}
watch(() => [props.url, props.versao], carregar, { immediate: true });
</script>

<template>
  <img v-if="imagem" :src="imagem" :alt="`Fotografia de ${nome}`" class="foto-aluno"
       :style="{ width: `${tamanho}px`, height: `${tamanho}px` }" />
  <span v-else class="foto-aluno sem-foto" aria-hidden="true"
        :style="{ width: `${tamanho}px`, height: `${tamanho}px`, fontSize: `${Math.round(tamanho / 2.8)}px` }">{{ iniciais(nome) }}</span>
</template>

<style scoped>
.foto-aluno { display: inline-flex; flex: none; border-radius: 50%; object-fit: cover; }
.sem-foto {
  align-items: center; justify-content: center; background: var(--bs-primary-bg-subtle); color: var(--bs-primary); font-weight: 700;
}
</style>
