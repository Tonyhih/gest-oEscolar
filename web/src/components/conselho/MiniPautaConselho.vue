<script setup>
import { computed, ref } from 'vue';
import { nota1, notaInteira } from '@/util/formatar.js';
import { celulaDoTrimestre, colunasDoTrimestre } from '@/util/conselho.js';
import { useTelemovel } from '@/composables/useEcra.js';
import BotaoVoto from './BotaoVoto.vue';
import NotaComVoto from './NotaComVoto.vue';
import '@/estilos/mini-pauta.css';

// A mini-pauta de uma disciplina no conselho de notas: as notas do trimestre escolhido (só de leitura), a média final,
// a coluna «Voto» e a nota final. As notas do professor ficam sempre à vista; por baixo, a azul, as que o voto mudou.
const props = defineProps({ pauta: { type: Object, required: true }, podeVotar: { type: Boolean, default: false } });
defineEmits(['votar']);

const telemovel = useTelemovel();
const trimestre = ref(3);
const k = computed(() => trimestre.value - 1);
const minima = computed(() => Number(props.pauta.notaMinimaAprovacao));
const colunas = computed(() => colunasDoTrimestre(props.pauta, k.value));
const nomeMedia = computed(() => props.pauta.nomeMedia ?? 'MFD');
const negativa = (v) => v !== null && v !== undefined && v < minima.value;
const haVotos = computed(() => props.pauta.linhas.some((l) => l.ajuste));
const mudou = (a, b) => (b === null || b === undefined || b === a ? null : b);
</script>

<template>
  <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
    <div class="btn-group" role="group" aria-label="Trimestre da mini-pauta">
      <button v-for="t in [1, 2, 3]" :key="t" type="button" class="btn" :class="t === trimestre ? 'btn-primary' : 'btn-outline-primary'"
              :aria-pressed="t === trimestre" @click="trimestre = t">{{ t }}.º T</button>
    </div>
    <span v-if="haVotos" class="small text-body-secondary"><span class="legenda-voto">12,5</span> nota com o voto; a do professor fica por cima.</span>
  </div>

  <!-- Telemóvel: um cartão por aluno -->
  <div v-if="telemovel" class="mini-pauta" data-mini-pauta="cartoes">
    <section v-for="(l, i) in pauta.linhas" :key="l.matricula" class="cartao-aluno mb-2" :aria-label="l.aluno.nome">
      <h3 class="cartao-nome"><span class="numero">{{ i + 1 }}</span>{{ l.aluno.nome }}</h3>
      <div class="cartao-campos">
        <div v-for="c in colunas" :key="c.chave" class="campo" :class="{ prova: c.tipo === 'prova' }">
          <span class="campo-nome" :title="c.titulo">{{ c.nome }}</span>
          <NotaComVoto v-bind="celulaDoTrimestre(l, k, c.chave)" :minima="minima" />
        </div>
      </div>
      <div class="cartao-voto">
        <div><span class="campo-nome">Média final</span><strong :class="{ negativa: negativa(l.notaCalculada) }">{{ notaInteira(l.notaCalculada) }}</strong></div>
        <div><span class="campo-nome">Voto</span><BotaoVoto :linha="l" :minima="minima" :pode-votar="podeVotar" :sigla="pauta.disciplina.sigla" @votar="$emit('votar', l)" /></div>
        <div><span class="campo-nome">Final</span><strong :class="{ negativa: negativa(l.notaFinal) }">{{ notaInteira(l.notaFinal) }}</strong></div>
      </div>
    </section>
  </div>

  <!-- Computador e tablet: a grelha -->
  <div v-else class="mini-pauta card shadow-sm" data-mini-pauta="tabela">
    <div class="table-responsive">
      <table class="table grelha mb-0">
        <caption class="visually-hidden">Mini-pauta de {{ pauta.disciplina.nome }}, {{ trimestre }}.º trimestre, com a média final e o voto do conselho</caption>
        <thead>
          <tr>
            <th scope="col" class="aluno">Aluno</th>
            <th v-for="c in colunas" :key="c.chave" scope="col" :class="{ prova: c.tipo === 'prova', calc: c.tipo === 'media' }" :title="c.titulo">{{ c.nome }}</th>
            <th scope="col" class="calc fim" title="Média das médias trimestrais">{{ nomeMedia }}</th>
            <template v-if="pauta.classeDeExame">
              <th scope="col" class="prova" title="Prova final">PF</th><th scope="col" class="calc" title="Classificação final">CF</th>
            </template>
            <th scope="col" class="calc" title="Média final arredondada, sem o voto">Média final</th>
            <th scope="col" title="O que falta para a nota mínima">Voto</th>
            <th scope="col" class="mt" title="Nota final, com o voto">Final</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(l, i) in pauta.linhas" :key="l.matricula">
            <th scope="row" class="aluno"><span class="numero">{{ i + 1 }}</span>{{ l.aluno.nome }}</th>
            <td v-for="c in colunas" :key="c.chave" :class="{ prova: c.tipo === 'prova', calc: c.tipo === 'media' }">
              <NotaComVoto v-bind="celulaDoTrimestre(l, k, c.chave)" :minima="minima" /></td>
            <td class="calc fim"><NotaComVoto :nota="l.mfd" :com-voto="mudou(l.mfd, l.ajuste?.mfd)" :minima="minima" /></td>
            <template v-if="pauta.classeDeExame">
              <td class="prova">{{ nota1(l.exame) }}</td>
              <td class="calc"><NotaComVoto :nota="l.cf" :com-voto="mudou(l.cf, l.ajuste?.cf)" :minima="minima" /></td>
            </template>
            <td class="calc"><span :class="{ negativa: negativa(l.notaCalculada) }">{{ notaInteira(l.notaCalculada) }}</span></td>
            <td><BotaoVoto :linha="l" :minima="minima" :pode-votar="podeVotar" :sigla="pauta.disciplina.sigla" @votar="$emit('votar', l)" /></td>
            <td class="mt" :class="{ negativa: negativa(l.notaFinal) }">{{ notaInteira(l.notaFinal) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.legenda-voto { padding: 0.05rem 0.4rem; border-radius: 0.4rem; font-weight: 700; background: var(--bs-primary-bg-subtle); color: var(--bs-primary-text-emphasis); }
.cartao-voto { display: grid; grid-template-columns: 1fr 1.4fr 1fr; gap: 0.5rem; margin-top: 0.7rem; padding-top: 0.6rem; border-top: 1px solid var(--ge-borda); text-align: center; }
.cartao-voto .campo-nome { display: block; margin-bottom: 0.2rem; }
.cartao-voto strong { font-size: var(--ge-fs-20); }
.cartao-voto :deep(.btn) { width: 100%; min-height: 44px; }
</style>
