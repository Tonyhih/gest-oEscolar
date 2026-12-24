<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { contas } from '@/api/recursos/acessos.js';
import { useAccao } from '@/composables/usePedido.js';
import { problemaPalavraPasse } from '@/util/palavraPasse.js';
import PaginaPublica from '@/components/PaginaPublica.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Aberta pela ligação do email de recuperação (#/repor-palavra-passe?codigo=...). Escolhe a palavra-passe nova;
// as outras sessões da conta terminam e a palavra-passe deixa de ser «gerada» pela direcção.
const route = useRoute();
const codigo = computed(() => String(route.query.codigo ?? ''));
// O email da conta vem na ligação (&conta=): o telemóvel guarda a palavra-passe nova com ele, e não sem utilizador
const conta = computed(() => (typeof route.query.conta === 'string' ? route.query.conta.slice(0, 120) : ''));
const palavraPasse = ref('');
const confirmar = ref('');
const feito = ref(false);
const { ocupado, erro, correr } = useAccao();

const problema = computed(() => {
  if (palavraPasse.value && palavraPasse.value.length < 8) return 'A palavra-passe tem de ter pelo menos 8 caracteres.';
  if (palavraPasse.value) { const fraca = problemaPalavraPasse(palavraPasse.value); if (fraca) return fraca; }
  if (confirmar.value && confirmar.value !== palavraPasse.value) return 'As duas palavras-passe não coincidem.';
  return '';
});
const pronto = computed(() => palavraPasse.value && palavraPasse.value === confirmar.value && !problema.value);

async function gravar() {
  const r = await correr(() => contas.reporPalavraPasse({ codigo: codigo.value, palavraPasse: palavraPasse.value }));
  if (r) feito.value = true;
}
</script>

<template>
  <PaginaPublica titulo="Nova palavra-passe" :subtitulo="feito || !codigo ? '' : 'Escolha a palavra-passe com que vai entrar'">
    <div v-if="feito" class="vstack gap-3">
      <div class="alert alert-success mb-0" role="status"><strong>Palavra-passe alterada.</strong> Já pode entrar com ela.</div>
      <p class="small text-body-secondary mb-0">Por segurança, as sessões abertas noutros aparelhos foram terminadas.</p>
      <RouterLink :to="{ name: 'entrar' }" class="btn btn-primary btn-lg">Entrar</RouterLink>
    </div>

    <div v-else-if="!codigo" class="vstack gap-3">
      <div class="alert alert-warning mb-0" role="alert">A ligação não está completa.</div>
      <p class="small mb-0">Abra a ligação do email outra vez, ou peça outra.</p>
      <RouterLink :to="{ name: 'esqueci-palavra-passe' }" class="btn btn-primary">Pedir outra ligação</RouterLink>
    </div>

    <form v-else novalidate @submit.prevent="gravar">
      <div v-if="conta" class="mb-3">
        <label for="conta" class="form-label">Conta</label>
        <input id="conta" :value="conta" type="text" class="form-control" autocomplete="username" readonly />
      </div>
      <div class="mb-3">
        <label for="palavra-passe" class="form-label">Nova palavra-passe</label>
        <input id="palavra-passe" v-model="palavraPasse" type="password" class="form-control form-control-lg"
               autocomplete="new-password" minlength="8" required />
        <div class="form-text">Pelo menos 8 caracteres.</div>
      </div>
      <div class="mb-3">
        <label for="confirmar" class="form-label">Repita a nova palavra-passe</label>
        <input id="confirmar" v-model="confirmar" type="password" class="form-control form-control-lg" autocomplete="new-password" required />
      </div>
      <p v-if="problema" class="text-danger small" role="alert">{{ problema }}</p>
      <MensagemAccao :erro="erro" />
      <p v-if="erro" class="small mb-3"><RouterLink :to="{ name: 'esqueci-palavra-passe' }">Pedir outra ligação</RouterLink></p>
      <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !pronto">
        {{ ocupado ? 'A gravar…' : 'Gravar a nova palavra-passe' }}
      </button>
    </form>
  </PaginaPublica>
</template>
