<script setup>
import { computed, ref } from 'vue';
import { nota1 } from '@/util/formatar.js';
import { notasUltimoTrimestre } from '@/util/portal.js';
import DicaGrafico from './DicaGrafico.vue';

// Barras da nota de cada disciplina no último trimestre publicado, da mais alta para a mais baixa.
// As negativas ficam a vermelho e com «negativa» na dica; a linha tracejada marca a positiva.
const props = defineProps({
  disciplinas: { type: Array, required: true },
  publicados: { type: Array, required: true },
  escalaMaxima: { type: Number, default: 20 },
  notaMinima: { type: Number, default: 10 },
});
const dados = computed(() => notasUltimoTrimestre(props.disciplinas, props.publicados));
const L = 320;
const ROTULO = 52;   // coluna da sigla
const FIM = L - 34;  // espaço para o valor
const LINHA = 22;
const altura = computed(() => (dados.value?.linhas.length ?? 0) * LINHA + 20);
const x = (v) => ROTULO + ((FIM - ROTULO) * Math.min(v, props.escalaMaxima)) / props.escalaMaxima;
const negativa = (v) => v < props.notaMinima;
const dica = ref(null);
const mostrar = (d, i) => {
  dica.value = { x: (x(d.nota) / L) * 100, y: ((i * LINHA + 4) / altura.value) * 100, titulo: d.nome,
    texto: `${nota1(d.nota)} valores${negativa(d.nota) ? ' · negativa' : ''}` };
};
</script>

<template>
  <p v-if="!dados" class="small text-body-secondary mb-0">As notas aparecem aqui quando a escola publicar o 1.º trimestre.</p>
  <div v-else class="position-relative" data-grafico-disciplinas>
    <svg :viewBox="`0 0 ${L} ${altura}`" class="grafico" role="img"
         :aria-label="`Notas do ${dados.trimestre}.º trimestre: ${dados.linhas.map((d) => `${d.nome} ${nota1(d.nota)}`).join(', ')}`">
      <g v-for="(d, i) in dados.linhas" :key="d.sigla">
        <text :x="ROTULO - 6" :y="i * LINHA + 15" text-anchor="end" class="sigla">{{ d.sigla }}</text>
        <rect :x="ROTULO" :y="i * LINHA + 4" :width="Math.max(2, x(d.nota) - ROTULO)" height="14" rx="4" class="barra"
              :class="{ negativa: negativa(d.nota) }" />
        <text :x="x(d.nota) + 5" :y="i * LINHA + 15" class="valor">{{ nota1(d.nota) }}</text>
        <rect x="0" :y="i * LINHA" :width="L" :height="LINHA" class="alvo-toque" tabindex="0" :aria-label="`${d.nome}: ${nota1(d.nota)}`"
              @mouseenter="mostrar(d, i)" @focus="mostrar(d, i)" @mouseleave="dica = null" @blur="dica = null" />
      </g>
      <line :x1="x(notaMinima)" :x2="x(notaMinima)" y1="0" :y2="altura - 16" class="referencia" />
      <text :x="x(notaMinima)" :y="altura - 4" text-anchor="middle" class="eixo">positiva ({{ nota1(notaMinima) }})</text>
    </svg>
    <DicaGrafico :dica="dica" />
  </div>
</template>

<style scoped>
.grafico { width: 100%; height: auto; display: block; overflow: visible; }
.barra { fill: var(--ge-azul); }
.barra.negativa { fill: var(--bs-danger); }
.alvo-toque { fill: transparent; outline: none; }
.alvo-toque:hover, .alvo-toque:focus-visible { fill: var(--bs-primary-bg-subtle); fill-opacity: 0.35; }
.referencia { stroke: var(--bs-secondary-color); stroke-width: 1; stroke-dasharray: 4 4; opacity: 0.7; }
text { font-size: 10px; fill: var(--bs-secondary-color); }
.sigla { font-weight: 600; fill: var(--bs-body-color); }
.valor { font-weight: 700; fill: var(--bs-body-color); }
</style>
