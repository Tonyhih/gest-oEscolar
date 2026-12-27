<script setup>
import { ref } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { dataHora } from '@/util/formatar.js';
import { mostrarNoEcra } from '@/util/ecra.js';

// A chave com que a escola assina as facturas, que o director copia do portal da AGT. Vai uma vez para o servidor, que a
// cifra e nunca mais a mostra. Sem rede não fica na fila: guardada no telemóvel, ficava à vista de quem o abrisse.
// chave: undefined em ensaio, em que não é precisa.
const props = defineProps({ chave: { type: Object, default: undefined } });
const emit = defineEmits(['gravado']);
const accao = useAccao();
const texto = ref('');
const aberto = ref(false);

function abrir() {
  aberto.value = true;
  mostrarNoEcra('chave-titulo');
}
function fechar() {
  texto.value = '';
  aberto.value = false;
}
async function guardar() {
  if (props.chave.emVigor && !confirm('Trocar a chave da escola? A que está guardada deixa de servir. Faça-o só se gerou chaves novas no portal da AGT.')) return;
  const r = await accao.correr(() => recursoFacturacao.guardarChave({ chave: texto.value }, undefined, { fila: false }), 'Chave guardada.');
  if (r) { fechar(); emit('gravado', r); }
}
</script>

<template>
  <section class="card card-body shadow-sm mt-3" aria-labelledby="t-chave" data-chave>
    <h2 id="t-chave" class="h6">Chave da escola</h2>
    <p v-if="!chave" class="small text-body-secondary mb-0">
      É com ela que a escola assina as facturas. Enquanto a facturação está em ensaio não é precisa: o PJschool usa uma só para os ensaios.</p>
    <template v-else>
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
      <p class="small text-body-secondary">
        É com ela que a escola assina as facturas. A AGT dá-a no portal, em Facturação Electrónica › Detalhes da adesão, com o nome «Chave Privada».</p>
      <p v-if="chave.emVigor" class="small mb-2" data-chave-guardada>
        <span class="badge text-bg-success">Guardada</span>
        em {{ dataHora(chave.emVigor.inicio) }}, por {{ chave.emVigor.registadaPor }}.
        <span class="text-body-secondary">Identificação: {{ chave.emVigor.impressaoDigital.slice(0, 8) }}</span></p>
      <p v-if="!chave.podeGuardar" class="alert alert-warning small mb-0" data-chave-por-preparar>
        O PJschool ainda não está preparado para guardar chaves. Não a envie por outro meio: fale com a administração do PJschool.</p>
      <div v-else-if="!aberto">
        <button type="button" class="btn btn-sm" :class="chave.emVigor ? 'btn-outline-secondary' : 'btn-primary'" @click="abrir">
          {{ chave.emVigor ? 'Trocar a chave' : 'Guardar a chave' }}</button>
      </div>
      <form v-else autocomplete="off" @submit.prevent="guardar">
        <label id="chave-titulo" class="form-label" for="chave-texto">Chave privada</label>
        <textarea id="chave-texto" v-model="texto" class="form-control font-monospace small" rows="6" required maxlength="20000"
                  autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-describedby="chave-ajuda"></textarea>
        <div id="chave-ajuda" class="form-text">
          Cole-a inteira, com as linhas BEGIN e END. Fica cifrada e não volta a aparecer. Nunca a envie por email, WhatsApp ou mensagem: quem a tiver pode facturar em nome da escola.</div>
        <div class="mt-3 d-flex gap-2">
          <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Guardar chave</button>
          <button type="button" class="btn btn-outline-secondary" @click="fechar">Cancelar</button>
        </div>
      </form>
    </template>
  </section>
</template>
