<script setup>
import { computed, ref } from 'vue';
import { nota1 } from '@/util/formatar.js';
import { pontosEvolucao } from '@/util/portal.js';
import DicaGrafico from './DicaGrafico.vue';

// Linha da média geral de cada trimestre publicado, com a linha da positiva a tracejado.
const props = defineProps({
  trimestres: { type: Array, required: true }, // [{ trimestre, media, negativas }]
  escalaMaxima: { type: Number, default: 20 },
  notaMinima: { type: Number, default: 10 },
});
const L = 280;
const A = 140;
const g = computed(() => pontosEvolucao(props.trimestres, { largura: L, altura: A, maximo: props.escalaMaxima }));
const linha = computed(() => g.value.pontos.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '));
const area = computed(() => {
  const p = g.value.pontos;
  return p.length > 1 ? `${linha.value} L${p.at(-1).x} ${A - 24} L${p[0].x} ${A - 24} Z` : '';
});
const dica = ref(null);
const mostrar = (p) => {
  dica.value = { x: (p.x / L) * 100, y: (p.y / A) * 100, titulo: `${p.trimestre}.º trimestre`,
    texto: `Média ${nota1(p.media)}${p.negativas ? ` · ${p.negativas} ${p.negativas === 1 ? 'negativa' : 'negativas'}` : ''}` };
};
</script>

<template>
  <div class="position-relative" data-grafico-media>
    <svg :viewBox="`0 0 ${L} ${A}`" class="grafico" role="img"
         :aria-label="`Média geral por trimestre: ${trimestres.map((t) => `${t.trimestre}.º ${nota1(t.media)}`).join(', ')}`">
      <line x1="24" :x2="L - 24" :y1="g.y(notaMinima)" :y2="g.y(notaMinima)" class="referencia" />
      <line x1="24" :x2="L - 24" :y1="A - 24" :y2="A - 24" class="base" />
      <path v-if="area" :d="area" class="area" />
      <path v-if="g.pontos.length > 1" :d="linha" class="linha" />
      <g v-for="p in g.pontos" :key="p.trimestre">
        <circle :cx="p.x" :cy="p.y" r="5" class="ponto" :class="{ negativo: p.media < notaMinima }" />
        <text :x="p.x" :y="p.y - 10" text-anchor="middle" class="valor">{{ nota1(p.media) }}</text>
        <circle :cx="p.x" :cy="p.y" r="16" class="alvo-toque" tabindex="0" :aria-label="`${p.trimestre}.º trimestre: média ${nota1(p.media)}`"
                @mouseenter="mostrar(p)" @focus="mostrar(p)" @mouseleave="dica = null" @blur="dica = null" />
      </g>
      <text v-for="e in g.eixo" :key="e.trimestre" :x="e.x" :y="A - 8" text-anchor="middle" class="eixo">{{ e.trimestre }}.º T</text>
    </svg>
    <DicaGrafico :dica="dica" />
    <p class="legenda small mb-0 mt-1"><span class="tracejado" aria-hidden="true"></span>Positiva a partir de {{ nota1(notaMinima) }}
      <span v-if="trimestres.some((t) => t.media < notaMinima)"> · <span class="marca-negativa" aria-hidden="true"></span>média negativa</span></p>
  </div>
</template>

<style scoped>
.grafico { width: 100%; height: auto; display: block; overflow: visible; }
.linha { fill: none; stroke: var(--ge-azul); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.area { fill: var(--ge-azul); opacity: 0.08; }
.ponto { fill: var(--ge-azul); stroke: var(--bs-body-bg); stroke-width: 2; }
.ponto.negativo { fill: var(--bs-danger); }
.alvo-toque { fill: transparent; outline: none; }
.alvo-toque:focus-visible { stroke: var(--ge-azul); stroke-width: 2; }
.referencia { stroke: var(--bs-secondary-color); stroke-width: 1; stroke-dasharray: 4 4; opacity: 0.6; }
.base { stroke: var(--ge-borda); stroke-width: 1; }
text { font-size: 10px; fill: var(--bs-secondary-color); }
.valor { font-size: 11px; font-weight: 700; fill: var(--bs-body-color); }
.legenda { color: var(--bs-secondary-color); }
.tracejado { display: inline-block; width: 1.2rem; margin-right: 0.35rem; vertical-align: middle; border-top: 1px dashed var(--bs-secondary-color); }
.marca-negativa { display: inline-block; width: 0.6rem; height: 0.6rem; margin-right: 0.25rem; border-radius: 50%; background: var(--bs-danger); }
</style>
