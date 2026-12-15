<script setup>
import { watch } from 'vue';
import { notificar } from '@/util/notificacoes.js';

// Resultado de uma acção: o erro da API (com detalhes de validação) fica junto ao formulário;
// o sucesso aparece num aviso flutuante.
const props = defineProps({
  erro: { type: Object, default: null },
  sucesso: { type: String, default: '' },
});
watch(() => props.sucesso, (texto) => notificar(texto), { immediate: true });
</script>

<template>
  <div v-if="erro" class="alert alert-danger d-flex gap-2 py-2 mb-2" role="alert">
    <svg class="flex-none mt-1" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
         stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z" /><path d="M12 8v5" /><path d="M12 16.5v.01" /></svg>
    <div>
      {{ erro.message }}
      <ul v-if="erro.detalhes?.length" class="mb-0 small">
        <li v-for="(d, i) in erro.detalhes" :key="i">{{ d.campo.replace(/^(body|query|params)\.?/, '') || 'pedido' }}: {{ d.mensagem }}</li>
      </ul>
    </div>
  </div>
</template>
