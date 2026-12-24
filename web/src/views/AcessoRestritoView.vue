<script setup>
import { reactive, ref } from 'vue';
import { plataforma as recursoPlataforma } from '@/api/recursos/plataforma.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import PalavraPasseDirector from '@/components/PalavraPasseDirector.vue';
import { dataHora } from '@/util/formatar.js';
import { mostrarNoEcra } from '@/util/ecra.js';
import { vRotulos } from '@/directivas/rotulos.js';

// «Acesso restrito»: a redefinição da palavra-passe dos directores só abre depois de o administrador confirmar
// outra vez a sua palavra-passe (a mesma com que entra na app); aberto, fica assim uns minutos nesta sessão.
const auth = useAutenticacao();
const accao = useAccao();
const estado = usePedido(() => recursoPlataforma.acessoRestrito(), { inicial: null, imediato: false });

// ---------------------------------------------------------------- Entrar
const entrada = reactive({ palavraPasse: '' });
async function entrar() {
  const r = await accao.correr(() => recursoPlataforma.entrarAcessoRestrito({ palavraPasse: entrada.palavraPasse }, undefined, { fila: false }),
    'Acesso restrito aberto.');
  entrada.palavraPasse = '';
  if (r) { estado.dados.value = r; carregarEscolas(); }
}

async function sair() {
  await accao.correr(() => recursoPlataforma.sairAcessoRestrito({}, undefined, { fila: false }), 'Acesso restrito fechado.');
  fechar();
}
function fechar() {
  escolaSenha.value = null;
  estado.executar();
}

// ---------------------------------------------------------------- Palavra-passe dos directores
const escolas = usePedido(() => recursoPlataforma.escolas({ limite: 100 }), { inicial: { dados: [] }, imediato: false });
const definicoes = usePedido(() => recursoPlataforma.definicoes(), { inicial: { pedidoAssinadoObrigatorio: false }, imediato: false });
const carregarEscolas = () => { escolas.executar(); definicoes.executar(); };
estado.executar().then((e) => { if (e?.aberto) carregarEscolas(); });
const escolaSenha = ref(null);
const credenciais = ref(null);

async function mudarObrigatorio(evento) {
  const valor = evento.target.checked;
  const r = await accao.correr(() => recursoPlataforma.pedidoObrigatorio({ pedidoAssinadoObrigatorio: valor }, { fila: false }),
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
      <!-- Fechado: confirmar a palavra-passe -->
      <form v-if="!estado.dados.value.aberto" class="card card-body shadow-sm mb-3 form-estreito" @submit.prevent="entrar">
        <h2 class="h6">Confirme a sua palavra-passe</h2>
        <p class="small">Para redefinir a palavra-passe dos directores, escreva outra vez a palavra-passe com que entra como administrador. O acesso fica aberto 15 minutos nesta sessão.</p>
        <!-- Só de leitura: o telemóvel preenche e guarda a palavra-passe desta conta, e não a de outra -->
        <div class="mb-2"><label class="form-label" for="ar-conta">Conta</label>
          <input id="ar-conta" :value="auth.contaDeEntrada" type="text" class="form-control" autocomplete="username" readonly /></div>
        <div class="mb-2"><label class="form-label" for="ar-pp">Palavra-passe do administrador</label>
          <input id="ar-pp" v-model="entrada.palavraPasse" type="password" class="form-control" autocomplete="current-password" required /></div>
        <div><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !entrada.palavraPasse">Entrar</button></div>
      </form>

      <!-- Aberto -->
      <template v-else>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <p class="small text-body-secondary mb-0">Acesso aberto nesta sessão até {{ dataHora(estado.dados.value.ate) }}.</p>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-outline-danger" @click="sair">Fechar o acesso</button>
          </div>
        </div>

        <div v-if="credenciais" id="ar-credenciais" class="alert alert-warning" role="alert">
          <strong>Palavra-passe redefinida: {{ credenciais.nome }}.</strong> Entregue estes dados ao director; a palavra-passe não volta a ser mostrada.
          O director pode mudar a palavra-passe depois, no Perfil. A palavra-passe antiga deixou de servir e as sessões abertas terminaram.
          <div class="mt-2 font-monospace">Utilizador: {{ credenciais.utilizador ?? '—' }}<br />Email: {{ credenciais.email ?? '—' }}<br />Palavra-passe: {{ credenciais.palavraPasse }}</div>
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
          <div v-rotulos class="table-responsive tabela-cartoes card shadow-sm">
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
                              @fechar="escolaSenha = null" @redefinida="credenciais = $event; mostrarNoEcra('ar-credenciais')" @fechado="fechar" />
      </template>

    </template>
  </EstadoPedido>
</template>

<style scoped>
.form-estreito { max-width: 36rem; }
</style>
