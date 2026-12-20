<script setup>
import { computed, ref } from 'vue';
import { problemaPalavraPasse } from '@/util/palavraPasse.js';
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
// O aluno faz o mesmo com o n.º de processo (?quem=aluno).
const route = useRoute();
const router = useRouter();
const auth = useAutenticacao();

const telefone = ref(String(route.query.processo ?? route.query.telefone ?? ''));

// ?quem=aluno: o aluno usa o n.º de processo em vez do telemóvel (e os textos tratam-no por «tu»)
const aluno = computed(() => route.query.quem === 'aluno');
const T = computed(() => (aluno.value ? {
  campo: 'N.º de processo', exemplo: 'LDA-101-0008', ajuda: 'Está no teu cartão de estudante ou na folha com o código.',
} : { campo: 'Número de telemóvel', exemplo: '923 456 789', ajuda: 'O número que deu à escola na matrícula.' }));
const codigo = ref(String(route.query.codigo ?? '').toUpperCase());
const palavraPasse = ref('');
const confirmar = ref('');
const resultado = ref(null);
const { ocupado, erro, correr } = useAccao();

const problema = computed(() => {
  if (palavraPasse.value && palavraPasse.value.length < 8) return 'A palavra-passe tem de ter pelo menos 8 caracteres.';
  if (palavraPasse.value) { const fraca = problemaPalavraPasse(palavraPasse.value); if (fraca) return fraca; }
  if (confirmar.value && confirmar.value !== palavraPasse.value) return 'As duas palavras-passe não coincidem.';
  return '';
});
const pronto = computed(() => telefone.value && codigo.value && palavraPasse.value && palavraPasse.value === confirmar.value && !problema.value);

async function activar() {
  const r = await correr(() => (aluno.value
    ? api.post('/auth/activar-aluno', { numeroProcesso: telefone.value, codigo: codigo.value, palavraPasse: palavraPasse.value })
    : api.post('/auth/activar', { telefone: telefone.value, codigo: codigo.value, palavraPasse: palavraPasse.value })));
  if (r) resultado.value = r;
}

function entrar() {
  auth.iniciarSessao(resultado.value);
  lembrarPerfil(aluno.value ? 'aluno' : 'encarregado'); // ao sair, o ecrã de entrada abre já com este perfil
  router.push({ name: 'portal' });
}
</script>

<template>
  <PaginaPublica :titulo="aluno ? 'Activar a minha conta' : 'Activar a conta'"
                 :subtitulo="resultado ? '' : aluno ? 'Com o código que a escola te deu' : 'Com o código que a escola lhe entregou'">
    <div v-if="resultado" class="vstack gap-3">
      <div class="alert alert-success mb-0" role="status">
        <strong>Conta activada.</strong>{{ ' ' }}
        <template v-if="aluno">A partir de agora entras com o teu n.º de processo e a palavra-passe que escolheste.</template>
        <template v-else>A partir de agora entra com o seu número de telemóvel e a palavra-passe que escolheu.</template>
      </div>
      <CodigoRecuperacao :codigo="resultado.codigoRecuperacao" :tu="aluno" />
      <DicaInstalar :tu="aluno" />
      <button type="button" class="btn btn-primary btn-lg" @click="entrar">Entrar no portal</button>
    </div>

    <form v-else novalidate @submit.prevent="activar">
      <p v-if="route.query.veio === 'entrada'" class="alert alert-info small" role="status" data-veio-da-entrada>
        <template v-if="aluno">O que escreveste era o código de activação. Escolhe aqui a tua palavra-passe: depois entras com o n.º de processo e essa palavra-passe.</template>
        <template v-else>O que escreveu era o código de activação. Escolha aqui a sua palavra-passe: depois entra com o telemóvel e essa palavra-passe.</template>
      </p>
      <div class="mb-3">
        <label for="telefone" class="form-label">{{ T.campo }}</label>
        <input id="telefone" v-model.trim="telefone" :type="aluno ? 'text' : 'tel'" :inputmode="aluno ? 'text' : 'tel'"
               class="form-control form-control-lg" :autocomplete="aluno ? 'username' : 'tel'" :autocapitalize="aluno ? 'characters' : undefined"
               :placeholder="T.exemplo" aria-describedby="ajuda-telefone" required />
        <div id="ajuda-telefone" class="form-text">{{ T.ajuda }}</div>
      </div>
      <div class="mb-3">
        <label for="codigo" class="form-label">Código de activação</label>
        <input id="codigo" v-model.trim="codigo" type="text" class="form-control form-control-lg text-uppercase codigo"
               autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="ABCD-2345" required
               @input="codigo = codigo.toUpperCase()" />
      </div>
      <div class="mb-3">
        <label for="palavra-passe" class="form-label">{{ aluno ? 'Escolhe uma palavra-passe' : 'Escolha uma palavra-passe' }}</label>
        <input id="palavra-passe" v-model="palavraPasse" type="password" class="form-control" autocomplete="new-password"
               minlength="8" aria-describedby="ajuda-pp" required />
        <div id="ajuda-pp" class="form-text">Pelo menos 8 caracteres. {{ aluno ? 'Só tu a conheces.' : 'Só o senhor ou a senhora a conhece.' }}</div>
      </div>
      <div class="mb-3">
        <label for="confirmar" class="form-label">{{ aluno ? 'Repete a palavra-passe' : 'Repita a palavra-passe' }}</label>
        <input id="confirmar" v-model="confirmar" type="password" class="form-control" autocomplete="new-password" required />
      </div>
      <p v-if="problema" class="text-danger small" role="alert">{{ problema }}</p>
      <MensagemAccao :erro="erro" />
      <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !pronto">
        {{ ocupado ? 'A activar…' : 'Activar a conta' }}
      </button>
      <p v-if="aluno" class="small text-body-secondary mt-3 mb-0">
        Não tens código? Pede-o à secretaria ou ao teu director de turma.
      </p>
      <p v-else class="small text-body-secondary mt-3 mb-0">
        Não tem código? <RouterLink :to="{ name: 'pedir-acesso' }">Peça o acesso à escola</RouterLink>.
      </p>
    </form>
  </PaginaPublica>
</template>

<style scoped>
.codigo { letter-spacing: 0.12em; font-weight: 700; }
</style>
