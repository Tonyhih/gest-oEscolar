<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { lancarFesta } from '@/util/festejo.js';
import ArteFesta from '@/components/portal/ArteFesta.vue';
import ArteTriste from '@/components/portal/ArteTriste.vue';

// A situação do aluno no fim do ano, em destaque no princípio do Início do portal. Só aparece quando a API a envia,
// ou seja, depois de a escola publicar o 3.º trimestre. São três avisos diferentes:
//   transita      festejo: balões e fitas brilhantes por cima da página e um cartão de parabéns;
//   nao_transita  um emoji triste, com o motivo;
//   pendente      nem uma coisa nem outra: falta a nota final de alguma disciplina, ou o conselho de notas ainda não
//                 terminou (a API só envia «não transita» depois dele).
// Ao aluno fala-se por «você»; ao encarregado, com o nome do educando.
const props = defineProps({
  situacao: { type: Object, default: null }, // { situacao, motivos, aguarda? }
  ehAluno: { type: Boolean, default: false },
  nome: { type: String, default: '' },
  anoLectivo: { type: String, default: '' },
});

const tipo = computed(() => (['transita', 'nao_transita', 'pendente'].includes(props.situacao?.situacao) ? props.situacao.situacao : null));
const quem = computed(() => (props.ehAluno ? 'você' : props.nome));
const motivos = computed(() => (props.situacao?.motivos ?? []).join(' '));

// Papelinhos parados do cartão: [esquerda %, cima %, rotação, cor]
const PAPEIS = [
  [27, 9, 20, '#fbbc05'], [36, 5, -35, '#ff6e40'], [47, 8, 60, '#9be3a2'], [58, 4, 15, '#fba3c3'], [66, 10, -50, '#ffdc6b'], [74, 6, 35, '#90caf9'],
  [30, 88, -20, '#fba3c3'], [40, 91, 45, '#ffdc6b'], [52, 90, -60, '#90caf9'], [62, 91, 25, '#ff6e40'], [71, 87, 70, '#9be3a2'],
];

// O festejo corre ao abrir a página, e também se a situação chegar com ela já aberta
const cartao = ref(null);
let parar = () => {};
async function festejar() {
  parar();
  parar = () => {};
  if (tipo.value !== 'transita') return;
  await nextTick();
  if (cartao.value) parar = lancarFesta(cartao.value);
}
onMounted(festejar);
watch(tipo, festejar);
onBeforeUnmount(() => { parar(); });
</script>

<template>
  <section v-if="tipo === 'transita'" ref="cartao" class="situacao festa mb-3" data-situacao="transita" role="status">
    <div class="ramo esq"><ArteFesta lado="esq" /></div>
    <div class="ramo dir"><ArteFesta lado="dir" /></div>
    <span v-for="(p, i) in PAPEIS" :key="i" class="papel" aria-hidden="true"
          :style="{ left: `${p[0]}%`, top: `${p[1]}%`, backgroundColor: p[3], transform: `rotate(${p[2]}deg)` }"></span>
    <h2 class="frase"><span class="grito">Parabéns,</span> <span class="resto">{{ quem }} transitou!</span></h2>
    <p v-if="anoLectivo" class="ano mb-0">Ano lectivo {{ anoLectivo }}</p>
  </section>

  <section v-else-if="tipo === 'nao_transita'" class="situacao triste mb-3" data-situacao="nao_transita" role="status">
    <div class="emoji"><ArteTriste /></div>
    <div class="texto">
      <h2 class="frase"><span class="grito">Oops,</span> <span class="resto">{{ quem }} não transitou.</span></h2>
      <p v-if="motivos" class="motivo mb-0">{{ motivos }}</p>
      <p v-if="anoLectivo" class="ano mb-0">Ano lectivo {{ anoLectivo }}</p>
    </div>
  </section>

  <section v-else-if="tipo === 'pendente'" class="situacao espera mb-3" data-situacao="pendente" role="status">
    <svg viewBox="0 0 48 48" class="relogio" aria-hidden="true" focusable="false">
      <circle cx="24" cy="24" r="22" fill="#e3f2fd" /><circle cx="24" cy="24" r="14" fill="#fff" stroke="#1976d2" stroke-width="3" />
      <path d="M24 16V24L29.5 27.5" fill="none" stroke="#1565c0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    <div class="texto">
      <h2 class="h6 mb-1">{{ ehAluno ? 'A sua situação ainda não está decidida' : `A situação de ${nome} ainda não está decidida` }}</h2>
      <p class="small text-body-secondary mb-0">{{ motivos }}<template v-if="situacao.aguarda !== 'conselho'"> O resultado aparece aqui quando a escola lançar as notas que faltam.</template></p>
    </div>
  </section>
</template>

<style scoped>
.situacao { position: relative; overflow: hidden; border-radius: 1.25rem; text-align: center; }
.frase { position: relative; z-index: 1; width: 100%; margin: 0; font-weight: 800; letter-spacing: -0.02em; line-height: 1.15; overflow-wrap: break-word; }
.grito, .resto { display: block; }
.ano { font-size: var(--ge-fs-14); }

/* Transitou: azul da casa com um clarão ao centro, ouro no «Parabéns» e um ramo de balões de cada lado */
.festa {
  display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 12.5rem; padding: 2rem 5.1rem; color: #fff;
  background: radial-gradient(circle at 50% 45%, #2f7fe0 0%, #1557b8 38%, #0b3a8a 100%);
  box-shadow: 0 10px 28px rgba(13, 71, 161, 0.32), inset 0 0 0 2px rgba(255, 220, 107, 0.55);
  animation: entrar 0.6s cubic-bezier(0.2, 1.3, 0.4, 1) both;
}
.festa .grito { color: #ffdc6b; font-size: 2.1rem; text-shadow: 0 2px 0 rgba(6, 32, 80, 0.45); }
.festa .resto { margin-top: 0.2rem; color: #fff; font-size: 1.5rem; }
.festa .ano { margin-top: 0.7rem; color: #e3f2fd; }
.ramo { position: absolute; bottom: 0.5rem; width: 5rem; }
.ramo.esq { left: 0.3rem; transform-origin: 50% 100%; animation: baloicar 4.4s ease-in-out infinite alternate; }
.ramo.dir { right: 0.3rem; transform-origin: 50% 100%; animation: baloicar 5s ease-in-out infinite alternate-reverse; }
.papel { position: absolute; width: 0.4rem; height: 0.7rem; border-radius: 1px; }

/* Não transitou: calmo, sem vermelho; o emoji e a frase dizem o que é preciso */
.triste {
  padding: 1.5rem 1.25rem; color: #1c3354; border: 1px solid #c5d6ea;
  background: linear-gradient(180deg, #f4f8fd 0%, #dce8f6 100%);
  box-shadow: 0 6px 18px rgba(13, 42, 82, 0.1);
}
.triste .emoji { width: 7.5rem; margin: 0 auto 0.6rem; }
.triste .frase { color: #1c3354; }
.triste .grito { font-size: 1.9rem; }
.triste .resto { font-size: 1.35rem; }
.triste .motivo { margin-top: 0.5rem; }
.triste .ano { margin-top: 0.35rem; color: #46597a; }

.espera { display: flex; align-items: center; padding: 1rem; text-align: left; border: 1px solid var(--ge-borda); background: var(--bs-body-bg); }
.espera .relogio { flex: none; width: 3rem; height: 3rem; margin-right: 0.9rem; }
.espera .texto { flex: 1 1 0; min-width: 0; }

/* Ecrãs muito estreitos (320 px): tudo um pouco mais pequeno, para a frase caber entre os balões */
@media (max-width: 374.98px) {
  .festa { padding: 1.75rem 4rem; }
  .festa .grito { font-size: 1.6rem; }
  .festa .resto { font-size: 1.2rem; }
  .ramo { width: 3.8rem; }
}
@media (min-width: 768px) {
  .festa { min-height: 15rem; padding: 2rem 11rem; }
  .festa .grito { font-size: 3rem; }
  .festa .resto { font-size: 2.1rem; }
  .ramo { width: 8.2rem; }
  .ramo.esq { left: 1.5rem; }
  .ramo.dir { right: 1.5rem; }
  .triste { display: flex; align-items: center; justify-content: center; padding: 1.75rem; text-align: left; }
  .triste .emoji { flex: none; margin: 0 1.75rem 0 0; }
  .triste .grito { font-size: 2.4rem; }
  .triste .resto { font-size: 1.7rem; }
}

:root[data-bs-theme='dark'] .triste { color: #dbe8f8; border-color: #30435e; background: linear-gradient(180deg, #1c2a3e 0%, #15202f 100%); }
:root[data-bs-theme='dark'] .triste .frase { color: #eef5fd; }
:root[data-bs-theme='dark'] .triste .ano { color: #a9bdd6; }

@keyframes entrar { from { opacity: 0; transform: scale(0.86); } to { opacity: 1; transform: none; } }
@keyframes baloicar { from { transform: rotate(-3deg); } to { transform: rotate(3deg); } }
@media (prefers-reduced-motion: reduce) { .festa, .ramo.esq, .ramo.dir { animation: none; } }
</style>
