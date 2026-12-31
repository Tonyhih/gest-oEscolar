<script setup>
import { reactive, ref } from 'vue';
import { utilizadores as recursoUtilizadores } from '@/api/recursos/escola.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao, NOMES_PERFIL } from '@/stores/autenticacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import BotaoApagar from '@/components/BotaoApagar.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import FolhaAcessoEquipa from '@/components/FolhaAcessoEquipa.vue';
import { ErroFicheiro } from '@/util/ficheiroLista.js';
import { ACEITES_LISTA_UTILIZADORES, lerListaUtilizadores, modeloListaUtilizadores } from '@/util/listaUtilizadores.js';
import { telefoneLegivel } from '@/util/acessoPortal.js';
import { vRotulos } from '@/directivas/rotulos.js';

// O número como as pessoas o escrevem para entrar, sem o +244 («923 456 789»)
const telemovel = (t) => telefoneLegivel(t).replace(/^\+244 /, '');

// Contas da equipa da escola: o sistema gera o utilizador (4 números) e uma palavra-passe,
// que a pessoa pode mudar depois no perfil. A palavra-passe só aparece uma vez (o sistema guarda apenas o hash): entrega-se ou imprime-se
// nesse momento; se se perder, gera-se uma nova.
const auth = useAutenticacao();
const filtro = ref('');
const { dados, carregando, erro, executar } = usePedido(
  () => recursoUtilizadores.listar({ perfil: filtro.value || undefined, limite: 100 }), { inicial: { dados: [] } });
const accao = useAccao();
const credenciais = ref(null);

const novo = reactive({ nome: '', telefone: '', email: '', perfil: 'professor' });
async function criar() {
  const r = await accao.correr(() => recursoUtilizadores.criar({
    ...novo, telefone: novo.telefone.trim() || undefined, email: novo.email.trim() || undefined,
  }));
  if (r) {
    credenciais.value = { nome: r.utilizador.nome, utilizador: r.utilizador.nomeUtilizador, telefone: telemovel(r.utilizador.telefone), email: r.utilizador.email ?? null, palavraPasse: r.palavraPasse };
    Object.assign(novo, { nome: '', telefone: '', email: '', perfil: 'professor' });
    executar();
  }
}

async function repor(u) {
  if (!confirm(`Gerar uma palavra-passe nova para ${u.nome}? A actual deixa de funcionar e as sessões abertas terminam.`)) return;
  const r = await accao.correr(() => recursoUtilizadores.reporPalavraPasse(u.id));
  if (r) {
    credenciais.value = { nome: u.nome, utilizador: r.nomeUtilizador, telefone: telemovel(u.telefone), email: u.email ?? null, palavraPasse: r.palavraPasse };
    executar();
  }
}

// O telemóvel com que a pessoa entra (também o pode indicar ao criar a conta ou na lista do Excel)
async function mudarTelefone(u) {
  const escrito = prompt(`Telemóvel de ${u.nome}, sem o +244 (para entrar no PJschool). Deixe em branco para o tirar.`, telemovel(u.telefone));
  if (escrito === null) return;
  await accao.correr(() => recursoUtilizadores.actualizar(u.id, { telefone: escrito.trim() }),
    escrito.trim() ? `${u.nome} já pode entrar com o telemóvel.` : `Telemóvel de ${u.nome} retirado.`);
  executar();
}

// Dois professores com o mesmo nome contam como uma pessoa só no horário: o nome completo distingue-os
async function mudarNome(u) {
  const escrito = prompt('Nome completo', u.nome)?.trim().replace(/\s+/g, ' ');
  if (!escrito || escrito === u.nome) return;
  await accao.correr(() => recursoUtilizadores.actualizar(u.id, { nome: escrito }), `${u.nome} passou a chamar-se ${escrito}.`);
  executar();
}

async function alternar(u) {
  const estado = u.estado === 'activo' ? 'inactivo' : 'activo';
  await accao.correr(() => recursoUtilizadores.actualizar(u.id, { estado }), `${u.nome}: conta ${estado === 'activo' ? 'activada' : 'desactivada'}.`);
  executar();
}

// Apagar só contas que ainda não fizeram nada no sistema (criadas por engano); as outras desactivam-se
async function apagar(u) {
  await accao.correr(() => recursoUtilizadores.apagar(u.id), `Conta de ${u.nome} apagada.`);
  executar();
}

const listaPdf = () => accao.correr(() => recursoUtilizadores.credenciaisPdf('lista-de-acessos.pdf'));

const folha = ref(null);
const extraFolha = () => ({ escola: auth.utilizador.escola?.nome ?? '', endereco: `${location.origin}${location.pathname}` });
const imprimirFolha = () => folha.value.imprimir({ ...credenciais.value, ...extraFolha() });

// ---------------------------------------------------------------- Lista em Excel
// Nome, N.º de agente, Email (opcional), Perfil (opcional: sem perfil, é professor). O n.º de agente fica na
// ficha do professor; o sistema gera o utilizador e a palavra-passe de cada pessoa.
const ficheiroLista = ref(null);
const lista = ref(null);        // { nome, linhas, erros } lido do ficheiro, antes de enviar
const erroLista = ref('');
const importados = ref(null);   // { criados, recusadas } devolvido pela API
const NOMES = { professor: 'Professor(a)', coordenador: 'Coordenação', secretaria: 'Secretaria',
  subdirector_pedagogico: 'Subdir. pedagógico(a)', subdirector_administrativo: 'Subdir. administrativo(a)' };

function descarregarModelo() {
  const url = URL.createObjectURL(new Blob([modeloListaUtilizadores()],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'lista-da-equipa.xlsx' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function escolherLista(ev) {
  const f = ev.target.files?.[0];
  ev.target.value = '';
  if (!f) return;
  erroLista.value = '';
  lista.value = null;
  importados.value = null;
  try {
    lista.value = { nome: f.name, ...(await lerListaUtilizadores(f)) };
  } catch (e) {
    erroLista.value = e instanceof ErroFicheiro ? e.message : 'Não foi possível ler o ficheiro.';
  }
}
async function gerarAcessos() {
  const enviadas = lista.value.linhas;
  const r = await accao.correr(() => recursoUtilizadores.importar({
    linhas: enviadas.map(({ nome, numeroAgente, telefone, email, perfil }) => ({ nome, numeroAgente, telefone, email, perfil })),
  }));
  if (!r) return;
  // As linhas da API contam só as enviadas: volta-se ao número da pessoa no ficheiro
  const noFicheiro = (i) => enviadas[i - 1];
  importados.value = {
    criados: r.criados.map((c) => ({ ...c, n: noFicheiro(c.linha).linha })),
    recusadas: [...lista.value.erros, ...r.recusadas.map((x) => ({ ...x, linha: noFicheiro(x.linha).linha }))].sort((a, b) => a.linha - b.linha),
  };
  lista.value = null;
  executar();
}
const imprimirTodas = () => folha.value.imprimir(importados.value.criados.map((c) => ({
  nome: c.utilizador.nome, utilizador: c.utilizador.nomeUtilizador, telefone: telemovel(c.utilizador.telefone), email: c.utilizador.email ?? null, numeroAgente: c.numeroAgente,
  palavraPasse: c.palavraPasse, ...extraFolha() })));
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <div>
      <h1 class="h4 mb-0">Utilizadores da escola</h1>
      <span class="text-body-secondary small">O sistema gera o utilizador (4 números) e a palavra-passe de cada conta.</span>
    </div>
    <button type="button" class="btn btn-outline-primary d-inline-flex align-items-center gap-2" :disabled="accao.ocupado.value" @click="listaPdf">
      <IconeMenu nome="chave" :tamanho="16" />Lista de acessos (PDF)
    </button>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <div v-if="credenciais" class="alert alert-success" role="alert">
    <strong>Acesso de {{ credenciais.nome }}</strong>. Entregue estes dados à pessoa ou imprima a folha agora:
    <strong>a palavra-passe só aparece esta vez</strong> (o sistema não a guarda de forma legível). A pessoa pode
    mudá-la depois, no Perfil. Se se perder, gere uma nova.
    <dl class="credenciais mt-2 mb-2">
      <dt>Utilizador</dt><dd id="novo-utilizador" class="font-monospace">{{ credenciais.utilizador }}</dd>
      <dt>Palavra-passe</dt><dd id="nova-palavra-passe" class="font-monospace">{{ credenciais.palavraPasse }}</dd>
      <template v-if="credenciais.telefone"><dt>Ou entre com o telemóvel</dt><dd>{{ credenciais.telefone }}</dd></template>
      <template v-if="credenciais.email"><dt>Ou entre com o email</dt><dd>{{ credenciais.email }}</dd></template>
    </dl>
    <div class="d-flex flex-wrap gap-2">
      <button type="button" class="btn btn-sm btn-outline-dark" @click="imprimirFolha">Imprimir folha de acesso</button>
      <button type="button" class="btn btn-sm btn-outline-dark" @click="credenciais = null">Já entreguei</button>
    </div>
  </div>

  <form class="card card-body shadow-sm mb-3" @submit.prevent="criar">
    <h2 class="h6">Novo utilizador</h2>
    <div class="row g-2">
      <div class="col-md-3"><label class="form-label" for="u-nome">Nome</label><input id="u-nome" v-model="novo.nome" class="form-control" required /></div>
      <div class="col-md-2">
        <label class="form-label" for="u-telefone">Telemóvel <span class="text-body-secondary small">(opcional)</span></label>
        <input id="u-telefone" v-model="novo.telefone" type="tel" inputmode="tel" class="form-control" placeholder="923 456 789"
               aria-describedby="u-telefone-ajuda" />
        <div id="u-telefone-ajuda" class="form-text">Sem o +244. Entra com ele ou com o utilizador.</div>
      </div>
      <div class="col-md-2">
        <label class="form-label" for="u-email">Email <span class="text-body-secondary small">(opcional)</span></label>
        <input id="u-email" v-model="novo.email" type="email" class="form-control" aria-describedby="u-email-ajuda" />
        <div id="u-email-ajuda" class="form-text">Para entrar também com ele e recuperar a palavra-passe.</div>
      </div>
      <div class="col-md-3">
        <label class="form-label" for="u-perfil">Perfil</label>
        <select id="u-perfil" v-model="novo.perfil" class="form-select">
          <option value="professor">Professor(a)</option><option value="secretaria">Secretaria</option><option value="coordenador">Coordenação</option>
          <option value="subdirector_pedagogico">Subdirector(a) pedagógico(a)</option>
          <option value="subdirector_administrativo">Subdirector(a) administrativo(a)</option>
        </select>
      </div>
      <div class="col-md-2 d-flex align-items-end"><button type="submit" class="btn btn-primary w-100" :disabled="accao.ocupado.value">Criar e gerar acesso</button></div>
    </div>
  </form>

  <section class="card card-body shadow-sm mb-3" aria-labelledby="t-lista-excel" data-lista-excel>
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
      <div>
        <h2 id="t-lista-excel" class="h6 mb-1">Importar uma lista do Excel</h2>
        <p class="small text-body-secondary mb-0">Colunas: <strong>Nome</strong>, <strong>N.º de agente</strong>, Telemóvel (sem o +244), Email e
          Perfil (opcionais; em branco é professor). O n.º de agente fica na ficha do professor e o sistema gera o acesso de cada pessoa.</p>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <button type="button" class="btn btn-outline-secondary btn-sm" @click="descarregarModelo">Descarregar modelo</button>
        <button type="button" class="btn btn-outline-primary btn-sm" :disabled="accao.ocupado.value" @click="ficheiroLista.click()">Carregar lista do Excel</button>
        <input ref="ficheiroLista" type="file" class="d-none" :accept="ACEITES_LISTA_UTILIZADORES" aria-label="Ficheiro da lista da equipa em Excel" @change="escolherLista" />
      </div>
    </div>
    <div v-if="erroLista" class="alert alert-danger small mt-3 mb-0" role="alert">{{ erroLista }}</div>

    <div v-if="lista" class="mt-3">
      <p class="small mb-2"><strong>{{ lista.nome }}</strong>: {{ lista.linhas.length }} {{ lista.linhas.length === 1 ? 'pessoa pronta' : 'pessoas prontas' }}<template v-if="lista.erros.length">,
        <span class="text-danger">{{ lista.erros.length }} com problemas (ficam de fora)</span></template>.</p>
      <div v-rotulos="1" class="table-responsive tabela-cartoes border rounded mb-2" style="max-height: 22rem">
        <table class="table table-sm mb-0 align-middle small">
          <thead class="sticky-top"><tr><th>N.º</th><th>Nome</th><th>N.º de agente</th><th>Telemóvel</th><th>Email</th><th>Perfil</th><th></th></tr></thead>
          <tbody>
            <tr v-for="l in lista.linhas" :key="`ok-${l.linha}`"><td>{{ l.linha }}</td><td>{{ l.nome }}</td><td class="font-monospace">{{ l.numeroAgente || '—' }}</td>
              <td class="font-monospace">{{ l.telefone || '—' }}</td><td>{{ l.email || '—' }}</td><td>{{ NOMES[l.perfil] }}</td><td></td></tr>
            <tr v-for="e in lista.erros" :key="`erro-${e.linha}`" class="table-danger"><td>{{ e.linha }}</td><td>{{ e.nome }}</td><td colspan="5">{{ e.motivo }}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <button type="button" class="btn btn-primary" :disabled="accao.ocupado.value || !lista.linhas.length" @click="gerarAcessos">
          Gerar acessos ({{ lista.linhas.length }})</button>
        <button type="button" class="btn btn-outline-secondary" @click="lista = null">Cancelar</button>
      </div>
    </div>

    <div v-if="importados" class="mt-3" data-importados>
      <div class="alert alert-success small mb-2" role="status">
        <strong>{{ importados.criados.length }} {{ importados.criados.length === 1 ? 'acesso criado' : 'acessos criados' }}.</strong>
        Imprima as folhas ou entregue os dados agora: <strong>as palavras-passe só aparecem esta vez</strong>.
      </div>
      <div v-if="importados.criados.length" v-rotulos="1" class="table-responsive tabela-cartoes border rounded mb-2" style="max-height: 22rem">
        <table class="table table-sm mb-0 align-middle small">
          <thead class="sticky-top"><tr><th>N.º</th><th>Nome</th><th>N.º de agente</th><th>Perfil</th><th>Utilizador</th><th>Palavra-passe</th></tr></thead>
          <tbody>
            <tr v-for="c in importados.criados" :key="c.utilizador.id"><td>{{ c.n }}</td><td>{{ c.utilizador.nome }}</td>
              <td class="font-monospace">{{ c.numeroAgente || '—' }}</td><td>{{ NOMES[c.utilizador.perfil] }}</td>
              <td class="font-monospace">{{ c.utilizador.nomeUtilizador }}</td><td class="font-monospace">{{ c.palavraPasse }}</td></tr>
          </tbody>
        </table>
      </div>
      <ul v-if="importados.recusadas.length" class="small text-danger mb-2" aria-label="Pessoas que ficaram de fora">
        <li v-for="x in importados.recusadas" :key="`r-${x.linha}`">N.º {{ x.linha }} — {{ x.nome }}: {{ x.motivo }}</li>
      </ul>
      <div class="d-flex flex-wrap gap-2">
        <button v-if="importados.criados.length" type="button" class="btn btn-sm btn-outline-dark" @click="imprimirTodas">
          Imprimir folhas de acesso ({{ importados.criados.length }})</button>
        <button type="button" class="btn btn-sm btn-outline-dark" @click="importados = null">Já entreguei</button>
      </div>
    </div>
  </section>

  <div class="d-flex flex-wrap gap-2 align-items-center mb-2">
    <label for="f-perfil" class="small">Perfil</label>
    <select id="f-perfil" v-model="filtro" class="form-select form-select-sm w-auto mw-100" @change="executar()">
      <option value="">Todos</option>
      <option v-for="(t, k) in NOMES_PERFIL" v-show="k !== 'admin_plataforma' && k !== 'aluno' && k !== 'encarregado'" :key="k" :value="k">{{ t }}</option>
    </select>
  </div>
  <EstadoPedido :carregando="carregando" :erro="erro" :vazio="dados.dados.length === 0" @repetir="executar()">
    <div v-rotulos class="table-responsive tabela-cartoes card shadow-sm">
      <table class="table table-hover mb-0 align-middle">
        <thead><tr><th>Nome</th><th>Utilizador</th><th>Telemóvel</th><th>Email</th><th>Perfil</th><th>Palavra-passe</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          <tr v-for="u in dados.dados" :key="u.id">
            <td>{{ u.nome }}</td>
            <td class="font-monospace">{{ u.nomeUtilizador ?? '—' }}</td>
            <td class="text-nowrap">
              <span class="font-monospace small">{{ telemovel(u.telefone) || '—' }}</span>
              <button v-if="u.perfil !== 'aluno' && u.perfil !== 'encarregado'" type="button" class="btn btn-link btn-sm p-0 ms-1 align-baseline" :aria-label="`Mudar o telemóvel de ${u.nome}`"
                      data-mudar-telefone @click="mudarTelefone(u)">{{ u.telefone ? 'Mudar' : 'Pôr' }}</button>
            </td>
            <td class="small">{{ u.email ?? '—' }}</td><td>{{ NOMES_PERFIL[u.perfil] }}</td>
            <td class="small">
              <span v-if="u.trocarPalavraPasse" class="badge text-bg-warning-subtle text-warning-emphasis" title="Gerada pelo sistema: a pessoa ainda não entrou com ela">Por usar</span>
              <span v-else-if="u.senhaGerida" class="badge text-bg-primary-subtle text-primary-emphasis" title="A pessoa entra com a palavra-passe que o sistema gerou">Gerada</span>
              <span v-else class="text-body-secondary" title="Escolhida pelo próprio">Própria</span>
            </td>
            <td><span class="badge" :class="u.estado === 'activo' ? 'text-bg-success' : 'text-bg-secondary'">{{ u.estado }}</span></td>
            <td class="text-end text-nowrap">
              <template v-if="u.id !== auth.utilizador.id">
                <button type="button" class="btn btn-sm btn-outline-secondary me-1" data-mudar-nome @click="mudarNome(u)">Mudar nome</button>
                <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="repor(u)">Nova palavra-passe</button>
                <button type="button" class="btn btn-sm" :class="u.estado === 'activo' ? 'btn-outline-danger' : 'btn-outline-success'"
                        @click="alternar(u)">{{ u.estado === 'activo' ? 'Desactivar' : 'Activar' }}</button>
                <BotaoApagar v-if="u.perfil !== 'director'" class="ms-1" :nome="`a conta de ${u.nome}`"
                             aviso="Só é possível se a conta ainda não tiver turmas, disciplinas atribuídas nem registos feitos no sistema. Se já tiver, desactive-a."
                             :desactivado="accao.ocupado.value" @apagar="apagar(u)" />
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </EstadoPedido>
  <FolhaAcessoEquipa ref="folha" />
</template>

<style scoped>
.credenciais { display: grid; grid-template-columns: max-content 1fr; gap: 0.15rem 1rem; }
.credenciais dt { font-weight: 600; }
.credenciais dd { margin: 0; font-size: 1.1rem; }
</style>
