<script setup>
import { computed, ref } from 'vue';
import { contagemFaltasMes } from '@/util/portal.js';
import DicaGrafico from './DicaGrafico.vue';

// Colunas das faltas de cada mês (os últimos seis com faltas): justificadas, injustificadas e vermelhas, empilhadas.
const props = defineProps({ faltas: { type: Array, required: true } }); // faltasLista do resumo
const TIPOS = [
  { id: 'justificadas', texto: 'Justificadas', classe: 'justificadas' },
  { id: 'injustificadas', texto: 'Injustificadas', classe: 'injustificadas' },
  { id: 'vermelhas', texto: 'Vermelhas', classe: 'vermelhas' },
];
const meses = computed(() => contagemFaltasMes(props.faltas));
const totais = computed(() => Object.fromEntries(TIPOS.map((t) => [t.id, meses.value.reduce((s, m) => s + m[t.id], 0)])));
const L = 300;
const A = 150;
const BASE = A - 22;
const TOPO = 14;
const maximo = computed(() => Math.max(4, ...meses.value.map((m) => m.total)));
const passo = computed(() => (L - 20) / Math.max(meses.value.length, 1));
const largura = computed(() => Math.min(34, passo.value * 0.6));
const cx = (i) => 10 + passo.value * (i + 0.5);
const h = (n) => ((BASE - TOPO) * n) / maximo.value;
/** Segmentos de uma coluna, de baixo para cima, com 2 px de intervalo entre eles. */
function segmentos(m) {
  let y = BASE;
  return TIPOS.filter((t) => m[t.id] > 0).map((t) => {
    const altura = Math.max(3, h(m[t.id]) - 2);
    y -= altura + 2;
    return { ...t, y: y + 2, altura };
  });
}
const dica = ref(null);
const mostrar = (m, i) => {
  dica.value = { x: (cx(i) / L) * 100, y: ((BASE - h(m.total)) / A) * 100, titulo: m.rotulo,
    texto: TIPOS.filter((t) => m[t.id]).map((t) => `${m[t.id]} ${t.texto.toLowerCase()}`).join(' · ') };
};
</script>

<template>
  <p v-if="!meses.length" class="small text-body-secondary mb-0">Sem faltas registadas. Muito bem!</p>
  <div v-else data-grafico-faltas>
    <ul class="list-inline legenda small mb-2">
      <li v-for="t in TIPOS" :key="t.id" class="list-inline-item"><span class="marca" :class="t.classe"></span>{{ t.texto }}: {{ totais[t.id] }}</li>
    </ul>
    <div class="position-relative">
      <svg :viewBox="`0 0 ${L} ${A}`" class="grafico" role="img"
           :aria-label="`Faltas por mês: ${meses.map((m) => `${m.rotulo} ${m.total}`).join(', ')}`">
        <line x1="10" :x2="L - 10" :y1="BASE" :y2="BASE" class="base" />
        <g v-for="(m, i) in meses" :key="m.chave">
          <rect v-for="s in segmentos(m)" :key="s.id" :x="cx(i) - largura / 2" :y="s.y" :width="largura" :height="s.altura" rx="3"
                class="segmento" :class="s.classe" />
          <text :x="cx(i)" :y="BASE - h(m.total) - 4" text-anchor="middle" class="valor">{{ m.total }}</text>
          <text :x="cx(i)" :y="A - 6" text-anchor="middle" class="eixo">{{ m.rotulo }}</text>
          <rect :x="cx(i) - passo / 2" :y="TOPO - 10" :width="passo" :height="BASE - TOPO + 10" class="alvo-toque" tabindex="0"
                :aria-label="`${m.rotulo}: ${m.total} faltas`"
                @mouseenter="mostrar(m, i)" @focus="mostrar(m, i)" @mouseleave="dica = null" @blur="dica = null" />
        </g>
      </svg>
      <DicaGrafico :dica="dica" />
    </div>
  </div>
</template>

<style scoped>
.grafico { width: 100%; height: auto; display: block; overflow: visible; }
.justificadas { fill: #1e88e5; background: #1e88e5; }
.injustificadas { fill: #f59e0b; background: #f59e0b; }
.vermelhas { fill: #dc3545; background: #dc3545; }
.marca { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 3px; margin-right: 0.3rem; vertical-align: -0.05rem; }
.legenda { color: var(--bs-secondary-color); }
.base { stroke: var(--ge-borda); stroke-width: 1; }
.alvo-toque { fill: transparent; outline: none; }
.alvo-toque:hover, .alvo-toque:focus-visible { fill: var(--bs-primary-bg-subtle); fill-opacity: 0.35; }
text { font-size: 10px; fill: var(--bs-secondary-color); }
.valor { font-weight: 700; fill: var(--bs-body-color); }
</style>
