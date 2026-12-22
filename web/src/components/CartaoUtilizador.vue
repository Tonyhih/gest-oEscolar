<script setup>
// Cartão do utilizador no fundo do menu (apresentação): iniciais, nome e perfil, com a ligação ao perfil e os botões
// «Palavra-passe» e «Sair». Quem sai é App.vue (avisa dos registos sem internet por enviar), por isso emite «sair».
import { computed } from 'vue';
import IconeMenu from '@/components/IconeMenu.vue';
import { vOnda } from '@/directivas/onda.js';

const props = defineProps({
  nome: { type: String, default: '' },
  /** O nome do perfil para ler (Director, Professor...). */
  perfil: { type: String, default: '' },
  /** Palavra-passe gerida pela escola (aluno, encarregado): sem o botão «Palavra-passe». */
  senhaGerida: { type: Boolean, default: false },
});
defineEmits(['sair']);

/** As iniciais do primeiro e do segundo nome, em maiúsculas. */
const iniciais = computed(() => (props.nome ?? '')
  .split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase());
</script>

<template>
  <div class="utilizador">
    <RouterLink :to="{ name: 'perfil' }" class="utilizador-perfil d-flex align-items-center gap-2 mb-2" title="O meu perfil">
      <span class="avatar" aria-hidden="true">{{ iniciais }}</span>
      <span class="utilizador-texto">
        <strong>{{ nome }}</strong>
        <span>{{ perfil }}</span>
      </span>
    </RouterLink>
    <div class="d-flex gap-2">
      <RouterLink v-if="!senhaGerida" v-onda class="btn btn-sm btn-outline-light flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                  :to="{ name: 'trocar-palavra-passe' }"><IconeMenu nome="chave" :tamanho="15" />Palavra-passe</RouterLink>
      <button v-onda type="button" class="btn btn-sm btn-light flex-fill d-inline-flex align-items-center justify-content-center gap-1"
              @click="$emit('sair')"><IconeMenu nome="sair" :tamanho="15" />Sair</button>
    </div>
  </div>
</template>

<style scoped>
.utilizador { margin-top: auto; padding: 0.875rem; border-radius: 12px; background: rgba(0, 0, 0, 0.14); }
/* Os botões também afundam ao carregar */
.utilizador .btn { transition: transform 0.12s ease, background-color 0.2s ease, color 0.2s ease; }
.utilizador .btn:active { transform: scale(0.95); }
.avatar {
  width: 36px; height: 36px; flex: none; border-radius: 50%; background: var(--ge-menu-activo); color: var(--ge-azul-profundo);
  font-weight: 700; font-size: 0.8rem; display: flex; align-items: center; justify-content: center;
}
.utilizador-perfil { color: inherit; text-decoration: none; border-radius: 10px; margin: -0.25rem; padding: 0.25rem; transition: background-color 0.2s ease; }
.utilizador-perfil:hover, .utilizador-perfil.router-link-active { background: rgba(255, 255, 255, 0.08); }
.utilizador-texto { display: flex; flex-direction: column; min-width: 0; font-size: 0.8rem; line-height: 1.3; }
.utilizador-texto strong { color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
