<script setup>
// Um ramo de balões com as fitas presas num laço, para o cartão de quem transitou. Só desenho (sem texto).
// `lado` separa os nomes das cores dos dois ramos do cartão e vira o da direita ao espelho.
const props = defineProps({ lado: { type: String, default: 'esq' } });
const CORES = {
  ouro: ['#fff6c9', '#fbbc05', '#c27c00'], azul: ['#e1f5ff', '#4fb6f2', '#1467b8'], coral: ['#ffd9cf', '#ff6e40', '#b8320f'],
  verde: ['#dcf8de', '#4cba56', '#1f6f28'], rosa: ['#ffe0ec', '#f4568f', '#a5174f'],
};
const BALOES = [
  { x: 30, y: 52, r: 19, cor: 'verde' }, { x: 92, y: 46, r: 20, cor: 'rosa' }, { x: 62, y: 28, r: 21, cor: 'ouro' },
  { x: 44, y: 84, r: 19, cor: 'coral' }, { x: 80, y: 80, r: 20, cor: 'azul' },
];
const cor = (nome) => `url(#balao-${props.lado}-${nome})`;
const corpo = ({ x, y, r }) => `M${x} ${y + r * 1.2}C${x - r * 0.55} ${y + r * 1.05} ${x - r} ${y + r * 0.45} ${x - r} ${y - r * 0.12}`
  + `C${x - r} ${y - r * 0.72} ${x - r * 0.55} ${y - r * 1.12} ${x} ${y - r * 1.12}`
  + `C${x + r * 0.55} ${y - r * 1.12} ${x + r} ${y - r * 0.72} ${x + r} ${y - r * 0.12}`
  + `C${x + r} ${y + r * 0.45} ${x + r * 0.55} ${y + r * 1.05} ${x} ${y + r * 1.2}Z`;
const no = ({ x, y, r }) => `M${x} ${y + r * 1.12}L${x - r * 0.16} ${y + r * 1.38}H${x + r * 0.16}Z`;
const fio = ({ x, y, r }) => `M${x} ${y + r * 1.38}Q${x + (62 - x) * 0.15} ${(y + 178) / 2 + 10} 62 172`;
</script>

<template>
  <svg viewBox="0 0 124 200" class="arte" :class="{ espelho: lado === 'dir' }" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient v-for="(c, nome) in CORES" :id="`balao-${lado}-${nome}`" :key="nome" cx="0.34" cy="0.28" r="0.78">
        <stop offset="0" :stop-color="c[0]" /><stop offset="0.42" :stop-color="c[1]" /><stop offset="1" :stop-color="c[2]" />
      </radialGradient>
    </defs>
    <path v-for="(b, i) in BALOES" :key="`f${i}`" :d="fio(b)" fill="none" stroke="#cfe3fb" stroke-opacity="0.65" stroke-width="1" />
    <g v-for="(b, i) in BALOES" :key="i">
      <path :d="no(b)" :fill="CORES[b.cor][2]" />
      <path :d="corpo(b)" :fill="cor(b.cor)" />
      <ellipse :cx="b.x - b.r * 0.42" :cy="b.y - b.r * 0.5" :rx="b.r * 0.13" :ry="b.r * 0.28" fill="#fff" fill-opacity="0.8"
               :transform="`rotate(32 ${b.x - b.r * 0.42} ${b.y - b.r * 0.5})`" />
    </g>
    <!-- O laço que junta as fitas -->
    <path d="M62 172C50 158 36 162 40 171S54 178 62 172C74 158 88 162 84 171S70 178 62 172Z" fill="#fbbc05" />
    <path d="M62 172C57 183 50 188 45 198L53 195L57 200C60 190 62 182 62 172C64 182 65 190 69 199L73 194L80 196C75 188 67 183 62 172Z" fill="#e09a00" />
    <circle cx="62" cy="172" r="4" fill="#ffe9a8" />
  </svg>
</template>

<style scoped>
.arte { display: block; width: 100%; height: auto; }
.espelho { transform: scaleX(-1); }
</style>
