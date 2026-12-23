<script setup>
import { reactive } from 'vue';
import { plataforma as recursoPlataforma } from '@/api/recursos/plataforma.js';
import { usePedido } from '@/composables/usePedido.js';
import { dataHora } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import { ACCOES, ENTIDADES_PLATAFORMA, nomeEntidade, resumir } from '@/util/auditoria.js';
import { vRotulos } from '@/directivas/rotulos.js';

// Auditoria do administrador da plataforma: tudo o que os administradores fizeram, em todas as escolas.
// O que foi feito numa escola também está na auditoria dessa escola, para o director ver.
const props = defineProps({ escolas: { type: Array, default: () => [] } });
const filtro = reactive({ escola: '', entidade: '', de: '', ate: '', pagina: 1 });
const { dados, carregando, erro, executar } = usePedido(
  () => recursoPlataforma.auditoria({ escola: filtro.escola || undefined, entidade: filtro.entidade || undefined,
    de: filtro.de || undefined, ate: filtro.ate || undefined, pagina: filtro.pagina, limite: 25 }),
  { inicial: { dados: [], total: 0, limite: 25, pagina: 1 } });
function filtrar() { filtro.pagina = 1; executar(); }
function irPara(p) { filtro.pagina = p; executar(); }
</script>

<template>
  <p class="small text-body-secondary">Tudo o que a administração da plataforma fez. O que diz respeito a uma escola (palavra-passe do director, preço por aluno, notas de cobrança, pago ou não pago) aparece também na auditoria dessa escola, para o director.</p>
  <form class="row g-2 mb-3 align-items-end" @submit.prevent="filtrar">
    <div class="col-12 col-md-3"><label class="form-label small" for="ap-escola">Escola</label>
      <select id="ap-escola" v-model="filtro.escola" class="form-select form-select-sm">
        <option value="">Todas</option><option v-for="e in props.escolas" :key="e.id" :value="e.id">{{ e.nome }}</option>
      </select></div>
    <div class="col-12 col-md-3"><label class="form-label small" for="ap-ent">Tipo</label>
      <select id="ap-ent" v-model="filtro.entidade" class="form-select form-select-sm">
        <option value="">Todos</option><option v-for="(t, k) in ENTIDADES_PLATAFORMA" :key="k" :value="k">{{ t }}</option>
      </select></div>
    <div class="col-6 col-md-2"><label class="form-label small" for="ap-de">De</label><input id="ap-de" v-model="filtro.de" type="date" class="form-control form-control-sm" /></div>
    <div class="col-6 col-md-2"><label class="form-label small" for="ap-ate">Até</label><input id="ap-ate" v-model="filtro.ate" type="date" class="form-control form-control-sm" /></div>
    <div class="col-12 col-md-2"><button type="submit" class="btn btn-sm btn-primary w-100">Filtrar</button></div>
  </form>
  <EstadoPedido :carregando="carregando" :erro="erro" :vazio="dados.dados.length === 0" texto-vazio="Sem registos para estes filtros." @repetir="executar()">
    <div v-rotulos class="table-responsive tabela-cartoes card shadow-sm">
      <table class="table table-sm mb-0 align-middle">
        <thead><tr><th>Data</th><th>Quem</th><th>Escola</th><th>O quê</th><th>Detalhes</th></tr></thead>
        <tbody>
          <tr v-for="r in dados.dados" :key="r.id">
            <td class="text-nowrap small">{{ dataHora(r.data) }}</td>
            <td class="small">{{ r.utilizador }}</td>
            <td class="small">{{ r.escola ?? 'Plataforma' }}</td>
            <td class="small">{{ ACCOES[r.accao] ?? r.accao }} <span class="text-body-secondary">({{ nomeEntidade(r.entidade) }})</span></td>
            <td class="small">
              <div v-if="r.justificacao"><strong>Justificação:</strong> {{ r.justificacao }}</div>
              <div v-if="r.antes" class="text-body-secondary font-monospace text-break">antes: {{ resumir(r.antes) }}</div>
              <div v-if="r.depois" class="text-body-secondary font-monospace text-break">depois: {{ resumir(r.depois) }}</div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <nav v-if="dados.total > dados.limite" class="mt-2" aria-label="Páginas">
      <ul class="pagination pagination-sm">
        <li class="page-item" :class="{ disabled: dados.pagina === 1 }"><button type="button" class="page-link" @click="irPara(dados.pagina - 1)">Anterior</button></li>
        <li class="page-item disabled"><span class="page-link">{{ dados.pagina }} / {{ Math.ceil(dados.total / dados.limite) }}</span></li>
        <li class="page-item" :class="{ disabled: dados.pagina * dados.limite >= dados.total }"><button type="button" class="page-link" @click="irPara(dados.pagina + 1)">Seguinte</button></li>
      </ul>
    </nav>
  </EstadoPedido>
</template>
