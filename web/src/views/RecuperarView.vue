<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao } from '@/composables/usePedido.js';
import { lembrarPerfil } from '@/util/perfisEntrada.js';
import PaginaPublica from '@/components/PaginaPublica.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import CodigoRecuperacao from '@/components/CodigoRecuperacao.vue';

// Recuperação automática: o encarregado usa o código de recuperação que guardou ao activar a conta.
// Recebe um código de recuperação novo (o anterior deixa de valer).
const router = useRouter();
const auth = useAutenticacao();

const telefone = ref('');
const codigo = ref('');
const palavraPasse = ref('');
const confirmar = ref('');
const resultado = ref(null);
const { ocupado, erro, correr } = useAccao();

const problema = computed(() => {
  if (palavraPasse.value && palavraPasse.value.length < 8) return 'A palavra-passe tem de ter pelo menos 8 caracteres.';
  if (confirmar.value && confirmar.value !== palavraPasse.value) return 'As duas palavras-passe não coincidem.';
  return '';
});
const pronto = computed(() => telefone.value && codigo.value && palavraPasse.value && palavraPasse.value === confirmar.value && !problema.value);

async function recuperar() {
  const r = await correr(() => api.post('/auth/recuperar', {
    telefone: telefone.value, codigo: codigo.value, palavraPasse: palavraPasse.value,
  }));
  if (r) resultado.value = r;
}

function entrar() {
  auth.iniciarSessao(resultado.value);
  lembrarPerfil('encarregado'); // ao sair, o ecrã de entrada abre já como encarregado
  router.push({ name: 'portal' });
}
</script>

<template>
  <PaginaPublica titulo="Nova palavra-passe" :subtitulo="resultado ? '' : 'Com o código de recuperação que guardou'">
    <div v-if="resultado" class="vstack gap-3">
      <div class="alert alert-success mb-0" role="status"><strong>Palavra-passe alterada.</strong></div>
      <p class="small mb-0">O código de recuperação antigo deixou de valer. Este é o novo:</p>
      <CodigoRecuperacao :codigo="resultado.codigoRecuperacao" />
      <button type="button" class="btn btn-primary btn-lg" @click="entrar">Entrar no portal</button>
    </div>

    <form v-else novalidate @submit.prevent="recuperar">
      <div class="mb-3">
        <label for="telefone" class="form-label">Número de telemóvel</label>
        <input id="telefone" v-model.trim="telefone" type="tel" inputmode="tel" class="form-control form-control-lg"
               autocomplete="tel" placeholder="923 456 789" required />
      </div>
      <div class="mb-3">
        <label for="codigo" class="form-label">Código de recuperação</label>
        <input id="codigo" v-model.trim="codigo" type="text" class="form-control form-control-lg codigo" autocapitalize="characters"
               spellcheck="false" placeholder="ABCD-EFGH-2345" aria-describedby="ajuda-codigo" required
               @input="codigo = codigo.toUpperCase()" />
        <div id="ajuda-codigo" class="form-text">Foi-lhe mostrado quando activou a conta.</div>
      </div>
      <div class="mb-3">
        <label for="palavra-passe" class="form-label">Nova palavra-passe</label>
        <input id="palavra-passe" v-model="palavraPasse" type="password" class="form-control" autocomplete="new-password"
               minlength="8" required />
        <div class="form-text">Pelo menos 8 caracteres.</div>
      </div>
      <div class="mb-3">
        <label for="confirmar" class="form-label">Repita a nova palavra-passe</label>
        <input id="confirmar" v-model="confirmar" type="password" class="form-control" autocomplete="new-password" required />
      </div>
      <p v-if="problema" class="text-danger small" role="alert">{{ problema }}</p>
      <MensagemAccao :erro="erro" />
      <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !pronto">
        {{ ocupado ? 'A gravar…' : 'Gravar a nova palavra-passe' }}
      </button>
      <p class="small text-body-secondary mt-3 mb-0">
        Perdeu também o código de recuperação? A secretaria da escola pode dar-lhe um código novo
        (<RouterLink :to="{ name: 'activar' }">activar a conta</RouterLink> com esse código repõe a palavra-passe).
      </p>
    </form>
  </PaginaPublica>
</template>

<style scoped>
.codigo { letter-spacing: 0.1em; font-weight: 700; text-transform: uppercase; }
</style>
