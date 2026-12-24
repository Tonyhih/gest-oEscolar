<script setup>
import { nextTick, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao } from '@/composables/usePedido.js';
import { lembrarEntradaPlataforma } from '@/util/entradaPlataforma.js';
import PaginaPublica from '@/components/PaginaPublica.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Entrada própria da administração da plataforma: não está no menu de opções do ecrã de entrada, não tem
// ligações a partir de nenhuma página e não é indexada pelos motores de busca (meta.semIndexar). Só a conta da
// administração entra por aqui (opção «plataforma» da API), e essa conta não entra pelo ecrã da escola.
const auth = useAutenticacao();
const route = useRoute();
const router = useRouter();
const email = ref('');
const palavraPasse = ref('');
const campoEmail = ref(null);
const { ocupado, erro, correr } = useAccao();
const destino = typeof route.query.r === 'string' && route.query.r.startsWith('/') ? route.query.r : '/';

onMounted(() => nextTick(() => campoEmail.value?.focus()));

async function entrar() {
  await correr(() => auth.entrar(email.value, palavraPasse.value, 'plataforma'));
  if (erro.value) return;
  // Neste aparelho, a sessão terminada ou o «Sair» voltam a esta entrada, não à da escola
  lembrarEntradaPlataforma(true);
  router.push(destino);
}
</script>

<template>
  <PaginaPublica titulo="Administração da plataforma" subtitulo="Acesso reservado" icone="escolas" :voltar="false">
    <div v-if="route.query.expirou" class="alert alert-info small" role="status">A sessão terminou. Entre de novo.</div>
    <form novalidate data-entrada-plataforma @submit.prevent="entrar">
      <div class="mb-3">
        <label for="email" class="form-label">Email</label>
        <input id="email" ref="campoEmail" v-model.trim="email" type="email" inputmode="email" class="form-control form-control-lg"
               autocomplete="username" autocapitalize="off" spellcheck="false" required />
      </div>
      <div class="mb-3">
        <label for="palavra-passe" class="form-label">Palavra-passe</label>
        <input id="palavra-passe" v-model="palavraPasse" type="password" class="form-control form-control-lg"
               autocomplete="current-password" required />
      </div>
      <MensagemAccao :erro="erro" />
      <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !email.includes('@') || !palavraPasse">
        {{ ocupado ? 'A entrar…' : 'Entrar' }}
      </button>
      <p class="small text-body-secondary mt-3 mb-0">
        <RouterLink :to="{ name: 'esqueci-palavra-passe' }">Esqueci a palavra-passe</RouterLink>
      </p>
    </form>
  </PaginaPublica>
</template>
