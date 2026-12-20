<script setup>
import { notificacoes, fechar, pausar, retomar } from '@/util/notificacoes.js';
</script>

<template>
  <div class="notificacoes nao-imprimir" role="status" aria-live="polite">
    <TransitionGroup name="aviso">
      <div v-for="n in notificacoes" :key="n.id" class="aviso" :class="`aviso-${n.tipo}`"
           @mouseenter="pausar(n)" @mouseleave="retomar(n)">
        <svg class="aviso-icone" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z" /><path d="m8.5 12.5 2.5 2.5 4.5-5" />
        </svg>
        <span class="aviso-texto">{{ n.texto }}</span>
        <button type="button" class="btn-close btn-close-white" aria-label="Fechar aviso" @click="fechar(n.id)"></button>
        <span class="aviso-tempo" :style="{ animationDuration: `${n.duracao}ms` }" aria-hidden="true"></span>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.notificacoes {
  position: fixed; right: 1.25rem; bottom: 1.25rem; z-index: 1090;
  display: flex; flex-direction: column; gap: 0.6rem; width: min(24rem, calc(100vw - 2rem));
  pointer-events: none;
}
.aviso {
  pointer-events: auto; position: relative; overflow: hidden;
  display: flex; align-items: flex-start; gap: 0.65rem; padding: 0.85rem 0.9rem 0.95rem 1rem;
  border-radius: 12px; background: var(--ge-azul-profundo); color: #fff; font-size: 0.9rem; line-height: 1.4;
  box-shadow: 0 10px 30px rgba(16, 35, 58, 0.25);
}
.aviso-icone { flex: none; color: #8fd4a8; margin-top: 1px; }
.aviso-texto { flex: 1; }
.aviso .btn-close { flex: none; width: 0.6em; height: 0.6em; margin-top: 3px; opacity: 0.7; }
/* Barra que mostra quanto tempo falta para o aviso desaparecer */
.aviso-tempo {
  position: absolute; left: 0; bottom: 0; height: 3px; width: 100%; background: var(--ge-amarelo);
  transform-origin: left; animation: tempo linear forwards;
}
.aviso:hover .aviso-tempo { animation-play-state: paused; }
@keyframes tempo { from { transform: scaleX(1); } to { transform: scaleX(0); } }

.aviso-enter-active { transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s ease; }
.aviso-leave-active { transition: transform 0.2s ease, opacity 0.2s ease; }
.aviso-enter-from { transform: translateY(12px) scale(0.96); opacity: 0; }
.aviso-leave-to { transform: translateX(24px); opacity: 0; }
@media (max-width: 575.98px) {
  .notificacoes { right: 0.75rem; left: 0.75rem; bottom: 0.75rem; width: auto; }
}
</style>
