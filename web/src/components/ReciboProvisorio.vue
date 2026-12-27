<script setup>
import { onBeforeUnmount, ref } from 'vue';
import { data as fData, kz, METODOS } from '@/util/formatar.js';
import { useAplicacaoEscondida } from '@/composables/useAplicacaoEscondida.js';

// Recibo provisório de um pagamento registado sem internet, para imprimir ou guardar em PDF no telemóvel
// (a janela de impressão do browser tem «Guardar como PDF»). Não precisa de rede.
const recibo = ref(null);
const escondida = useAplicacaoEscondida(); // com o PIN pedido, a folha também sai da página

async function imprimir(dados) {
  recibo.value = dados;
  document.documentElement.classList.add('a-imprimir-recibo');
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.print();
}
const limpar = () => {
  document.documentElement.classList.remove('a-imprimir-recibo');
  recibo.value = null;
};
window.addEventListener('afterprint', limpar);
onBeforeUnmount(() => { window.removeEventListener('afterprint', limpar); limpar(); });

const quando = (ms) => new Date(ms).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
defineExpose({ imprimir });
</script>

<template>
  <Teleport to="body" :disabled="escondida">
    <div v-if="recibo" class="recibo-provisorio" aria-hidden="true">
      <h1>{{ recibo.escola }}</h1>
      <h2>Recibo provisório {{ recibo.codigo }}</h2>
      <p class="aviso">Pagamento registado sem internet em {{ quando(recibo.registadoEm) }}. O recibo definitivo, com número,
        sai quando o pagamento chegar ao servidor; peça-o à secretaria.</p>
      <p v-if="recibo.naoServeDeFactura"><strong>Este documento não serve de factura.</strong></p>
      <p>Aluno: <strong>{{ recibo.aluno || '—' }}</strong><template v-if="recibo.numeroProcesso"> · N.º de processo {{ recibo.numeroProcesso }}</template></p>
      <p>Data do pagamento: {{ fData(recibo.data) }} · {{ METODOS[recibo.metodo] ?? recibo.metodo }}<template v-if="recibo.referencia"> · Ref. {{ recibo.referencia }}</template></p>
      <table>
        <thead><tr><th>Descrição</th><th class="num">Valor</th><th class="num">Multa</th></tr></thead>
        <tbody>
          <tr v-for="(i, n) in recibo.itens" :key="n">
            <td>{{ i.descricao }}</td><td class="num">{{ i.valor === null ? '—' : kz(i.valor) }}</td><td class="num">{{ i.multa ? kz(i.multa) : '—' }}</td>
          </tr>
        </tbody>
        <tfoot><tr><th>Total</th><th class="num" colspan="2">{{ recibo.total === null ? 'A confirmar' : kz(recibo.total) }}</th></tr></tfoot>
      </table>
      <p v-if="recibo.operador" class="assinatura">Recebido por: {{ recibo.operador }}</p>
    </div>
  </Teleport>
</template>

<style>
.recibo-provisorio { display: none; }
@media print {
  html.a-imprimir-recibo #app { display: none !important; }
  html.a-imprimir-recibo .recibo-provisorio { display: block; font-family: system-ui, sans-serif; color: #000; }
  html.a-imprimir-recibo body { background: #fff; }
  .recibo-provisorio h1 { font-size: 15pt; margin: 0 0 2mm; }
  .recibo-provisorio h2 { font-size: 13pt; margin: 0 0 4mm; font-weight: 600; }
  .recibo-provisorio .aviso { border: 1px solid #000; padding: 2mm 3mm; font-size: 10pt; }
  .recibo-provisorio table { width: 100%; border-collapse: collapse; margin: 4mm 0; font-size: 11pt; }
  .recibo-provisorio th, .recibo-provisorio td { border-bottom: 1px solid #999; padding: 1.5mm 2mm; text-align: left; }
  .recibo-provisorio .num { text-align: right; }
  .recibo-provisorio .assinatura { margin-top: 12mm; }
}
</style>
