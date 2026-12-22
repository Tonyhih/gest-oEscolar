<script setup>
import { computed } from 'vue';
import { inicio } from '@/api/recursos/academico.js';
import { usePedido } from '@/composables/usePedido.js';
import { TURNOS } from '@/util/formatar.js';

// Transição por classe (antes na página «Painel», agora no Início da direcção pedagógica): só aparece
// quando já há alunos com a situação decidida (as mesmas regras da pauta final). Os alunos por classe e
// turno ficam por baixo, recolhidos.
const { dados } = usePedido(() => inicio.painel());
const pct = new Intl.NumberFormat('pt-AO', { maximumFractionDigits: 1 });
const classes = computed(() => dados.value?.aprovacaoPorClasse ?? []);
const decididos = computed(() => classes.value.reduce((s, c) => s + c.total - c.pendentes, 0));
const global = computed(() => (decididos.value ? (100 * classes.value.reduce((s, c) => s + c.transitam, 0)) / decididos.value : null));

const turnos = computed(() => [...new Set((dados.value?.alunosPorClasse ?? []).map((l) => l.turno))]
  .sort((a, b) => Object.keys(TURNOS).indexOf(a) - Object.keys(TURNOS).indexOf(b)));
const tabela = computed(() => {
  const m = new Map();
  for (const l of dados.value?.alunosPorClasse ?? []) {
    if (!m.has(l.classe)) m.set(l.classe, { classe: l.classe, total: 0 });
    m.get(l.classe)[l.turno] = (m.get(l.classe)[l.turno] ?? 0) + l.total;
    m.get(l.classe).total += l.total;
  }
  return [...m.values()];
});
</script>

<template>
  <section v-if="dados" class="mb-4" aria-labelledby="t-transicao">
    <template v-if="decididos > 0">
      <h2 id="t-transicao" class="h5 mb-3">Transição por classe
        <span class="small fw-normal text-body-secondary">· {{ global === null ? '—' : `${pct.format(global)} %` }} transitam</span></h2>
      <div class="card shadow-sm mb-2">
        <div class="card-body">
          <div class="barras">
            <div v-for="c in classes" :key="c.classe" class="barra-linha"
                 :title="`${c.classe}: ${c.transitam} transitam, ${c.naoTransitam} não transitam, ${c.pendentes} pendentes`">
              <span class="barra-rotulo">{{ c.classe }}</span>
              <span class="barra-trilho" role="img"
                    :aria-label="c.percentagem === null ? `${c.classe}: sem resultados decididos` : `${c.classe}: ${pct.format(c.percentagem)} % transitam`">
                <span class="barra-valor" :style="{ width: `${c.percentagem ?? 0}%` }"></span>
              </span>
              <span class="barra-texto">
                <strong>{{ c.percentagem === null ? '—' : `${pct.format(c.percentagem)} %` }}</strong>
                <span class="text-body-secondary"> · {{ c.transitam }} de {{ c.total - c.pendentes }}</span>
                <span v-if="c.pendentes" class="text-body-secondary"> · {{ c.pendentes }} pend.</span>
              </span>
            </div>
          </div>
          <p class="small text-body-secondary mt-3 mb-0">Percentagem sobre os alunos com situação decidida. Os pendentes ainda não têm
            todas as notas finais, ou, na 13.ª classe, o estágio e o TFC.</p>
        </div>
      </div>
    </template>
    <details v-if="tabela.length" class="small">
      <summary class="text-body-secondary">Alunos por classe e turno · faltas injustificadas no ano: {{ dados.totais.faltasInjustificadas }}</summary>
      <div class="table-responsive mt-2">
        <table class="table table-sm mb-0 text-end">
          <thead><tr><th class="text-start">Classe</th><th v-for="t in turnos" :key="t">{{ TURNOS[t] }}</th><th>Total</th></tr></thead>
          <tbody>
            <tr v-for="l in tabela" :key="l.classe">
              <td class="text-start">{{ l.classe }}</td>
              <td v-for="t in turnos" :key="t">{{ l[t] ?? '—' }}</td>
              <td class="fw-semibold">{{ l.total }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </section>
</template>

<style scoped>
/* Uma só grelha para todas as linhas: as barras começam e acabam no mesmo sítio */
.barras { display: grid; grid-template-columns: auto 1fr auto; column-gap: 0.75rem; row-gap: 0.7rem; align-items: center; }
.barra-linha { display: contents; }
.barra-rotulo { font-size: 0.875rem; }
.barra-trilho { display: block; height: 0.75rem; background: var(--bs-secondary-bg); border-radius: 4px; overflow: hidden; }
.barra-valor { display: block; height: 100%; background: var(--ge-azul); border-radius: 0 4px 4px 0; }
.barra-texto { font-size: 0.875rem; white-space: nowrap; }
@media (max-width: 575.98px) {
  .barras { display: block; }
  .barra-linha { display: grid; grid-template-columns: 1fr auto; gap: 0.25rem 0.75rem; margin-bottom: 0.75rem; }
  .barra-trilho { grid-column: 1 / -1; grid-row: 2; }
}
</style>
