<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

// Janela modal simples e acessível: fecha com Esc, com o botão × ou carregando fora; o foco fica dentro.
const props = defineProps({
  aberta: { type: Boolean, default: false },
  titulo: { type: String, required: true },
  fechavel: { type: Boolean, default: true },
});
const emit = defineEmits(['fechar']);
const caixa = ref(null);
let focoAnterior = null;

function fechar() { if (props.fechavel) emit('fechar'); }
function teclado(e) {
  if (e.key === 'Escape') { e.stopPropagation(); fechar(); return; }
  if (e.key !== 'Tab' || !caixa.value) return;
  // Mantém o foco dentro da janela
  const focaveis = [...caixa.value.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.disabled);
  if (!focaveis.length) return;
  const [primeiro, ultimo] = [focaveis[0], focaveis.at(-1)];
  if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
  else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
}

watch(() => props.aberta, async (aberta) => {
  if (aberta) {
    focoAnterior = document.activeElement;
    document.body.style.overflow = 'hidden';
    await nextTick();
    (caixa.value?.querySelector('[data-foco]') ?? caixa.value)?.focus();
  } else {
    document.body.style.overflow = '';
    if (focoAnterior?.isConnected) focoAnterior.focus();
  }
}, { immediate: true });
onBeforeUnmount(() => { document.body.style.overflow = ''; });
</script>

<template>
  <Teleport to="body">
    <Transition name="janela">
      <div v-if="aberta" class="janela-fundo" @mousedown.self="fechar" @keydown="teclado">
        <div ref="caixa" class="janela" role="dialog" aria-modal="true" :aria-label="titulo" tabindex="-1">
          <div class="janela-topo">
            <h2 class="janela-titulo">{{ titulo }}</h2>
            <button v-if="fechavel" type="button" class="btn-close" aria-label="Fechar" @click="fechar"></button>
          </div>
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.janela-fundo {
  position: fixed; inset: 0; z-index: 1060; display: flex; align-items: center; justify-content: center; padding: 1rem;
  background: rgba(10, 22, 42, 0.55); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
}
.janela {
  width: 100%; max-width: 34rem; max-height: calc(100vh - 2rem); max-height: calc(100dvh - 2rem); overflow: auto; padding: 1.5rem;
  background: var(--bs-body-bg); color: var(--bs-body-color); border-radius: 1.25rem;
  box-shadow: 0 24px 60px rgba(10, 22, 42, 0.35); outline: none;
}
.janela-topo { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; margin-bottom: 1.25rem; }
.janela-titulo { font-family: 'Plus Jakarta Sans', var(--bs-body-font-family); font-weight: 800; font-size: 1.4rem; color: var(--ge-azul); margin: 0; }
:root[data-bs-theme='dark'] .janela-titulo { color: #fff; }
@media (max-width: 575.98px) {
  .janela-fundo { padding: 0.75rem; }
  .janela { padding: 1.25rem; max-height: calc(100vh - 1.5rem); max-height: calc(100dvh - 1.5rem); }
  .janela-topo { margin-bottom: 1rem; }
  .janela-titulo { font-size: 1.25rem; }
}
.janela-enter-active, .janela-leave-active { transition: opacity 0.2s ease; }
.janela-enter-active .janela, .janela-leave-active .janela { transition: transform 0.2s ease; }
.janela-enter-from, .janela-leave-to { opacity: 0; }
.janela-enter-from .janela, .janela-leave-to .janela { transform: translateY(12px) scale(0.98); }
@media (prefers-reduced-motion: reduce) {
  .janela-enter-active, .janela-leave-active, .janela-enter-active .janela, .janela-leave-active .janela { transition: none; }
}
</style>
