<script setup>
import { ramoEscolhivel } from '@/util/cursos.js';
import { computed, reactive, ref } from 'vue';
import { classes as recursoClasses } from '@/api/recursos/estrutura.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import BotaoApagar from '@/components/BotaoApagar.vue';
import { vRotulos } from '@/directivas/rotulos.js';
import { mostrarNoEcra } from '@/util/ecra.js';

const classes = usePedido(() => recursoClasses.listar(), { inicial: [] });
const catalogo = usePedido(() => recursoClasses.doCatalogo(), { inicial: [] });
const accao = useAccao();

const nova = reactive({ codigo: '7', ramo: 'geral' });
const doCatalogo = computed(() => catalogo.dados.value.find((c) => c.codigo === nova.codigo));
async function oferecer() {
  const ramo = nova.codigo === '13' ? 'tecnico_profissional' : ramoEscolhivel(nova.codigo, doCatalogo.value?.ciclo) ? nova.ramo : 'geral';
  await accao.correr(() => recursoClasses.criar({ codigo: nova.codigo, ramo }), 'Classe adicionada com as regras de avaliação por omissão.');
  classes.executar();
}

// Edição das regras de avaliação de uma classe (RF14)
const emEdicao = ref(null);
function editar(c) {
  emEdicao.value = { id: c.id, designacao: c.designacao, escalaMaxima: c.escalaMaxima, notaMinimaAprovacao: c.notaMinimaAprovacao,
                     minimoNegativa: c.minimoNegativa, maxNegativas: c.maxNegativas, classeDeExame: c.classeDeExame,
                     pesosAc: [...(c.pesosAc ?? [20, 20, 20, 20, 20])], numerica: !c.avaliacaoQualitativa && !c.apenasEstagio };
  mostrarNoEcra('regras-titulo');
}
// Os 5 pesos das avaliações contínuas (%) têm de somar 100
const somaPesos = computed(() => (emEdicao.value?.pesosAc ?? []).reduce((a, p) => a + (Number(p) || 0), 0));
const pesosValidos = computed(() => somaPesos.value === 100 && emEdicao.value.pesosAc.every((p) => Number.isInteger(p) && p >= 0));
async function gravar() {
  const { id, designacao, numerica, ...cfg } = emEdicao.value;
  await accao.correr(() => recursoClasses.actualizar(id, cfg), `Regras de ${designacao} actualizadas.`);
  if (!accao.erro.value) { emEdicao.value = null; classes.executar(); }
}

async function apagar(c) {
  await accao.correr(() => recursoClasses.apagar(c.id), `${c.designacao} deixou de ser oferecida.`);
  if (emEdicao.value?.id === c.id) emEdicao.value = null;
  classes.executar();
}

const modo = (c) => (c.avaliacaoQualitativa ? 'Descritiva' : c.apenasEstagio ? 'Estágio e TFC' : c.classeDeExame ? 'Classe de exame' : 'Normal');
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <form class="card card-body shadow-sm mb-3" @submit.prevent="oferecer">
    <h2 class="h6">Oferecer uma classe</h2>
    <div class="row g-2 align-items-end">
      <div class="col-6 col-md-3">
        <label class="form-label" for="c-cod">Classe</label>
        <select id="c-cod" v-model="nova.codigo" class="form-select">
          <option v-for="c in catalogo.dados.value" :key="c.codigo" :value="c.codigo">{{ c.designacao }}</option>
        </select>
      </div>
      <div v-if="ramoEscolhivel(nova.codigo, doCatalogo?.ciclo)" class="col-6 col-md-3">
        <label class="form-label" for="c-ramo">Ramo</label>
        <select id="c-ramo" v-model="nova.ramo" class="form-select">
          <option value="geral">Ensino geral</option><option value="tecnico_profissional">Técnico-profissional</option>
        </select>
      </div>
      <div class="col-12 col-md-3"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Adicionar</button></div>
    </div>
    <p class="form-text mb-0">As regras confirmadas são aplicadas por omissão: Primário 0–10 (aprovação ≥ 5), restantes 0–20 (≥ 10);
      exame na 6.ª, 9.ª e 12.ª; Iniciação descritiva; 13.ª só estágio. Pode ajustá-las depois.</p>
  </form>

  <EstadoPedido :carregando="classes.carregando.value" :erro="classes.erro.value" :vazio="classes.dados.value.length === 0"
                texto-vazio="A escola ainda não oferece nenhuma classe." @repetir="classes.executar()">
    <div v-rotulos class="table-responsive tabela-cartoes card shadow-sm">
      <table class="table table-sm table-hover mb-0 align-middle">
        <thead><tr><th>Classe</th><th>Avaliação</th><th>Escala</th><th>Aprovação</th><th>Transição</th>
          <th title="Pesos das avaliações contínuas no MAC">Pesos AV1–AV5</th><th></th></tr></thead>
        <tbody>
          <tr v-for="c in classes.dados.value" :key="c.id">
            <td>{{ c.designacao }}</td>
            <td>{{ modo(c) }}</td>
            <td>0–{{ c.escalaMaxima }}</td>
            <td>≥ {{ c.notaMinimaAprovacao }}</td>
            <td class="small">
              <template v-if="c.classeDeExame">Todas positivas</template>
              <template v-else-if="c.avaliacaoQualitativa || c.apenasEstagio">—</template>
              <template v-else>Até {{ c.maxNegativas }} negativas &gt; {{ c.minimoNegativa }}, fora das disciplinas-chave</template>
            </td>
            <td class="small text-nowrap">{{ c.avaliacaoQualitativa || c.apenasEstagio ? '—' : (c.pesosAc ?? []).map((p) => `${p}%`).join(' · ') }}</td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="editar(c)">Regras</button>
              <BotaoApagar :nome="c.designacao" aviso="Os planos curriculares desta classe também são apagados. Só é possível se ainda não tiver turmas."
                           :desactivado="accao.ocupado.value" @apagar="apagar(c)" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </EstadoPedido>

  <form v-if="emEdicao" class="card card-body shadow-sm mt-3" @submit.prevent="gravar">
    <h2 id="regras-titulo" class="h6">Regras de avaliação: {{ emEdicao.designacao }}</h2>
    <div class="row g-2">
      <div class="col-6 col-md-2">
        <label class="form-label" for="r-esc">Escala</label>
        <select id="r-esc" v-model.number="emEdicao.escalaMaxima" class="form-select"><option :value="10">0–10</option><option :value="20">0–20</option></select>
      </div>
      <div class="col-6 col-md-2"><label class="form-label" for="r-apr">Aprovação ≥</label><input id="r-apr" v-model.number="emEdicao.notaMinimaAprovacao" type="number" step="0.5" min="0" max="20" class="form-control" /></div>
      <div class="col-6 col-md-3"><label class="form-label" for="r-min">Negativa tem de ser &gt;</label><input id="r-min" v-model.number="emEdicao.minimoNegativa" type="number" step="0.5" min="0" max="20" class="form-control" /></div>
      <div class="col-6 col-md-2"><label class="form-label" for="r-max">Máx. negativas</label><input id="r-max" v-model.number="emEdicao.maxNegativas" type="number" min="0" max="10" class="form-control" /></div>
      <div class="col-12 col-md-3 d-flex align-items-end">
        <div class="form-check"><input id="r-ex" v-model="emEdicao.classeDeExame" class="form-check-input" type="checkbox" /><label class="form-check-label" for="r-ex">Classe de exame</label></div>
      </div>
    </div>
    <fieldset v-if="emEdicao.numerica" class="mt-3">
      <legend class="h6 mb-1">Pesos das avaliações contínuas no MAC</legend>
      <div class="row g-2">
        <div v-for="k in [0, 1, 2, 3, 4]" :key="k" class="col-4 col-md-2">
          <label class="form-label small" :for="`r-ac${k}`">AV{{ k + 1 }} (%)</label>
          <input :id="`r-ac${k}`" v-model.number="emEdicao.pesosAc[k]" type="number" min="0" max="100" step="1" class="form-control"
                 :class="{ 'is-invalid': !pesosValidos }" />
        </div>
        <div class="col-12 col-md-2 d-flex align-items-end">
          <span class="small" :class="pesosValidos ? 'text-body-secondary' : 'text-danger'">Soma: {{ somaPesos }}%</span>
        </div>
      </div>
      <p class="form-text mb-0">MAC = média ponderada das AV lançadas; se faltar alguma, os pesos das lançadas são reajustados.
        Um peso 0 deixa essa AV de fora. Ao mudar os pesos, o MAC é recalculado nos trimestres ainda não publicados.</p>
    </fieldset>
    <div class="mt-3 d-flex gap-2">
      <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || (emEdicao.numerica && !pesosValidos)">Gravar</button>
      <button type="button" class="btn btn-outline-secondary" @click="emEdicao = null">Cancelar</button>
    </div>
  </form>
</template>
