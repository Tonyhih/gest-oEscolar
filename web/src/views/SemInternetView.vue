<script setup>
// «Disponível sem internet»: o que está guardado neste telemóvel para usar sem rede, de quando, e o estado do
// aparelho (armazenamento protegido, fim da sessão, registos por enviar). «Actualizar tudo agora» volta a guardar
// as listas e as páginas de trabalho (as turmas do professor, a lista de alunos da secretaria…). «Este aparelho» mostra o
// browser e o que funciona nele, para o suporte perceber um problema num telemóvel antigo (util/aparelho.js).
import { computed, onMounted, ref } from 'vue';
import { useAutenticacao, fimDaSessao } from '@/stores/autenticacao.js';
import * as armazem from '@/offline/armazem.js';
import { ligacao } from '@/offline/estado.js';
import { preparacao, prepararSemRede } from '@/offline/preparar.js';
import { armazenamento, lerArmazenamento, pedirArmazenamentoPersistente } from '@/offline/persistente.js';
import { resumirGuardados } from '@/util/guardados.js';
import { quandoAcaba } from '@/util/avisoSessao.js';
import { textoAparelho, verificarAparelho } from '@/util/aparelho.js';

const auth = useAutenticacao();
const resumo = ref(null);
const quando = (ms) => (ms ? new Date(ms).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

async function ler() {
  const respostas = auth.uid ? await armazem.respostasDe(auth.uid).catch(() => []) : [];
  resumo.value = resumirGuardados(respostas);
}
const aparelho = ref(null);
const copiado = ref('');
onMounted(() => {
  ler();
  lerArmazenamento().catch(() => {});
  verificarAparelho().then((a) => { aparelho.value = a; }).catch(() => {});
});
async function copiarAparelho() {
  try {
    await navigator.clipboard.writeText(textoAparelho(aparelho.value));
    copiado.value = 'Copiado. Pode colar numa mensagem para o suporte.';
  } catch (e) {
    copiado.value = 'Este browser não deixa copiar: tire uma captura do ecrã.';
  }
}

const semRede = computed(() => ligacao.semLigacao || (typeof navigator !== 'undefined' && navigator.onLine === false));
const erroActualizar = ref('');
async function actualizarTudo() {
  erroActualizar.value = '';
  const ok = await prepararSemRede(auth, { forcar: true });
  if (!ok) erroActualizar.value = 'Não foi possível actualizar agora. Tente de novo com internet.';
  await pedirArmazenamentoPersistente().catch(() => {});
  await ler();
}

const fim = computed(() => (auth.token ? fimDaSessao() : null));
const textoProteccao = computed(() => ({
  true: 'Protegidos: o telemóvel não os apaga para ganhar espaço.',
  false: 'Não protegidos: o telemóvel pode apagá-los se precisar de espaço. Instalar o PJschool no ecrã inicial ajuda.',
  null: 'Este browser não diz se os protege.',
}[String(armazenamento.persistente)]));
const progresso = computed(() => (preparacao.total ? Math.round((preparacao.feitos / preparacao.total) * 100) : 0));
</script>

<template>
  <h1 class="h4 mb-1">Disponível sem internet</h1>
  <p class="text-body-secondary small mb-3">O que está guardado neste telemóvel para abrir sem rede. Cada página é guardada quando a abre com internet;
    as suas turmas e listas de trabalho são guardadas sozinhas.</p>

  <section class="card shadow-sm mb-3" aria-labelledby="t-aparelho">
    <div class="card-header"><h2 id="t-aparelho" class="h6 mb-0">Este telemóvel</h2></div>
    <div class="card-body">
      <dl class="row small mb-0">
        <dt class="col-sm-4">Ligação</dt>
        <dd class="col-sm-8" data-ligacao>{{ semRede ? 'Sem internet' : 'Com internet' }}</dd>
        <dt class="col-sm-4">Dados guardados</dt>
        <dd class="col-sm-8" data-proteccao>{{ textoProteccao }}<template v-if="armazenamento.usadoMB !== null"> Ocupam {{ armazenamento.usadoMB }} MB.</template></dd>
        <dt class="col-sm-4">Sessão</dt>
        <dd class="col-sm-8">{{ fim ? `Acaba ${quandoAcaba(fim)}; depois, entre de novo com a palavra-passe (com internet).` : '—' }}</dd>
        <dt class="col-sm-4">Por enviar</dt>
        <dd class="col-sm-8">{{ ligacao.pendentes - ligacao.comErro }}<template v-if="ligacao.comErro"> · {{ ligacao.comErro }} recusados (veja o aviso no topo)</template></dd>
      </dl>
    </div>
  </section>

  <section v-if="aparelho" class="card shadow-sm mb-3" aria-labelledby="t-browser" data-aparelho>
    <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
      <h2 id="t-browser" class="h6 mb-0">Este aparelho</h2>
      <button type="button" class="btn btn-sm btn-outline-primary" @click="copiarAparelho">Copiar para o suporte</button>
    </div>
    <div class="card-body">
      <dl class="row small mb-0">
        <dt class="col-sm-4">Browser</dt>
        <dd class="col-sm-8" data-browser>{{ aparelho.browser }} {{ aparelho.versao }} · {{ aparelho.sistema }} {{ aparelho.versaoSistema }}</dd>
        <dt class="col-sm-4">Ecrã</dt>
        <dd class="col-sm-8">{{ aparelho.ecra }}</dd>
        <dt class="col-sm-4">Abrir sem internet</dt>
        <dd class="col-sm-8">{{ { activo: 'Pronto', registado: 'A preparar (abra de novo com internet)', nao: 'Este browser não deixa' }[aparelho.serviceWorker] }}</dd>
        <dt class="col-sm-4">Guardar dados</dt>
        <dd class="col-sm-8">{{ aparelho.indexedDB ? 'Funciona' : 'Não funciona (no iPhone, saia da navegação privada)' }}</dd>
        <dt class="col-sm-4">Compatibilidade</dt>
        <dd class="col-sm-8" data-compatibilidade>{{ aparelho.polyfills.length || !aparelho.gapFlex ? 'Browser antigo: a aplicação acrescentou o que lhe falta.' : 'Browser actual.' }}
          <template v-if="aparelho.polyfills.length"> {{ aparelho.polyfills.length }} funções adicionadas.</template>
          <template v-if="!aparelho.gapFlex"> Espaços entre botões refeitos.</template></dd>
      </dl>
      <p v-if="copiado" class="small text-body-secondary mt-2 mb-0" role="status">{{ copiado }}</p>
    </div>
  </section>

  <section class="card shadow-sm mb-3" aria-labelledby="t-guardado">
    <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
      <h2 id="t-guardado" class="h6 mb-0">O que está guardado</h2>
      <button type="button" class="btn btn-sm btn-primary" :disabled="semRede || preparacao.aCorrer" data-actualizar-tudo @click="actualizarTudo">
        <span v-if="preparacao.aCorrer" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Actualizar tudo agora</button>
    </div>
    <div class="card-body">
      <div v-if="preparacao.aCorrer" class="mb-3" aria-live="polite">
        <div class="progress" role="progressbar" :aria-valuenow="progresso" aria-valuemin="0" aria-valuemax="100" aria-label="A guardar">
          <div class="progress-bar" :style="{ width: `${progresso}%` }"></div>
        </div>
        <div class="small text-body-secondary mt-1">A guardar {{ preparacao.feitos }} de {{ preparacao.total }}…</div>
      </div>
      <p v-else-if="preparacao.em" class="small text-success mb-3" role="status">Actualizado às {{ quando(preparacao.em) }}<template v-if="preparacao.falhas"> ({{ preparacao.falhas }} páginas não foram guardadas)</template>.</p>
      <p v-if="semRede" class="small text-body-secondary">Sem internet: actualize quando a ligação voltar.</p>
      <p v-if="erroActualizar" class="small text-danger">{{ erroActualizar }}</p>

      <template v-if="resumo">
        <p v-if="!resumo.total" class="small text-body-secondary mb-0">Ainda não há nada guardado neste telemóvel.</p>
        <template v-else>
          <h3 v-if="resumo.turmas.length" class="h6">Turmas</h3>
          <ul v-if="resumo.turmas.length" class="list-group mb-3" data-turmas-guardadas>
            <li v-for="t in resumo.turmas" :key="t.id" class="list-group-item d-flex flex-wrap justify-content-between gap-2">
              <span><strong>{{ t.nome }}</strong> <span class="small text-body-secondary d-block">{{ t.partes.join(' · ') || '—' }}</span></span>
              <span class="small text-body-secondary">de {{ quando(t.em) }}</span>
            </li>
          </ul>
          <h3 v-if="resumo.grupos.length" class="h6">Outros dados</h3>
          <ul class="list-group">
            <li v-for="g in resumo.grupos" :key="g.titulo" class="list-group-item d-flex flex-wrap justify-content-between gap-2">
              <span>{{ g.titulo }} <span class="small text-body-secondary">· {{ g.detalhe }}</span></span>
              <span class="small text-body-secondary">de {{ quando(g.em) }}</span>
            </li>
          </ul>
        </template>
      </template>
      <p class="small text-body-secondary mt-3 mb-0">Precisam sempre de internet: entrar pela primeira vez e os documentos em PDF.
        Os pagamentos feitos sem rede têm um recibo provisório.</p>
    </div>
  </section>
</template>
