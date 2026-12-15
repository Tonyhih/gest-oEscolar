<script setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao } from '@/composables/usePedido.js';
import { lembrarPerfil } from '@/util/perfisEntrada.js';
import PaginaPublica from '@/components/PaginaPublica.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import CodigoRecuperacao from '@/components/CodigoRecuperacao.vue';
import DicaInstalar from '@/components/DicaInstalar.vue';

// O encarregado activa a conta com o código que a escola lhe deu (folha, QR ou WhatsApp)
// e escolhe a sua própria palavra-passe. Entra depois com o número de telemóvel.
const route = useRoute();
const router = useRouter();
const auth = useAutenticacao();

const telefone = ref('');
const codigo = ref(String(route.query.codigo ?? '').toUpperCase());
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

async function activar() {
  const r = await correr(() => api.post('/auth/activar', {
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
  <PaginaPublica titulo="Activar a conta" :subtitulo="resultado ? '' : 'Com o código que a escola lhe entregou'">
    <div v-if="resultado" class="vstack gap-3">
      <div class="alert alert-success mb-0" role="status">
        <strong>Conta activada.</strong> A partir de agora entra com o seu número de telemóvel e a palavra-passe que escolheu.
      </div>
      <CodigoRecuperacao :codigo="resultado.codigoRecuperacao" />
      <DicaInstalar />
      <button type="button" class="btn btn-primary btn-lg" @click="entrar">Entrar no portal</button>
    </div>

    <form v-else novalidate @submit.prevent="activar">
      <div class="mb-3">
        <label for="telefone" class="form-label">Número de telemóvel</label>
        <input id="telefone" v-model.trim="telefone" type="tel" inputmode="tel" class="form-control form-control-lg"
               autocomplete="tel" placeholder="923 456 789" aria-describedby="ajuda-telefone" required />
        <div id="ajuda-telefone" class="form-text">O número que deu à escola na matrícula.</div>
      </div>
      <div class="mb-3">
        <label for="codigo" class="form-label">Código de activação</label>
        <input id="codigo" v-model.trim="codigo" type="text" class="form-control form-control-lg text-uppercase codigo"
               autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="ABCD-2345" required
               @input="codigo = codigo.toUpperCase()" />
      </div>
      <div class="mb-3">
        <label for="palavra-passe" class="form-label">Escolha uma palavra-passe</label>
        <input id="palavra-passe" v-model="palavraPasse" type="password" class="form-control" autocomplete="new-password"
               minlength="8" aria-describedby="ajuda-pp" required />
        <div id="ajuda-pp" class="form-text">Pelo menos 8 caracteres. Só o senhor ou a senhora a conhece.</div>
      </div>
      <div class="mb-3">
        <label for="confirmar" class="form-label">Repita a palavra-passe</label>
        <input id="confirmar" v-model="confirmar" type="password" class="form-control" autocomplete="new-password" required />
      </div>
      <p v-if="problema" class="text-danger small" role="alert">{{ problema }}</p>
      <MensagemAccao :erro="erro" />
      <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !pronto">
        {{ ocupado ? 'A activar…' : 'Activar a conta' }}
      </button>
      <p class="small text-body-secondary mt-3 mb-0">
        Não tem código? <RouterLink :to="{ name: 'pedir-acesso' }">Peça o acesso à escola</RouterLink>.
      </p>
    </form>
  </PaginaPublica>
</template>

<style scoped>
.codigo { letter-spacing: 0.12em; font-weight: 700; }
</style>
