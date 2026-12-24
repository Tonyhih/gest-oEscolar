<script setup>
import { computed, ref } from 'vue';
import { problemaPalavraPasse } from '@/util/palavraPasse.js';
import { useRouter } from 'vue-router';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import CodigoRecuperacao from '@/components/CodigoRecuperacao.vue';

const auth = useAutenticacao();
const router = useRouter();
const actual = ref('');
const nova = ref('');
const confirmar = ref('');
const { ocupado, erro, correr } = useAccao();
// Aluno e encarregado: ao mudarem a palavra-passe que a escola deu, recebem o código de recuperação
const recuperacao = ref(null);
const feito = ref(false);
const tu = computed(() => auth.utilizador?.perfil === 'aluno');

const problema = computed(() => {
  if (nova.value && nova.value.length < 8) return 'A nova palavra-passe tem de ter pelo menos 8 caracteres.';
  if (nova.value) { const fraca = problemaPalavraPasse(nova.value); if (fraca) return fraca; }
  if (confirmar.value && confirmar.value !== nova.value) return 'As duas palavras-passe não coincidem.';
  return '';
});

async function gravar() {
  let codigo = null;
  const mudou = await correr(async () => { codigo = await auth.alterarPalavraPasse(actual.value, nova.value); return true; });
  if (!mudou) return;
  // O formulário sai do ecrã: é assim que o telemóvel percebe que a mudança resultou e propõe actualizar a guardada
  if (codigo) recuperacao.value = codigo; // «Continuar» leva ao início
  else feito.value = true;
}
</script>

<template>
  <div class="row justify-content-center">
    <div class="col-12 col-md-7 col-lg-5">
      <h1 class="h4 mb-3">{{ recuperacao || feito ? 'Palavra-passe escolhida' : 'Alterar palavra-passe' }}</h1>
      <div v-if="recuperacao" class="vstack gap-3" data-recuperacao>
        <CodigoRecuperacao :codigo="recuperacao" :tu="tu" />
        <button type="button" class="btn btn-primary btn-lg" @click="router.push({ name: 'inicio' })">Continuar</button>
      </div>
      <div v-else-if="feito" class="vstack gap-3">
        <div class="alert alert-success mb-0" role="status"><strong>Palavra-passe alterada.</strong> Daqui em diante, entre com a nova.</div>
        <p class="small text-body-secondary mb-0">Se o telemóvel perguntar se quer actualizar a palavra-passe guardada, aceite.</p>
        <button type="button" class="btn btn-primary btn-lg" @click="router.push({ name: 'perfil' })">Voltar ao perfil</button>
      </div>
      <template v-else>
      <div class="card shadow-sm">
        <form class="card-body" novalidate @submit.prevent="gravar">
          <!-- Só de leitura: diz ao telemóvel de que conta é a palavra-passe nova (sem isto, pode guardá-la noutra) -->
          <div class="mb-3">
            <label for="conta" class="form-label">Conta</label>
            <input id="conta" :value="auth.contaDeEntrada" type="text" class="form-control" autocomplete="username" readonly />
          </div>
          <div class="mb-3">
            <label for="actual" class="form-label">Palavra-passe actual</label>
            <input id="actual" v-model="actual" type="password" class="form-control" autocomplete="current-password" required />
          </div>
          <div class="mb-3">
            <label for="nova" class="form-label">Nova palavra-passe</label>
            <input id="nova" v-model="nova" type="password" class="form-control" autocomplete="new-password" minlength="8"
                   aria-describedby="ajuda-nova" required />
            <div id="ajuda-nova" class="form-text">Pelo menos 8 caracteres. Evite sequências (12345678) e palavras óbvias. Ao gravar, as sessões abertas noutros aparelhos terminam.</div>
          </div>
          <div class="mb-3">
            <label for="confirmar" class="form-label">Repita a nova palavra-passe</label>
            <input id="confirmar" v-model="confirmar" type="password" class="form-control" autocomplete="new-password" required />
          </div>
          <p v-if="problema" class="text-danger small" role="alert">{{ problema }}</p>
          <MensagemAccao :erro="erro" />
          <button type="submit" class="btn btn-primary" :disabled="ocupado || !!problema || !actual || !nova || nova !== confirmar">
            Gravar
          </button>
        </form>
      </div>
      </template>
    </div>
  </div>
</template>
