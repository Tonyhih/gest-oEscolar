<script setup>
// Estados de ecrã: carregamento (esqueleto), erro, vazio e sucesso (o conteúdo, no slot).
defineProps({
  carregando: { type: Boolean, default: false },
  erro: { type: Object, default: null },
  vazio: { type: Boolean, default: false },
  textoVazio: { type: String, default: 'Ainda não há registos.' },
});
defineEmits(['repetir']);
const larguras = ['col-7', 'col-10', 'col-5', 'col-9'];
</script>

<template>
  <div v-if="carregando" class="estado-carregar placeholder-glow" role="status">
    <span class="visually-hidden">A carregar…</span>
    <div v-for="(l, i) in larguras" :key="i" class="esqueleto-linha" aria-hidden="true">
      <span class="placeholder rounded" :class="l"></span>
    </div>
  </div>
  <div v-else-if="erro" class="estado-erro alert alert-danger d-flex flex-wrap align-items-center gap-2" role="alert">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
         aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z" /><path d="M12 8v5" /><path d="M12 16.5v.01" /></svg>
    <span class="flex-grow-1">{{ erro.message }}</span>
    <button type="button" class="btn btn-sm btn-outline-danger" @click="$emit('repetir')">Tentar de novo</button>
  </div>
  <div v-else-if="vazio" class="estado-vazio">
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
         stroke-linejoin="round" aria-hidden="true"><path d="M3 13h5l1.5 3h5l1.5-3h5" /><path d="M5.5 5h13L21 13v6H3v-6Z" /></svg>
    <div><slot name="vazio">{{ textoVazio }}</slot></div>
  </div>
  <slot v-else />
</template>

<style scoped>
.estado-carregar {
  background: var(--bs-body-bg); border: 1px solid var(--ge-borda); border-radius: 0.875rem;
  padding: 1.25rem; display: flex; flex-direction: column; gap: 0.9rem;
}
.esqueleto-linha { display: flex; }
.esqueleto-linha .placeholder { height: 0.9rem; background-color: var(--bs-primary-border-subtle); }
.estado-vazio {
  display: flex; flex-direction: column; align-items: center; gap: 0.6rem; text-align: center;
  padding: 2rem 1rem; border: 1px dashed var(--bs-border-color); border-radius: 0.875rem;
  color: var(--bs-secondary-color); background: var(--bs-body-bg);
}
.estado-vazio svg { color: var(--bs-primary-border-subtle); }
</style>
