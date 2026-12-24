<script setup>
import { onBeforeUnmount, ref } from 'vue';
import { data as fData } from '@/util/formatar.js';
import { useAplicacaoEscondida } from '@/composables/useAplicacaoEscondida.js';

// Folha de acesso de uma conta da equipa, para imprimir (ou guardar em PDF) no momento em que a
// palavra-passe é gerada: o sistema não a guarda de forma legível e não a volta a mostrar.
// Aceita uma conta ou uma lista (uma folha por pessoa, cada uma na sua página).
const folhas = ref(null);
const escondida = useAplicacaoEscondida(); // com o PIN pedido, a folha também sai da página

async function imprimir(dados) {
  const hoje = new Date().toISOString().slice(0, 10);
  folhas.value = (Array.isArray(dados) ? dados : [dados]).map((d) => ({ ...d, hoje }));
  document.documentElement.classList.add('a-imprimir-acesso');
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.print();
}
const limpar = () => {
  document.documentElement.classList.remove('a-imprimir-acesso');
  folhas.value = null; // a palavra-passe não fica na página depois de imprimir
};
window.addEventListener('afterprint', limpar);
onBeforeUnmount(() => { window.removeEventListener('afterprint', limpar); limpar(); });

defineExpose({ imprimir });
</script>

<template>
  <Teleport to="body" :disabled="escondida">
    <div v-if="folhas" class="folhas-acesso-equipa" aria-hidden="true">
    <div v-for="(folha, i) in folhas" :key="i" class="folha-acesso-equipa">
      <h1>{{ folha.escola }}</h1>
      <h2>Acesso ao PJschool</h2>
      <p>Para: <strong>{{ folha.nome }}</strong><template v-if="folha.numeroAgente"> · N.º de agente {{ folha.numeroAgente }}</template></p>
      <dl>
        <dt>Utilizador</dt><dd>{{ folha.utilizador }}</dd>
        <dt>Palavra-passe</dt><dd>{{ folha.palavraPasse }}</dd>
        <template v-if="folha.telefone"><dt>Ou entre com o telemóvel</dt><dd>{{ folha.telefone }}</dd></template>
        <template v-if="folha.email"><dt>Ou entre com o email</dt><dd>{{ folha.email }}</dd></template>
      </dl>
      <p class="nota">Entre em {{ folha.endereco }}. Pode mudar a palavra-passe depois, no Perfil. Não partilhe esta folha. A palavra-passe não fica guardada de forma
        legível no sistema: se a perder, peça uma nova ao director. Entregue em {{ fData(folha.hoje) }}.</p>
    </div>
    </div>
  </Teleport>
</template>

<style>
.folhas-acesso-equipa { display: none; }
@media print {
  html.a-imprimir-acesso #app { display: none !important; }
  html.a-imprimir-acesso .folhas-acesso-equipa { display: block; font-family: system-ui, sans-serif; color: #000; }
  .folha-acesso-equipa + .folha-acesso-equipa { break-before: page; }
  html.a-imprimir-acesso body { background: #fff; }
  .folha-acesso-equipa h1 { font-size: 16pt; margin: 0 0 2mm; }
  .folha-acesso-equipa h2 { font-size: 13pt; margin: 0 0 6mm; font-weight: 600; }
  .folha-acesso-equipa dl { display: grid; grid-template-columns: max-content 1fr; gap: 2mm 6mm; margin: 6mm 0; }
  .folha-acesso-equipa dt { font-weight: 600; }
  .folha-acesso-equipa dd { margin: 0; font-family: ui-monospace, monospace; font-size: 15pt; }
  .folha-acesso-equipa .nota { font-size: 10pt; max-width: 150mm; }
}
</style>
