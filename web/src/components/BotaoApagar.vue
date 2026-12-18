<script setup>
/**
 * Botão «Apagar» com confirmação. Emite «apagar» só depois de a pessoa confirmar.
 * Se o registo já tiver dados da escola, a API recusa e explica porquê (a mensagem aparece na página).
 */
const props = defineProps({
  nome: { type: String, required: true },      // o que se apaga, para a pergunta e o rótulo («a turma 7.ª A»)
  aviso: { type: String, default: '' },        // o que vai junto («as atribuições e o horário também são apagados»)
  desactivado: { type: Boolean, default: false },
  texto: { type: Boolean, default: false },    // mostrar a palavra «Apagar» ao lado do ícone
});
const emit = defineEmits(['apagar']);

function confirmar() {
  const pergunta = `Apagar ${props.nome}?${props.aviso ? `\n\n${props.aviso}` : ''}\n\nNão é possível desfazer.`;
  if (window.confirm(pergunta)) emit('apagar');
}
</script>

<template>
  <button type="button" class="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1" :disabled="desactivado"
          :aria-label="`Apagar ${nome}`" :title="`Apagar ${nome}`" @click.stop="confirmar">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" />
    </svg>
    <span v-if="texto">Apagar</span>
  </button>
</template>
