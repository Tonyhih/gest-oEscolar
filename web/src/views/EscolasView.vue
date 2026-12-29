<script setup>
import { computed, reactive, ref } from 'vue';
import { plataforma as recursoPlataforma } from '@/api/recursos/plataforma.js';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { FUNCOES, OPCOES_ANTERIOR, corpoMudanca, podeMudar, textoConfirmacao } from '@/util/mudarDirector.js';
import EscolherLocal from '@/components/EscolherLocal.vue';
import LogotipoEscola from '@/components/LogotipoEscola.vue';
import { localNaLista, siglaDaProvincia } from '@/util/angola.js';
import { telefoneLegivel } from '@/util/acessoPortal.js';
import { FORMATOS_LOGOTIPO, reduzirLogotipo } from '@/util/logotipo.js';
import { vRotulos } from '@/directivas/rotulos.js';
import { mostrarNoEcra } from '@/util/ecra.js';

const { dados, carregando, erro, executar } = usePedido(() => recursoPlataforma.escolas({ limite: 100 }), { inicial: { dados: [] } });
const accao = useAccao();
const CICLOS = { primario: 'Primário', i_ciclo: 'I Ciclo', ii_ciclo_geral: 'II Ciclo – Geral', ii_ciclo_tecnico: 'II Ciclo – Técnico-Profissional' };

const nova = reactive({ nome: '', provincia: '', municipio: '', natureza: 'publica', ciclos: [] });
// O código gera-se ao gravar: a sigla da província e o número seguinte dela (HLA-01)
const codigoPrevisto = computed(() => (siglaDaProvincia(nova.provincia) ? `${siglaDaProvincia(nova.provincia)}-…` : ''));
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
  const comLogotipo = Boolean(logotipoNovo.value);
  await accao.correr(async () => {
    criada = await recursoPlataforma.criarEscola(nova);
    if (logotipoNovo.value) await recursoPlataforma.gravarLogotipo(criada.id, { imagem: logotipoNovo.value }, undefined, { fila: false });
  }, comLogotipo ? 'Escola registada, com o logótipo.' : 'Escola registada.');
  // O código foi gerado pela API: mostra-se para o administrador o anotar
  if (criada?.codigo && !accao.erro.value) {
    accao.sucesso.value = `Escola registada com o código ${criada.codigo}${comLogotipo ? ', com o logótipo' : ''}.`;
  }
  // Se só o logótipo falhar, a escola já ficou registada: junta-se depois em «Editar»
  if (criada?.id) {
    Object.assign(nova, { nome: '', provincia: '', municipio: '', natureza: 'publica', ciclos: [] });
    logotipoNovo.value = null;
    mostrarForm.value = false;
    executar();
  }
}

// Corrigir o nome, o local e o logótipo de uma escola já registada
const edicao = reactive({ escolaId: null, nome: '', novoNome: '', provincia: '', municipio: '' });
function abrirEdicao(escola) {
  fecharDirector();
  Object.assign(edicao, { escolaId: escola.id, nome: escola.nome, novoNome: escola.nome, provincia: escola.provincia, municipio: escola.municipio });
  mostrarNoEcra('edicao-titulo');
}
async function gravarNome() {
  const nome = edicao.novoNome.trim().replace(/\s+/g, ' ');
  if (nome === edicao.nome) return;
  if (!confirm(`Mudar o nome de "${edicao.nome}" para "${nome}"? O nome novo aparece nos documentos emitidos a partir de agora.`)) return;
  const r = await accao.correr(() => recursoPlataforma.mudarNome(edicao.escolaId, { nome }), 'Nome da escola gravado.');
  if (r) { edicao.nome = r.nome; edicao.novoNome = r.nome; executar(); }
}
async function gravarLocal() {
  const r = await accao.correr(() => recursoPlataforma.mudarLocal(edicao.escolaId,
    { provincia: edicao.provincia, municipio: edicao.municipio }), 'Local da escola gravado.');
  if (r) executar();
}

// Facturação pela PJ Facturação (RF122): a API só manda o campo quando o servidor a tem configurada
const emEdicao = computed(() => dados.value.dados.find((e) => e.id === edicao.escolaId));
async function alternarFacturacao() {
  const activa = !emEdicao.value.facturacao;
  if (!confirm(activa ? `Ligar a facturação em "${edicao.nome}"? O director passa a poder ligar a escola à PJ Facturação. Até ele o fazer, os pagamentos registam-se como sempre.`
    : `Desligar a facturação em "${edicao.nome}"? Os pagamentos deixam de pedir factura, e os que esperam ficam parados.`)) return;
  if (await accao.correr(() => recursoFacturacao.interruptor(edicao.escolaId, { activa }, { fila: false }), activa ? 'Facturação ligada nesta escola.' : 'Facturação desligada nesta escola.')) executar();
}

async function alternar(escola) {
  const estado = escola.estado === 'activo' ? 'inactivo' : 'activo';
  if (estado === 'inactivo' && !confirm(`Desactivar "${escola.nome}"? Nenhum utilizador da escola conseguirá entrar.`)) return;
  await accao.correr(() => recursoPlataforma.actualizarEscola(escola.id, { estado }), `Escola ${estado === 'activo' ? 'activada' : 'desactivada'}.`);
  executar();
}

// Director: criar o primeiro ou mudar de director. A palavra-passe só é mostrada uma vez.
const director = reactive({ escolaId: null, modo: 'equipa', utilizadorId: '', nome: '', email: '', telefone: '', anterior: 'desactivar' });
const equipa = ref(null);
const erroEquipa = ref(null);
const credenciais = ref(null);
const anteriores = ref([]);

async function abrirDirector(escola) {
  edicao.escolaId = null;
  Object.assign(director, { escolaId: escola.id, utilizadorId: '', nome: '', email: '', telefone: '', anterior: 'desactivar' });
  equipa.value = null;
  erroEquipa.value = null;
  mostrarNoEcra('dir-titulo');
  try {
    equipa.value = await recursoPlataforma.equipa(escola.id);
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
  const r = await accao.correr(() => recursoPlataforma.mudarDirector(director.escolaId, corpoMudanca(director)),
    equipa.value.directores.length ? 'Director mudado.' : 'Director criado.');
  if (r) {
    credenciais.value = {
      nome: r.utilizador.nome, email: r.utilizador.email, utilizador: r.utilizador.nomeUtilizador,
      telefone: telefoneLegivel(r.utilizador.telefone).replace(/^\+244 /, ''), palavraPasse: r.palavraPasseProvisoria,
    };
    anteriores.value = r.anteriores ?? [];
    fecharDirector();
    executar();
    mostrarNoEcra('escola-credenciais');
  }
}

const textoAnterior = (a) => (a.ficou === 'desactivar' ? `${a.nome}: conta desactivada` : `${a.nome}: agora ${FUNCOES[a.ficou] ?? a.ficou}`);
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
    <h1 class="h4 mb-0">Escolas</h1>
    <button type="button" class="btn btn-primary" @click="mostrarForm = !mostrarForm">{{ mostrarForm ? 'Cancelar' : 'Registar escola' }}</button>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <div v-if="credenciais" id="escola-credenciais" class="alert alert-warning" role="alert">
    <strong>Conta do director pronta: {{ credenciais.nome }}.</strong> Entregue estes dados ao director; a palavra-passe não volta a ser mostrada.
    O director pode mudar a palavra-passe depois, no Perfil.
    <div class="mt-2 font-monospace">Utilizador: {{ credenciais.utilizador ?? '—' }}<br /><template v-if="credenciais.telefone">Ou o telemóvel: {{ credenciais.telefone }}<br /></template>Ou o email: {{ credenciais.email ?? '—' }}<br />Palavra-passe: {{ credenciais.palavraPasse }}</div>
    <div v-if="anteriores.length" class="mt-2 small">Director anterior: {{ anteriores.map(textoAnterior).join('; ') }}. As sessões abertas terminaram.</div>
    <button type="button" class="btn btn-sm btn-outline-dark mt-2" @click="credenciais = null; anteriores = []">Já anotei</button>
  </div>

  <form v-if="mostrarForm" class="card card-body shadow-sm mb-3" @submit.prevent="criar">
    <div class="row g-2">
      <div class="col-md-8"><label class="form-label" for="e-nome">Nome</label><input id="e-nome" v-model="nova.nome" class="form-control" required /></div>
      <div class="col-md-4">
        <label class="form-label" for="e-cod">Código</label>
        <input id="e-cod" :value="codigoPrevisto" class="form-control" placeholder="Escolha a província" readonly aria-describedby="e-cod-ajuda" />
        <div id="e-cod-ajuda" class="form-text">Gerado automaticamente ao gravar: sigla da província e número seguinte.</div>
      </div>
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
        <div id="e-logotipo-ajuda" class="form-text">PNG, JPEG ou WebP; é reduzido antes de enviar. Também se pode juntar ou trocar depois, em «Editar».</div>
      </div>
    </div>
    <div class="mt-3"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !nova.ciclos.length">Gravar</button></div>
  </form>

  <EstadoPedido :carregando="carregando" :erro="erro" :vazio="dados.dados.length === 0" @repetir="executar()">
    <div v-rotulos class="table-responsive tabela-cartoes card shadow-sm">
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
              <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="abrirEdicao(e)">Editar</button>
              <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="abrirDirector(e)">{{ e.directorNome ? 'Mudar director' : 'Director' }}</button>
              <button type="button" class="btn btn-sm" :class="e.estado === 'activo' ? 'btn-outline-danger' : 'btn-outline-success'"
                      @click="alternar(e)">{{ e.estado === 'activo' ? 'Desactivar' : 'Activar' }}</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </EstadoPedido>

  <section v-if="edicao.escolaId" class="card card-body shadow-sm mt-3" aria-labelledby="edicao-titulo">
    <h2 id="edicao-titulo" class="h6">Editar a escola: {{ edicao.nome }}</h2>
    <form class="mb-3" @submit.prevent="gravarNome">
      <label class="form-label" for="ed-nome">Nome da escola</label>
      <div class="row g-2">
        <div class="col-md-8"><input id="ed-nome" v-model="edicao.novoNome" class="form-control" required minlength="3" maxlength="200" /></div>
        <div class="col-md-auto d-flex align-items-center"><button type="submit" class="btn btn-primary btn-sm"
          :disabled="accao.ocupado.value || edicao.novoNome.trim().length < 3 || edicao.novoNome.trim().replace(/\s+/g, ' ') === edicao.nome">Gravar nome</button></div>
      </div>
      <div class="form-text">O código ({{ dados.dados.find((e) => e.id === edicao.escolaId)?.codigo }}) e os n.º de processo dos alunos não mudam.</div>
    </form>
    <form class="mb-3" @submit.prevent="gravarLocal">
      <div class="row g-2">
        <EscolherLocal id="ed-local" v-model:provincia="edicao.provincia" v-model:municipio="edicao.municipio" obrigatorio coluna="col-md-6" />
      </div>
      <div class="mt-2"><button type="submit" class="btn btn-primary btn-sm" :disabled="accao.ocupado.value">Gravar local</button></div>
    </form>
    <h3 class="h6">Logótipo</h3>
    <LogotipoEscola :key="edicao.escolaId" :caminho="`/plataforma/escolas/${edicao.escolaId}/logotipo`" :nome-escola="edicao.nome" id="ed-logotipo" @mudou="executar()" />
    <template v-if="emEdicao && 'facturacao' in emEdicao">
      <h3 class="h6 mt-3">Facturação</h3>
      <div class="form-check form-switch">
        <input id="ed-facturacao" class="form-check-input" type="checkbox" role="switch" :checked="emEdicao.facturacao" :disabled="accao.ocupado.value" @click.prevent="alternarFacturacao" />
        <label class="form-check-label" for="ed-facturacao">Pedir as facturas à PJ Facturação</label>
      </div>
      <div class="form-text">Desligado, os pagamentos desta escola registam-se como sempre, sem factura.</div>
    </template>
    <div class="mt-3"><button type="button" class="btn btn-outline-secondary btn-sm" @click="edicao.escolaId = null">Fechar</button></div>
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
        <div class="col-md-4"><label class="form-label" for="d-nome">Nome</label><input id="d-nome" v-model="director.nome" class="form-control" required /></div>
        <div class="col-md-4">
          <label class="form-label" for="d-telefone">Telemóvel <span class="text-body-secondary small">(opcional)</span></label>
          <input id="d-telefone" v-model="director.telefone" type="tel" inputmode="tel" class="form-control" placeholder="923 456 789" aria-describedby="d-telefone-ajuda" />
          <div id="d-telefone-ajuda" class="form-text">Sem o +244. O director entra com ele ou com o utilizador.</div>
        </div>
        <div class="col-md-4">
          <label class="form-label" for="d-email">Email</label><input id="d-email" v-model="director.email" type="email" class="form-control" required aria-describedby="d-email-ajuda" />
          <div id="d-email-ajuda" class="form-text">Para entrar também com ele, e para confirmar e recuperar a palavra-passe.</div>
        </div>
      </div>

      <div v-if="equipa.directores.length" class="mb-2">
        <label class="form-label" for="d-anterior">O que acontece a {{ equipa.directores.map((d) => d.nome).join(', ') }}</label>
        <select id="d-anterior" v-model="director.anterior" class="form-select">
          <option v-for="o in OPCOES_ANTERIOR" :key="o.valor" :value="o.valor">{{ o.texto }}</option>
        </select>
      </div>

      <p class="small text-body-secondary">O novo director recebe uma palavra-passe, que pode mudar depois no Perfil. A troca fica na auditoria da escola.</p>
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
