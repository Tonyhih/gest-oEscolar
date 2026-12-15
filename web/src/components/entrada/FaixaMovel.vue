<script setup>
// Faixa de etiquetas que passa continuamente de um lado para o outro (pára com o rato em cima).
defineProps({
  itens: { type: Array, required: true },
  sentido: { type: String, default: 'esquerda' }, // esquerda | direita
  duracao: { type: Number, default: 40 },
});
</script>

<template>
  <div class="faixa" :class="sentido">
    <div class="pista" :style="{ animationDuration: `${duracao}s` }">
      <!-- A lista aparece duas vezes para o movimento não ter emenda; a cópia é só visual -->
      <ul v-for="copia in 2" :key="copia" class="lista" :aria-hidden="copia === 2 || undefined">
        <li v-for="t in itens" :key="t" class="etiqueta"><span class="ponto" aria-hidden="true"></span>{{ t }}</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.faixa {
  overflow: hidden; -webkit-mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
  mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
}
.pista { display: flex; width: max-content; animation: correr linear infinite; }
.faixa.direita .pista { animation-direction: reverse; }
.faixa:hover .pista { animation-play-state: paused; }
.lista { display: flex; gap: 0.75rem; list-style: none; margin: 0; padding: 0 0.75rem 0 0; }
.etiqueta {
  display: inline-flex; align-items: center; gap: 0.5rem; white-space: nowrap; padding: 0.6rem 1.1rem; border-radius: 999px;
  background: var(--bs-body-bg); border: 1px solid var(--ge-borda); font-weight: 600; font-size: 0.95rem; color: var(--bs-body-color);
}
.ponto { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--ge-amarelo); }
@keyframes correr { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@media (prefers-reduced-motion: reduce) {
  .pista { animation: none; width: auto; }
  .lista + .lista { display: none; }
  .lista { flex-wrap: wrap; justify-content: center; }
}
</style>
