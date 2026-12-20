<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, descarregar } from '@/api/cliente.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import PalavraPasseDirector from '@/components/PalavraPasseDirector.vue';
import AuditoriaPlataforma from '@/components/AuditoriaPlataforma.vue';
import { data as dataCurta, hoje, kz } from '@/util/formatar.js';
import {
  ESTADOS_NOTA, lerPreco, motivoSemNota, referenciaSugerida, textoConfirmacaoNota, textoConfirmacaoPagamento, valorCobranca,
} from '@/util/cobranca.js';

// Administração da plataforma: o que cada escola paga por aluno matriculado (notas de cobrança, pago ou não
// pago), a redefinição da palavra-passe dos directores (com a definição de o pedido assinado ser obrigatório) e
// a auditoria do administrador. O que diz respeito a uma escola fica também na auditoria dessa escola.
const route = useRoute();
const router = useRouter();
const SEPARADORES = ['cobranca', 'palavras-passe', 'auditoria'];
const separador = computed(() => (SEPARADORES.includes(route.query.separador) ? route.query.separador : 'cobranca'));
const mudarSeparador = (s) => router.replace({ query: { ...route.query, separador: s === 'cobranca' ? undefined : s, escola: undefined } });

const accao = useAccao();
const definicoes = usePedido(() => api.get('/plataforma/definicoes'), { inicial: { precoAluno: 0, pedidoAssinadoObrigatorio: false } });
const resumo = usePedido(() => api.get('/plataforma/cobranca'), { inicial: { precoPlataforma: 0, escolas: [], totais: {} } });
const filtro = reactive({ estado: '', escola: '' });
const notas = usePedido(() => api.get('/plataforma/notas-cobranca', { estado: filtro.estado || undefined, escola: filtro.escola || undefined }),
  { inicial: { notas: [], totais: { porPagar: 0, pago: 0 } } });
watch(filtro, () => notas.executar());
const recarregar = () => { resumo.executar(); notas.executar(); };

// ---------------------------------------------------------------- Preço por aluno
const precoPlataforma = ref('');
watch(() => definicoes.dados.value.precoAluno, (v) => { precoPlataforma.value = v ? String(v).replace('.', ',') : ''; }, { immediate: true });
const erroPrecoPlataforma = ref('');
async function gravarPrecoPlataforma() {
  erroPrecoPlataforma.value = '';
  const preco = lerPreco(precoPlataforma.value) ?? 0;
  if (Number.isNaN(preco)) { erroPrecoPlataforma.value = 'Escreva o preço só com algarismos (até 2 casas decimais), por exemplo 1500 ou 1500,50.'; return; }
  const r = await accao.correr(() => api.patch('/plataforma/definicoes', { precoAluno: preco }, { fila: false }), 'Preço por aluno da plataforma gravado.');
  if (r) { definicoes.dados.value = r; resumo.executar(); }
}

const precoEscola = reactive({ escola: null, texto: '', erro: '' });
function abrirPreco(e) {
  nova.escola = null;
  Object.assign(precoEscola, { escola: e, texto: e.precoProprio === null ? '' : String(e.precoProprio).replace('.', ','), erro: '' });
}
async function gravarPrecoEscola(usarPlataforma = false) {
  precoEscola.erro = '';
  const preco = usarPlataforma ? null : lerPreco(precoEscola.texto);
  if (!usarPlataforma && (preco === null || Number.isNaN(preco))) {
    precoEscola.erro = 'Escreva o preço só com algarismos (até 2 casas decimais), ou use o preço da plataforma.';
    return;
  }
  const r = await accao.correr(() => api.put(`/plataforma/escolas/${precoEscola.escola.id}/preco-aluno`, { precoAluno: preco }, undefined, { fila: false }),
    usarPlataforma ? 'A escola passou a usar o preço da plataforma.' : 'Preço por aluno da escola gravado.');
  if (r) { precoEscola.escola = null; resumo.executar(); }
}

// ---------------------------------------------------------------- Nota de cobrança
const nova = reactive({ escola: null, referencia: '', observacao: '' });
const notaCriada = ref(null);
function abrirNota(e) {
  precoEscola.escola = null;
  Object.assign(nova, { escola: e, referencia: referenciaSugerida(), observacao: '' });
}
async function gerarNota() {
  const e = nova.escola;
  const total = valorCobranca(e.alunosMatriculados, e.precoAluno);
  if (!confirm(textoConfirmacaoNota({ escola: e.nome, alunos: e.alunosMatriculados, preco: e.precoAluno, total, referencia: nova.referencia.trim(), kz }))) return;
  const r = await accao.correr(() => api.post(`/plataforma/escolas/${e.id}/notas-cobranca`,
    { referencia: nova.referencia.trim(), observacao: nova.observacao.trim() || undefined }, undefined, { fila: false }),
  'Nota de cobrança gerada.');
  if (r) { notaCriada.value = r; nova.escola = null; recarregar(); }
}
const descarregarNota = (n) => accao.correr(() => descarregar(`/plataforma/notas-cobranca/${n.id}/pdf`, `nota-cobranca-${n.numero}-${n.ano}.pdf`));

// ---------------------------------------------------------------- Pago ou não pago
const pagamento = reactive({ notaId: null, data: hoje() });
async function marcarPaga(n) {
  if (!confirm(textoConfirmacaoPagamento({ numeroTexto: n.numeroTexto, escola: n.escola, paga: true }))) return;
  const r = await accao.correr(() => api.patch(`/plataforma/notas-cobranca/${n.id}/pagamento`, { paga: true, data: pagamento.data }, { fila: false }),
    `Nota ${n.numeroTexto} registada como paga.`);
  if (r) { pagamento.notaId = null; recarregar(); }
}
async function marcarNaoPaga(n) {
  if (!confirm(textoConfirmacaoPagamento({ numeroTexto: n.numeroTexto, escola: n.escola, paga: false }))) return;
  const r = await accao.correr(() => api.patch(`/plataforma/notas-cobranca/${n.id}/pagamento`, { paga: false }, { fila: false }),
    `Nota ${n.numeroTexto} registada como não paga.`);
  if (r) recarregar();
}

// ---------------------------------------------------------------- Palavras-passe
const escolas = usePedido(() => api.get('/plataforma/escolas', { limite: 100 }), { inicial: { dados: [] } });
const escolaSenha = ref(null);
const credenciais = ref(null);
// Vindo da página Escolas (botão «Palavra-passe do director»): abre logo a escola escolhida
watch([() => route.query.escola, () => escolas.dados.value.dados], ([id, lista]) => {
  if (id && lista.length) escolaSenha.value = lista.find((e) => e.id === id && e.directorNome) ?? null;
}, { immediate: true });
function fecharSenha() {
  escolaSenha.value = null;
  if (route.query.escola) router.replace({ query: { ...route.query, escola: undefined } });
}
async function mudarObrigatorio(evento) {
  const valor = evento.target.checked;
  const r = await accao.correr(() => api.patch('/plataforma/definicoes', { pedidoAssinadoObrigatorio: valor }, { fila: false }),
    valor ? 'O pedido assinado passou a ser obrigatório.' : 'O pedido assinado passou a ser opcional.');
  if (r) definicoes.dados.value = r;
  else evento.target.checked = !valor;
}
</script>

<template>
  <h1 class="h4 mb-3">Cobrança e palavras-passe</h1>
  <ul class="nav nav-tabs mb-3">
    <li class="nav-item">
      <button type="button" class="nav-link" :class="{ active: separador === 'cobranca' }" :aria-current="separador === 'cobranca' ? 'page' : undefined"
              @click="mudarSeparador('cobranca')">Cobrança</button>
    </li>
    <li class="nav-item">
      <button type="button" class="nav-link" :class="{ active: separador === 'palavras-passe' }" :aria-current="separador === 'palavras-passe' ? 'page' : undefined"
              @click="mudarSeparador('palavras-passe')">Palavras-passe</button>
    </li>
    <li class="nav-item">
      <button type="button" class="nav-link" :class="{ active: separador === 'auditoria' }" :aria-current="separador === 'auditoria' ? 'page' : undefined"
              @click="mudarSeparador('auditoria')">Auditoria</button>
    </li>
  </ul>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <!-- ============================================================ Cobrança -->
  <template v-if="separador === 'cobranca'">
    <div class="row g-3 mb-3">
      <div class="col-12 col-md-4">
        <div class="card shadow-sm h-100"><div class="card-body">
          <div class="small text-body-secondary">Alunos matriculados (todas as escolas)</div>
          <div class="fs-4 fw-semibold">{{ resumo.dados.value.totais.alunosMatriculados ?? 0 }}</div>
        </div></div>
      </div>
      <div class="col-12 col-md-4">
        <div class="card shadow-sm h-100"><div class="card-body">
          <div class="small text-body-secondary">Valor a cobrar hoje</div>
          <div class="fs-4 fw-semibold">{{ kz(resumo.dados.value.totais.valor) }}</div>
        </div></div>
      </div>
      <div class="col-12 col-md-4">
        <div class="card shadow-sm h-100"><div class="card-body">
          <div class="small text-body-secondary">Notas por pagar</div>
          <div class="fs-4 fw-semibold" :class="{ 'text-danger': resumo.dados.value.totais.porPagar > 0 }">{{ kz(resumo.dados.value.totais.porPagar) }}</div>
        </div></div>
      </div>
    </div>

    <form class="card card-body shadow-sm mb-3" @submit.prevent="gravarPrecoPlataforma">
      <h2 class="h6">Preço por aluno da plataforma</h2>
      <div class="row g-2 align-items-end">
        <div class="col-sm-6 col-lg-4">
          <label class="form-label" for="cb-preco">Preço por aluno (Kz)</label>
          <input id="cb-preco" v-model="precoPlataforma" class="form-control" inputmode="decimal" placeholder="Ex.: 1500" aria-describedby="cb-preco-ajuda" />
        </div>
        <div class="col-auto"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar</button></div>
      </div>
      <div v-if="erroPrecoPlataforma" class="text-danger small mt-1">{{ erroPrecoPlataforma }}</div>
      <div id="cb-preco-ajuda" class="form-text">Aplica-se a todas as escolas sem preço próprio. As notas já geradas não mudam.</div>
    </form>

    <div v-if="notaCriada" class="alert alert-success d-flex flex-wrap align-items-center gap-2">
      <span>Nota {{ notaCriada.numeroTexto }} de {{ notaCriada.escola }} gerada: {{ kz(notaCriada.total) }}.</span>
      <button type="button" class="btn btn-sm btn-outline-success" @click="descarregarNota(notaCriada)">Descarregar PDF</button>
      <button type="button" class="btn btn-sm btn-link" @click="notaCriada = null">Fechar</button>
    </div>

    <h2 class="h6">Escolas</h2>
    <EstadoPedido :carregando="resumo.carregando.value" :erro="resumo.erro.value" :vazio="resumo.dados.value.escolas.length === 0" @repetir="resumo.executar()">
      <div class="table-responsive card shadow-sm mb-3">
        <table class="table table-hover mb-0 align-middle">
          <thead><tr><th>Escola</th><th>Ano lectivo</th><th class="text-end">Alunos matriculados</th><th class="text-end">Preço por aluno</th><th class="text-end">Valor</th><th class="text-end">Por pagar</th><th></th></tr></thead>
          <tbody>
            <tr v-for="e in resumo.dados.value.escolas" :key="e.id">
              <td><strong>{{ e.nome }}</strong><br /><span class="small text-body-secondary">{{ e.codigo }}</span>
                <span v-if="e.estado !== 'activo'" class="badge text-bg-secondary ms-1">{{ e.estado }}</span></td>
              <td class="small">{{ e.anoLectivo ?? '—' }}</td>
              <td class="text-end">{{ e.alunosMatriculados }}</td>
              <td class="text-end text-nowrap">{{ kz(e.precoAluno) }}<br /><span class="small text-body-secondary">{{ e.precoProprio === null ? 'da plataforma' : 'próprio' }}</span></td>
              <td class="text-end text-nowrap">{{ kz(e.valor) }}</td>
              <td class="text-end text-nowrap">
                <span :class="{ 'text-danger fw-semibold': e.porPagar > 0 }">{{ kz(e.porPagar) }}</span>
                <br v-if="e.ultimaNota" /><span v-if="e.ultimaNota" class="small text-body-secondary">Última: {{ e.ultimaNota.numeroTexto }} · {{ ESTADOS_NOTA[e.ultimaNota.estado] }}</span>
              </td>
              <td class="text-end text-nowrap">
                <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="abrirPreco(e)">Preço</button>
                <button type="button" class="btn btn-sm btn-outline-primary" :disabled="Boolean(motivoSemNota(e))" :title="motivoSemNota(e) ?? undefined"
                        @click="abrirNota(e)">Gerar nota de cobrança</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </EstadoPedido>

    <form v-if="precoEscola.escola" class="card card-body shadow-sm mb-3" aria-labelledby="pe-titulo" @submit.prevent="gravarPrecoEscola(false)">
      <h2 id="pe-titulo" class="h6">Preço por aluno: {{ precoEscola.escola.nome }}</h2>
      <div class="row g-2 align-items-end">
        <div class="col-sm-6 col-lg-4">
          <label class="form-label" for="pe-preco">Preço próprio desta escola (Kz)</label>
          <input id="pe-preco" v-model="precoEscola.texto" class="form-control" inputmode="decimal" :placeholder="`Plataforma: ${kz(resumo.dados.value.precoPlataforma)}`" />
        </div>
        <div class="col-auto d-flex gap-2">
          <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar</button>
          <button v-if="precoEscola.escola.precoProprio !== null" type="button" class="btn btn-outline-secondary" :disabled="accao.ocupado.value"
                  @click="gravarPrecoEscola(true)">Usar o preço da plataforma</button>
          <button type="button" class="btn btn-outline-secondary" @click="precoEscola.escola = null">Fechar</button>
        </div>
      </div>
      <div v-if="precoEscola.erro" class="text-danger small mt-1">{{ precoEscola.erro }}</div>
    </form>

    <form v-if="nova.escola" class="card card-body shadow-sm mb-3" aria-labelledby="nc-titulo" @submit.prevent="gerarNota">
      <h2 id="nc-titulo" class="h6">Nota de cobrança: {{ nova.escola.nome }}</h2>
      <p class="small mb-2">
        {{ nova.escola.alunosMatriculados }} alunos matriculados no ano lectivo {{ nova.escola.anoLectivo ?? 'activo' }}
        × {{ kz(nova.escola.precoAluno) }} = <strong>{{ kz(valorCobranca(nova.escola.alunosMatriculados, nova.escola.precoAluno)) }}</strong>
      </p>
      <div class="row g-2">
        <div class="col-md-6"><label class="form-label" for="nc-ref">Referência</label><input id="nc-ref" v-model="nova.referencia" class="form-control" required minlength="3" maxlength="120" /></div>
        <div class="col-md-6"><label class="form-label" for="nc-obs">Observação (opcional)</label><input id="nc-obs" v-model="nova.observacao" class="form-control" maxlength="500" placeholder="Ex.: pagamento por transferência até ao dia 10" /></div>
      </div>
      <div class="d-flex gap-2 mt-3">
        <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || nova.referencia.trim().length < 3">Gerar nota</button>
        <button type="button" class="btn btn-outline-secondary" @click="nova.escola = null">Fechar</button>
      </div>
    </form>

    <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-2">
      <h2 class="h6 mb-0">Notas de cobrança</h2>
      <div class="d-flex gap-2">
        <select v-model="filtro.estado" class="form-select form-select-sm" aria-label="Estado das notas">
          <option value="">Todas</option><option value="por_pagar">Por pagar</option><option value="paga">Pagas</option>
        </select>
        <select v-model="filtro.escola" class="form-select form-select-sm" aria-label="Escola">
          <option value="">Todas as escolas</option>
          <option v-for="e in resumo.dados.value.escolas" :key="e.id" :value="e.id">{{ e.nome }}</option>
        </select>
      </div>
    </div>
    <p class="small mb-2">Por pagar: <strong>{{ kz(notas.dados.value.totais.porPagar) }}</strong> · Pago: <strong>{{ kz(notas.dados.value.totais.pago) }}</strong></p>
    <EstadoPedido :carregando="notas.carregando.value" :erro="notas.erro.value" :vazio="notas.dados.value.notas.length === 0" @repetir="notas.executar()">
      <div class="table-responsive card shadow-sm">
        <table class="table table-hover mb-0 align-middle">
          <thead><tr><th>N.º</th><th>Escola</th><th>Referência</th><th class="text-end">Alunos</th><th class="text-end">Total</th><th>Emitida</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            <tr v-for="n in notas.dados.value.notas" :key="n.id">
              <td class="text-nowrap">{{ n.numeroTexto }}</td>
              <td>{{ n.escola }}</td>
              <td class="small">{{ n.referencia }}</td>
              <td class="text-end">{{ n.alunos }}<br /><span class="small text-body-secondary text-nowrap">× {{ kz(n.precoAluno) }}</span></td>
              <td class="text-end text-nowrap fw-semibold">{{ kz(n.total) }}</td>
              <td class="small text-nowrap">{{ dataCurta(n.emitidaEm) }}</td>
              <td>
                <span class="badge" :class="n.estado === 'paga' ? 'text-bg-success' : 'text-bg-warning'">{{ ESTADOS_NOTA[n.estado] }}</span>
                <div v-if="n.pagoEm" class="small text-body-secondary text-nowrap">em {{ dataCurta(n.pagoEm) }}</div>
              </td>
              <td class="text-end text-nowrap">
                <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="descarregarNota(n)">PDF</button>
                <template v-if="n.estado === 'por_pagar'">
                  <template v-if="pagamento.notaId === n.id">
                    <label class="visually-hidden" :for="`pg-${n.id}`">Data do pagamento</label>
                    <input :id="`pg-${n.id}`" v-model="pagamento.data" type="date" :max="hoje()" class="form-control form-control-sm d-inline-block w-auto me-1" />
                    <button type="button" class="btn btn-sm btn-success me-1" :disabled="accao.ocupado.value || !pagamento.data" @click="marcarPaga(n)">Confirmar</button>
                    <button type="button" class="btn btn-sm btn-link" @click="pagamento.notaId = null">Cancelar</button>
                  </template>
                  <button v-else type="button" class="btn btn-sm btn-outline-success" @click="pagamento.notaId = n.id; pagamento.data = hoje()">Registar como paga</button>
                </template>
                <button v-else type="button" class="btn btn-sm btn-outline-danger" :disabled="accao.ocupado.value" @click="marcarNaoPaga(n)">Marcar como não paga</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </EstadoPedido>
  </template>

  <!-- ============================================================ Auditoria -->
  <AuditoriaPlataforma v-else-if="separador === 'auditoria'" :escolas="resumo.dados.value.escolas" />

  <!-- ============================================================ Palavras-passe -->
  <template v-else>
    <div v-if="credenciais" class="alert alert-warning" role="alert">
      <strong>Palavra-passe redefinida: {{ credenciais.nome }}.</strong> Entregue estes dados ao director; a palavra-passe não volta a ser mostrada.
      No primeiro acesso, o director escolhe uma palavra-passe só dele. A palavra-passe antiga deixou de servir e as sessões abertas terminaram.
      <div class="mt-2 font-monospace">Utilizador: {{ credenciais.utilizador ?? '—' }}<br />Email: {{ credenciais.email ?? '—' }}<br />Palavra-passe provisória: {{ credenciais.palavraPasse }}</div>
      <button type="button" class="btn btn-sm btn-outline-dark mt-2" @click="credenciais = null">Já anotei</button>
    </div>

    <div class="card card-body shadow-sm mb-3">
      <h2 class="h6">Definições da redefinição</h2>
      <div class="form-check form-switch">
        <input id="pp-obrigatorio" class="form-check-input" type="checkbox" role="switch" :checked="definicoes.dados.value.pedidoAssinadoObrigatorio"
               :disabled="accao.ocupado.value || definicoes.carregando.value" @change="mudarObrigatorio" />
        <label class="form-check-label" for="pp-obrigatorio">Exigir o pedido assinado e carimbado pelo director para lhe redefinir a palavra-passe</label>
      </div>
      <div class="form-text">Desligado, anexar o pedido é opcional. Em todos os casos a palavra-passe provisória é mostrada uma só vez e a redefinição fica na auditoria da escola.</div>
    </div>

    <h2 class="h6">Directores</h2>
    <EstadoPedido :carregando="escolas.carregando.value" :erro="escolas.erro.value" :vazio="escolas.dados.value.dados.length === 0" @repetir="escolas.executar()">
      <div class="table-responsive card shadow-sm">
        <table class="table table-hover mb-0 align-middle">
          <thead><tr><th>Escola</th><th>Director</th><th></th></tr></thead>
          <tbody>
            <tr v-for="e in escolas.dados.value.dados" :key="e.id">
              <td><strong>{{ e.nome }}</strong><br /><span class="small text-body-secondary">{{ e.codigo }}</span></td>
              <td>{{ e.directorNome ?? '' }}<span v-if="!e.directorNome" class="badge text-bg-warning">Sem director</span></td>
              <td class="text-end">
                <button v-if="e.directorNome" type="button" class="btn btn-sm btn-outline-secondary" @click="credenciais = null; escolaSenha = e">Redefinir palavra-passe</button>
                <RouterLink v-else :to="{ name: 'escolas' }" class="btn btn-sm btn-link">Criar director em Escolas</RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </EstadoPedido>

    <PalavraPasseDirector v-if="escolaSenha" :key="escolaSenha.id" :escola="escolaSenha" :obrigatorio="definicoes.dados.value.pedidoAssinadoObrigatorio"
                          @fechar="fecharSenha" @redefinida="credenciais = $event" />
  </template>
</template>
