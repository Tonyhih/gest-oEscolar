<script setup>
// Janela «Aceder à sua conta como:» do ecrã de entrada (apresentação): um botão por perfil, com o escolhido marcado.
// Quem guarda o perfil e abre o formulário é EntrarView, por isso a janela só emite «escolher» e «fechar».
import IconeMenu from '@/components/IconeMenu.vue';
import JanelaModal from '@/components/JanelaModal.vue';
import { PERFIS_ENTRADA, ORDEM_ENTRADA } from '@/util/perfisEntrada.js';

defineProps({
  aberta: { type: Boolean, default: false },
  /** O perfil escolhido agora (fica marcado), ou null. */
  perfil: { type: String, default: null },
});
defineEmits(['escolher', 'fechar']);
</script>

<template>
  <JanelaModal :aberta="aberta" titulo="Aceder à sua conta como:" @fechar="$emit('fechar')">
    <div class="opcoes">
      <button v-for="chave in ORDEM_ENTRADA" :key="chave" type="button" class="opcao" :class="{ escolhida: perfil === chave }"
              :aria-pressed="perfil === chave" @click="$emit('escolher', chave)">
        <span class="opcao-icone"><IconeMenu :nome="PERFIS_ENTRADA[chave].icone" :tamanho="22" /></span>
        <span class="opcao-nome">{{ PERFIS_ENTRADA[chave].nome }}</span>
        <span class="opcao-resumo">{{ PERFIS_ENTRADA[chave].resumo }}</span>
      </button>
    </div>
  </JanelaModal>
</template>

<style scoped>
.opcoes { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
.opcao {
  display: flex; flex-direction: column; align-items: flex-start; gap: 0.15rem; padding: 1rem; text-align: left;
  border-radius: 1rem; border: 2px solid var(--ge-borda); background: var(--bs-body-bg); color: var(--bs-body-color);
  transition: border-color 0.15s ease, transform 0.15s ease, background-color 0.15s ease;
}
.opcao:last-child:nth-child(odd) { grid-column: 1 / -1; }
.opcao:hover { border-color: var(--bs-primary-border-subtle); transform: translateY(-2px); }
.opcao.escolhida { border-color: var(--ge-azul); background: var(--bs-primary-bg-subtle); }
.opcao-icone {
  display: inline-flex; align-items: center; justify-content: center; width: 2.6rem; height: 2.6rem; margin-bottom: 0.5rem;
  border-radius: 0.75rem; background: var(--ge-azul); color: #fff;
}
.opcao.escolhida .opcao-icone { background: var(--ge-amarelo); color: #0d2a52; }
.opcao-nome { font-weight: 700; font-size: 1.05rem; }
.opcao-resumo { font-size: 0.8125rem; color: var(--bs-secondary-color); line-height: 1.3; }
/* Telemóvel: uma linha por perfil, compacta, para as 8 opções caberem no ecrã */
@media (max-width: 575.98px) {
  .opcoes { grid-template-columns: 1fr; gap: 0.5rem; }
  .opcao {
    display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto auto; column-gap: 0.85rem; row-gap: 0;
    align-items: center; padding: 0.45rem 0.8rem; min-height: 3.25rem; border-radius: 0.85rem;
  }
  .opcao-icone { grid-row: 1 / 3; width: 2.2rem; height: 2.2rem; margin: 0; border-radius: 0.65rem; }
  .opcao-nome { align-self: end; font-size: 0.975rem; }
  .opcao-resumo { font-size: 0.78rem; }
  .opcao-resumo { align-self: start; }
}
</style>
