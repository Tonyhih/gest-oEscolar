<script setup>
// Linhas de assinatura no fim da pauta impressa (só na impressão).
defineProps({ cargos: { type: Array, default: () => ['O(A) Director(a) de Turma', 'O(A) Subdirector(a) Pedagógico(a)', 'O(A) Director(a) da Escola'] } });
</script>

<template>
  <footer class="assinaturas d-none d-print-flex">
    <div v-for="c in cargos" :key="c"><span class="linha" />{{ c }}</div>
  </footer>
</template>

<style scoped>
.assinaturas { justify-content: space-around; gap: 10mm; margin-top: 14mm; font-size: 10pt; color: #000; }
.assinaturas > div { flex: 1; text-align: center; }
.linha { display: block; border-top: 1px solid #000; margin: 0 6mm 1.5mm; }
</style>
