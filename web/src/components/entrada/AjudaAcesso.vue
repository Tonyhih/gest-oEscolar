<script setup>
// Janela «Como aceder» de um perfil (apresentação): os passos do perfil e as ligações de recuperação que lhe servem.
// «Entrar na minha conta» só avisa EntrarView, que abre o formulário com esse perfil.
import JanelaModal from '@/components/JanelaModal.vue';
import { PERFIS_ENTRADA } from '@/util/perfisEntrada.js';

defineProps({
  /** O perfil cuja ajuda está aberta, ou null (janela fechada). */
  perfil: { type: String, default: null },
});
defineEmits(['entrar', 'fechar']);
</script>

<template>
  <JanelaModal :aberta="!!perfil" :titulo="`Como aceder · ${PERFIS_ENTRADA[perfil]?.nome ?? ''}`" @fechar="$emit('fechar')">
    <template v-if="perfil">
      <ol class="passos">
        <li v-for="(t, i) in PERFIS_ENTRADA[perfil].passos" :key="t"><span class="numero">{{ i + 1 }}</span><span>{{ t }}</span></li>
      </ol>
      <p v-if="perfil === 'aluno'" class="small">
        <RouterLink :to="{ name: 'recuperar', query: { quem: 'aluno' } }">Recuperar a palavra-passe</RouterLink>
      </p>
      <p v-else-if="perfil === 'encarregado'" class="small">
        <RouterLink :to="{ name: 'pedir-acesso' }">Pedir acesso</RouterLink> ·
        <RouterLink :to="{ name: 'recuperar' }">Recuperar a palavra-passe</RouterLink> ·
        <RouterLink :to="{ name: 'esqueci-palavra-passe' }">Recuperar pelo email</RouterLink>
      </p>
      <template v-else>
        <p class="small text-body-secondary">O endereço de entrada é o mesmo para todos: o sistema reconhece o seu perfil pelo utilizador.</p>
        <p class="small">
          Esqueceu-se da palavra-passe? <RouterLink :to="{ name: 'esqueci-palavra-passe' }">Recupere-a pelo email</RouterLink>
          (tem de estar confirmado) ou peça uma nova à direcção da escola.
        </p>
      </template>
      <button type="button" class="btn btn-primary w-100" data-foco @click="$emit('entrar', perfil)">Entrar na minha conta</button>
    </template>
  </JanelaModal>
</template>

<style scoped>
.passos { list-style: none; padding: 0; margin: 0 0 1rem; display: grid; gap: 0.75rem; }
.passos li { display: flex; gap: 0.75rem; align-items: flex-start; }
.numero {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 1.75rem; height: 1.75rem; border-radius: 50%;
  background: var(--ge-azul); color: #fff; font-weight: 700; font-size: 0.85rem;
}
</style>
