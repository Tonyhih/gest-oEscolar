<script setup>
import { computed, reactive, ref } from 'vue';
import { documentosAluno } from '@/api/recursos/alunos.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { dataHora, nota1 } from '@/util/formatar.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import {
  CICLOS, CICLOS_CURTOS, celulaPrevia, cicloSugerido, corpoFormacao, formacaoCompleta, formacaoVazia, textoDadoEmFalta, textoFalta,
} from '@/util/certificados.js';

// Termo de frequência e aproveitamento e certificados (modelos do MED) de um aluno
const props = defineProps({ aluno: { type: Object, required: true } });
const accao = useAccao();
const documentos = usePedido(() => documentosAluno.listar(props.aluno.id), { inicial: [] });

// ---------------------------------------------------------------- Termo
const anos = computed(() => [...new Map((props.aluno.matriculas ?? []).filter((m) => m.estado !== 'anulada')
  .map((m) => [m.anoLectivo, m])).values()]);
const anoTermo = ref(anos.value[0]?.anoLectivo ?? '');
const termo = () => accao.correr(() => documentosAluno.termoPdf(props.aluno.id,
  `termo-${props.aluno.numeroProcesso}.pdf`, { anoLectivo: anoTermo.value || undefined }));
// Termo de exame: um por disciplina com nota de exame no ano escolhido
const tipoExame = ref('nacional');
const chamadaExame = ref(1);
const dataExame = ref('');
const termoExame = () => accao.correr(() => documentosAluno.termoExamePdf(props.aluno.id,
  `termo-exame-${props.aluno.numeroProcesso}.pdf`,
  { anoLectivo: anoTermo.value || undefined, tipo: tipoExame.value, chamada: chamadaExame.value, data: dataExame.value || undefined }));

// ---------------------------------------------------------------- Declarações
const tipoDeclaracao = ref('frequencia');
const finalidade = ref('');
const escolaDestino = ref('');
const dataSaida = ref('');
// Com ano lectivo à escolha: as notas, a conclusão e a transferência (a frequência é sempre a do ano activo)
const comAno = computed(() => tipoDeclaracao.value !== 'frequencia');
const anoDeclaracao = ref(anos.value[0]?.anoLectivo ?? '');
async function emitirDeclaracao() {
  const transferencia = tipoDeclaracao.value === 'transferencia';
  const corpo = { tipo: tipoDeclaracao.value, finalidade: finalidade.value || undefined,
                  anoLectivo: comAno.value ? anoDeclaracao.value || undefined : undefined,
                  escolaDestino: transferencia ? escolaDestino.value.trim() || undefined : undefined,
                  dataSaida: transferencia ? dataSaida.value || undefined : undefined };
  const doc = await accao.correr(() => documentosAluno.emitirDeclaracao(props.aluno.id, corpo), 'Declaração emitida.');
  if (doc) {
    await documentosAluno.documentoPdf(doc.id, `declaracao-${tipoDeclaracao.value}-${doc.numeroTexto.replace('/', '-')}.pdf`);
    finalidade.value = '';
    documentos.executar();
  }
}
const NOMES_DOC = {
  certificado: 'Certificado', declaracao_frequencia: 'Declaração de frequência', declaracao_notas: 'Declaração com notas',
  declaracao_conclusao: 'Declaração de conclusão', declaracao_transferencia: 'Declaração de transferência',
};

// ---------------------------------------------------------------- Certificado
const ciclo = ref(cicloSugerido(props.aluno.matriculas));
const previa = ref(null);
const livroRegisto = ref('');
const folhaRegisto = ref('');
// Linhas da prévia, com as linhas de grupo dos componentes de formação (II Ciclo)
const linhasPrevia = computed(() => {
  const p = previa.value;
  if (!p) return [];
  const linhas = [];
  let grupo;
  for (const d of p.disciplinas) {
    if (p.componentes && p.disciplinas.some((x) => x.componente) && d.componente !== grupo) {
      grupo = d.componente;
      linhas.push({ grupo: p.componentes.find((c) => c.chave === grupo)?.nome ?? 'Outras disciplinas' });
    }
    linhas.push(d);
  }
  return linhas;
});
const conferidoPor = ref('');
// Formação contínua: os módulos, as horas e as classificações escritos aqui
const formacao = reactive(formacaoVazia());
const eFormacao = computed(() => ciclo.value === 'formacao_continua');
const podeEmitir = computed(() => (eFormacao.value
  ? previa.value?.dadosEmFalta.length === 0 && formacaoCompleta(formacao) : previa.value?.completo));
async function verificar() {
  previa.value = await accao.correr(() => documentosAluno.previaCertificado(props.aluno.id, { ciclo: ciclo.value }));
}
async function emitir(rascunho) {
  if (!rascunho && !confirm('Emitir o certificado com o número seguinte? Um certificado emitido não se pode apagar.')) return;
  const corpo = { ciclo: ciclo.value, rascunho, livroRegisto: livroRegisto.value || undefined, folhaRegisto: folhaRegisto.value || undefined,
                  conferidoPor: conferidoPor.value || undefined, formacao: eFormacao.value ? corpoFormacao(formacao) : undefined };
  const doc = await accao.correr(() => documentosAluno.emitirCertificado(props.aluno.id, corpo),
    rascunho ? 'Rascunho gerado.' : 'Certificado emitido.');
  if (doc) {
    await documentosAluno.documentoPdf(doc.id, `certificado-${doc.numeroTexto.replace('/', '-')}.pdf`);
    documentos.executar();
  }
}
const reimprimir = (d) => accao.correr(() => documentosAluno.documentoPdf(d.id,
  `${d.tipo === 'certificado' ? 'certificado' : d.tipo.replace('_', '-')}-${d.numeroTexto.replace('/', '-')}.pdf`));
</script>

<template>
  <div class="card shadow-sm mt-3">
    <div class="card-header">Documentos</div>
    <div class="card-body">
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

      <h3 class="h6">Termo de frequência e aproveitamento</h3>
      <div class="d-flex flex-wrap gap-2 align-items-end mb-4">
        <div><label class="form-label small mb-0" for="t-ano">Ano lectivo</label>
          <select id="t-ano" v-model="anoTermo" class="form-select form-select-sm" :disabled="!anos.length">
            <option v-for="m in anos" :key="m.anoLectivo" :value="m.anoLectivo">{{ m.anoLectivoDesignacao }} · {{ m.turmaDesignacao }}</option>
          </select></div>
        <button type="button" class="btn btn-sm btn-outline-primary" :disabled="!anos.length || accao.ocupado.value" @click="termo">Descarregar PDF</button>
        <span v-if="!anos.length" class="small text-body-secondary">O aluno ainda não tem matrículas.</span>
      </div>
      <div class="d-flex flex-wrap gap-2 align-items-end mb-4">
        <div><label class="form-label small mb-0" for="te-tipo">Termo de exame</label>
          <select id="te-tipo" v-model="tipoExame" class="form-select form-select-sm">
            <option value="nacional">Exame nacional</option><option value="recurso">Exame de recurso</option><option value="extraordinario">Exame extraordinário</option>
          </select></div>
        <div><label class="form-label small mb-0" for="te-chamada">Chamada</label>
          <select id="te-chamada" v-model.number="chamadaExame" class="form-select form-select-sm"><option :value="1">1.ª</option><option :value="2">2.ª</option></select></div>
        <div><label class="form-label small mb-0" for="te-data">Data do exame</label>
          <input id="te-data" v-model="dataExame" type="date" class="form-control form-control-sm" /></div>
        <button type="button" class="btn btn-sm btn-outline-primary" :disabled="!anos.length || accao.ocupado.value" @click="termoExame">Descarregar termo de exame</button>
      </div>

      <h3 class="h6">Declaração</h3>
      <div class="row g-2 align-items-end mb-4">
        <div class="col-12 col-md-3"><label class="form-label small mb-0" for="dc-tipo">Tipo</label>
          <select id="dc-tipo" v-model="tipoDeclaracao" class="form-select form-select-sm">
            <option value="frequencia">De frequência</option><option value="notas">Com notas publicadas</option>
            <option value="conclusao">De conclusão da classe</option><option value="transferencia">De transferência</option>
          </select></div>
        <div v-if="comAno" class="col-12 col-md-3"><label class="form-label small mb-0" for="dc-ano">Ano lectivo</label>
          <select id="dc-ano" v-model="anoDeclaracao" class="form-select form-select-sm">
            <option v-for="m in anos" :key="m.anoLectivo" :value="m.anoLectivo">{{ m.anoLectivoDesignacao }} · {{ m.turmaDesignacao }}</option>
          </select></div>
        <template v-if="tipoDeclaracao === 'transferencia'">
          <div class="col-12 col-md-4"><label class="form-label small mb-0" for="dc-dest">Pediu transferência para</label>
            <input id="dc-dest" v-model="escolaDestino" class="form-control form-control-sm" maxlength="200" placeholder="Nome da escola de destino" /></div>
          <div class="col-6 col-md-2"><label class="form-label small mb-0" for="dc-saida">Frequentou até</label>
            <input id="dc-saida" v-model="dataSaida" type="date" class="form-control form-control-sm" /></div>
        </template>
        <div class="col-12 col-md-4"><label class="form-label small mb-0" for="dc-fin">Destina-se a (opcional)</label>
          <input id="dc-fin" v-model="finalidade" class="form-control form-control-sm" placeholder="Ex.: efeitos de abono de família" /></div>
        <div class="col-12 col-md-2"><button type="button" class="btn btn-sm btn-outline-primary w-100" :disabled="!anos.length || accao.ocupado.value" @click="emitirDeclaracao">Emitir (PDF)</button></div>
      </div>

      <h3 class="h6">Certificado</h3>
      <div class="d-flex flex-wrap gap-2 align-items-end">
        <div><label class="form-label small mb-0" for="c-ciclo">Ciclo concluído</label>
          <select id="c-ciclo" v-model="ciclo" class="form-select form-select-sm" @change="previa = null">
            <option v-for="(t, k) in CICLOS" :key="k" :value="k">{{ t }}</option>
          </select></div>
        <button type="button" class="btn btn-sm btn-outline-primary" :disabled="accao.ocupado.value" @click="verificar">Verificar dados</button>
      </div>

      <template v-if="previa">
        <div v-if="eFormacao" class="border rounded p-2 mt-2 mb-2">
          <p class="small text-body-secondary mb-2">Escreva o curso, as horas e os módulos com a classificação de cada um (0 a 20). A média final é a média dos módulos.</p>
          <div class="row g-2">
            <div class="col-12 col-md-6"><label class="form-label small mb-0" for="f-curso">Formação em</label>
              <input id="f-curso" v-model="formacao.curso" class="form-control form-control-sm" placeholder="Ex.: Agregação Pedagógica em Ensino da Matemática" /></div>
            <div class="col-6 col-md-2"><label class="form-label small mb-0" for="f-data">Concluída em</label>
              <input id="f-data" v-model="formacao.dataConclusao" type="date" class="form-control form-control-sm" /></div>
            <div class="col-3 col-md-2"><label class="form-label small mb-0" for="f-horas">Horas</label>
              <input id="f-horas" v-model="formacao.horas" type="number" min="1" class="form-control form-control-sm" /></div>
            <div class="col-3 col-md-2"><label class="form-label small mb-0" for="f-cred">Créditos</label>
              <input id="f-cred" v-model="formacao.creditos" type="number" min="0" step="0.5" class="form-control form-control-sm" /></div>
            <div class="col-12 col-md-4"><label class="form-label small mb-0" for="f-coord">Coordenador(a) Pedagógico(a)</label>
              <input id="f-coord" v-model="formacao.coordenador" class="form-control form-control-sm" /></div>
            <div class="col-8 col-md-4"><label class="form-label small mb-0" for="f-form">Formador(a)</label>
              <input id="f-form" v-model="formacao.formador" class="form-control form-control-sm" /></div>
            <div class="col-4 col-md-2"><label class="form-label small mb-0" for="f-cert">Certidão de aptidão n.º</label>
              <input id="f-cert" v-model="formacao.certidaoFormador" class="form-control form-control-sm" /></div>
            <div class="col-6 col-md-2"><label class="form-label small mb-0" for="f-accao">Acção formativa n.º</label>
              <input id="f-accao" v-model="formacao.accaoFormativa" class="form-control form-control-sm" /></div>
          </div>
          <table class="table table-sm small mt-2 mb-1">
            <thead><tr><th>Módulo</th><th>Modalidade</th><th>Classificação</th><th><span class="visually-hidden">Tirar</span></th></tr></thead>
            <tbody>
              <tr v-for="(m, i) in formacao.modulos" :key="i">
                <td><input v-model="m.nome" class="form-control form-control-sm" :aria-label="`Módulo ${i + 1}`" /></td>
                <td><input v-model="m.modalidade" class="form-control form-control-sm" :aria-label="`Modalidade do módulo ${i + 1}`" /></td>
                <td style="width: 7rem"><input v-model="m.classificacao" type="number" min="0" max="20" class="form-control form-control-sm" :aria-label="`Classificação do módulo ${i + 1}`" /></td>
                <td style="width: 3rem"><button type="button" class="btn btn-sm btn-outline-danger" :disabled="formacao.modulos.length === 1"
                                                :aria-label="`Tirar o módulo ${i + 1}`" @click="formacao.modulos.splice(i, 1)">×</button></td>
              </tr>
            </tbody>
          </table>
          <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="formacao.modulos.length >= 40"
                  @click="formacao.modulos.push({ nome: '', modalidade: 'Presencial', classificacao: '' })">Mais um módulo</button>
        </div>
        <template v-if="eFormacao">
          <div v-if="previa.dadosEmFalta.length" class="alert alert-warning small mt-2 mb-2" role="status">
            <strong>Ainda não se pode emitir:</strong>
            <ul class="mb-0"><li v-for="f in previa.dadosEmFalta" :key="f">{{ textoDadoEmFalta(f) }} (edite os dados do aluno acima).</li></ul>
          </div>
        </template>
        <div v-else-if="!previa.completo" class="alert alert-warning small mt-2 mb-2" role="status">
          <strong>Ainda não se pode emitir:</strong>
          <ul class="mb-0">
            <li v-for="f in previa.emFalta" :key="f">{{ textoFalta(f) }}</li>
            <li v-for="f in previa.dadosEmFalta" :key="f">{{ textoDadoEmFalta(f) }} (edite os dados do aluno acima).</li>
          </ul>
          Pode gerar um <strong>rascunho</strong> para conferir, sem número e sem valor legal.
        </div>
        <div v-else class="alert alert-success small mt-2 mb-2" role="status">
          Tudo pronto. Média final: <strong>{{ typeof previa.mediaGeral === 'number' ? nota1(previa.mediaGeral) : previa.mediaGeral }}</strong> valores · concluiu em {{ previa.anoConclusao }}<template v-if="previa.curso"> · {{ previa.curso.nome }}</template>.
        </div>
        <div v-if="previa.disciplinas.length || previa.tecnico" class="table-responsive">
          <table class="table table-sm table-bordered text-center small mb-2">
            <thead><tr><th class="text-start">Disciplina</th><th v-for="c in previa.classes" :key="c.codigo">{{ c.codigo }}.ª<br /><span class="fw-normal">{{ c.ano ?? '—' }}<template v-if="c.origem === 'historico'"> (histórico)</template></span></th><th>Média</th></tr></thead>
            <tbody>
              <template v-for="(d, li) in linhasPrevia" :key="d.id ?? `g${li}`">
                <tr v-if="d.grupo" class="table-light"><th :colspan="previa.classes.length + 2" class="text-start">{{ d.grupo }}</th></tr>
                <tr v-else>
                  <td class="text-start">{{ d.nome }}</td><td v-for="(n, i) in d.notas" :key="i">{{ celulaPrevia(d, i) }}</td>
                  <td class="fw-semibold">{{ d.naoFrequentada ? '—' : d.media ?? '…' }}</td>
                </tr>
              </template>
            </tbody>
            <tfoot v-if="previa.tecnico" class="fw-semibold">
              <template v-if="previa.tecnico.formula === '2pc_pap'">
                <tr><td class="text-start" :colspan="previa.classes.length + 1">Média por Plano Curricular (PC)</td><td>{{ previa.tecnico.ma ?? '…' }}</td></tr>
                <tr><td class="text-start" :colspan="previa.classes.length + 1">Prova de Aptidão Profissional (PAP: nota do TFC)</td><td>{{ previa.tecnico.pap ?? '…' }}</td></tr>
                <tr><td class="text-start" :colspan="previa.classes.length + 1">Classificação Final por Curso = (2 × PC + PAP) / 3</td><td>{{ previa.tecnico.cfc ?? '…' }}</td></tr>
              </template>
              <template v-else>
                <tr><td class="text-start" :colspan="previa.classes.length + 1">Média Anual (MA)</td><td>{{ previa.tecnico.ma ?? '…' }}</td></tr>
                <tr><td class="text-start" :colspan="previa.classes.length + 1">Prova de Aptidão Profissional (PAP: nota do TFC)</td><td>{{ previa.tecnico.pap ?? '…' }}</td></tr>
                <tr><td class="text-start" :colspan="previa.classes.length + 1">Nota do Estágio Curricular (NEC)</td><td>{{ previa.tecnico.nec ?? '…' }}</td></tr>
                <tr><td class="text-start" :colspan="previa.classes.length + 1">Classificação Final do Curso = (4×MA + PAP + NEC) / 6</td><td>{{ previa.tecnico.cfc ?? '…' }}</td></tr>
              </template>
            </tfoot>
          </table>
        </div>
        <div class="row g-2 align-items-end">
          <div class="col-6 col-md-3"><label class="form-label small mb-0" for="c-livro">{{ ciclo === 'ii_ciclo_tecnico' ? 'Livro de termos n.º' : 'Livro de registo n.º' }}</label><input id="c-livro" v-model="livroRegisto" class="form-control form-control-sm" /></div>
          <div class="col-6 col-md-2"><label class="form-label small mb-0" for="c-folha">Folha</label><input id="c-folha" v-model="folhaRegisto" class="form-control form-control-sm" /></div>
          <div v-if="!eFormacao" class="col-12 col-md-3"><label class="form-label small mb-0" for="c-conf">Conferido por</label><input id="c-conf" v-model="conferidoPor" class="form-control form-control-sm" /></div>
          <div class="col-12 col-md-4 d-flex gap-2 flex-wrap">
            <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="accao.ocupado.value" @click="emitir(true)">Rascunho (PDF)</button>
            <button type="button" class="btn btn-sm btn-primary" :disabled="!podeEmitir || accao.ocupado.value" @click="emitir(false)">Emitir certificado</button>
          </div>
        </div>
      </template>

      <template v-if="documentos.dados.value.length">
        <h3 class="h6 mt-4">Emitidos</h3>
        <ul class="list-group">
          <li v-for="d in documentos.dados.value" :key="d.id" class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2">
            <span>
              <strong>{{ NOMES_DOC[d.tipo] }} {{ d.rascunho ? '(rascunho)' : `n.º ${d.numeroTexto}` }}</strong>
              <span class="small text-body-secondary"><template v-if="d.ciclo"> · {{ CICLOS_CURTOS[d.ciclo] }}</template> · {{ dataHora(d.emitidoEm) }} · {{ d.emitidoPor }}<template v-if="d.codigoVerificacao"> · código {{ d.codigoVerificacao }}</template></span>
            </span>
            <button type="button" class="btn btn-sm btn-outline-primary" @click="reimprimir(d)">PDF</button>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>
