<script setup>
import { computed, reactive } from 'vue';
import { api } from '@/api/cliente.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { data as fData } from '@/util/formatar.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import BotaoApagar from '@/components/BotaoApagar.vue';

// Anos lectivos e trimestres. Os trimestres abrem e fecham sozinhos pelas datas (os anos novos começam
// assim); a direcção só mexe para prolongar o prazo da escola ou de uma turma. Quem preferir, abre e fecha à mão.
const { dados, carregando, erro, executar } = usePedido(() => api.get('/anos-lectivos'), { inicial: [] });
const accao = useAccao();
// Só o director torna activo outro ano lectivo (o subdirector pedagógico cria anos e abre trimestres)
const podeActivar = useAutenticacao().perfil === 'director';

const ano = new Date().getFullYear();
const novo = reactive({
  designacao: `${ano}/${ano + 1}`,
  trimestresPelasDatas: true,
  trimestres: [
    { numero: 1, inicio: `${ano}-09-01`, fim: `${ano}-12-18`, aberto: true },
    { numero: 2, inicio: `${ano + 1}-01-04`, fim: `${ano + 1}-04-02`, aberto: false },
    { numero: 3, inicio: `${ano + 1}-04-12`, fim: `${ano + 1}-07-16`, aberto: false },
  ],
});

async function criar() {
  await accao.correr(() => api.post('/anos-lectivos', novo), 'Ano lectivo criado.');
  executar();
}
async function activar(a) {
  await accao.correr(() => api.post(`/anos-lectivos/${a.id}/activar`), `${a.designacao} é agora o ano lectivo activo.`);
  executar();
}
async function apagar(a) {
  await accao.correr(() => api.delete(`/anos-lectivos/${a.id}`), `${a.designacao} apagado.`);
  executar();
}
const dia = (v) => (v ? String(v).slice(0, 10) : null);
/** Os trimestres como a API os recebe (o interruptor manual vai em «aberto»). */
const trimestresDe = (a, muda = () => ({})) => a.trimestres.map((x) => ({
  numero: x.numero, inicio: dia(x.inicio), fim: dia(x.fim), aberto: x.abertoManual ?? x.aberto, ...muda(x) }));

async function mudarModo(a, pelasDatas) {
  await accao.correr(() => api.patch(`/anos-lectivos/${a.id}`, { trimestresPelasDatas: pelasDatas }),
    pelasDatas ? 'Os trimestres passam a abrir e fechar sozinhos pelas datas.' : 'Os trimestres passam a abrir e fechar à mão.');
  executar();
}
/** À mão: abrir ou fechar um trimestre para o lançamento de notas. */
async function alternarTrimestre(a, t) {
  const manual = t.abertoManual ?? t.aberto;
  await accao.correr(() => api.patch(`/anos-lectivos/${a.id}`, { trimestres: trimestresDe(a, (x) => (x.numero === t.numero ? { aberto: !manual } : {})) }),
    `${t.numero}.º trimestre ${manual ? 'fechado' : 'aberto'} para lançamento.`);
  executar();
}
// Prazo da escola prolongado (pelas datas): uma data por trimestre, a escrever antes de gravar
const prazos = reactive({});
const prazoDe = (a, t) => prazos[`${a.id}-${t.numero}`] ?? dia(t.prolongadoAte) ?? '';
async function prolongar(a, t, ate) {
  await accao.correr(() => api.patch(`/anos-lectivos/${a.id}`, { trimestres: trimestresDe(a, (x) => (x.numero === t.numero ? { prolongadoAte: ate || null } : {})) }),
    ate ? `${t.numero}.º trimestre: prazo prolongado até ${fData(ate)}.` : `${t.numero}.º trimestre: o prazo volta a ser o fim do trimestre.`);
  delete prazos[`${a.id}-${t.numero}`];
  executar();
}
/** O estado que vale agora, com o motivo quando é pelas datas. */
function estado(a, t) {
  if (!a.trimestresPelasDatas) return t.aberto ? 'Aberto para notas' : 'Fechado';
  const hoje = new Date().toISOString().slice(0, 10);
  if (t.aberto) return dia(t.prolongadoAte) && hoje > dia(t.fim) ? `Aberto (prazo prolongado até ${fData(t.prolongadoAte)})` : 'Aberto para notas';
  return hoje < dia(t.inicio) ? `Abre a ${fData(t.inicio)}` : 'Fechado';
}

// Prazo prolongado só para uma turma (ano lectivo activo)
const activo = computed(() => dados.value.find((a) => a.activo));
const turmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });
const prolongamentos = usePedido(() => (activo.value ? api.get(`/anos-lectivos/${activo.value.id}/prolongamentos`) : Promise.resolve([])), { inicial: [], imediato: false });
const nomeTurma = computed(() => Object.fromEntries(turmas.dados.value.map((t) => [t.id, t.designacao])));
const pt = reactive({ turma: '', trimestre: 1, ate: '' });
async function prolongarTurma(turma, trimestre, ate) {
  const r = await accao.correr(() => recursoTurmas.prolongarTrimestre(turma, trimestre, { ate: ate || null }, undefined, { fila: false }),
    ate ? `${nomeTurma.value[turma] ?? 'Turma'}: prazo do ${trimestre}.º trimestre prolongado até ${fData(ate)}.`
      : `${nomeTurma.value[turma] ?? 'Turma'}: prolongamento do ${trimestre}.º trimestre retirado.`);
  if (r) { pt.turma = ''; pt.ate = ''; }
  prolongamentos.executar();
}
let carregouProlongamentos = false;
const carregarProlongamentos = () => { if (activo.value && !carregouProlongamentos) { carregouProlongamentos = true; prolongamentos.executar(); } };
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <EstadoPedido :carregando="carregando" :erro="erro" :vazio="dados.length === 0" texto-vazio="Ainda não há anos lectivos." @repetir="executar()">
    <div v-for="a in dados" :key="a.id" class="card shadow-sm mb-3">
      <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
        <strong>{{ a.designacao }}</strong>
        <div class="form-check form-switch mb-0 small me-auto ms-3">
          <input :id="`datas-${a.id}`" class="form-check-input" type="checkbox" role="switch" :checked="a.trimestresPelasDatas"
                 :disabled="accao.ocupado.value" @change="mudarModo(a, $event.target.checked)" />
          <label class="form-check-label" :for="`datas-${a.id}`">Abrir e fechar os trimestres pelas datas</label>
        </div>
        <span v-if="a.activo" class="badge text-bg-success">Activo</span>
        <span v-else class="d-flex gap-2">
          <button v-if="podeActivar" type="button" class="btn btn-sm btn-outline-success" @click="activar(a)">Tornar activo</button>
          <BotaoApagar :nome="`o ano lectivo ${a.designacao}`" aviso="Os trimestres deste ano também são apagados. Só é possível se ainda não tiver turmas."
                       :desactivado="accao.ocupado.value" @apagar="apagar(a)" />
        </span>
      </div>
      <ul class="list-group list-group-flush">
        <li v-for="t in a.trimestres" :key="t.numero" class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2" :data-trimestre="t.numero">
          <span>{{ t.numero }}.º trimestre: {{ fData(t.inicio) }} a {{ fData(t.fim) }}</span>
          <span class="d-flex flex-wrap align-items-center gap-2">
            <span class="badge" :class="t.aberto ? 'text-bg-primary' : 'text-bg-secondary'">{{ estado(a, t) }}</span>
            <!-- Pelas datas: só se mexe para prolongar o prazo da escola -->
            <template v-if="a.trimestresPelasDatas">
              <label class="visually-hidden" :for="`pr-${a.id}-${t.numero}`">Prolongar o {{ t.numero }}.º trimestre até</label>
              <input :id="`pr-${a.id}-${t.numero}`" type="date" class="form-control form-control-sm w-auto" :min="dia(t.fim)"
                     :value="prazoDe(a, t)" @input="prazos[`${a.id}-${t.numero}`] = $event.target.value" />
              <button type="button" class="btn btn-sm btn-outline-primary" :disabled="accao.ocupado.value || !prazoDe(a, t) || prazoDe(a, t) === dia(t.prolongadoAte)"
                      @click="prolongar(a, t, prazoDe(a, t))">Prolongar</button>
              <button v-if="t.prolongadoAte" type="button" class="btn btn-sm btn-outline-secondary" :disabled="accao.ocupado.value"
                      @click="prolongar(a, t, null)">Tirar</button>
            </template>
            <button v-else type="button" class="btn btn-sm btn-outline-secondary" @click="alternarTrimestre(a, t)">{{ (t.abertoManual ?? t.aberto) ? 'Fechar' : 'Abrir' }}</button>
          </span>
        </li>
      </ul>
      <!-- Prazo de uma turma (só no ano activo) -->
      <details v-if="a.activo" class="card-footer small" @toggle="carregarProlongamentos">
        <summary>Prolongar o prazo de uma turma<template v-if="prolongamentos.dados.value.length"> ({{ prolongamentos.dados.value.length }})</template></summary>
        <ul v-if="prolongamentos.dados.value.length" class="list-unstyled my-2">
          <li v-for="p in prolongamentos.dados.value" :key="`${p.turma}-${p.trimestre}`" class="d-flex align-items-center gap-2 mb-1">
            <span>{{ nomeTurma[p.turma] ?? 'Turma' }} · {{ p.trimestre }}.º trimestre até {{ fData(p.ate) }}</span>
            <button type="button" class="btn btn-sm btn-link p-0" :disabled="accao.ocupado.value" @click="prolongarTurma(p.turma, p.trimestre, null)">Tirar</button>
          </li>
        </ul>
        <form class="d-flex flex-wrap align-items-end gap-2 mt-2" @submit.prevent="prolongarTurma(pt.turma, pt.trimestre, pt.ate)">
          <div><label class="form-label small mb-0" for="pt-turma">Turma</label>
            <select id="pt-turma" v-model="pt.turma" class="form-select form-select-sm" required>
              <option value="" disabled>—</option>
              <option v-for="t in turmas.dados.value" :key="t.id" :value="t.id">{{ t.designacao }}</option>
            </select></div>
          <div><label class="form-label small mb-0" for="pt-tri">Trimestre</label>
            <select id="pt-tri" v-model.number="pt.trimestre" class="form-select form-select-sm">
              <option v-for="n in [1, 2, 3]" :key="n" :value="n">{{ n }}.º</option>
            </select></div>
          <div><label class="form-label small mb-0" for="pt-ate">Até</label>
            <input id="pt-ate" v-model="pt.ate" type="date" class="form-control form-control-sm" required /></div>
          <button type="submit" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value">Prolongar</button>
        </form>
        <p class="text-body-secondary mt-2 mb-0">Só essa turma continua a poder lançar notas até ao dia escolhido. Fica na auditoria.</p>
      </details>
    </div>
  </EstadoPedido>

  <form class="card card-body shadow-sm" @submit.prevent="criar">
    <h2 class="h6">Novo ano lectivo</h2>
    <div class="row g-2">
      <div class="col-md-3"><label class="form-label" for="a-des">Designação</label><input id="a-des" v-model="novo.designacao" class="form-control" pattern="\d{4}/\d{4}" required /></div>
      <div class="col-md-9 d-flex align-items-end">
        <div class="form-check form-switch mb-2">
          <input id="a-datas" v-model="novo.trimestresPelasDatas" class="form-check-input" type="checkbox" role="switch" />
          <label class="form-check-label" for="a-datas">Abrir e fechar os trimestres pelas datas</label>
        </div>
      </div>
    </div>
    <div v-for="t in novo.trimestres" :key="t.numero" class="row g-2 mt-1 align-items-end">
      <div class="col-4 col-md-2 small fw-semibold pb-2">{{ t.numero }}.º trimestre</div>
      <div class="col-4 col-md-3"><label class="form-label small" :for="`ti${t.numero}`">Início</label><input :id="`ti${t.numero}`" v-model="t.inicio" type="date" class="form-control" required /></div>
      <div class="col-4 col-md-3"><label class="form-label small" :for="`tf${t.numero}`">Fim</label><input :id="`tf${t.numero}`" v-model="t.fim" type="date" class="form-control" required /></div>
    </div>
    <div class="mt-3"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Criar ano lectivo</button></div>
  </form>
</template>
