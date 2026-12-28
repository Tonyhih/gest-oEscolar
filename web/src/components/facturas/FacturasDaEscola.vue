<script setup>
import { computed, ref } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { financas as recursoFinancas } from '@/api/recursos/financas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import ComunicacaoComAgt from '@/components/facturas/ComunicacaoComAgt.vue';
import DiferencasComAgt from '@/components/facturas/DiferencasComAgt.vue';
import SeriesDaEscola from '@/components/facturas/SeriesDaEscola.vue';
import JanelaSubstituir from '@/components/facturas/JanelaSubstituir.vue';
import { nomeFactura, PARAGENS, PASSOS, textoSemFactura } from '@/util/facturacao.js';
import { data as fData, dataHora, kz } from '@/util/formatar.js';
import { vRotulos } from '@/directivas/rotulos.js';

// As facturas da escola, para o director: o que a AGT recusou e o que ele pode fazer, o que está atrasado e porquê, o que muda
// quando ela não responde, as notas de crédito, os pagamentos sem factura e as séries. Só com a facturação electrónica ligada.
const emit = defineEmits(['aluno']);
const { dados, carregando, erro, executar } = usePedido(() => recursoFacturacao.acompanhamento());
const accao = useAccao();
const aSubstituir = ref(null);
const tudoEmDia = computed(() => {
  const d = dados.value;
  return d && !d.totais.rejeitados && !d.totais.atrasados && ![d.paragens, d.contingencias, d.diferencas].some((l) => l?.length)
    && !d.comunicacao?.impedimento && !d.comunicacao?.nivel && !d.reposicao;
});
const tipo = (d) => (d.tipo === 'NC' ? 'Nota de crédito' : 'Factura-recibo');
/** O que se vê não é tudo: diz quantos faltam. */
const eMais = (total, lista) => (total > lista.length ? `Mostram-se ${lista.length} de ${total}.` : '');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

const imprimir = (d) => accao.correr(() => recursoFinancas.facturaPdf(d.id, nomeFactura(d.numero, 'a4'), undefined, { formato: 'a4' }));
async function emitida(nova) {
  const { numero } = aSubstituir.value;
  aSubstituir.value = null;
  accao.erro.value = null;
  accao.sucesso.value = `Saiu a ${nova.numero} no lugar da ${numero}.`;
  await executar();
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <EstadoPedido :carregando="carregando && !dados" :erro="erro" @repetir="executar()">
    <template v-if="dados">
      <p v-if="tudoEmDia" class="alert alert-success small" data-tudo-em-dia>
        <strong>Tudo em dia.</strong> Nenhuma factura recusada nem atrasada{{ dados.totais.aEspera ? `. ${plural(dados.totais.aEspera, 'espera', 'esperam')} ainda pela resposta da AGT, dentro do tempo normal` : '' }}.</p>

      <ComunicacaoComAgt :comunicacao="dados.comunicacao" :contingencias="dados.contingencias" :reposicao="dados.reposicao" @mudou="executar()" />

      <section v-for="p in dados.paragens" :key="p.id" class="alert small" :class="p.resolve === 'escola' ? 'alert-danger' : 'alert-warning'" role="alert" data-paragem>
        <h2 class="h6">Os envios à AGT estão parados desde {{ dataHora(p.inicio) }}</h2>
        <p class="mb-0">{{ PARAGENS[p.motivo] }}<template v-if="p.serie"> Série {{ p.serie }}.</template> Quando se resolver, as facturas seguem com o mesmo número.</p>
      </section>

      <section v-if="dados.rejeitados.length" class="card shadow-sm mb-3" aria-labelledby="t-recusadas" data-recusadas>
        <div class="card-header"><h2 id="t-recusadas" class="h6 mb-0">Recusadas pela AGT ({{ dados.totais.rejeitados }})</h2></div>
        <ul class="list-group list-group-flush">
          <li v-for="d in dados.rejeitados" :key="d.id" class="list-group-item">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2">
              <div>
                <strong>{{ tipo(d) }} {{ d.numero }}</strong> · {{ kz(d.total) }}
                <div class="small text-body-secondary">{{ fData(d.data) }} · {{ d.alunoNome }} · recibo {{ d.recibo }}<template v-if="d.factura"> · sobre a {{ d.factura }}</template></div>
              </div>
              <div class="d-flex flex-wrap gap-2">
                <button type="button" class="btn btn-sm btn-outline-secondary" @click="emit('aluno', d.alunoId)">Ver o aluno</button>
                <button type="button" class="btn btn-sm" :class="d.accao === 'nif' ? 'btn-primary' : 'btn-outline-primary'" :disabled="d.accao === 'paragem' && dados.paragens.length > 0"
                        :aria-label="`Emitir outra no lugar da ${d.numero}`" @click="aSubstituir = d">Emitir outra</button>
              </div>
            </div>
            <p class="small mb-1 mt-2">{{ d.explicacao }}</p>
            <details class="small text-body-secondary"><summary>O que a AGT respondeu</summary>
              <ul class="mb-0"><li v-for="(e, i) in d.erros" :key="i">{{ e.codigo }}: {{ e.descricao }}</li></ul></details>
          </li>
        </ul>
        <p v-if="eMais(dados.totais.rejeitados, dados.rejeitados)" class="card-footer small mb-0">{{ eMais(dados.totais.rejeitados, dados.rejeitados) }}</p>
      </section>

      <DiferencasComAgt :diferencas="dados.diferencas" :conferencia="dados.conferencia" @mudou="executar()" @aluno="emit('aluno', $event)" />

      <section v-if="dados.atrasados.length" class="card shadow-sm mb-3" aria-labelledby="t-atrasadas" data-atrasadas>
        <div class="card-header"><h2 id="t-atrasadas" class="h6 mb-0">Há mais de 2 horas sem resposta da AGT ({{ dados.totais.atrasados }})</h2></div>
        <div class="card-body pb-0"><p class="small mb-2">O PJschool continua a tentar sozinho. A AGT penaliza o que lhe chega mais de 24 horas depois de emitido: se passar das 12 horas, avise a equipa do PJschool.</p></div>
        <div v-rotulos class="table-responsive tabela-cartoes">
          <table class="table table-sm mb-0 align-middle">
            <thead><tr><th>Documento</th><th>Aluno</th><th>Passo</th><th>Espera</th><th class="text-end">Valor</th></tr></thead>
            <tbody>
              <tr v-for="d in dados.atrasados" :key="d.id">
                <td>{{ d.numero }}</td><td>{{ d.alunoNome }}</td><td>{{ PASSOS[d.estado] }}</td>
                <td><span class="badge" :class="d.grave ? 'text-bg-danger' : 'text-bg-warning'">{{ d.horas }} horas</span></td>
                <td class="text-end">{{ kz(d.total) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="eMais(dados.totais.atrasados, dados.atrasados)" class="card-footer small mb-0">{{ eMais(dados.totais.atrasados, dados.atrasados) }}</p>
      </section>

      <section v-if="dados.comAviso.length" class="card shadow-sm mb-3" aria-labelledby="t-penalizacao" data-penalizacao>
        <div class="card-header"><h2 id="t-penalizacao" class="h6 mb-0">Aceites com penalização, nos últimos 30 dias</h2></div>
        <ul class="list-group list-group-flush small">
          <li v-for="d in dados.comAviso" :key="d.id" class="list-group-item">{{ d.numero }} · {{ fData(d.data) }} · {{ d.alunoNome }} · {{ kz(d.total) }}
            <div v-for="(e, i) in d.avisos" :key="i" class="text-body-secondary">{{ e.descricao }}</div></li>
        </ul>
      </section>

      <section class="card shadow-sm mb-3" aria-labelledby="t-notas-credito" data-notas-credito>
        <div class="card-header"><h2 id="t-notas-credito" class="h6 mb-0">Notas de crédito</h2></div>
        <p v-if="!dados.notasCredito.length" class="card-body small text-body-secondary mb-0">Ainda não há nenhuma. Sai uma quando se anula um pagamento com factura, ou quando se devolve parte dela, na ficha do aluno.</p>
        <div v-else v-rotulos class="table-responsive tabela-cartoes">
          <table class="table table-sm mb-0 align-middle">
            <thead><tr><th>Nota</th><th>Factura</th><th>Aluno</th><th>Motivo</th><th>Estado</th><th class="text-end">Valor</th><th><span class="visually-hidden">Acções</span></th></tr></thead>
            <tbody>
              <tr v-for="d in dados.notasCredito" :key="d.id">
                <td>{{ d.numero }}<div class="small text-body-secondary">{{ fData(d.data) }}</div></td>
                <td>{{ d.factura }}<div class="small text-body-secondary">{{ d.natureza === 'anulacao' ? 'anulada toda' : 'devolvida em parte' }}</div></td>
                <td>{{ d.alunoNome }}</td><td class="small">{{ d.motivo }}</td>
                <td class="small">{{ PASSOS[d.estado] ?? (d.estado === 'valido' ? 'válida' : 'recusada') }}</td>
                <td class="text-end">{{ kz(d.total) }}</td>
                <td class="text-end"><button v-if="!['por_assinar', 'rejeitado'].includes(d.estado)" type="button" class="btn btn-sm btn-outline-primary" :aria-label="`Nota de crédito ${d.numero} em PDF`"
                                             :disabled="accao.ocupado.value" @click="imprimir(d)">PDF</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="dados.porFacturar.length" class="card shadow-sm mb-3" aria-labelledby="t-por-facturar" data-por-facturar>
        <div class="card-header"><h2 id="t-por-facturar" class="h6 mb-0">Pagamentos sem factura ({{ dados.totais.porFacturar }}, {{ kz(dados.totais.valorPorFacturar) }})</h2></div>
        <ul class="list-group list-group-flush small">
          <li v-for="p in dados.porFacturar" :key="p.pagamentoId" class="list-group-item d-flex flex-wrap justify-content-between gap-2">
            <span>Recibo {{ p.recibo }} · {{ fData(p.data) }} · {{ p.alunoNome }} · {{ kz(p.total) }}<span class="d-block text-body-secondary">{{ textoSemFactura(p) }}</span></span>
            <button type="button" class="btn btn-sm btn-outline-secondary" @click="emit('aluno', p.alunoId)">Ver o aluno</button>
          </li>
        </ul>
        <p v-if="eMais(dados.totais.porFacturar, dados.porFacturar)" class="card-footer small mb-0">{{ eMais(dados.totais.porFacturar, dados.porFacturar) }}</p>
      </section>

      <SeriesDaEscola :series="dados.series" :pedidos="dados.pedidosSeries" :ano-seguinte="dados.comunicacao?.anoSeguinte" @mudou="executar()" />
    </template>
  </EstadoPedido>
  <JanelaSubstituir :documento="aSubstituir" @fechar="aSubstituir = null" @emitida="emitida" />
</template>
