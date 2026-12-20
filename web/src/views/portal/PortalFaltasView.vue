<script setup>
import { computed } from 'vue';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import { data as fData } from '@/util/formatar.js';
import { faltasPorMes, textoAlertaFaltas } from '@/util/portal.js';

// Faltas: os avisos de faltas perto do limite, cada falta com a data e os totais por disciplina.
const { r, ehAluno, leitor } = useDadosPortal();

const faltas = computed(() => {
  const m = new Map();
  for (const f of r.value?.faltas ?? []) {
    const t = m.get(f.sigla) ?? { nome: f.nome, justificadas: 0, injustificadas: 0, disciplinares: 0 };
    t.justificadas += f.justificadas;
    t.injustificadas += f.injustificadas;
    t.disciplinares += f.disciplinares ?? 0;
    m.set(f.sigla, t);
  }
  return [...m.values()];
});
const meses = computed(() => faltasPorMes(r.value?.faltasLista ?? []));
const ESTADO_FALTA = { injustificada: { texto: 'injustificada', classe: 'text-bg-warning' }, justificada: { texto: 'justificada', classe: 'text-bg-light border' } };
</script>

<template>
  <div v-for="a in r.alertasFaltas ?? []" :key="a.sigla" class="alert alert-warning d-flex gap-2 align-items-start py-2" role="status" data-alerta-faltas>
    <span aria-hidden="true">⚠</span><span>{{ textoAlertaFaltas(a, leitor) }}</span>
  </div>
  <div class="row g-3">
    <section class="col-lg-6" aria-labelledby="t-faltas-datas">
      <div class="card shadow-sm h-100">
        <div class="card-header"><h2 id="t-faltas-datas" class="h6 mb-0">Faltas, dia a dia</h2></div>
        <div v-for="g in meses" :key="g.chave">
          <div class="mes">{{ g.titulo }}</div>
          <ul class="list-group list-group-flush small">
            <li v-for="f in g.faltas" :key="f.id" class="list-group-item" data-falta>
              <div class="d-flex justify-content-between gap-2">
                <span><span class="data-falta">{{ fData(f.data).slice(0, 5) }}</span> {{ f.disciplina }}</span>
                <span v-if="f.tipo === 'disciplinar'" class="badge text-bg-danger align-self-start">falta vermelha</span>
                <span v-else class="badge align-self-start" :class="ESTADO_FALTA[f.estado]?.classe">{{ ESTADO_FALTA[f.estado]?.texto }}</span>
              </div>
              <div v-if="f.ocorrencia" class="text-danger mt-1">{{ f.ocorrencia }}</div>
              <div v-else-if="f.estado === 'justificada' && f.motivo" class="text-body-secondary mt-1">Motivo: {{ f.motivo }}</div>
            </li>
          </ul>
        </div>
        <p v-if="!meses.length" class="card-body text-body-secondary mb-0">Sem faltas registadas. Muito bem!</p>
      </div>
    </section>
    <section class="col-lg-6" aria-labelledby="t-faltas">
      <div class="card shadow-sm">
        <div class="card-header"><h2 id="t-faltas" class="h6 mb-0">Totais por disciplina</h2></div>
        <div class="table-responsive">
          <table class="table table-sm mb-0 text-center">
            <thead><tr><th class="text-start">Disciplina</th><th>Justif.</th><th>Injustif.</th><th>Vermelhas</th></tr></thead>
            <tbody>
              <tr v-for="f in faltas" :key="f.nome">
                <td class="text-start">{{ f.nome }}</td><td>{{ f.justificadas }}</td>
                <td :class="{ 'text-danger fw-semibold': f.injustificadas > 0 }">{{ f.injustificadas }}</td>
                <td><span v-if="f.disciplinares" class="badge text-bg-danger">{{ f.disciplinares }}</span><template v-else>0</template></td>
              </tr>
              <tr v-if="!faltas.length"><td colspan="4" class="text-body-secondary">Sem faltas registadas.</td></tr>
            </tbody>
          </table>
        </div>
        <div class="card-footer small text-body-secondary">
          {{ ehAluno ? 'Para justificar uma falta, fala com o teu director de turma' : 'Para justificar uma falta, fale com o(a) director(a) de turma' }}<template
            v-if="r.matricula.directorTurma"> ({{ r.matricula.directorTurma }})</template>.
          As faltas vermelhas (disciplinares) não se justificam.
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.mes { padding: 0.4rem 1rem; background: var(--bs-tertiary-bg); font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--bs-secondary-color); }
.data-falta { display: inline-block; min-width: 2.75rem; font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
