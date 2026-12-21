<script setup>
import { computed } from 'vue';
import { nota1 } from '@/util/formatar.js';
import { colunasMiniPauta, linhasTrimestre, valorMiniPauta } from '@/util/portal.js';
import { useTelemovel } from '@/composables/useEcra.js';
import '@/estilos/mini-pauta.css';

// A mini pauta do aluno: a mesma grelha do professor em «Lançar notas» (mesmas colunas, cores e responsividade),
// só de leitura e com uma linha por disciplina em vez de uma por aluno. AV1–AV5 em branco, as provas em laranja-claro,
// o MAC e a MT (calculados) em cinzento. No telemóvel, um cartão por disciplina, como os cartões dos alunos do professor.
const props = defineProps({
  disciplinas: { type: Array, required: true },
  trimestre: { type: Number, required: true },
  nomesProvas: { type: Array, default: () => ['NPP', 'NPT'] },
  notaMinima: { type: Number, default: 10 },
  titulo: { type: String, default: 'Notas' },
});
const telemovel = useTelemovel();
const linhas = computed(() => linhasTrimestre(props.disciplinas, props.trimestre));
const soMac = computed(() => linhas.value.length > 0 && linhas.value.every((l) => l.soMac));
const colunas = computed(() => colunasMiniPauta(props.nomesProvas, { soMac: soMac.value }));
const ehProva = (c) => ['npp', 'npt'].includes(c.campo);
const negativa = (v) => v !== null && v !== undefined && v < props.notaMinima;
const valor = (l, c) => valorMiniPauta(l, c.campo);
const comMt = computed(() => linhas.value.filter((l) => l.mt !== null));
const media = computed(() => (comMt.value.length
  ? Math.round((10 * comMt.value.reduce((t, l) => t + l.mt, 0)) / comMt.value.length) / 10 : null));
const negativas = computed(() => comMt.value.filter((l) => negativa(l.mt)).length);
</script>

<template>
  <div class="card shadow-sm grelha-cartao mini-pauta" :aria-label="titulo" data-mini-pauta-trimestre>
    <div v-if="!telemovel" class="grelha-rolar">
      <table class="table table-sm mb-0 grelha">
        <thead>
          <tr>
            <th scope="col" class="aluno">Disciplina</th>
            <template v-for="(c, k) in colunas" :key="c.campo">
              <th scope="col" :class="{ prova: ehProva(c) }" :title="c.titulo">{{ c.nome }}</th>
              <th v-if="k === 4" scope="col" class="calc" title="Média das avaliações contínuas">MAC</th>
            </template>
            <th scope="col" class="calc mt" :title="soMac ? 'Média do trimestre (igual ao MAC)' : 'Média do trimestre'">MT</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(l, i) in linhas" :key="l.sigla">
            <th scope="row" class="aluno" :title="l.nome"><span class="numero">{{ i + 1 }}</span>{{ l.nome }}</th>
            <template v-for="(c, k) in colunas" :key="c.campo">
              <td :class="{ prova: ehProva(c) }">
                <span :class="{ negativa: ehProva(c) && negativa(valor(l, c)), vazio: valor(l, c) === null }">{{ nota1(valor(l, c)) }}</span>
              </td>
              <td v-if="k === 4" class="calc" :class="{ negativa: negativa(l.mac), vazio: l.mac === null }">{{ nota1(l.mac) }}</td>
            </template>
            <td class="calc mt" :class="{ negativa: negativa(l.mt), vazio: l.mt === null }">{{ nota1(l.mt) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Telemóvel: um cartão por disciplina, com as notas lidas e as médias por baixo -->
    <ol v-else class="cartoes-notas list-unstyled mb-0">
      <li v-for="(l, i) in linhas" :key="l.sigla" class="cartao-aluno" data-cartao-disciplina>
        <p class="cartao-nome"><span class="numero">{{ i + 1 }}</span>{{ l.nome }}</p>
        <div class="cartao-campos">
          <div v-for="c in colunas" :key="c.campo" class="campo" :class="{ prova: ehProva(c) }">
            <span class="campo-nome" :title="c.titulo">{{ c.nome }}</span>
            <span class="nota-lida" :class="{ negativa: ehProva(c) && negativa(valor(l, c)), vazio: valor(l, c) === null }">{{ nota1(valor(l, c)) }}</span>
          </div>
        </div>
        <dl class="cartao-medias">
          <div><dt>MAC</dt><dd :class="{ negativa: negativa(l.mac), vazio: l.mac === null }">{{ nota1(l.mac) }}</dd></div>
          <div><dt>MT</dt><dd :class="{ negativa: negativa(l.mt), vazio: l.mt === null }">{{ nota1(l.mt) }}</dd></div>
        </dl>
      </li>
    </ol>

    <div class="barra">
      <span class="progresso" :title="`Disciplinas com MT: ${comMt.length} de ${linhas.length}`">
        <span class="progresso-trilho"><span :style="{ width: `${(comMt.length / (linhas.length || 1)) * 100}%` }" /></span>
        {{ comMt.length }}/{{ linhas.length }}
      </span>
      <span class="resumo-mini-pauta">Média das MT <strong :class="{ negativa: negativa(media) }">{{ nota1(media) }}</strong></span>
      <span class="resumo-mini-pauta" :class="{ 'text-danger fw-semibold': negativas }">
        {{ negativas }} {{ negativas === 1 ? 'negativa' : 'negativas' }}</span>
    </div>
  </div>
</template>

<style scoped>
.resumo-mini-pauta { font-size: var(--ge-fs-14); color: var(--bs-secondary-color); }
.resumo-mini-pauta strong { color: var(--bs-body-color); }
</style>
