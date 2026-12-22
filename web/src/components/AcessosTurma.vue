<script setup>
import { computed, ref } from 'vue';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { ESTADOS_ACESSO } from '@/util/acessoPortal.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import FolhasAcesso from '@/components/FolhasAcesso.vue';

// Acesso dos encarregados de uma turma ao portal: quem já entrou, quem tem a conta activa e ainda não entrou, e quem falta.
// «Folhas de acesso» imprime uma folha com QR por encarregado sem conta (reunião de pais).
const props = defineProps({ turma: { type: String, required: true } });
const estado = usePedido(() => recursoTurmas.acessosEncarregados(props.turma));
const accao = useAccao();
const folhas = ref(null);
const aberto = ref(false);
const resumo = ref('');

const totais = computed(() => estado.dados.value?.totais);
const total = computed(() => estado.dados.value?.alunos.length ?? 0);
const percentagem = computed(() => (total.value ? Math.round((100 * totais.value.activo) / total.value) : 0));
const faltam = computed(() => (totais.value ? totais.value.codigo + totais.value.semAcesso : 0));

async function imprimirFolhas() {
  resumo.value = '';
  const r = await accao.correr(() => recursoTurmas.activarAcessosEncarregados(props.turma));
  if (!r) return;
  const partes = [`${r.folhas.length} ${r.folhas.length === 1 ? 'folha' : 'folhas'} com a conta já activa`];
  if (r.jaActivos) partes.push(`${r.jaActivos} já ${r.jaActivos === 1 ? 'entrou' : 'entraram'} no portal`);
  if (r.semEncarregado) partes.push(`${r.semEncarregado} sem encarregado registado`);
  // Sem telemóvel, o utilizador cria-se na ficha do aluno («Criar utilizador»)
  if (r.numeroOcupado?.length) partes.push(`${r.numeroOcupado.length} com um número que já é de outra conta (corrigir a ficha: ${r.numeroOcupado.map((x) => x.aluno).join(', ')})`);
  if (r.semTelefone?.length) partes.push(`${r.semTelefone.length} sem telemóvel (criar o utilizador na ficha do aluno: ${r.semTelefone.map((x) => x.aluno).join(', ')})`);
  resumo.value = `${partes.join(' · ')}.`;
  if (r.folhas.length) await folhas.value.imprimir(r.folhas);
  estado.executar();
}

// Alunos: uma folha com o n.º de processo e a palavra-passe provisória para cada aluno que ainda não entrou
const resumoAlunos = ref('');
async function imprimirFolhasAlunos() {
  resumoAlunos.value = '';
  const r = await accao.correr(() => recursoTurmas.activarAcessosAlunos(props.turma));
  if (!r) return;
  const partes = [`${r.folhas.length} ${r.folhas.length === 1 ? 'folha' : 'folhas'} com a conta já activa`];
  if (r.jaActivos) partes.push(`${r.jaActivos} ${r.jaActivos === 1 ? 'aluno já entrou' : 'alunos já entraram'} no portal`);
  resumoAlunos.value = `${partes.join(' · ')}.`;
  if (r.folhas.length) await folhas.value.imprimir(r.folhas);
}
</script>

<template>
  <div class="card shadow-sm" data-acessos-turma>
    <div class="card-header">Encarregados no portal</div>
    <div class="card-body">
      <p v-if="estado.carregando.value && !totais" class="small text-body-secondary mb-0">A carregar…</p>
      <p v-else-if="estado.erro.value" class="small text-danger mb-0">{{ estado.erro.value.message }}</p>
      <template v-else-if="totais">
        <div class="d-flex align-items-baseline gap-2 mb-1">
          <strong class="fs-4">{{ totais.activo }}</strong><span class="text-body-secondary small">de {{ total }} já entraram no portal</span>
        </div>
        <div class="progress mb-2" role="progressbar" :aria-valuenow="percentagem" aria-valuemin="0" aria-valuemax="100"
             :aria-label="`${percentagem}% dos encarregados com acesso`" style="height: 0.5rem">
          <div class="progress-bar bg-success" :style="{ width: `${percentagem}%` }"></div>
        </div>
        <ul class="list-inline small mb-3">
          <li class="list-inline-item"><span class="ponto bg-warning"></span>{{ totais.codigo }} com a conta activa, ainda por entrar</li>
          <li class="list-inline-item"><span class="ponto bg-secondary-subtle border"></span>{{ totais.semAcesso }} sem acesso</li>
          <li v-if="totais.semEncarregado" class="list-inline-item text-danger">{{ totais.semEncarregado }} sem encarregado</li>
        </ul>
        <MensagemAccao :erro="accao.erro.value" />
        <p v-if="resumo" class="small alert alert-success py-1 px-2" role="status">{{ resumo }}</p>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value || !faltam" @click="imprimirFolhas">
            {{ accao.ocupado.value ? 'A preparar…' : 'Folhas de acesso dos encarregados' }}</button>
          <button type="button" class="btn btn-sm btn-link" :aria-expanded="aberto" @click="aberto = !aberto">
            {{ aberto ? 'Esconder a lista' : 'Ver por aluno' }}</button>
        </div>
        <p class="form-text mb-0">Uma folha com QR para cada encarregado que ainda não entrou, para entregar na reunião de pais. A conta fica logo activa; uma folha nova substitui a anterior.</p>
      </template>
    </div>
    <div class="card-body border-top" data-acessos-alunos>
      <div class="fw-semibold small mb-1">Alunos no portal</div>
      <p v-if="resumoAlunos" class="small alert alert-success py-1 px-2" role="status">{{ resumoAlunos }}</p>
      <button type="button" class="btn btn-sm btn-outline-primary" :disabled="accao.ocupado.value" @click="imprimirFolhasAlunos">
        Folhas de acesso dos alunos</button>
      <p class="form-text mb-0">Uma folha com QR para cada aluno que ainda não entrou. A conta fica logo activa: o aluno entra com o n.º de processo e a palavra-passe da folha.</p>
    </div>
    <ul v-if="aberto && estado.dados.value" class="list-group list-group-flush small">
      <li v-for="l in estado.dados.value.alunos" :key="l.alunoId" class="list-group-item d-flex justify-content-between gap-2">
        <span><span class="d-block">{{ l.aluno }}</span><span class="text-body-secondary">{{ l.encarregado ?? 'sem encarregado' }}</span></span>
        <span v-if="ESTADOS_ACESSO[l.estado]" class="badge align-self-center" :class="ESTADOS_ACESSO[l.estado].classe">{{ ESTADOS_ACESSO[l.estado].texto }}</span>
      </li>
    </ul>
    <FolhasAcesso ref="folhas" />
  </div>
</template>

<style scoped>
.ponto { display: inline-block; width: 0.6rem; height: 0.6rem; border-radius: 50%; margin-right: 0.3rem; }
</style>
