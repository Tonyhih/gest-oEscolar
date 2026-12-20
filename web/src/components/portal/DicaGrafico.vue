<script setup>
// Dica que aparece por cima de uma barra ou ponto ao passar o rato ou ao chegar lá com o teclado.
// x e y em percentagem da área do gráfico.
defineProps({ dica: { type: Object, default: null } });
</script>

<template>
  <div v-if="dica" class="dica-grafico" role="status" :style="{ left: `${dica.x}%`, top: `${dica.y}%` }">
    <strong v-if="dica.titulo" class="d-block">{{ dica.titulo }}</strong>{{ dica.texto }}
  </div>
</template>

<style scoped>
.dica-grafico {
  position: absolute; z-index: 2; transform: translate(-50%, calc(-100% - 8px)); pointer-events: none; white-space: nowrap;
  padding: 0.3rem 0.55rem; border-radius: 0.5rem; background: var(--bs-body-bg); color: var(--bs-body-color);
  border: 1px solid var(--ge-borda); box-shadow: 0 4px 14px rgba(15, 23, 42, 0.14); font-size: 0.78rem; line-height: 1.3;
}
</style>
