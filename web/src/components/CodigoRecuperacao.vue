<script setup>
import { ref } from 'vue';

// Código de recuperação: mostrado uma única vez, depois de activar a conta ou de recuperar a palavra-passe.
// `tu`: para o aluno, o texto trata-o por «tu».
const props = defineProps({ codigo: { type: String, required: true }, tu: { type: Boolean, default: false } });
const copiado = ref(false);
async function copiar() {
  try {
    await navigator.clipboard.writeText(props.codigo);
    copiado.value = true;
  } catch { /* sem permissão: o código continua visível */ }
}
</script>

<template>
  <div class="recuperacao">
    <template v-if="tu">
      <strong class="d-block">Guarda o teu código de recuperação</strong>
      <p class="small mb-2">
        Se um dia te esqueceres da palavra-passe, este código permite-te escolher outra sem ir à escola.
        Escreve-o num papel ou tira uma fotografia: <strong>não volta a ser mostrado</strong>.
      </p>
    </template>
    <template v-else>
      <strong class="d-block">Guarde o seu código de recuperação</strong>
      <p class="small mb-2">
        Se um dia se esquecer da palavra-passe, este código permite-lhe escolher outra sem ir à escola.
        Escreva-o num papel ou tire uma fotografia: <strong>não volta a ser mostrado</strong>.
      </p>
    </template>
    <div class="d-flex align-items-center gap-2 flex-wrap">
      <code class="codigo" data-codigo-recuperacao>{{ codigo }}</code>
      <button type="button" class="btn btn-sm btn-outline-secondary" @click="copiar">{{ copiado ? 'Copiado' : 'Copiar' }}</button>
    </div>
  </div>
</template>

<style scoped>
.recuperacao { padding: 0.9rem 1rem; border-radius: 0.75rem; background: #fff7e6; border: 1px solid #f2d48f; }
.codigo { font-size: 1.15rem; font-weight: 700; letter-spacing: 0.08em; color: #16305a; background: #fff; padding: 0.3rem 0.6rem; border-radius: 0.5rem; border: 1px dashed #d9b45a; }
</style>
