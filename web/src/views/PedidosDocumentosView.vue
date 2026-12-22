<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { pedidosDocumentos } from '@/api/recursos/academico.js';
import { alunos as recursoAlunos } from '@/api/recursos/alunos.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { data as fData, dataHora } from '@/util/formatar.js';
import {
  ESTADOS_PEDIDO, TIPOS_DOCUMENTO, accoesPedido, ligacaoWhatsApp, mensagemPronto, normalizarTelefone, prazoPedido,
} from '@/util/direccao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Pedidos de documentos à secretaria (declarações, certificados, termos…): uma fila com o estado de cada pedido,
// pendente → pronto → entregue (ou cancelado). O filtro fica no endereço (?estado=).
const auth = useAutenticacao();
const route = useRoute();
const router = useRouter();
const accao = useAccao();
const FILTROS = [
  { id: 'abertos', texto: 'Por tratar' }, { id: 'pendente', texto: 'Pendentes' }, { id: 'pronto', texto: 'Prontos' },
  { id: 'entregue', texto: 'Entregues' }, { id: 'todos', texto: 'Todos' },
];
const filtro = computed(() => (FILTROS.some((f) => f.id === route.query.estado) ? route.query.estado : 'abertos'));
const lista = usePedido(() => pedidosDocumentos.listar({ estado: filtro.value }));
watch(filtro, () => lista.executar());
const contagem = computed(() => lista.dados.value?.contagem ?? {});
const numero = (f) => ({ abertos: (contagem.value.pendente ?? 0) + (contagem.value.pronto ?? 0), pendente: contagem.value.pendente, pronto: contagem.value.pronto })[f];
const escola = computed(() => auth.utilizador?.escola?.nome ?? '');

// ---- Novo pedido
const aberto = ref(route.query.novo === '1');
const vazio = () => ({ aluno: null, tipo: 'declaracao_frequencia', descricao: '', requerente: '', telefone: '', prazo: '' });
const novo = reactive(vazio());
const pesquisa = ref('');
const encontrados = usePedido(() => (pesquisa.value.trim().length >= 2
  ? recursoAlunos.listar({ pesquisa: pesquisa.value.trim(), limite: 8 }) : Promise.resolve({ dados: [] })), { inicial: { dados: [] }, imediato: false });
let espera;
function pesquisar() {
  clearTimeout(espera);
  espera = setTimeout(() => encontrados.executar(), 300);
}
function escolher(a) { novo.aluno = a; pesquisa.value = ''; encontrados.dados.value = { dados: [] }; }
async function registar() {
  const corpo = {
    aluno: novo.aluno?.id, tipo: novo.tipo,
    ...(novo.descricao.trim() ? { descricao: novo.descricao.trim() } : {}),
    ...(novo.requerente.trim() ? { requerente: novo.requerente.trim() } : {}),
    ...(novo.telefone.trim() ? { telefone: novo.telefone.trim() } : {}),
    ...(novo.prazo ? { prazo: novo.prazo } : {}),
  };
  if (await accao.correr(() => pedidosDocumentos.criar(corpo), 'Pedido registado.')) {
    Object.assign(novo, vazio());
    aberto.value = false;
    if (filtro.value !== 'abertos' && filtro.value !== 'pendente') router.replace({ query: { estado: 'abertos' } });
    else lista.executar();
  }
}

// ---- Mudar o estado
async function mudar(p, estado) {
  if (estado === 'cancelado' && !confirm(`Cancelar o pedido de «${p.tipoNome}» de ${p.aluno.nome}?`)) return;
  const textos = { pronto: 'Marcado como pronto.', entregue: 'Marcado como entregue.', pendente: 'Voltou a pendente.', cancelado: 'Pedido cancelado.' };
  if (await accao.correr(() => pedidosDocumentos.mudarEstado(p.id, { estado }), textos[estado])) lista.executar();
}
const avisoPronto = (p) => ligacaoWhatsApp(normalizarTelefone(p.telefone), mensagemPronto(p, escola.value));
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <div>
      <h1 class="h4 mb-1">Pedidos de documentos</h1>
      <p class="text-body-secondary mb-0">Declarações, certificados e outros documentos pedidos à secretaria, do pedido à entrega.</p>
    </div>
    <button type="button" class="btn btn-primary" :aria-expanded="aberto" aria-controls="novo-pedido" @click="aberto = !aberto">
      {{ aberto ? 'Fechar' : 'Novo pedido' }}
    </button>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <form v-if="aberto" id="novo-pedido" class="card shadow-sm mb-3" @submit.prevent="registar">
    <div class="card-body row g-3">
      <div class="col-12 col-md-6 position-relative">
        <label class="form-label" for="pd-aluno">Aluno</label>
        <div v-if="novo.aluno" class="form-control d-flex justify-content-between align-items-center">
          <span>{{ novo.aluno.nome }} <span class="small text-body-secondary">· {{ novo.aluno.numeroProcesso }}<template v-if="novo.aluno.turma"> · {{ novo.aluno.turma }}</template></span></span>
          <button type="button" class="btn btn-sm btn-link p-0" @click="novo.aluno = null">Mudar</button>
        </div>
        <template v-else>
          <input id="pd-aluno" v-model="pesquisa" class="form-control" placeholder="Nome ou n.º de processo" autocomplete="off" required @input="pesquisar" />
          <div v-if="encontrados.dados.value.dados.length" class="list-group position-absolute shadow sugestoes">
            <button v-for="a in encontrados.dados.value.dados" :key="a.id" type="button" class="list-group-item list-group-item-action" @click="escolher(a)">
              {{ a.nome }} <span class="small text-body-secondary">· {{ a.numeroProcesso }}<template v-if="a.turma"> · {{ a.turma }}</template></span>
            </button>
          </div>
        </template>
      </div>
      <div class="col-12 col-md-6">
        <label class="form-label" for="pd-tipo">Documento</label>
        <select id="pd-tipo" v-model="novo.tipo" class="form-select">
          <option v-for="(t, k) in TIPOS_DOCUMENTO" :key="k" :value="k">{{ t }}</option>
        </select>
      </div>
      <div class="col-12">
        <label class="form-label" for="pd-descricao">{{ novo.tipo === 'outro' ? 'Que documento?' : 'Finalidade ou observações' }} <span v-if="novo.tipo !== 'outro'" class="text-body-secondary small">(opcional)</span></label>
        <input id="pd-descricao" v-model="novo.descricao" class="form-control" maxlength="300" :required="novo.tipo === 'outro'" placeholder="Ex.: para a bolsa de estudo" />
      </div>
      <div class="col-12 col-md-4">
        <label class="form-label" for="pd-requerente">Quem pediu <span class="text-body-secondary small">(opcional)</span></label>
        <input id="pd-requerente" v-model="novo.requerente" class="form-control" maxlength="120" placeholder="Ex.: a mãe" />
      </div>
      <div class="col-12 col-md-4">
        <label class="form-label" for="pd-telefone">Telefone <span class="text-body-secondary small">(para avisar)</span></label>
        <input id="pd-telefone" v-model="novo.telefone" class="form-control" inputmode="tel" maxlength="30" placeholder="923 000 000" />
      </div>
      <div class="col-12 col-md-4">
        <label class="form-label" for="pd-prazo">Prazo <span class="text-body-secondary small">(opcional)</span></label>
        <input id="pd-prazo" v-model="novo.prazo" type="date" class="form-control" />
      </div>
      <div class="col-12">
        <button type="submit" class="btn btn-primary" :disabled="!novo.aluno || accao.ocupado.value">Registar pedido</button>
      </div>
    </div>
  </form>

  <div class="filtros mb-3" role="group" aria-label="Estado dos pedidos">
    <button v-for="f in FILTROS" :key="f.id" type="button" class="btn btn-sm" :class="filtro === f.id ? 'btn-primary' : 'btn-outline-primary'"
            :aria-pressed="filtro === f.id" @click="router.replace({ query: { estado: f.id === 'abertos' ? undefined : f.id } })">
      {{ f.texto }}<span v-if="numero(f.id)" class="badge rounded-pill ms-1" :class="filtro === f.id ? 'text-bg-light' : 'text-bg-primary'">{{ numero(f.id) }}</span>
    </button>
  </div>

  <EstadoPedido :carregando="lista.carregando.value" :erro="lista.erro.value" :vazio="!!lista.dados.value && !lista.dados.value.pedidos.length"
                :texto-vazio="filtro === 'abertos' ? 'Não há pedidos por tratar.' : 'Não há pedidos neste estado.'" @repetir="lista.executar()">
    <ul v-if="lista.dados.value" class="list-group shadow-sm">
      <li v-for="p in lista.dados.value.pedidos" :key="p.id" class="list-group-item pedido" :data-pedido="p.aluno.nome">
        <div class="d-flex flex-wrap justify-content-between align-items-start gap-2">
          <div class="min-w-0">
            <div class="d-flex flex-wrap align-items-center gap-2">
              <span class="fw-bold">{{ p.tipo === 'outro' ? p.descricao : p.tipoNome }}</span>
              <span class="badge" :class="ESTADOS_PEDIDO[p.estado].classe">{{ ESTADOS_PEDIDO[p.estado].texto }}</span>
              <span v-if="prazoPedido(p.prazo, p.estado)" class="badge" :class="`prazo-${prazoPedido(p.prazo, p.estado).nivel}`">{{ prazoPedido(p.prazo, p.estado).texto }}</span>
            </div>
            <div>
              <RouterLink :to="{ name: 'aluno', params: { id: p.aluno.id }, query: { separador: 'documentos' } }" class="text-decoration-none">{{ p.aluno.nome }}</RouterLink>
              <span class="small text-body-secondary"> · {{ p.aluno.numeroProcesso }}<template v-if="p.turma"> · {{ p.turma }}</template></span>
            </div>
            <div v-if="p.descricao && p.tipo !== 'outro'" class="small">{{ p.descricao }}</div>
            <div class="small text-body-secondary">
              Pedido a {{ fData(p.criadoEm) }}<template v-if="p.requerente"> · quem pediu: {{ p.requerente }}</template><template v-if="p.telefone"> · {{ p.telefone }}</template>
              · registado por {{ p.criadoPor }}
              <template v-if="p.entregueEm"> · entregue a {{ dataHora(p.entregueEm) }}</template>
              <template v-else-if="p.prontoEm"> · pronto a {{ dataHora(p.prontoEm) }}</template>
            </div>
          </div>
          <div class="d-flex flex-wrap align-items-center gap-2 accoes">
            <a v-if="p.estado === 'pronto' && avisoPronto(p)" class="btn btn-sm btn-outline-success" :href="avisoPronto(p)" target="_blank" rel="noopener">Avisar por WhatsApp</a>
            <template v-for="(a, i) in accoesPedido(p.estado)" :key="a.estado">
              <button type="button" class="btn btn-sm" :class="i === 0 ? 'btn-primary' : 'btn-link text-body-secondary'" :disabled="accao.ocupado.value"
                      @click="mudar(p, a.estado)">{{ a.texto }}</button>
            </template>
          </div>
        </div>
      </li>
    </ul>
  </EstadoPedido>
  <p class="small text-body-secondary mt-3">Para emitir a declaração ou o certificado, abra o aluno (separador «Documentos») e depois marque o pedido como pronto.</p>
</template>

<style scoped>
.filtros { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.sugestoes { z-index: 10; left: calc(var(--bs-gutter-x) * 0.5); right: calc(var(--bs-gutter-x) * 0.5); }
.pedido .accoes { margin-left: auto; }
.prazo-atraso { background: var(--bs-danger-bg-subtle); color: var(--bs-danger-text-emphasis); }
.prazo-hoje { background: var(--bs-warning-bg-subtle); color: var(--bs-warning-text-emphasis); }
.prazo-normal { background: var(--bs-secondary-bg); color: var(--bs-secondary-color); }
</style>
