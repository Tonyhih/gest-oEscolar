<script setup>
import { reactive, ref } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import PalavraPasseDirector from '@/components/PalavraPasseDirector.vue';
import { dataHora } from '@/util/formatar.js';
import { problemaCodigoAcesso } from '@/util/acessoRestrito.js';

// «Acesso restrito»: a redefinição da palavra-passe dos directores só abre com o código de acesso da plataforma.
// O código cria-se (e muda-se) com a palavra-passe do administrador; aberto, fica assim uns minutos nesta sessão.
const accao = useAccao();
const estado = usePedido(() => api.get('/plataforma/acesso-restrito'), { inicial: null, imediato: false });

// ---------------------------------------------------------------- Entrar, criar ou mudar o código
const entrada = reactive({ codigo: '' });
async function entrar() {
  const r = await accao.correr(() => api.post('/plataforma/acesso-restrito/entrar', { codigo: entrada.codigo }, undefined, { fila: false }), 'Acesso restrito aberto.');
  entrada.codigo = '';
  if (r) { estado.dados.value = r; carregarEscolas(); }
}

const novo = reactive({ mostrar: false, palavraPasse: '', codigo: '', repetir: '', erro: '' });
async function gravarCodigo() {
  novo.erro = problemaCodigoAcesso(novo.codigo, novo.repetir) ?? '';
  if (novo.erro) return;
  const criar = !estado.dados.value?.codigoDefinido;
  const r = await accao.correr(() => api.post('/plataforma/acesso-restrito/codigo', { palavraPasse: novo.palavraPasse, codigo: novo.codigo }, undefined, { fila: false }),
    criar ? 'Código de acesso criado.' : 'Código de acesso mudado. Os outros acessos abertos fecharam.');
  Object.assign(novo, { palavraPasse: '', codigo: '', repetir: '' });
  if (r) { novo.mostrar = false; estado.dados.value = r; carregarEscolas(); }
}

async function sair() {
  await accao.correr(() => api.post('/plataforma/acesso-restrito/sair', {}, undefined, { fila: false }), 'Acesso restrito fechado.');
  fechar();
}
function fechar() {
  escolaSenha.value = null;
  estado.executar();
}

// ---------------------------------------------------------------- Palavra-passe dos directores
const escolas = usePedido(() => api.get('/plataforma/escolas', { limite: 100 }), { inicial: { dados: [] }, imediato: false });
const definicoes = usePedido(() => api.get('/plataforma/definicoes'), { inicial: { pedidoAssinadoObrigatorio: false }, imediato: false });
const carregarEscolas = () => { escolas.executar(); definicoes.executar(); };
estado.executar().then((e) => { if (e?.aberto) carregarEscolas(); });
const escolaSenha = ref(null);
const credenciais = ref(null);

async function mudarObrigatorio(evento) {
  const valor = evento.target.checked;
  const r = await accao.correr(() => api.patch('/plataforma/acesso-restrito/pedido-obrigatorio', { pedidoAssinadoObrigatorio: valor }, { fila: false }),
    valor ? 'O pedido assinado passou a ser obrigatório.' : 'O pedido assinado passou a ser opcional.');
  if (r) definicoes.dados.value = { ...definicoes.dados.value, ...r };
  else {
    evento.target.checked = !valor;
    if (accao.erro.value?.codigo === 'ACESSO_RESTRITO') fechar();
  }
}
</script>

<template>
  <h1 class="h4 mb-3">Acesso restrito</h1>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <EstadoPedido :carregando="estado.carregando.value && !estado.dados.value" :erro="estado.erro.value" @repetir="estado.executar()">
    <template v-if="estado.dados.value">
      <!-- Sem código: criar -->
      <form v-if="!estado.dados.value.codigoDefinido" class="card card-body shadow-sm form-estreito" @submit.prevent="gravarCodigo">
        <h2 class="h6">Criar o código de acesso da plataforma</h2>
        <p class="small">A palavra-passe dos directores só se redefine aqui, depois de escrever este código. Escolha um código com pelo menos 6 caracteres e confirme com a sua palavra-passe.</p>
        <div class="mb-2"><label class="form-label" for="ar-pp">A sua palavra-passe</label><input id="ar-pp" v-model="novo.palavraPasse" type="password" class="form-control" autocomplete="current-password" required /></div>
        <div class="mb-2"><label class="form-label" for="ar-novo">Código de acesso</label><input id="ar-novo" v-model="novo.codigo" type="password" class="form-control" autocomplete="new-password" required minlength="6" maxlength="64" /></div>
        <div class="mb-2"><label class="form-label" for="ar-rep">Repita o código</label><input id="ar-rep" v-model="novo.repetir" type="password" class="form-control" autocomplete="new-password" required /></div>
        <div v-if="novo.erro" class="text-danger small mb-2">{{ novo.erro }}</div>
        <div><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Criar código</button></div>
      </form>

      <!-- Fechado: pedir o código -->
      <template v-else-if="!estado.dados.value.aberto">
        <form class="card card-body shadow-sm mb-3 form-estreito" @submit.prevent="entrar">
          <h2 class="h6">Escreva o código de acesso da plataforma</h2>
          <div class="mb-2"><label class="form-label" for="ar-codigo">Código de acesso</label>
            <input id="ar-codigo" v-model="entrada.codigo" type="password" class="form-control" autocomplete="off" required /></div>
          <div class="d-flex gap-2 align-items-center">
            <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !entrada.codigo">Entrar</button>
            <button type="button" class="btn btn-link btn-sm" @click="novo.mostrar = !novo.mostrar">Esqueci-me do código</button>
          </div>
        </form>
      </template>

      <!-- Aberto -->
      <template v-else>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <p class="small text-body-secondary mb-0">Acesso aberto nesta sessão até {{ dataHora(estado.dados.value.ate) }}.</p>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-secondary" @click="novo.mostrar = !novo.mostrar">Mudar o código</button>
            <button type="button" class="btn btn-sm btn-outline-danger" @click="sair">Fechar o acesso</button>
          </div>
        </div>

        <div v-if="credenciais" class="alert alert-warning" role="alert">
          <strong>Palavra-passe redefinida: {{ credenciais.nome }}.</strong> Entregue estes dados ao director; a palavra-passe não volta a ser mostrada.
          No primeiro acesso, o director escolhe uma palavra-passe só dele. A palavra-passe antiga deixou de servir e as sessões abertas terminaram.
          <div class="mt-2 font-monospace">Utilizador: {{ credenciais.utilizador ?? '—' }}<br />Email: {{ credenciais.email ?? '—' }}<br />Palavra-passe provisória: {{ credenciais.palavraPasse }}</div>
          <button type="button" class="btn btn-sm btn-outline-dark mt-2" @click="credenciais = null">Já anotei</button>
        </div>

        <div class="card card-body shadow-sm mb-3">
          <h2 class="h6">Pedido assinado</h2>
          <div class="form-check form-switch">
            <input id="ar-obrigatorio" class="form-check-input" type="checkbox" role="switch" :checked="definicoes.dados.value.pedidoAssinadoObrigatorio"
                   :disabled="accao.ocupado.value || definicoes.carregando.value" @change="mudarObrigatorio" />
            <label class="form-check-label" for="ar-obrigatorio">Exigir o pedido assinado e carimbado pelo director para lhe redefinir a palavra-passe</label>
          </div>
          <div class="form-text">Desligado, anexar o pedido é opcional. A redefinição fica sempre na auditoria do administrador e na da escola.</div>
        </div>

        <h2 class="h6">Palavra-passe dos directores</h2>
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
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </EstadoPedido>

        <PalavraPasseDirector v-if="escolaSenha" :key="escolaSenha.id" :escola="escolaSenha" :obrigatorio="definicoes.dados.value.pedidoAssinadoObrigatorio"
                              @fechar="escolaSenha = null" @redefinida="credenciais = $event" @fechado="fechar" />
      </template>

      <!-- Mudar o código (ou esquecido): confirma-se com a palavra-passe do administrador -->
      <form v-if="estado.dados.value.codigoDefinido && novo.mostrar" class="card card-body shadow-sm mt-3 form-estreito" @submit.prevent="gravarCodigo">
        <h2 class="h6">Novo código de acesso</h2>
        <p class="small mb-2">Confirme com a sua palavra-passe. Os acessos abertos com o código antigo fecham.</p>
        <div class="mb-2"><label class="form-label" for="ar-pp2">A sua palavra-passe</label><input id="ar-pp2" v-model="novo.palavraPasse" type="password" class="form-control" autocomplete="current-password" required /></div>
        <div class="mb-2"><label class="form-label" for="ar-novo2">Novo código</label><input id="ar-novo2" v-model="novo.codigo" type="password" class="form-control" autocomplete="new-password" required minlength="6" maxlength="64" /></div>
        <div class="mb-2"><label class="form-label" for="ar-rep2">Repita o código</label><input id="ar-rep2" v-model="novo.repetir" type="password" class="form-control" autocomplete="new-password" required /></div>
        <div v-if="novo.erro" class="text-danger small mb-2">{{ novo.erro }}</div>
        <div class="d-flex gap-2">
          <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar código</button>
          <button type="button" class="btn btn-outline-secondary" @click="novo.mostrar = false">Cancelar</button>
        </div>
      </form>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.form-estreito { max-width: 36rem; }
</style>
