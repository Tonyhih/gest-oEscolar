<script setup>
// Aviso antes de a sessão guardada neste telemóvel acabar (7 dias). Depois disso é preciso entrar de novo com a
// palavra-passe, e isso pede internet: quem trabalha sem rede fica a saber a tempo. Com registos por enviar o aviso
// é mais forte (ficam guardados, mas só seguem depois de entrar de novo).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { fimDaSessao, useAutenticacao } from '@/stores/autenticacao.js';
import { ligacao } from '@/offline/estado.js';
import { sincronizar } from '@/offline/fila.js';
import { textoAvisoSessao } from '@/util/avisoSessao.js';

const auth = useAutenticacao();
const agora = ref(Date.now());
let relogio;
onMounted(() => { relogio = setInterval(() => { agora.value = Date.now(); }, 60_000); });
onBeforeUnmount(() => clearInterval(relogio));

// auth.token entra na dependência: renovar a sessão (com rede) muda o fim e esconde o aviso
const fim = computed(() => (auth.token ? fimDaSessao() : null));
const aviso = computed(() => textoAvisoSessao(fim.value, agora.value, ligacao.pendentes - ligacao.comErro));
const enviar = () => sincronizar().catch(() => {});
</script>

<template>
  <div v-if="aviso" class="alert py-2 px-3 mb-2 small nao-imprimir" :class="aviso.forte ? 'alert-warning' : 'alert-secondary'" role="status" data-aviso-sessao>
    <strong>{{ aviso.titulo }}</strong> {{ aviso.texto }}
    <button v-if="aviso.forte && !ligacao.semLigacao" type="button" class="btn btn-sm btn-primary ms-2" :disabled="ligacao.aEnviar" @click="enviar">Enviar agora</button>
  </div>
</template>
