<script setup>
import { computed, ref } from 'vue';
import { portal as recursoPortal } from '@/api/recursos/acessos.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { useAccao } from '@/composables/usePedido.js';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import { data as fData, kz } from '@/util/formatar.js';
import { facturasDe, nomeFactura, nomeTipo, situacaoFactura } from '@/util/facturacao.js';
import { nomeDoMes } from '@/util/direccao.js';
import { dividirPropinas } from '@/util/portal.js';

// Propinas: as em atraso, a próxima, as seguintes, os recibos em PDF e como pagar.
// Se a escola não mostra as propinas ao aluno, a página diz isso (e sai do menu).
const { r, ehAluno } = useDadosPortal();
const propinas = computed(() => dividirPropinas(r.value?.financas?.pendentes ?? []));
const verFuturas = ref(false);
const recibo = (p) => recursoPortal.reciboPdf(p.id, `recibo-${p.numeroTexto.replace('/', '-')}.pdf`);
const accao = useAccao();
/** O que a família pode descarregar de um pagamento: as facturas e as notas de crédito delas, com o nome no botão. */
const documentos = (p) => facturasDe(p).flatMap((f, i) => [
  { ...f, texto: i === 0 ? 'Factura' : f.mes ? `Factura de ${nomeDoMes(f.mes)}` : nomeTipo(f.numero) },
  ...(f.notasCredito ?? []).map((n) => ({ ...n, texto: 'Nota de crédito', nota: true })),
]).filter((d) => d.estado !== 'rejeitado');
const factura = (f) => accao.correr(() => recursoPortal.facturaPdf(f.id, nomeFactura(f.numero, 'a4'), undefined, { formato: 'a4' }));
</script>

<template>
  <p v-if="!r.financas" class="alert alert-secondary">A escola mostra as propinas só ao encarregado de educação.</p>
  <div v-else class="row g-3">
    <section class="col-lg-7" aria-labelledby="t-propinas">
      <div class="card shadow-sm">
        <div class="card-header d-flex flex-wrap justify-content-between gap-2">
          <h2 id="t-propinas" class="h6 mb-0">Propinas e pagamentos</h2>
          <span class="small">Em atraso: <strong :class="{ 'text-danger': r.financas.totais.emAtraso > 0 }">{{ kz(r.financas.totais.emAtraso) }}</strong></span>
        </div>
        <ul class="list-group list-group-flush">
          <li v-for="c in propinas.atraso" :key="c.id" class="list-group-item d-flex justify-content-between gap-2 propina-atraso">
            <span><strong>{{ c.descricao }}</strong><br /><span class="small">Venceu a {{ fData(c.vencimento) }}<template v-if="c.multaPrevista"> · multa {{ kz(c.multaPrevista) }}</template></span></span>
            <span class="text-danger fw-semibold text-nowrap">{{ kz(c.valor) }}</span>
          </li>
          <li v-if="propinas.proxima" class="list-group-item d-flex justify-content-between gap-2">
            <span><span class="badge text-bg-light border me-1">próxima</span><strong>{{ propinas.proxima.descricao }}</strong>
              <br /><span class="small text-body-secondary">Vence a {{ fData(propinas.proxima.vencimento) }}</span></span>
            <span class="fw-semibold text-nowrap">{{ kz(propinas.proxima.valor) }}</span>
          </li>
          <template v-if="verFuturas">
            <li v-for="c in propinas.futuras" :key="c.id" class="list-group-item d-flex justify-content-between gap-2 small text-body-secondary">
              <span>{{ c.descricao }} · vence a {{ fData(c.vencimento) }}</span><span class="text-nowrap">{{ kz(c.valor) }}</span>
            </li>
          </template>
          <li v-if="propinas.futuras.length" class="list-group-item">
            <button type="button" class="btn btn-sm btn-link p-0" @click="verFuturas = !verFuturas">
              {{ verFuturas ? 'Esconder as seguintes' : `Ver as seguintes (${propinas.futuras.length})` }}</button>
          </li>
          <li v-if="!propinas.atraso.length && !propinas.proxima" class="list-group-item text-success">Tudo pago. Obrigado!</li>
        </ul>
      </div>
      <div v-if="r.financas.pagamentos.length" class="card shadow-sm mt-3">
        <div class="card-header"><h2 class="h6 mb-0">Recibos</h2></div>
        <MensagemAccao :erro="accao.erro.value" />
        <ul class="list-group list-group-flush">
          <li v-for="p in r.financas.pagamentos" :key="p.id" class="list-group-item d-flex justify-content-between align-items-center gap-2 small">
            <span><strong>N.º {{ p.numeroTexto }}</strong> · {{ fData(p.dataPagamento) }} · {{ kz(p.valorTotal) }}<br />{{ p.itens.map((i) => i.descricao).join(', ') }}
              <span v-if="p.factura && situacaoFactura(p.factura)" class="d-block text-body-secondary" data-situacao-factura>{{ situacaoFactura(p.factura) }}</span></span>
            <!-- Numa escola que factura pelo PJschool, o que se entrega é a factura -->
            <span v-if="p.factura" class="d-flex flex-wrap justify-content-end gap-2">
              <button v-for="d in documentos(p)" :key="d.id" type="button" class="btn btn-sm btn-outline-primary" :aria-label="`${d.nota ? 'Nota de crédito' : 'Factura'} ${d.numero} em PDF`"
                      :disabled="accao.ocupado.value" @click="factura(d)">{{ d.texto }}</button>
            </span>
            <button v-else type="button" class="btn btn-sm btn-outline-primary" :aria-label="`Recibo n.º ${p.numeroTexto} em PDF`" @click="recibo(p)">PDF</button>
          </li>
        </ul>
      </div>
    </section>
    <aside class="col-lg-5">
      <div class="card shadow-sm como-pagar">
        <div class="card-body">
          <h2 class="h6">Como pagar</h2>
          <p class="small mb-2" style="white-space: pre-line">{{ r.escola?.instrucoesPagamento ?? (ehAluno ? 'Os pagamentos fazem-se na secretaria da escola. Guarda sempre o recibo.' : 'Os pagamentos fazem-se na secretaria da escola. Guarde sempre o recibo.') }}</p>
          <p v-if="r.escola?.horarioAtendimento" class="small mb-0"><strong>Atendimento:</strong> {{ r.escola.horarioAtendimento }}</p>
          <p class="small text-body-secondary mt-2 mb-0">{{ ehAluno ? 'Depois de pagares, o recibo aparece aqui.' : 'Depois de pagar, o recibo aparece aqui e recebe um aviso.' }}</p>
        </div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.propina-atraso { background: #fff5f5; }
.como-pagar { background: #f3f7fc; }
</style>
