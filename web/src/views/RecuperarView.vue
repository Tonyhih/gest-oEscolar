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

// Recuperação automática: o encarregado usa o código de recuperação que guardou ao activar a conta.
// Recebe um código de recuperação novo (o anterior deixa de valer). O aluno usa o n.º de processo (?quem=aluno).
const route = useRoute();
const router = useRouter();
const auth = useAutenticacao();

const telefone = ref('');

// ?quem=aluno: o aluno usa o n.º de processo em vez do telemóvel (e os textos tratam-no por «tu»)
const aluno = computed(() => route.query.quem === 'aluno');
const T = computed(() => (aluno.value ? {
  campo: 'N.º de processo', exemplo: 'LDA-101-0008', ajuda: 'Está no teu cartão de estudante ou na folha com o código.',
} : { campo: 'Número de telemóvel', exemplo: '923 456 789', ajuda: 'O número que deu à escola na matrícula.' }));
const codigo = ref('');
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

async function recuperar() {
  const r = await correr(() => (aluno.value
    ? api.post('/auth/recuperar-aluno', { numeroProcesso: telefone.value, codigo: codigo.value, palavraPasse: palavraPasse.value })
    : api.post('/auth/recuperar', { telefone: telefone.value, codigo: codigo.value, palavraPasse: palavraPasse.value })));
  if (r) resultado.value = r;
}

function entrar() {
  auth.iniciarSessao(resultado.value);
  lembrarPerfil(aluno.value ? 'aluno' : 'encarregado'); // ao sair, o ecrã de entrada abre já com este perfil
  router.push({ name: 'portal' });
}
</script>

<template>
  <PaginaPublica titulo="Nova palavra-passe"
                 :subtitulo="resultado ? '' : aluno ? 'Com o código de recuperação que guardaste' : 'Com o código de recuperação que guardou'">
    <div v-if="resultado" class="vstack gap-3">
      <div class="alert alert-success mb-0" role="status"><strong>Palavra-passe alterada.</strong></div>
      <p class="small mb-0">O código de recuperação antigo deixou de valer. Este é o novo:</p>
      <CodigoRecuperacao :codigo="resultado.codigoRecuperacao" :tu="aluno" />
      <button type="button" class="btn btn-primary btn-lg" @click="entrar">Entrar no portal</button>
    </div>

    <form v-else novalidate @submit.prevent="recuperar">
      <div class="mb-3">
        <label for="telefone" class="form-label">{{ T.campo }}</label>
        <input id="telefone" v-model.trim="telefone" :type="aluno ? 'text' : 'tel'" :inputmode="aluno ? 'text' : 'tel'"
               class="form-control form-control-lg" :autocomplete="aluno ? 'username' : 'tel'" :autocapitalize="aluno ? 'characters' : undefined"
               :placeholder="T.exemplo" required />
      </div>
      <div class="mb-3">
        <label for="codigo" class="form-label">Código de recuperação</label>
        <input id="codigo" v-model.trim="codigo" type="text" class="form-control form-control-lg codigo" autocapitalize="characters"
               spellcheck="false" placeholder="ABCD-EFGH-2345" aria-describedby="ajuda-codigo" required
               @input="codigo = codigo.toUpperCase()" />
        <div id="ajuda-codigo" class="form-text">{{ aluno ? 'Foi-te mostrado quando activaste a conta.' : 'Foi-lhe mostrado quando activou a conta.' }}</div>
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
      <p v-if="aluno" class="small text-body-secondary mt-3 mb-0">
        Perdeste também o código de recuperação? Pede um código novo à secretaria ou ao teu director de turma
        e <RouterLink :to="{ name: 'activar', query: { quem: 'aluno' } }">activa a conta</RouterLink> de novo.
      </p>
      <p v-else class="small text-body-secondary mt-3 mb-0">
        Perdeu também o código de recuperação? A secretaria da escola pode dar-lhe um código novo
        (<RouterLink :to="{ name: 'activar' }">activar a conta</RouterLink> com esse código repõe a palavra-passe).
      </p>
    </form>
  </PaginaPublica>
</template>

<style scoped>
.codigo { letter-spacing: 0.1em; font-weight: 700; text-transform: uppercase; }
</style>
