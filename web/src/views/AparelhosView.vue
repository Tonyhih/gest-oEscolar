<script setup>
// Administração da plataforma: em que browsers e sistemas se abre o PJschool (estatística anónima, util/aparelho.js).
// Serve para decidir até onde manter os browsers antigos. Cada aparelho conta uma vez por dia em que abre a aplicação:
// num período, o total soma os dias (o mesmo telemóvel aberto em 10 dias conta 10).
import { computed, ref, watch } from 'vue';
import { plataforma as recursoPlataforma } from '@/api/recursos/plataforma.js';
import { usePedido } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import { data as dataCurta } from '@/util/formatar.js';

const PERIODOS = [{ dias: 7, texto: '7 dias' }, { dias: 30, texto: '30 dias' }, { dias: 90, texto: '90 dias' }, { dias: 365, texto: '1 ano' }];
const dias = ref(30);
const resumo = usePedido(() => recursoPlataforma.estatisticaAparelhos({ dias: dias.value }), { inicial: null });
watch(dias, () => resumo.executar());

const r = computed(() => resumo.dados.value);
const pct = (n) => (r.value?.total ? `${Math.round((n / r.value.total) * 100)} %` : '—');
const nome = (l) => `${l.browser} ${l.versao}`.trim();
const sistema = (l) => `${l.sistema} ${l.versaoSistema}`.trim();
</script>

<template>
  <h1 class="h4 mb-1">Aparelhos</h1>
  <p class="text-body-secondary small mb-3">Em que browsers e sistemas se abre o PJschool. É anónimo: cada aparelho envia, uma vez por dia,
    só o nome e a versão do browser e do sistema. Não há utilizador, escola nem endereço IP.</p>

  <div class="btn-group mb-3" role="group" aria-label="Período">
    <button v-for="p in PERIODOS" :key="p.dias" type="button" class="btn btn-sm" :class="dias === p.dias ? 'btn-primary' : 'btn-outline-primary'"
      :aria-pressed="dias === p.dias" @click="dias = p.dias">{{ p.texto }}</button>
  </div>

  <EstadoPedido :carregando="resumo.carregando.value && !r" :erro="resumo.erro.value" @repetir="resumo.executar()">
    <template v-if="r">
      <p v-if="!r.total" class="text-body-secondary">Ainda não há aparelhos contados neste período.</p>
      <template v-else>
        <div class="row g-2 mb-3" data-resumo>
          <div class="col-6 col-md-3"><div class="card card-body shadow-sm h-100"><div class="small text-body-secondary">Aparelhos por dia, somados</div><div class="h4 mb-0">{{ r.total }}</div></div></div>
          <div class="col-6 col-md-3"><div class="card card-body shadow-sm h-100"><div class="small text-body-secondary">Telemóveis e tablets</div><div class="h4 mb-0">{{ pct(r.moveis) }}</div></div></div>
          <div class="col-6 col-md-3"><div class="card card-body shadow-sm h-100"><div class="small text-body-secondary">Precisaram de funções a mais</div><div class="h4 mb-0">{{ pct(r.comPolyfills) }}</div></div></div>
          <div class="col-6 col-md-3"><div class="card card-body shadow-sm h-100"><div class="small text-body-secondary">Sem espaço entre botões (gap)</div><div class="h4 mb-0">{{ pct(r.semGapFlex) }}</div></div></div>
        </div>
        <p class="small text-body-secondary">Desde {{ dataCurta(r.desde) }}. «Funções a mais» e «sem espaço entre botões» são os browsers antigos
          (por exemplo, Chrome até 83 e iPhone até iOS 14.0): se ficarem perto de 0 %, a compatibilidade com eles pode sair.</p>

        <section class="card shadow-sm mb-3" aria-labelledby="t-browsers">
          <div class="card-header"><h2 id="t-browsers" class="h6 mb-0">Por browser</h2></div>
          <div class="table-responsive">
            <table class="table table-sm mb-0 align-middle">
              <thead><tr><th scope="col">Browser</th><th scope="col" class="text-end">Aparelhos</th><th scope="col" class="text-end">%</th></tr></thead>
              <tbody>
                <tr v-for="b in r.browsers" :key="b.browser"><td>{{ b.browser }}</td><td class="text-end">{{ b.aparelhos }}</td><td class="text-end">{{ pct(b.aparelhos) }}</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="card shadow-sm mb-3" aria-labelledby="t-versoes">
          <div class="card-header"><h2 id="t-versoes" class="h6 mb-0">Por versão e sistema</h2></div>
          <div class="table-responsive">
            <table class="table table-sm mb-0 align-middle" data-versoes>
              <thead><tr><th scope="col">Browser</th><th scope="col">Sistema</th><th scope="col">Notas</th><th scope="col" class="text-end">Aparelhos</th></tr></thead>
              <tbody>
                <tr v-for="(l, i) in r.linhas" :key="i">
                  <td>{{ nome(l) }}</td>
                  <td>{{ sistema(l) }}<span v-if="l.movel" class="text-body-secondary"> · telemóvel</span></td>
                  <td class="small">
                    <span v-if="l.comPolyfills" class="badge text-bg-warning me-1">funções a mais</span>
                    <span v-if="l.semGapFlex" class="badge text-bg-warning">sem gap</span>
                  </td>
                  <td class="text-end">{{ l.aparelhos }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </template>
  </EstadoPedido>
</template>
