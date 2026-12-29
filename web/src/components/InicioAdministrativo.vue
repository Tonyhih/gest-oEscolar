<script setup>
import { computed } from 'vue';
import { financas as recursoFinancas } from '@/api/recursos/financas.js';
import { usePedido } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { kz, METODOS } from '@/util/formatar.js';
import { ligacaoWhatsApp, mensagemDevedor, nomeDoMes, textoVariacao } from '@/util/direccao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import AvisoFacturacao from '@/components/AvisoFacturacao.vue';

// Início da direcção administrativa (subdirector administrativo e director): a receita do mês comparada com a do
// mês anterior, os maiores devedores (com o WhatsApp do encarregado) e os pedidos de documentos por tratar.
const props = defineProps({ pedidosDocumentos: { type: Object, default: () => ({ pendentes: 0, prontos: 0 }) } });
const auth = useAutenticacao();
const relatorio = usePedido(() => recursoFinancas.relatorio());
const dividas = usePedido(() => recursoFinancas.dividas(), { inicial: [] });
const r = computed(() => relatorio.dados.value);
const maiores = computed(() => dividas.dados.value.slice(0, 5));
const totalDividas = computed(() => dividas.dados.value.reduce((s, d) => s + d.total, 0));
const aviso = (d) => ligacaoWhatsApp(d.encarregado?.telefoneNormalizado, mensagemDevedor(d, auth.utilizador?.escola?.nome));
const pct = (v) => (r.value?.totalRecebido ? Math.round((100 * v) / r.value.totalRecebido) : 0);
const abertos = computed(() => props.pedidosDocumentos.pendentes + props.pedidosDocumentos.prontos);
</script>

<template>
  <section class="mb-4" aria-labelledby="titulo-administrativo">
    <h2 id="titulo-administrativo" class="h5 mb-3">Finanças e secretaria</h2>
    <AvisoFacturacao v-if="auth.utilizador?.escola?.facturacao" />
    <div class="row g-3">
      <!-- Receita do mês -->
      <div class="col-12 col-xl-4">
        <div class="card h-100" data-cartao="receita">
          <EstadoPedido :carregando="relatorio.carregando.value" :erro="relatorio.erro.value" @repetir="relatorio.executar()">
            <div v-if="r" class="card-body">
              <div class="small text-body-secondary">Recebido em {{ nomeDoMes(r.mes) }}</div>
              <div class="valor text-success">{{ kz(r.totalRecebido) }}</div>
              <div class="small" :class="r.variacao < 0 ? 'text-danger' : 'text-body-secondary'">{{ textoVariacao(r.variacao, nomeDoMes(r.mesAnterior)) }} · {{ r.pagamentos }} recibo{{ r.pagamentos === 1 ? '' : 's' }}</div>
              <ul class="list-unstyled mb-0 mt-3 d-grid gap-2">
                <li v-for="m in r.porMetodo" :key="m.metodo" class="small">
                  <div class="d-flex justify-content-between"><span>{{ METODOS[m.metodo] }}</span><span class="fw-semibold">{{ kz(m.total) }}</span></div>
                  <div class="progress" role="progressbar" :aria-label="METODOS[m.metodo]" :aria-valuenow="pct(m.total)" aria-valuemin="0" aria-valuemax="100" style="height: 0.3rem">
                    <div class="progress-bar bg-success" :style="{ width: `${pct(m.total)}%` }"></div>
                  </div>
                </li>
              </ul>
            </div>
          </EstadoPedido>
          <div class="card-footer bg-transparent"><RouterLink :to="{ name: 'pagamentos', query: { separador: 'resumo' } }" class="small fw-semibold">Relatório do mês</RouterLink></div>
        </div>
      </div>
      <!-- Maiores devedores -->
      <div class="col-12 col-md-7 col-xl-5">
        <div class="card h-100" data-cartao="devedores">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-baseline gap-2">
              <span class="small text-body-secondary">Em atraso</span>
              <span class="small text-body-secondary">{{ dividas.dados.value.length }} aluno{{ dividas.dados.value.length === 1 ? '' : 's' }}</span>
            </div>
            <div class="valor" :class="{ 'text-danger': totalDividas }">{{ kz(totalDividas) }}</div>
            <ul v-if="maiores.length" class="list-unstyled mb-0 mt-2 d-grid gap-1">
              <li v-for="d in maiores" :key="d.id" class="d-flex align-items-center gap-2 small">
                <span class="flex-grow-1 text-truncate">{{ d.nome }} <span class="text-body-secondary">· {{ d.turma ?? '—' }}</span></span>
                <span class="fw-semibold text-nowrap">{{ kz(d.total) }}</span>
                <a v-if="aviso(d)" class="btn btn-sm btn-outline-success py-0" :href="aviso(d)" target="_blank" rel="noopener" :aria-label="`Mensagem ao encarregado de ${d.nome}`">WhatsApp</a>
              </li>
            </ul>
            <p v-else-if="!dividas.carregando.value" class="small text-success mb-0 mt-2">Ninguém com pagamentos em atraso.</p>
          </div>
          <div class="card-footer bg-transparent"><RouterLink :to="{ name: 'pagamentos', query: { separador: 'dividas' } }" class="small fw-semibold">Todos os devedores e a lista em PDF</RouterLink></div>
        </div>
      </div>
      <!-- Pedidos de documentos -->
      <div class="col-12 col-md-5 col-xl-3">
        <div class="card h-100" data-cartao="documentos">
          <div class="card-body">
            <div class="small text-body-secondary">Pedidos de documentos por tratar</div>
            <div class="valor">{{ abertos }}</div>
            <ul class="list-unstyled mb-0 mt-2 d-grid gap-1 small">
              <li class="d-flex justify-content-between"><span>Pendentes</span><span class="fw-semibold">{{ pedidosDocumentos.pendentes }}</span></li>
              <li class="d-flex justify-content-between"><span>Prontos por entregar</span><span class="fw-semibold">{{ pedidosDocumentos.prontos }}</span></li>
            </ul>
          </div>
          <div class="card-footer bg-transparent d-flex justify-content-between gap-2">
            <RouterLink :to="{ name: 'pedidos-documentos' }" class="small fw-semibold">Ver os pedidos</RouterLink>
            <RouterLink :to="{ name: 'pedidos-documentos', query: { novo: '1' } }" class="small">Novo pedido</RouterLink>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.valor { font-size: var(--ge-fs-24); font-weight: 800; line-height: 1.2; }
</style>
