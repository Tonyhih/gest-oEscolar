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
const { ocupado, erro, sucesso, correr } = useAccao();
// Aluno e encarregado: ao trocarem a palavra-passe provisória da escola, recebem o código de recuperação
const recuperacao = ref(null);
const tu = computed(() => auth.utilizador?.perfil === 'aluno');

const problema = computed(() => {
  if (nova.value && nova.value.length < 8) return 'A nova palavra-passe tem de ter pelo menos 8 caracteres.';
  if (nova.value) { const fraca = problemaPalavraPasse(nova.value); if (fraca) return fraca; }
  if (confirmar.value && confirmar.value !== nova.value) return 'As duas palavras-passe não coincidem.';
  return '';
});

async function gravar() {
  const obrigatoria = auth.trocaPendente;
  let codigo = null;
  await correr(async () => { codigo = await auth.alterarPalavraPasse(actual.value, nova.value); }, 'Palavra-passe alterada.');
  if (erro.value) return;
  if (codigo) { recuperacao.value = codigo; return; } // mostra-o primeiro; «Continuar» leva ao início
  if (obrigatoria) router.push({ name: 'inicio' });
}
</script>

<template>
  <div class="row justify-content-center">
    <div class="col-12 col-md-7 col-lg-5">
      <h1 class="h4 mb-3">{{ recuperacao ? 'Palavra-passe escolhida' : 'Alterar palavra-passe' }}</h1>
      <div v-if="recuperacao" class="vstack gap-3" data-recuperacao>
        <CodigoRecuperacao :codigo="recuperacao" :tu="tu" />
        <button type="button" class="btn btn-primary btn-lg" @click="router.push({ name: 'inicio' })">Continuar</button>
      </div>
      <template v-else>
      <div v-if="auth.trocaPendente" class="alert alert-info" role="status">
        {{ tu ? 'Estás a usar a palavra-passe que a escola te deu. Escolhe uma palavra-passe só tua para continuar.'
          : 'Está a usar uma palavra-passe provisória. Escolha uma palavra-passe nova para continuar.' }}
      </div>
      <div v-if="auth.senhaGerida" class="alert alert-secondary" role="status">
        A sua palavra-passe foi gerada pelo sistema e é gerida pelo director da escola: não pode ser alterada aqui.
        Se precisar de uma nova, peça-a ao director.
      </div>
      <div v-else class="card shadow-sm">
        <form class="card-body" novalidate @submit.prevent="gravar">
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
          <MensagemAccao :erro="erro" :sucesso="sucesso" />
          <button type="submit" class="btn btn-primary" :disabled="ocupado || !!problema || !actual || !nova || nova !== confirmar">
            Gravar
          </button>
        </form>
      </div>
      </template>
    </div>
  </div>
</template>
