<script setup>
import { computed, ref, watch } from 'vue';
import { api, descarregar } from '@/api/cliente.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { nota1, notaInteira } from '@/util/formatar.js';
import { corDisciplina } from '@/util/disciplinas.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Mapa geral, visão única: todas as disciplinas do professor na turma numa só tabela, com a média de cada
// trimestre (T1, T2, T3) e a nota final (MFD, MF ou CF) de cada aluno. No telemóvel, uma disciplina de cada vez.
const props = defineProps({ turma: { type: Object, required: true } });
const emit = defineEmits(['voltar']);
const accao = useAccao();
const pedido = usePedido(() => api.get(`/turmas/${props.turma.id}/visao-unica`));
const v = computed(() => pedido.dados.value);
const minima = computed(() => v.value?.notaMinimaAprovacao ?? 10);
const negativa = (x) => x !== null && x !== undefined && Number(x) < minima.value;

// Disciplina visível no telemóvel (no computador vêem-se todas)
const escolhida = ref(null);
watch(v, (d) => { if (d && !d.disciplinas.some((x) => x.id === escolhida.value)) escolhida.value = d.disciplinas[0]?.id ?? null; });
const oculta = (d) => ({ oculta: d.id !== escolhida.value });

const pdf = () => accao.correr(() => descarregar(`/turmas/${props.turma.id}/visao-unica/pdf`,
  `mapa-geral-${props.turma.designacao.replace(/[ªº]/g, '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`));
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
    <div>
      <button type="button" class="btn btn-link px-0 mb-1 voltar" @click="emit('voltar')">← Voltar</button>
      <h1 class="h4 mb-0">{{ turma.designacao }} · Visão única</h1>
    </div>
    <button type="button" class="btn btn-primary d-inline-flex align-items-center gap-2" :disabled="accao.ocupado.value || !v" @click="pdf">
      <IconeMenu nome="imprimir" :tamanho="16" />{{ accao.ocupado.value ? 'A preparar…' : 'Imprimir PDF' }}
    </button>
  </div>
  <MensagemAccao :erro="accao.erro.value" />

  <EstadoPedido :carregando="pedido.carregando.value" :erro="pedido.erro.value" :vazio="!!v && v.linhas.length === 0"
                texto-vazio="Não há alunos avaliados nesta turma." @repetir="pedido.executar()">
    <template v-if="v">
      <!-- No telemóvel: escolher a disciplina -->
      <div class="escolher d-sm-none mb-2" role="group" aria-label="Disciplina a mostrar">
        <button v-for="d in v.disciplinas" :key="d.id" type="button" class="disciplina" :class="[corDisciplina(d.sigla), { activa: d.id === escolhida }]"
                :aria-pressed="d.id === escolhida" @click="escolhida = d.id">{{ d.sigla }}</button>
      </div>

      <div class="card shadow-sm">
        <div class="table-responsive">
          <table id="visao-unica" class="table table-sm align-middle mb-0 mapa">
            <caption class="visually-hidden">Média de cada trimestre e nota final de cada aluno, por disciplina</caption>
            <thead>
              <tr>
                <th rowspan="2" scope="col" class="num">N.º</th>
                <th rowspan="2" scope="col" class="nome">Aluno</th>
                <th v-for="d in v.disciplinas" :key="d.id" colspan="4" scope="colgroup" class="grupo text-center"
                    :class="[corDisciplina(d.sigla), oculta(d)]" :title="d.nome" :data-disciplina="d.sigla">{{ d.sigla }}</th>
              </tr>
              <tr>
                <template v-for="d in v.disciplinas" :key="d.id">
                  <th scope="col" class="text-center inicio" :class="oculta(d)" title="Média do 1.º trimestre">T1</th>
                  <th scope="col" class="text-center" :class="oculta(d)" title="Média do 2.º trimestre">T2</th>
                  <th scope="col" class="text-center" :class="oculta(d)" title="Média do 3.º trimestre">T3</th>
                  <th scope="col" class="text-center destaque" :class="oculta(d)" :title="v.classeDeExame ? 'Classificação final' : 'Média final da disciplina'">{{ v.nomeFinal }}</th>
                </template>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in v.linhas" :key="l.matricula">
                <td class="num text-body-secondary">{{ i + 1 }}</td>
                <th scope="row" class="nome fw-normal">{{ l.aluno.nome }}</th>
                <template v-for="d in v.disciplinas" :key="d.id">
                  <td v-for="(mt, k) in l.notas[d.id].mts" :key="k" class="text-center" :class="[oculta(d), { inicio: k === 0, negativa: negativa(mt) }]">{{ nota1(mt) }}</td>
                  <td class="text-center destaque fw-bold" :class="[oculta(d), { negativa: negativa(l.notas[d.id].final) }]" data-coluna="final">
                    {{ notaInteira(l.notas[d.id].final) }}<sup v-if="l.notas[d.id].votos" title="Com valores votados no conselho de notas">v</sup>
                  </td>
                </template>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td class="num"></td>
                <th scope="row" class="nome">Média da turma</th>
                <template v-for="d in v.disciplinas" :key="d.id">
                  <td v-for="(x, k) in v.medias[d.id].mts" :key="k" class="text-center fw-bold" :class="[oculta(d), { inicio: k === 0 }]">{{ nota1(x) }}</td>
                  <td class="text-center destaque fw-bold" :class="oculta(d)">{{ nota1(v.medias[d.id].final) }}</td>
                </template>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <p class="small text-body-secondary mt-2 mb-0">
        T1, T2 e T3: média de cada trimestre (MT).
        <template v-if="v.classeDeExame">CF: classificação final (CAP × 0,4 + PF × 0,6), arredondada.</template>
        <template v-else>{{ v.nomeFinal }}: média dos três trimestres, arredondada.</template>
        A vermelho, as notas abaixo de {{ minima }} valores; «v», com valores votados no conselho de notas.
      </p>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.voltar { text-decoration: none; font-weight: 600; }
.escolher { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.disciplina {
  border: 2px solid transparent; border-radius: 999px; padding: 0.3rem 0.9rem; font-weight: 800; font-size: 0.85rem;
  background: var(--disc-fundo); color: var(--disc-texto); opacity: 0.65;
}
.disciplina.activa { opacity: 1; border-color: currentColor; }
.mapa { font-size: 0.9rem; }
.mapa thead th { background: var(--ge-cabecalho-tabela); font-size: 0.8rem; white-space: nowrap; }
.mapa thead th.grupo { background: var(--disc-fundo); color: var(--disc-texto); font-weight: 800; letter-spacing: 0; }
.mapa td { white-space: nowrap; }
.mapa .num { width: 2.5rem; }
.mapa .nome { min-width: 14rem; white-space: normal; }
.mapa .destaque { background: var(--bs-primary-bg-subtle); }
/* Separa as disciplinas com uma linha vertical */
.mapa .inicio, .mapa .grupo { border-left: 2px solid var(--ge-borda); }
.mapa .negativa { color: var(--bs-danger); font-weight: 700; }
.mapa tfoot th, .mapa tfoot td { border-top: 2px solid var(--ge-borda); }
@media (max-width: 575.98px) {
  .mapa { font-size: 0.85rem; }
  .mapa .oculta { display: none; }
  .mapa .num { display: none; }
  .mapa .nome { min-width: 8rem; }
  .mapa .inicio, .mapa .grupo { border-left: 0; }
}
</style>
