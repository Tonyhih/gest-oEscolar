<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { ErroFicheiro, aplicarMiniPauta, lerFicheiroTurmaInteira, modeloTurmaInteira, nomeModeloTurma } from '@/util/miniPautaExcel.js';
import { colunasDoTrimestre, corpoGravacao, disciplinaDaFolha, linhasComTexto, notasInvalidas } from '@/util/excelTurma.js';
import { MOTIVOS_COMUNS, guardarMotivo, lerMotivo, motivoValido } from '@/util/motivoSessao.js';
import { PESOS_AC } from '@/util/avaliacao.js';

// Excel da turma inteira (Acesso mestre, director): um ficheiro com uma folha por disciplina, para preencher
// fora da aplicação e gravar todas as disciplinas de uma vez. Cada disciplina grava-se como na sua grelha
// (PUT das notas), com o motivo da sessão quando o trimestre está fechado ou publicado: tudo fica na auditoria.
const props = defineProps({
  turma: { type: Object, required: true },
  disciplinas: { type: Array, required: true },
});
const auth = useAutenticacao();
const trimestre = ref(1);
const estado = ref({ ocupado: false, erro: '', resumo: '' });
const plano = ref([]); // [{ disciplina, linhas, corpo, notas, alunos, bloqueado }]
const ignoradas = ref([]);
const justificacao = ref(lerMotivo());
watch(justificacao, guardarMotivo);
watch(trimestre, () => { plano.value = []; ignoradas.value = []; estado.value = { ocupado: false, erro: '', resumo: '' }; });

const av = computed(() => props.turma.avaliacao ?? {});
const regras = computed(() => colunasDoTrimestre(av.value, trimestre.value));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const grelhaDe = (d) => api.get(`/turmas/${props.turma.id}/disciplinas/${d.id}/notas`, { trimestre: trimestre.value });

async function descarregar() {
  estado.value = { ocupado: true, erro: '', resumo: '' };
  try {
    const { colunas, semProvas } = regras.value;
    const folhas = [];
    for (const d of props.disciplinas) {
      folhas.push({
        sigla: d.sigla, disciplina: d.nome, turma: props.turma.designacao, trimestre: trimestre.value,
        escola: auth.utilizador?.escola?.nome, colunas, linhas: linhasComTexto(await grelhaDe(d), colunas),
        escala: av.value.escalaMaxima ?? 20, minima: av.value.notaMinimaAprovacao ?? 10, pesos: av.value.pesosAc ?? PESOS_AC,
        soMac: semProvas, tecnico: Boolean(av.value.tecnico),
        depois: 'Depois, no «Acesso mestre», ligue-o, abra a turma e use «Carregar o Excel da turma».',
      });
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([modeloTurmaInteira(folhas)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = nomeModeloTurma(props.turma.designacao, trimestre.value);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    estado.value = { ocupado: false, erro: '', resumo: '' };
  } catch (e) {
    estado.value = { ocupado: false, erro: e.message, resumo: '' };
  }
}

async function carregar(e) {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  estado.value = { ocupado: true, erro: '', resumo: '' };
  plano.value = [];
  ignoradas.value = [];
  try {
    const { colunas, semProvas } = regras.value;
    const novo = [];
    const fora = [];
    for (const { folha, dados } of await lerFicheiroTurmaInteira(f)) {
      const d = disciplinaDaFolha(folha, dados.meta, props.disciplinas);
      if (!d) { fora.push(`${folha} (disciplina desconhecida)`); continue; }
      if (dados.meta.trimestre && dados.meta.trimestre !== trimestre.value) { fora.push(`${d.sigla} (é do ${dados.meta.trimestre}.º trimestre)`); continue; }
      if (dados.meta.turma && dados.meta.turma.trim() !== props.turma.designacao.trim()) { fora.push(`${d.sigla} (é da turma ${dados.meta.turma})`); continue; }
      const grelha = await grelhaDe(d);
      const linhas = linhasComTexto(grelha, colunas);
      const r = aplicarMiniPauta(dados, linhas, colunas, () => true);
      if (!r.notas) continue;
      if (notasInvalidas(linhas, colunas, av.value.escalaMaxima ?? 20)) { fora.push(`${d.sigla} (há notas fora da escala ou que não são números)`); continue; }
      const bloqueado = Boolean(grelha[0]?.publicada) || grelha[0]?.aberto === false;
      novo.push({ disciplina: d, linhas, corpo: corpoGravacao(linhas, colunas, semProvas), notas: r.notas, alunos: r.alunos, bloqueado,
                  naoEncontrados: r.naoEncontrados.length });
    }
    plano.value = novo;
    ignoradas.value = fora;
    if (!novo.length && !fora.length) throw new ErroFicheiro('O ficheiro não traz notas novas: as grelhas já têm estas notas.');
    estado.value = { ocupado: false, erro: '', resumo: novo.length ? `Pronto a gravar: ${plural(novo.length, 'disciplina', 'disciplinas')}.` : '' };
  } catch (err) {
    estado.value = { ocupado: false, erro: err instanceof ErroFicheiro ? err.message : `Não foi possível ler o ficheiro: ${err.message}`, resumo: '' };
  }
}

const precisaMotivo = computed(() => plano.value.some((p) => p.bloqueado));
async function gravarTudo() {
  estado.value = { ocupado: true, erro: '', resumo: '' };
  const gravadas = [];
  const falharam = [];
  for (const p of plano.value) {
    try {
      await api.put(`/turmas/${props.turma.id}/disciplinas/${p.disciplina.id}/notas`, p.corpo,
        { trimestre: trimestre.value, justificacao: p.bloqueado ? justificacao.value.trim() : undefined }, { fila: false });
      gravadas.push(p.disciplina.sigla);
    } catch (e) { falharam.push(`${p.disciplina.sigla} (${e.message})`); }
  }
  plano.value = plano.value.filter((p) => !gravadas.includes(p.disciplina.sigla));
  estado.value = {
    ocupado: false,
    resumo: gravadas.length ? `Notas gravadas em ${plural(gravadas.length, 'disciplina', 'disciplinas')} (${gravadas.join(', ')}) e registadas na auditoria.` : '',
    erro: falharam.length ? `Não foi possível gravar: ${falharam.join('; ')}.` : '',
  };
}
</script>

<template>
  <section class="excel-turma mt-3 p-2 rounded border" :aria-label="`Excel da turma ${turma.designacao}`" data-excel-turma>
    <div class="d-flex flex-wrap align-items-center gap-2">
      <strong class="small me-auto">Excel da turma inteira (uma folha por disciplina)</strong>
      <label class="visually-hidden" :for="`et-tri-${turma.id}`">Trimestre</label>
      <select :id="`et-tri-${turma.id}`" v-model.number="trimestre" class="form-select form-select-sm w-auto">
        <option v-for="n in [1, 2, 3]" :key="n" :value="n">{{ n }}.º trimestre</option>
      </select>
      <button type="button" class="btn btn-sm btn-outline-primary" :disabled="estado.ocupado || !disciplinas.length" @click="descarregar">Descarregar modelo da turma</button>
      <label class="btn btn-sm btn-outline-primary mb-0" :class="{ disabled: estado.ocupado }">
        Carregar o Excel da turma
        <input type="file" class="visually-hidden" accept=".xlsx" :disabled="estado.ocupado" aria-label="Ficheiro Excel da turma inteira" @change="carregar" />
      </label>
    </div>
    <p v-if="estado.ocupado" class="small text-body-secondary mb-0 mt-2">A trabalhar…</p>
    <p v-if="estado.erro" class="small text-danger mb-0 mt-2" role="alert">{{ estado.erro }}</p>
    <p v-if="estado.resumo" class="small text-success mb-0 mt-2" role="status">{{ estado.resumo }}</p>
    <template v-if="plano.length">
      <ul class="small mb-2 mt-2">
        <li v-for="p in plano" :key="p.disciplina.id">
          <strong>{{ p.disciplina.sigla }}</strong>: {{ plural(p.notas, 'nota', 'notas') }} de {{ plural(p.alunos, 'aluno', 'alunos') }}
          <template v-if="p.bloqueado"> · trimestre {{ p.linhas[0]?.publicada ? 'publicado' : 'fechado' }}</template>
          <template v-if="p.naoEncontrados"> · {{ plural(p.naoEncontrados, 'aluno do ficheiro não está', 'alunos do ficheiro não estão') }} na turma</template>
        </li>
      </ul>
      <div v-if="precisaMotivo" class="mb-2">
        <label class="form-label small fw-semibold mb-1" :for="`et-mot-${turma.id}`">Motivo das alterações desta sessão</label>
        <div class="d-flex flex-wrap gap-2">
          <select class="form-select form-select-sm w-auto" aria-label="Motivo mais comum" :value="MOTIVOS_COMUNS.includes(justificacao) ? justificacao : ''"
                  @change="$event.target.value && (justificacao = $event.target.value)">
            <option value="">Escolher um motivo…</option>
            <option v-for="m in MOTIVOS_COMUNS" :key="m" :value="m">{{ m }}</option>
          </select>
          <input :id="`et-mot-${turma.id}`" v-model="justificacao" class="form-control form-control-sm flex-grow-1 w-auto" maxlength="500" placeholder="Ou escreva o motivo" />
        </div>
      </div>
      <button type="button" class="btn btn-sm btn-primary" :disabled="estado.ocupado || (precisaMotivo && !motivoValido(justificacao))" @click="gravarTudo">
        Gravar {{ plano.length === 1 ? 'a disciplina' : `as ${plano.length} disciplinas` }}</button>
    </template>
    <p v-if="ignoradas.length" class="small text-body-secondary mb-0 mt-2">Ficaram de fora: {{ ignoradas.join('; ') }}.</p>
    <p class="small text-body-secondary mb-0 mt-1">A prova final (exame) não vai no Excel da turma: lança-se na grelha da disciplina.</p>
  </section>
</template>

<style scoped>
.excel-turma { background: var(--bs-tertiary-bg); }
</style>
