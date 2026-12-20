<script setup>
// Moldura dos gráficos do início do portal: título, ligação para a página com a tabela completa e o gráfico.
defineProps({
  titulo: { type: String, required: true },
  subtitulo: { type: String, default: '' },
  // Página do menu com os mesmos dados em tabela (a leitura sem o gráfico)
  para: { type: [String, Object], default: null },
  textoPara: { type: String, default: 'Ver tudo' },
});
const id = `g-${Math.random().toString(36).slice(2, 8)}`;
</script>

<template>
  <section class="card shadow-sm h-100 cartao-grafico" :aria-labelledby="id">
    <div class="card-header d-flex flex-wrap justify-content-between align-items-baseline gap-2">
      <h2 :id="id" class="h6 mb-0">{{ titulo }} <span v-if="subtitulo" class="small fw-normal text-body-secondary">· {{ subtitulo }}</span></h2>
      <RouterLink v-if="para" :to="para" class="small fw-semibold">{{ textoPara }}</RouterLink>
    </div>
    <div class="card-body"><slot /></div>
  </section>
</template>
