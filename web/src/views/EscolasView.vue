<script setup>
import { reactive, ref } from 'vue';
import { api, descarregar } from '@/api/cliente.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { FUNCOES, OPCOES_ANTERIOR, corpoMudanca, podeMudar, textoConfirmacao, textoConfirmacaoPalavraPasse } from '@/util/mudarDirector.js';
import EscolherLocal from '@/components/EscolherLocal.vue';
import LogotipoEscola from '@/components/LogotipoEscola.vue';
import { localNaLista } from '@/util/angola.js';
import { FORMATOS_LOGOTIPO, reduzirLogotipo } from '@/util/logotipo.js';
import { FORMATOS_PEDIDO, lerPedidoAssinado } from '@/util/pedidoPalavraPasse.js';

const { dados, carregando, erro, executar } = usePedido(() => api.get('/plataforma/escolas', { limite: 100 }), { inicial: { dados: [] } });
const accao = useAccao();
const CICLOS = { primario: 'Primário', i_ciclo: 'I Ciclo', ii_ciclo_geral: 'II Ciclo – Geral', ii_ciclo_tecnico: 'II Ciclo – Técnico-Profissional' };

const nova = reactive({ nome: '', codigo: '', provincia: '', municipio: '', natureza: 'publica', ciclos: [] });
const mostrarForm = ref(false);
// Logótipo escolhido no registo: vai depois de a escola existir
const logotipoNovo = ref(null);
const erroLogotipo = ref('');
async function escolherLogotipo(evento) {
  erroLogotipo.value = '';
  const f = evento.target.files?.[0];
  if (!f) { logotipoNovo.value = null; return; }
  try { logotipoNovo.value = await reduzirLogotipo(f); } catch (e) { logotipoNovo.value = null; erroLogotipo.value = e.message; }
}
async function criar() {
  let criada = null;
  await accao.correr(async () => {
    criada = await api.post('/plataforma/escolas', nova);
    if (logotipoNovo.value) await api.put(`/plataforma/escolas/${criada.id}/logotipo`, { imagem: logotipoNovo.value }, undefined, { fila: false });
  }, logotipoNovo.value ? 'Escola registada, com o logótipo.' : 'Escola registada.');
  // Se só o logótipo falhar, a escola já ficou registada: junta-se depois em «Local e logótipo»
  if (criada?.id) {
    Object.assign(nova, { nome: '', codigo: '', provincia: '', municipio: '', natureza: 'publica', ciclos: [] });
    logotipoNovo.value = null;
    mostrarForm.value = false;
    executar();
  }
}

// Corrigir o local e o logótipo de uma escola já registada
const edicao = reactive({ escolaId: null, nome: '', provincia: '', municipio: '' });
function abrirEdicao(escola) {
  fecharDirector();
  senha.escola = null;
  Object.assign(edicao, { escolaId: escola.id, nome: escola.nome, provincia: escola.provincia, municipio: escola.municipio });
}
async function gravarLocal() {
  const r = await accao.correr(() => api.patch(`/plataforma/escolas/${edicao.escolaId}/local`,
    { provincia: edicao.provincia, municipio: edicao.municipio }), 'Local da escola gravado.');
  if (r) executar();
}

async function alternar(escola) {
  const estado = escola.estado === 'activo' ? 'inactivo' : 'activo';
  if (estado === 'inactivo' && !confirm(`Desactivar "${escola.nome}"? Nenhum utilizador da escola conseguirá entrar.`)) return;
  await accao.correr(() => api.patch(`/plataforma/escolas/${escola.id}`, { estado }), `Escola ${estado === 'activo' ? 'activada' : 'desactivada'}.`);
  executar();
}

// Director: criar o primeiro ou mudar de director. A palavra-passe provisória só é mostrada uma vez.
const director = reactive({ escolaId: null, modo: 'equipa', utilizadorId: '', nome: '', email: '', anterior: 'desactivar' });
const equipa = ref(null);
const erroEquipa = ref(null);
const credenciais = ref(null);
const anteriores = ref([]);

async function abrirDirector(escola) {
  edicao.escolaId = null;
  senha.escola = null;
  Object.assign(director, { escolaId: escola.id, utilizadorId: '', nome: '', email: '', anterior: 'desactivar' });
  equipa.value = null;
  erroEquipa.value = null;
  try {
    equipa.value = await api.get(`/plataforma/escolas/${escola.id}/equipa`);
    director.modo = equipa.value.equipa.length ? 'equipa' : 'nova';
  } catch (e) {
    erroEquipa.value = e.message ?? 'Não foi possível carregar a equipa da escola.';
  }
}
function fecharDirector() { director.escolaId = null; equipa.value = null; }

async function mudarDirector() {
  if (!podeMudar(director) || !equipa.value) return;
  const novoNome = director.modo === 'equipa'
    ? equipa.value.equipa.find((p) => p.id === director.utilizadorId)?.nome
    : director.nome.trim();
  const texto = textoConfirmacao({ escola: equipa.value.escola.nome, actuais: equipa.value.directores, novoNome, anterior: director.anterior });
  if (!confirm(texto)) return;
  const r = await accao.correr(() => api.post(`/plataforma/escolas/${director.escolaId}/director/mudar`, corpoMudanca(director)),
    equipa.value.directores.length ? 'Director mudado.' : 'Director criado.');
  if (r) {
    credenciais.value = { nome: r.utilizador.nome, email: r.utilizador.email, utilizador: r.utilizador.nomeUtilizador, palavraPasse: r.palavraPasseProvisoria, redefinida: false };
    anteriores.value = r.anteriores ?? [];
    fecharDirector();
    executar();
  }
}

// Redefinir a palavra-passe do director, quando ele a pede: a nota de pedido é gerada aqui, o director assina e
// carimba, e o pedido assinado (PDF ou fotografia) pode ser anexado antes de redefinir (é opcional).
const senha = reactive({ escola: null, pedido: null, erroPedido: '', lendo: false });
const pedidos = ref([]);
const erroPedidos = ref(null);
async function abrirPalavraPasse(escola) {
  fecharDirector();
  edicao.escolaId = null;
  Object.assign(senha, { escola, pedido: null, erroPedido: '', lendo: false });
  pedidos.value = [];
  erroPedidos.value = null;
  try {
    pedidos.value = await api.get(`/plataforma/escolas/${escola.id}/director/pedidos`);
  } catch (e) {
    erroPedidos.value = e.message ?? 'Não foi possível carregar os pedidos anteriores.';
  }
}
function fecharPalavraPasse() { senha.escola = null; senha.pedido = null; }
const descarregarNota = () => accao.correr(() => descarregar(`/plataforma/escolas/${senha.escola.id}/director/palavra-passe/nota`,
  'pedido-redefinicao-palavra-passe-director.pdf'));
const descarregarPedido = (p) => accao.correr(() => descarregar(`/plataforma/escolas/${senha.escola.id}/director/pedidos/${p.id}`,
  p.nomeFicheiro || `pedido-${p.id}`));
async function escolherPedido(evento) {
  senha.erroPedido = '';
  senha.pedido = null;
  const f = evento.target.files?.[0];
  if (!f) return;
  senha.lendo = true;
  try { senha.pedido = await lerPedidoAssinado(f); } catch (e) { senha.erroPedido = e.message; } finally { senha.lendo = false; }
}
async function redefinirPalavraPasse() {
  const escola = senha.escola;
  if (!escola) return;
  if (!confirm(textoConfirmacaoPalavraPasse({ escola: escola.nome, director: escola.directorNome, comPedido: Boolean(senha.pedido) }))) return;
  const r = await accao.correr(() => api.post(`/plataforma/escolas/${escola.id}/director/palavra-passe`, senha.pedido ? { pedido: senha.pedido } : {},
    undefined, { fila: false }), 'Palavra-passe do director redefinida.');
  if (r) {
    fecharPalavraPasse();
    anteriores.value = [];
    credenciais.value = { nome: r.utilizador.nome, email: r.utilizador.email, utilizador: r.utilizador.nomeUtilizador, palavraPasse: r.palavraPasseProvisoria, redefinida: true };
  }
}
const dataHora = (iso) => new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
const textoAnterior = (a) => (a.ficou === 'desactivar' ? `${a.nome}: conta desactivada` : `${a.nome}: agora ${FUNCOES[a.ficou] ?? a.ficou}`);
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
    <h1 class="h4 mb-0">Escolas</h1>
    <button type="button" class="btn btn-primary" @click="mostrarForm = !mostrarForm">{{ mostrarForm ? 'Cancelar' : 'Registar escola' }}</button>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <div v-if="credenciais" class="alert alert-warning" role="alert">
    <strong>{{ credenciais.redefinida ? 'Palavra-passe redefinida' : 'Conta do director pronta' }}: {{ credenciais.nome }}.</strong> Entregue estes dados ao director; a palavra-passe não volta a ser mostrada.
    No primeiro acesso, o director escolhe uma palavra-passe só dele.<template v-if="credenciais.redefinida"> A palavra-passe antiga deixou de servir e as sessões abertas terminaram.</template>
    <div class="mt-2 font-monospace">Utilizador: {{ credenciais.utilizador ?? '—' }}<br />Email: {{ credenciais.email ?? '—' }}<br />Palavra-passe provisória: {{ credenciais.palavraPasse }}</div>
    <div v-if="anteriores.length" class="mt-2 small">Director anterior: {{ anteriores.map(textoAnterior).join('; ') }}. As sessões abertas terminaram.</div>
    <button type="button" class="btn btn-sm btn-outline-dark mt-2" @click="credenciais = null; anteriores = []">Já anotei</button>
  </div>

  <form v-if="mostrarForm" class="card card-body shadow-sm mb-3" @submit.prevent="criar">
    <div class="row g-2">
      <div class="col-md-8"><label class="form-label" for="e-nome">Nome</label><input id="e-nome" v-model="nova.nome" class="form-control" required /></div>
      <div class="col-md-4"><label class="form-label" for="e-cod">Código</label><input id="e-cod" v-model="nova.codigo" class="form-control" placeholder="LDA-101" required /></div>
      <EscolherLocal id="e-local" v-model:provincia="nova.provincia" v-model:municipio="nova.municipio" obrigatorio coluna="col-md-4" />
      <div class="col-md-4">
        <label class="form-label" for="e-nat">Natureza</label>
        <select id="e-nat" v-model="nova.natureza" class="form-select">
          <option value="publica">Pública</option><option value="privada">Privada</option><option value="comparticipada">Comparticipada</option>
        </select>
      </div>
      <fieldset class="col-12">
        <legend class="form-label fs-6">Níveis que oferece</legend>
        <div v-for="(t, k) in CICLOS" :key="k" class="form-check form-check-inline">
          <input :id="`c-${k}`" v-model="nova.ciclos" class="form-check-input" type="checkbox" :value="k" />
          <label class="form-check-label" :for="`c-${k}`">{{ t }}</label>
        </div>
      </fieldset>
      <div class="col-12">
        <label class="form-label" for="e-logotipo">Logótipo da escola (opcional)</label>
        <div class="d-flex align-items-center gap-3">
          <img v-if="logotipoNovo" :src="logotipoNovo" alt="Logótipo escolhido" class="logotipo-previa" />
          <input id="e-logotipo" type="file" class="form-control" :accept="FORMATOS_LOGOTIPO" aria-describedby="e-logotipo-ajuda" @change="escolherLogotipo" />
        </div>
        <div v-if="erroLogotipo" class="text-danger small mt-1">{{ erroLogotipo }}</div>
        <div id="e-logotipo-ajuda" class="form-text">PNG, JPEG ou WebP; é reduzido antes de enviar. Também se pode juntar ou trocar depois, em «Local e logótipo».</div>
      </div>
    </div>
    <div class="mt-3"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !nova.ciclos.length">Gravar</button></div>
  </form>

  <EstadoPedido :carregando="carregando" :erro="erro" :vazio="dados.dados.length === 0" @repetir="executar()">
    <div class="table-responsive card shadow-sm">
      <table class="table table-hover mb-0 align-middle">
        <thead><tr><th>Escola</th><th>Director</th><th>Local</th><th>Níveis</th><th class="text-end">Alunos</th><th class="text-end">Turmas</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          <tr v-for="e in dados.dados" :key="e.id">
            <td><strong>{{ e.nome }}</strong><br /><span class="small text-body-secondary">{{ e.codigo }}</span></td>
            <td class="small">{{ e.directorNome ?? '' }}<span v-if="!e.directorNome" class="badge text-bg-warning">Sem director</span></td>
            <td>
              {{ e.municipio }}, {{ e.provincia }}
              <span v-if="!localNaLista(e.provincia, e.municipio)" class="badge text-bg-warning ms-1">Escolher da lista</span>
            </td>
            <td class="small">{{ e.ciclos.map((c) => CICLOS[c]).join(', ') }}</td>
            <td class="text-end">{{ e.totalAlunos }}</td>
            <td class="text-end">{{ e.totalTurmas }}</td>
            <td><span class="badge" :class="e.estado === 'activo' ? 'text-bg-success' : 'text-bg-secondary'">{{ e.estado }}</span></td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="abrirEdicao(e)">Local e logótipo</button>
              <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="abrirDirector(e)">{{ e.directorNome ? 'Mudar director' : 'Director' }}</button>
              <button v-if="e.directorNome" type="button" class="btn btn-sm btn-outline-secondary me-1" @click="abrirPalavraPasse(e)">Palavra-passe do director</button>
              <button type="button" class="btn btn-sm" :class="e.estado === 'activo' ? 'btn-outline-danger' : 'btn-outline-success'"
                      @click="alternar(e)">{{ e.estado === 'activo' ? 'Desactivar' : 'Activar' }}</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </EstadoPedido>

  <section v-if="edicao.escolaId" class="card card-body shadow-sm mt-3" aria-labelledby="edicao-titulo">
    <h2 id="edicao-titulo" class="h6">Local e logótipo: {{ edicao.nome }}</h2>
    <form class="mb-3" @submit.prevent="gravarLocal">
      <div class="row g-2">
        <EscolherLocal id="ed-local" v-model:provincia="edicao.provincia" v-model:municipio="edicao.municipio" obrigatorio coluna="col-md-6" />
      </div>
      <div class="mt-2"><button type="submit" class="btn btn-primary btn-sm" :disabled="accao.ocupado.value">Gravar local</button></div>
    </form>
    <h3 class="h6">Logótipo</h3>
    <LogotipoEscola :key="edicao.escolaId" :caminho="`/plataforma/escolas/${edicao.escolaId}/logotipo`" :nome-escola="edicao.nome" id="ed-logotipo" @mudou="executar()" />
    <div class="mt-3"><button type="button" class="btn btn-outline-secondary btn-sm" @click="edicao.escolaId = null">Fechar</button></div>
  </section>

  <section v-if="senha.escola" class="card card-body shadow-sm mt-3" aria-labelledby="pp-titulo">
    <h2 id="pp-titulo" class="h6">Palavra-passe do director: {{ senha.escola.nome }}</h2>
    <p class="small mb-2">Director: <strong>{{ senha.escola.directorNome }}</strong>. Anexar o pedido assinado é opcional, mas fica guardado como prova de que o director o pediu.</p>
    <ol class="small ps-3 mb-3">
      <li class="mb-2">
        Descarregue a nota de pedido, já com o nome do director e da escola, e envie-a ao director para assinar e carimbar.
        <div><button type="button" class="btn btn-sm btn-outline-primary mt-1" :disabled="accao.ocupado.value" @click="descarregarNota">Descarregar nota de pedido (PDF)</button></div>
      </li>
      <li class="mb-2">
        <label class="form-label mb-1" for="pp-pedido">Anexe o pedido assinado e carimbado (opcional; PDF ou fotografia, até 800 KB)</label>
        <input id="pp-pedido" type="file" class="form-control form-control-sm" :accept="FORMATOS_PEDIDO" @change="escolherPedido" />
        <div v-if="senha.lendo" class="text-body-secondary mt-1">A preparar o ficheiro…</div>
        <div v-if="senha.erroPedido" class="text-danger mt-1">{{ senha.erroPedido }}</div>
        <div v-if="senha.pedido" class="text-success mt-1">Pedido pronto a anexar: {{ senha.pedido.nome }}</div>
      </li>
      <li>
        Redefina a palavra-passe. É gerada uma palavra-passe provisória, mostrada uma só vez, para entregar ao director.
      </li>
    </ol>
    <div class="d-flex gap-2 mb-3">
      <button type="button" class="btn btn-primary" :disabled="accao.ocupado.value || senha.lendo" @click="redefinirPalavraPasse">Redefinir palavra-passe</button>
      <button type="button" class="btn btn-outline-secondary" @click="fecharPalavraPasse">Fechar</button>
    </div>
    <h3 class="h6">Pedidos anteriores</h3>
    <div v-if="erroPedidos" class="text-danger small">{{ erroPedidos }}</div>
    <p v-else-if="!pedidos.length" class="small text-body-secondary mb-0">Ainda não há pedidos anexados nesta escola.</p>
    <ul v-else class="list-unstyled small mb-0">
      <li v-for="p in pedidos" :key="p.id" class="mb-1">
        {{ dataHora(p.anexadoEm) }} · {{ p.director }}<span v-if="p.anexadoPor"> · anexado por {{ p.anexadoPor }}</span>
        <button type="button" class="btn btn-link btn-sm p-0 ms-1 align-baseline" @click="descarregarPedido(p)">Ver pedido</button>
      </li>
    </ul>
  </section>

  <section v-if="director.escolaId" class="card card-body shadow-sm mt-3" aria-labelledby="dir-titulo">
    <h2 id="dir-titulo" class="h6">Director: {{ equipa?.escola.nome ?? dados.dados.find((e) => e.id === director.escolaId)?.nome }}</h2>
    <div v-if="erroEquipa" class="alert alert-danger py-2">{{ erroEquipa }}</div>
    <p v-else-if="!equipa" class="text-body-secondary small mb-0">A carregar…</p>
    <form v-else @submit.prevent="mudarDirector">
      <p class="small mb-2">
        <template v-if="equipa.directores.length">Director actual: <strong>{{ equipa.directores.map((d) => d.nome).join(', ') }}</strong></template>
        <template v-else>Esta escola ainda não tem director activo.</template>
      </p>

      <fieldset class="mb-2">
        <legend class="form-label fs-6 mb-1">Novo director</legend>
        <div class="form-check form-check-inline">
          <input id="d-modo-equipa" v-model="director.modo" class="form-check-input" type="radio" value="equipa" :disabled="!equipa.equipa.length" />
          <label class="form-check-label" for="d-modo-equipa">Uma pessoa da equipa desta escola</label>
        </div>
        <div class="form-check form-check-inline">
          <input id="d-modo-nova" v-model="director.modo" class="form-check-input" type="radio" value="nova" />
          <label class="form-check-label" for="d-modo-nova">Conta nova</label>
        </div>
      </fieldset>

      <div v-if="director.modo === 'equipa'" class="mb-2">
        <label class="form-label" for="d-pessoa">Pessoa</label>
        <select id="d-pessoa" v-model="director.utilizadorId" class="form-select" required>
          <option value="" disabled>Escolha…</option>
          <option v-for="p in equipa.equipa" :key="p.id" :value="p.id">{{ p.nome }} · {{ FUNCOES[p.perfil] ?? p.perfil }}{{ p.nomeUtilizador ? ` · ${p.nomeUtilizador}` : '' }}</option>
        </select>
      </div>
      <div v-else class="row g-2 mb-2">
        <div class="col-md-6"><label class="form-label" for="d-nome">Nome</label><input id="d-nome" v-model="director.nome" class="form-control" required /></div>
        <div class="col-md-6"><label class="form-label" for="d-email">Email</label><input id="d-email" v-model="director.email" type="email" class="form-control" required /></div>
      </div>

      <div v-if="equipa.directores.length" class="mb-2">
        <label class="form-label" for="d-anterior">O que acontece a {{ equipa.directores.map((d) => d.nome).join(', ') }}</label>
        <select id="d-anterior" v-model="director.anterior" class="form-select">
          <option v-for="o in OPCOES_ANTERIOR" :key="o.valor" :value="o.valor">{{ o.texto }}</option>
        </select>
      </div>

      <p class="small text-body-secondary">O novo director recebe uma palavra-passe provisória e escolhe outra no primeiro acesso. A troca fica na auditoria da escola.</p>
      <div class="d-flex gap-2">
        <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !podeMudar(director)">
          {{ equipa.directores.length ? 'Mudar de director' : 'Criar director' }}
        </button>
        <button type="button" class="btn btn-outline-secondary" @click="fecharDirector">Fechar</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.logotipo-previa { width: 48px; height: 48px; object-fit: contain; border: 1px solid var(--bs-border-color); border-radius: 8px; background: #fff; flex: none; }
</style>
