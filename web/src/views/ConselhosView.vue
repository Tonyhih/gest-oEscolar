<script setup>
import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { conselho as recursoConselho } from '@/api/recursos/conselho.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { data as dataCurta } from '@/util/formatar.js';
import { ESTADOS_CONSELHO } from '@/util/conselho.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { vRotulos } from '@/directivas/rotulos.js';

// «Conselho de notas» no menu. O director de turma vê as turmas que dirige (com uma só, abre-a logo); a direcção
// pedagógica vê todas e liberta o acesso do director de turma para o dia do conselho.
const router = useRouter();
const accao = useAccao();
const lista = usePedido(() => recursoConselho.listar());
const r = computed(() => lista.dados.value);
const turmas = computed(() => r.value?.turmas ?? []);
const direccao = computed(() => Boolean(r.value?.podeLibertar));

watch(r, (v) => {
  if (v && !v.podeLibertar && v.turmas.length === 1) router.replace({ name: 'conselho', params: { id: v.turmas[0].id } });
});

const acesso = (t) => {
  if (t.estado === 'fechado') return 'Terminado';
  if (t.acessoMestre.activo) return 'Libertado hoje';
  if (t.acessoMestre.dia && t.acessoMestre.dia > r.value.hoje) return `Libertado para ${dataCurta(t.acessoMestre.dia)}`;
  return 'Por libertar';
};
const podeLibertarHoje = (t) => direccao.value && t.estado !== 'fechado' && t.terceiroTrimestrePublicado && !t.acessoMestre.activo;
async function libertar(t) {
  if (!confirm(`Libertar hoje o acesso de ${t.directorTurma ?? 'director de turma'} às notas da turma ${t.designacao}?`)) return;
  const ok = await accao.correr(() => recursoConselho.libertar(t.id, {}), `Acesso libertado hoje na turma ${t.designacao}.`);
  if (ok) lista.executar();
}
</script>

<template>
  <h1 class="h4 mb-1">Conselho de notas</h1>
  <p class="text-body-secondary">{{ direccao ? 'Abra uma turma ou liberte o acesso do director de turma no dia do conselho.' : 'Escolha a turma.' }}</p>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <EstadoPedido :carregando="lista.carregando.value && !r" :erro="lista.erro.value" :vazio="turmas.length === 0"
                texto-vazio="Não há turmas com conselho de notas no ano lectivo activo." @repetir="lista.executar()">
    <div v-rotulos class="table-responsive tabela-cartoes card shadow-sm">
      <table class="table mb-0 align-middle">
        <thead><tr><th>Turma</th><th>Director de turma</th><th>Conselho</th><th>Acesso mestre</th><th>Votos</th><th><span class="visually-hidden">Abrir</span></th></tr></thead>
        <tbody>
          <tr v-for="t in turmas" :key="t.id">
            <td class="fw-semibold">{{ t.designacao }}</td>
            <td>{{ t.directorTurma ?? 'Sem director de turma' }}</td>
            <td><span class="badge" :class="ESTADOS_CONSELHO[t.estado].classe">{{ ESTADOS_CONSELHO[t.estado].texto }}</span>
              <span v-if="t.data" class="small text-body-secondary ms-1">{{ dataCurta(t.data) }}</span></td>
            <td>{{ t.terceiroTrimestrePublicado ? acesso(t) : 'Falta publicar o 3.º trimestre' }}</td>
            <td>{{ t.votos }}</td>
            <td class="text-end">
              <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'conselho', params: { id: t.id } }"
                          :aria-label="`Abrir o conselho da turma ${t.designacao}`">Abrir</RouterLink>
              <button v-if="podeLibertarHoje(t)" type="button" class="btn btn-sm btn-primary ms-1" :disabled="accao.ocupado.value" @click="libertar(t)">Libertar hoje</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </EstadoPedido>
</template>
