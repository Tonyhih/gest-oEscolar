<script setup>
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import { data as fData } from '@/util/formatar.js';
import { quandoE } from '@/util/portal.js';

// Próximas provas que os professores já marcaram para a turma.
const { r, ehAluno } = useDadosPortal();
</script>

<template>
  <section class="card shadow-sm" aria-labelledby="t-provas" data-proximas-provas>
    <div class="card-header"><h2 id="t-provas" class="h6 mb-0">Próximas provas</h2></div>
    <ul class="list-group list-group-flush small">
      <li v-for="p in r.proximasProvas ?? []" :key="`${p.data}-${p.sigla}-${p.prova}`" class="list-group-item d-flex gap-3">
        <span class="hora">{{ fData(p.data).slice(0, 5) }}</span>
        <span><strong>{{ p.disciplina }}</strong> · {{ p.nome }}<br />
          <span class="text-body-secondary">{{ quandoE(p.data) }}</span></span>
      </li>
      <li v-if="!r.proximasProvas?.length" class="list-group-item text-body-secondary">
        Ainda não há provas marcadas. {{ ehAluno ? 'Quando o professor marcar uma prova, aparece aqui.' : 'Quando um professor marcar uma prova, aparece aqui.' }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
.hora { min-width: 2.75rem; font-variant-numeric: tabular-nums; font-weight: 600; color: var(--bs-primary); }
</style>
