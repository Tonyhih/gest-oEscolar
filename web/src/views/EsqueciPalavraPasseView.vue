<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/api/cliente.js';
import { useAccao } from '@/composables/usePedido.js';
import PaginaPublica from '@/components/PaginaPublica.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Recuperar a palavra-passe pelo email. Só funciona com um email confirmado; a resposta é sempre a mesma
// (não revela se o email existe). Sem envio de email configurado no servidor, a página diz como fazer.
const email = ref('');
const enviado = ref(false);
const disponivel = ref(true);
const { ocupado, erro, correr } = useAccao();

onMounted(async () => {
  try { disponivel.value = (await api.get('/auth/email/estado')).disponivel !== false; } catch { /* mostra o formulário */ }
});

async function pedir() {
  const r = await correr(() => api.post('/auth/email/esqueci', { email: email.value }));
  if (r) enviado.value = true;
}
</script>

<template>
  <PaginaPublica titulo="Esqueci a palavra-passe" :subtitulo="enviado ? '' : 'Recebe no email uma ligação para escolher outra'">
    <div v-if="enviado" class="vstack gap-3">
      <div class="alert alert-success mb-0" role="status">
        <strong>Pedido recebido.</strong> Se <strong>{{ email }}</strong> for o email confirmado de uma conta, vai receber
        dentro de minutos uma ligação para escolher a palavra-passe nova.
      </div>
      <p class="small text-body-secondary mb-0">
        A ligação vale durante 1 hora e só pode ser usada uma vez. Não chegou? Veja a pasta de spam ou peça outra.
        Se o email nunca foi confirmado, peça à direcção ou à secretaria da escola uma palavra-passe nova.
      </p>
      <RouterLink :to="{ name: 'entrar' }" class="btn btn-primary btn-lg">Voltar à entrada</RouterLink>
    </div>

    <div v-else-if="!disponivel" class="vstack gap-3">
      <div class="alert alert-warning mb-0" role="status">De momento não é possível enviar emails.</div>
      <p class="small mb-0">Peça à direcção ou à secretaria da escola uma palavra-passe nova para entrar.</p>
      <RouterLink :to="{ name: 'entrar' }" class="btn btn-outline-primary">Voltar à entrada</RouterLink>
    </div>

    <form v-else novalidate @submit.prevent="pedir">
      <div class="mb-3">
        <label for="email" class="form-label">Email da sua conta</label>
        <input id="email" v-model.trim="email" type="email" inputmode="email" class="form-control form-control-lg"
               autocomplete="email" placeholder="nome@exemplo.ao" aria-describedby="ajuda-email" required />
        <div id="ajuda-email" class="form-text">Só serve um email que já tenha sido confirmado.</div>
      </div>
      <MensagemAccao :erro="erro" />
      <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !email.includes('@')">
        {{ ocupado ? 'A enviar…' : 'Enviar a ligação' }}
      </button>
      <p class="small text-body-secondary mt-3 mb-0">
        Lembrou-se? <RouterLink :to="{ name: 'entrar' }">Voltar à entrada</RouterLink>
      </p>
    </form>
  </PaginaPublica>
</template>
