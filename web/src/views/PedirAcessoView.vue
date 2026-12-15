<script setup>
import { ref } from 'vue';
import { api } from '@/api/cliente.js';
import { useAccao } from '@/composables/usePedido.js';
import PaginaPublica from '@/components/PaginaPublica.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// O encarregado pede o acesso sem ir à escola. A secretaria confere o número com a ficha do aluno
// e, se coincidir, aprova: o código de activação segue por WhatsApp ou em papel.
const nome = ref('');
const numeroProcesso = ref('');
const telefone = ref('');
const resposta = ref('');
const { ocupado, erro, correr } = useAccao();

async function pedir() {
  const r = await correr(() => api.post('/auth/pedido-acesso', {
    nome: nome.value, numeroProcesso: numeroProcesso.value, telefone: telefone.value,
  }));
  if (r) resposta.value = r.mensagem;
}
</script>

<template>
  <PaginaPublica titulo="Pedir acesso" :subtitulo="resposta ? '' : 'Para acompanhar o seu educando'">
    <div v-if="resposta" class="vstack gap-3">
      <div class="alert alert-success mb-0" role="status">{{ resposta }}</div>
      <p class="small mb-0">
        Quando receber o código, abra a ligação que lhe for enviada ou
        <RouterLink :to="{ name: 'activar' }">active a conta aqui</RouterLink>.
      </p>
    </div>

    <form v-else novalidate @submit.prevent="pedir">
      <p class="small text-body-secondary">
        Use o número de telemóvel que deu à escola na matrícula. A secretaria confirma os dados antes de lhe enviar o código.
      </p>
      <div class="mb-3">
        <label for="nome" class="form-label">O seu nome</label>
        <input id="nome" v-model.trim="nome" type="text" class="form-control" autocomplete="name" required />
      </div>
      <div class="mb-3">
        <label for="processo" class="form-label">N.º de processo do aluno</label>
        <input id="processo" v-model.trim="numeroProcesso" type="text" class="form-control" aria-describedby="ajuda-processo" required />
        <div id="ajuda-processo" class="form-text">Está no cartão do aluno ou no recibo da matrícula.</div>
      </div>
      <div class="mb-3">
        <label for="telefone" class="form-label">Número de telemóvel</label>
        <input id="telefone" v-model.trim="telefone" type="tel" inputmode="tel" class="form-control" autocomplete="tel"
               placeholder="923 456 789" required />
      </div>
      <MensagemAccao :erro="erro" />
      <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !nome || !numeroProcesso || !telefone">
        {{ ocupado ? 'A enviar…' : 'Enviar o pedido' }}
      </button>
      <p class="small text-body-secondary mt-3 mb-0">
        Já tem um código? <RouterLink :to="{ name: 'activar' }">Activar a conta</RouterLink>.
      </p>
    </form>
  </PaginaPublica>
</template>
