<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { PERFIS_ENTRADA, ORDEM_PERFIS } from '@/util/perfisEntrada.js';
import IconeMenu from '@/components/IconeMenu.vue';

// Carrossel do topo: um slide por perfil, que passa sozinho da direita para a esquerda.
// Pára com o rato ou o foco em cima, deixa deslizar com o dedo e respeita «reduzir movimento».
const emit = defineEmits(['entrar', 'ajuda']);
const props = defineProps({ inicial: { type: String, default: null } });

const INTERVALO = 6000;
const indice = ref(Math.max(0, ORDEM_PERFIS.indexOf(props.inicial)));
const pausado = ref(false);
const perfis = ORDEM_PERFIS.map((chave) => ({ chave, ...PERFIS_ENTRADA[chave] }));
const actual = computed(() => perfis[indice.value]);

let relogio = null;
const reduzir = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function ir(i) { indice.value = (i + perfis.length) % perfis.length; reiniciar(); }
function reiniciar() {
  clearInterval(relogio);
  if (reduzir) return;
  relogio = setInterval(() => { if (!pausado.value && !document.hidden) indice.value = (indice.value + 1) % perfis.length; }, INTERVALO);
}
onMounted(reiniciar);
onBeforeUnmount(() => clearInterval(relogio));

// Deslizar com o dedo
let inicioX = null;
const tocar = (e) => { inicioX = e.clientX; };
function largar(e) {
  if (inicioX === null) return;
  const d = e.clientX - inicioX;
  inicioX = null;
  if (Math.abs(d) > 50) ir(indice.value + (d < 0 ? 1 : -1));
}
defineExpose({ ir: (chave) => ir(ORDEM_PERFIS.indexOf(chave)) });
</script>

<template>
  <div class="carrossel" role="region" aria-roledescription="carrossel" aria-label="Perfis do PJschool"
       @mouseenter="pausado = true" @mouseleave="pausado = false" @focusin="pausado = true" @focusout="pausado = false"
       @pointerdown="tocar" @pointerup="largar" @pointercancel="inicioX = null">
    <div class="faixa-slides" :style="{ transform: `translateX(-${indice * 100}%)` }">
      <section v-for="(p, i) in perfis" :key="p.chave" class="slide" :inert="i !== indice || undefined"
               :aria-hidden="i !== indice" aria-roledescription="slide" :aria-label="`${i + 1} de ${perfis.length}: ${p.nome}`">
        <div class="slide-texto">
          <span class="slide-icone-pequeno d-lg-none" aria-hidden="true"><IconeMenu :nome="p.icone" :tamanho="28" /></span>
          <p class="sobretitulo">{{ p.area }}</p>
          <h2 class="titulo">{{ p.titulo }}</h2>
          <p class="descricao">{{ p.texto }}</p>
          <div class="botoes">
            <button type="button" class="btn btn-laranja btn-lg" @click="emit('entrar', p.chave)">Entrar como {{ p.nome.toLowerCase() }}</button>
            <button type="button" class="btn btn-outline-light btn-lg" @click="emit('ajuda', p.chave)">Como aceder</button>
          </div>
        </div>
        <div class="ilustracao d-none d-lg-flex" aria-hidden="true">
          <span class="anel anel-1"></span><span class="anel anel-2"></span>
          <span class="ilustracao-icone"><IconeMenu :nome="p.icone" :tamanho="72" /></span>
          <span v-for="(v, k) in p.vantagens" :key="v" class="flutuante" :class="`flutuante-${k}`">{{ v }}</span>
        </div>
      </section>
    </div>

    <div class="controlos">
      <button type="button" class="seta" aria-label="Perfil anterior" @click="ir(indice - 1)">&larr;</button>
      <div class="pontos" role="tablist" aria-label="Escolher o perfil">
        <button v-for="(p, i) in perfis" :key="p.chave" type="button" role="tab" class="ponto" :class="{ activo: i === indice }"
                :aria-selected="i === indice" :aria-label="p.nome" @click="ir(i)">
          <span class="ponto-texto">{{ p.nome }}</span>
          <span v-if="i === indice && !reduzir" :key="indice" class="progresso" :class="{ parado: pausado }"
                :style="{ animationDuration: `${INTERVALO}ms` }"></span>
        </button>
      </div>
      <button type="button" class="seta" aria-label="Perfil seguinte" @click="ir(indice + 1)">&rarr;</button>
    </div>
    <p class="visually-hidden" aria-live="polite">{{ actual.nome }}</p>
  </div>
</template>

<style scoped>
.carrossel { position: relative; overflow: hidden; touch-action: pan-y; }
.faixa-slides { display: flex; transition: transform 0.7s cubic-bezier(0.65, 0, 0.35, 1); }
.slide {
  flex: 0 0 100%; display: grid; grid-template-columns: 1fr; gap: 2rem; align-items: center;
  padding: 1rem 0.25rem 0; min-height: 26rem;
}
@media (min-width: 992px) { .slide { grid-template-columns: 1.1fr 0.9fr; padding: 1rem 2rem 0; } }
.slide-texto { text-align: center; }
@media (min-width: 992px) { .slide-texto { text-align: left; } }
.slide-icone-pequeno {
  display: inline-flex; align-items: center; justify-content: center; width: 3.75rem; height: 3.75rem; margin-bottom: 1rem;
  border-radius: 1rem; background: var(--ge-laranja); color: #0d2a52;
}
.sobretitulo { font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ge-laranja-texto); margin: 0; }
.titulo {
  font-family: var(--bs-body-font-family); font-size: clamp(2.4rem, 6vw, 3.8rem); line-height: 1.05; font-weight: 800;
  letter-spacing: -0.02em; color: #fff; margin: 0.6rem 0 1rem;
}
.descricao { font-size: 1.125rem; line-height: 1.6; color: #d5deec; max-width: 34rem; margin: 0 auto 2rem; }
@media (min-width: 992px) { .descricao { margin-left: 0; } }
.botoes { display: flex; flex-direction: column; gap: 0.75rem; max-width: 26rem; margin: 0 auto; }
@media (min-width: 576px) { .botoes { flex-direction: row; max-width: none; justify-content: center; } }
@media (min-width: 992px) { .botoes { justify-content: flex-start; } }
.botoes .btn { padding-inline: 1.5rem; }

.ilustracao { position: relative; height: 24rem; align-items: center; justify-content: center; }
.anel { position: absolute; border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.14); }
.anel-1 { width: 15rem; height: 15rem; }
.anel-2 { width: 22rem; height: 22rem; border-style: dashed; border-color: rgba(239, 119, 22, 0.3); animation: girar 60s linear infinite; }
.ilustracao-icone {
  position: relative; display: flex; align-items: center; justify-content: center; width: 9rem; height: 9rem; border-radius: 2rem;
  background: var(--ge-laranja); color: #0d2a52; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3); transform: rotate(-6deg);
}
.flutuante {
  position: absolute; padding: 0.55rem 0.9rem; border-radius: 0.8rem; font-size: 0.85rem; font-weight: 600; white-space: nowrap;
  background: rgba(255, 255, 255, 0.95); color: #0d2a52; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.2); animation: flutuar 6s ease-in-out infinite;
}
.flutuante-0 { top: 3rem; left: 0; }
.flutuante-1 { top: 50%; right: -1rem; animation-delay: -2s; }
.flutuante-2 { bottom: 3rem; left: 2rem; animation-delay: -4s; }
@keyframes flutuar { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
@keyframes girar { to { transform: rotate(360deg); } }

.controlos { display: flex; align-items: center; justify-content: center; gap: 0.75rem; margin-top: 2rem; }
.seta {
  flex: none; width: 2.5rem; height: 2.5rem; border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.06); color: #fff; font-size: 1.1rem; line-height: 1;
}
.seta:hover { background: rgba(255, 255, 255, 0.14); }
.pontos { display: flex; gap: 0.4rem; flex-wrap: wrap; justify-content: center; }
.ponto {
  position: relative; overflow: hidden; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 999px;
  background: transparent; color: #e3f2fd; font-size: 0.8rem; font-weight: 600; padding: 0.35rem 0.8rem;
}
.ponto.activo { background: rgba(255, 255, 255, 0.12); color: #fff; border-color: rgba(239, 119, 22, 0.6); }
.progresso { position: absolute; left: 0; bottom: 0; height: 3px; width: 100%; background: var(--ge-laranja); transform-origin: left; animation: encher linear forwards; }
.progresso.parado { animation-play-state: paused; }
@keyframes encher { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@media (max-width: 575.98px) {
  .ponto { padding: 0.3rem 0.55rem; font-size: 0.72rem; }
  .seta { display: none; }
  .slide { min-height: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .faixa-slides { transition: none; }
  .anel-2, .flutuante { animation: none; }
}
</style>
