<script setup>
// Aviso do modo sem internet: dados guardados, registos por enviar (e os recusados pelo servidor).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ligacao, refazerPagina } from '@/offline/estado.js';
import { contarFila, descartar, gravarPorCima, sincronizar, tentarDeNovo } from '@/offline/fila.js';
import { CONFLITO_VERSAO } from '@/util/versaoGrelha.js';

const aberto = ref(false);
const itens = ref([]);
const confirmacao = ref('');
const versaoNova = ref(window.pjschoolVersaoNova ?? null); // aviso que chegou antes de a aplicação abrir
function actualizarVersao() {
  window.pjschoolActualizar = true;
  versaoNova.value?.postMessage('ACTUALIZAR');
}
const aoVersaoNova = (e) => { versaoNova.value = e.detail; };
let temporizador;

const quando = (ms) => new Date(ms).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const dadosDe = computed(() => (ligacao.dadosDe ? quando(ligacao.dadosDe) : ''));
const porEnviar = computed(() => ligacao.pendentes - ligacao.comErro);

// Refaz a página (sem recarregar a aplicação): com a rede lenta, a resposta que entretanto chegou já está guardada
const recarregar = () => refazerPagina();
async function actualizar() { itens.value = await contarFila().catch(() => []); }
async function alternar() { aberto.value = !aberto.value; if (aberto.value) await actualizar(); }
async function enviar() { await sincronizar().catch(() => {}); await actualizar(); }
async function repetir(i) { await tentarDeNovo(i).catch(() => {}); await actualizar(); }
async function porCima(i) { await gravarPorCima(i).catch(() => {}); await actualizar(); }
async function apagar(i) {
  if (!confirm(`Apagar «${i.descricao}» deste telemóvel? Não será enviado.`)) return;
  await descartar(i);
  await actualizar();
}

function aoSincronizar(e) {
  const n = e.detail?.enviados ?? 0;
  confirmacao.value = `${n} ${n === 1 ? 'registo feito sem internet foi enviado' : 'registos feitos sem internet foram enviados'}.`;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { confirmacao.value = ''; }, 8000);
  if (aberto.value) actualizar();
}
const aoMudarFila = () => { if (aberto.value) actualizar(); };
onMounted(() => {
  window.addEventListener('pjschool:sincronizado', aoSincronizar);
  window.addEventListener('pjschool:fila', aoMudarFila);
  window.addEventListener('pjschool:versao-nova', aoVersaoNova);
  contarFila().catch(() => {});
});
onBeforeUnmount(() => {
  window.removeEventListener('pjschool:sincronizado', aoSincronizar);
  window.removeEventListener('pjschool:fila', aoMudarFila);
  window.removeEventListener('pjschool:versao-nova', aoVersaoNova);
  clearTimeout(temporizador);
});
</script>

<template>
  <div v-if="ligacao.semLigacao || ligacao.lenta || ligacao.pendentes || confirmacao || versaoNova" class="nao-imprimir mb-3" aria-live="polite">
    <div v-if="versaoNova" class="alert alert-primary py-2 px-3 mb-2 small d-flex flex-wrap gap-2 align-items-center">
      <span class="me-auto">Há uma versão nova do PJschool.</span>
      <button type="button" class="btn btn-sm btn-primary" @click="actualizarVersao">Actualizar</button>
    </div>
    <div v-if="ligacao.semLigacao" id="sem-internet" class="alert alert-warning py-2 px-3 mb-2 small" role="status">
      <strong>Sem internet.</strong> A mostrar os dados guardados neste telemóvel<template v-if="dadosDe"> (de {{ dadosDe }})</template>.
      O que registar fica guardado e é enviado sozinho quando a ligação voltar.
      <RouterLink :to="{ name: 'sem-internet' }" class="ms-1">O que está guardado</RouterLink>
    </div>
    <div v-else-if="ligacao.lenta" id="rede-lenta" class="alert alert-warning py-2 px-3 mb-2 small d-flex flex-wrap gap-2 align-items-center" role="status">
      <span class="me-auto">
        <strong>Rede lenta.</strong> Para não ficar à espera, mostram-se os dados guardados neste telemóvel<template v-if="dadosDe"> (de {{ dadosDe }})</template>.
        <template v-if="ligacao.novosDados"> Já chegaram os dados novos.</template>
      </span>
      <button type="button" class="btn btn-sm" :class="ligacao.novosDados ? 'btn-primary' : 'btn-outline-secondary'" @click="recarregar">Actualizar</button>
    </div>
    <div v-if="ligacao.pendentes" id="por-enviar" class="alert py-2 px-3 mb-2 small" :class="ligacao.comErro ? 'alert-danger' : 'alert-info'">
      <div class="d-flex flex-wrap gap-2 align-items-center">
        <span class="me-auto">
          <strong v-if="porEnviar">{{ porEnviar }} {{ porEnviar === 1 ? 'registo por enviar' : 'registos por enviar' }}</strong>
          <template v-if="porEnviar && ligacao.comErro"> · </template>
          <strong v-if="ligacao.comErro">{{ ligacao.comErro }} {{ ligacao.comErro === 1 ? 'recusado' : 'recusados' }} pelo servidor</strong>
        </span>
        <button v-if="porEnviar" type="button" class="btn btn-sm btn-primary" :disabled="ligacao.aEnviar" @click="enviar">
          <span v-if="ligacao.aEnviar" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Enviar agora</button>
        <button type="button" class="btn btn-sm btn-link p-0" :aria-expanded="aberto" aria-controls="lista-por-enviar" @click="alternar">
          {{ aberto ? 'Esconder' : 'Ver' }}</button>
      </div>
      <ul v-if="aberto" id="lista-por-enviar" class="list-unstyled mb-0 mt-2">
        <li v-for="i in itens" :key="i.id" class="border-top pt-2 mt-2">
          <div class="d-flex flex-wrap gap-2 align-items-center">
            <span class="me-auto"><strong>{{ i.descricao }}</strong> <span class="text-body-secondary">· {{ quando(i.criadoEm) }}</span></span>
            <template v-if="i.estado === 'erro'">
              <!-- Outra pessoa gravou as mesmas notas: tentar de novo dava o mesmo erro; a escolha é gravar por cima ou apagar -->
              <button v-if="i.codigo === CONFLITO_VERSAO" type="button" class="btn btn-sm btn-outline-secondary" @click="porCima(i)">Gravar por cima</button>
              <button v-else type="button" class="btn btn-sm btn-outline-secondary" @click="repetir(i)">Tentar de novo</button>
              <button type="button" class="btn btn-sm btn-outline-danger" @click="apagar(i)">Apagar</button>
            </template>
            <span v-else class="badge text-bg-light">Por enviar</span>
          </div>
          <div v-if="i.erro" class="text-danger mt-1">{{ i.erro }}</div>
          <div v-if="i.codigo === CONFLITO_VERSAO" class="text-body-secondary small mt-1">
            Para recarregar, apague este registo e abra outra vez a grelha: verá as notas gravadas pela outra pessoa.</div>
        </li>
      </ul>
    </div>
    <div v-if="confirmacao" class="alert alert-success py-2 px-3 mb-2 small" role="status">{{ confirmacao }}</div>
  </div>
</template>
