<script setup>
import { reactive, ref } from 'vue';
import { api, descarregar } from '@/api/cliente.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao, NOMES_PERFIL } from '@/stores/autenticacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import BotaoApagar from '@/components/BotaoApagar.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import FolhaAcessoEquipa from '@/components/FolhaAcessoEquipa.vue';

// Contas da equipa da escola: o sistema gera o utilizador (PJ + 6 letras e números) e a palavra-passe,
// que é fixa. A palavra-passe só aparece uma vez (o sistema guarda apenas o hash): entrega-se ou imprime-se
// nesse momento; se se perder, gera-se uma nova.
const auth = useAutenticacao();
const filtro = ref('');
const { dados, carregando, erro, executar } = usePedido(
  () => api.get('/utilizadores', { perfil: filtro.value || undefined, limite: 100 }), { inicial: { dados: [] } });
const accao = useAccao();
const credenciais = ref(null);

const novo = reactive({ nome: '', email: '', perfil: 'professor' });
async function criar() {
  const r = await accao.correr(() => api.post('/utilizadores', { ...novo, email: novo.email.trim() || undefined }));
  if (r) {
    credenciais.value = { nome: r.utilizador.nome, utilizador: r.utilizador.nomeUtilizador, email: r.utilizador.email, palavraPasse: r.palavraPasse };
    Object.assign(novo, { nome: '', email: '', perfil: 'professor' });
    executar();
  }
}

async function repor(u) {
  if (!confirm(`Gerar uma palavra-passe nova para ${u.nome}? A actual deixa de funcionar e as sessões abertas terminam.`)) return;
  const r = await accao.correr(() => api.post(`/utilizadores/${u.id}/repor-palavra-passe`));
  if (r) {
    credenciais.value = { nome: u.nome, utilizador: r.nomeUtilizador, email: u.email, palavraPasse: r.palavraPasse };
    executar();
  }
}

async function alternar(u) {
  const estado = u.estado === 'activo' ? 'inactivo' : 'activo';
  await accao.correr(() => api.patch(`/utilizadores/${u.id}`, { estado }), `${u.nome}: conta ${estado === 'activo' ? 'activada' : 'desactivada'}.`);
  executar();
}

// Apagar só contas que ainda não fizeram nada no sistema (criadas por engano); as outras desactivam-se
async function apagar(u) {
  await accao.correr(() => api.delete(`/utilizadores/${u.id}`), `Conta de ${u.nome} apagada.`);
  executar();
}

const listaPdf = () => accao.correr(() => descarregar('/utilizadores/credenciais/pdf', 'lista-de-acessos.pdf'));

const folha = ref(null);
const imprimirFolha = () => folha.value.imprimir({ ...credenciais.value, escola: auth.utilizador.escola?.nome ?? '',
  endereco: `${location.origin}${location.pathname}` });
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <div>
      <h1 class="h4 mb-0">Utilizadores da escola</h1>
      <span class="text-body-secondary small">O sistema gera o utilizador (PJ…) e a palavra-passe de cada conta.</span>
    </div>
    <button type="button" class="btn btn-outline-primary d-inline-flex align-items-center gap-2" :disabled="accao.ocupado.value" @click="listaPdf">
      <IconeMenu nome="chave" :tamanho="16" />Lista de acessos (PDF)
    </button>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <div v-if="credenciais" class="alert alert-success" role="alert">
    <strong>Acesso de {{ credenciais.nome }}</strong>. Entregue estes dados à pessoa ou imprima a folha agora:
    <strong>a palavra-passe só aparece esta vez</strong> (o sistema não a guarda de forma legível). Se se perder, gere uma nova.
    <dl class="credenciais mt-2 mb-2">
      <dt>Utilizador</dt><dd id="novo-utilizador" class="font-monospace">{{ credenciais.utilizador }}</dd>
      <dt>Palavra-passe</dt><dd id="nova-palavra-passe" class="font-monospace">{{ credenciais.palavraPasse }}</dd>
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
      <div class="col-md-4"><label class="form-label" for="u-nome">Nome</label><input id="u-nome" v-model="novo.nome" class="form-control" required /></div>
      <div class="col-md-3">
        <label class="form-label" for="u-email">Email <span class="text-body-secondary small">(opcional)</span></label>
        <input id="u-email" v-model="novo.email" type="email" class="form-control" />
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

  <div class="d-flex gap-2 align-items-center mb-2">
    <label for="f-perfil" class="small">Perfil</label>
    <select id="f-perfil" v-model="filtro" class="form-select form-select-sm w-auto" @change="executar()">
      <option value="">Todos</option>
      <option v-for="(t, k) in NOMES_PERFIL" v-show="k !== 'admin_plataforma' && k !== 'aluno' && k !== 'encarregado'" :key="k" :value="k">{{ t }}</option>
    </select>
  </div>
  <EstadoPedido :carregando="carregando" :erro="erro" :vazio="dados.dados.length === 0" @repetir="executar()">
    <div class="table-responsive card shadow-sm">
      <table class="table table-hover mb-0 align-middle">
        <thead><tr><th>Nome</th><th>Utilizador</th><th>Email</th><th>Perfil</th><th>Palavra-passe</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          <tr v-for="u in dados.dados" :key="u.id">
            <td>{{ u.nome }}</td>
            <td class="font-monospace">{{ u.nomeUtilizador ?? '—' }}</td>
            <td class="small">{{ u.email ?? '—' }}</td><td>{{ NOMES_PERFIL[u.perfil] }}</td>
            <td class="small">
              <span v-if="u.senhaGerida" class="badge text-bg-primary-subtle text-primary-emphasis" title="Gerada pelo sistema e entregue à pessoa">Gerada</span>
              <span v-else class="text-body-secondary" title="Escolhida pelo próprio">Própria</span>
            </td>
            <td><span class="badge" :class="u.estado === 'activo' ? 'text-bg-success' : 'text-bg-secondary'">{{ u.estado }}</span></td>
            <td class="text-end text-nowrap">
              <template v-if="u.id !== auth.utilizador.id">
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
