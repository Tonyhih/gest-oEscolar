<script setup>
import { reactive, ref, watch } from 'vue';
import { api, descarregar } from '@/api/cliente.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { textoConfirmacaoPalavraPasse } from '@/util/mudarDirector.js';
import { FORMATOS_PEDIDO, lerPedidoAssinado } from '@/util/pedidoPalavraPasse.js';

// Redefinir a palavra-passe do director, quando ele a pede: a nota de pedido é gerada aqui, o director assina e
// carimba, e o pedido assinado (PDF ou fotografia) é anexado antes de redefinir (opcional ou obrigatório,
// conforme a definição da plataforma). A palavra-passe provisória vai para a página, que a mostra uma só vez.
// Só funciona com o acesso restrito aberto (página «Acesso restrito»).
const props = defineProps({
  escola: { type: Object, required: true }, // { id, nome, directorNome }
  obrigatorio: { type: Boolean, default: false },
});
const emit = defineEmits(['fechar', 'redefinida', 'fechado']);

const accao = useAccao();
// O acesso restrito fechou (tempo acabou ou o código mudou): a página volta a pedir o código
watch(() => accao.erro.value, (e) => { if (e?.codigo === 'ACESSO_RESTRITO') emit('fechado'); });
const senha = reactive({ pedido: null, erroPedido: '', lendo: false });
const pedidos = ref([]);
const erroPedidos = ref(null);

async function carregarPedidos() {
  Object.assign(senha, { pedido: null, erroPedido: '', lendo: false });
  pedidos.value = [];
  erroPedidos.value = null;
  try {
    pedidos.value = await api.get(`/plataforma/escolas/${props.escola.id}/director/pedidos`);
  } catch (e) {
    if (e?.codigo === 'ACESSO_RESTRITO') { emit('fechado'); return; }
    erroPedidos.value = e.message ?? 'Não foi possível carregar os pedidos anteriores.';
  }
}
watch(() => props.escola.id, carregarPedidos, { immediate: true });

const descarregarNota = () => accao.correr(() => descarregar(`/plataforma/escolas/${props.escola.id}/director/palavra-passe/nota`,
  'pedido-redefinicao-palavra-passe-director.pdf'));
const descarregarPedido = (p) => accao.correr(() => descarregar(`/plataforma/escolas/${props.escola.id}/director/pedidos/${p.id}`,
  p.nomeFicheiro || `pedido-${p.id}`));
async function escolherPedido(evento) {
  senha.erroPedido = '';
  senha.pedido = null;
  const f = evento.target.files?.[0];
  if (!f) return;
  senha.lendo = true;
  try { senha.pedido = await lerPedidoAssinado(f); } catch (e) { senha.erroPedido = e.message; } finally { senha.lendo = false; }
}
async function redefinir() {
  const escola = props.escola;
  if (props.obrigatorio && !senha.pedido) { senha.erroPedido = 'Anexe o pedido assinado e carimbado pelo director (é obrigatório).'; return; }
  if (!confirm(textoConfirmacaoPalavraPasse({ escola: escola.nome, director: escola.directorNome, comPedido: Boolean(senha.pedido) }))) return;
  const r = await accao.correr(() => api.post(`/plataforma/escolas/${escola.id}/director/palavra-passe`, senha.pedido ? { pedido: senha.pedido } : {},
    undefined, { fila: false }), 'Palavra-passe do director redefinida.');
  if (r) {
    emit('redefinida', { nome: r.utilizador.nome, email: r.utilizador.email, utilizador: r.utilizador.nomeUtilizador, palavraPasse: r.palavraPasseProvisoria });
    emit('fechar');
  }
}
const dataHora = (iso) => new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
</script>

<template>
  <section class="card card-body shadow-sm mt-3" aria-labelledby="pp-titulo">
    <h2 id="pp-titulo" class="h6">Palavra-passe do director: {{ escola.nome }}</h2>
    <MensagemAccao :erro="accao.erro.value" />
    <p class="small mb-2">
      Director: <strong>{{ escola.directorNome }}</strong>.
      <template v-if="obrigatorio">O pedido assinado e carimbado é obrigatório para redefinir.</template>
      <template v-else>Anexar o pedido assinado é opcional, mas fica guardado como prova de que o director o pediu.</template>
    </p>
    <ol class="small ps-3 mb-3">
      <li class="mb-2">
        Descarregue a nota de pedido, já com o nome do director e da escola, e envie-a ao director para assinar e carimbar.
        <div><button type="button" class="btn btn-sm btn-outline-primary mt-1" :disabled="accao.ocupado.value" @click="descarregarNota">Descarregar nota de pedido (PDF)</button></div>
      </li>
      <li class="mb-2">
        <label class="form-label mb-1" for="pp-pedido">Anexe o pedido assinado e carimbado ({{ obrigatorio ? 'obrigatório' : 'opcional' }}; PDF ou fotografia, até 800 KB)</label>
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
      <button type="button" class="btn btn-primary" :disabled="accao.ocupado.value || senha.lendo || (obrigatorio && !senha.pedido)" @click="redefinir">Redefinir palavra-passe</button>
      <button type="button" class="btn btn-outline-secondary" @click="emit('fechar')">Fechar</button>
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
</template>
