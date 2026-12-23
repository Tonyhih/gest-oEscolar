<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { encarregados as recursoEncarregados, matriculas as recursoMatriculas } from '@/api/recursos/alunos.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { data as fData } from '@/util/formatar.js';
import { lerLista } from '@/util/importacao.js';
import { ACEITES, ErroFicheiro, lerFicheiroLista, modeloCsv } from '@/util/ficheiroLista.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import RegistosPorEnviar from '@/components/RegistosPorEnviar.vue';
import CartaoAcesso from '@/components/CartaoAcesso.vue';
import { vRotulos } from '@/directivas/rotulos.js';

const auth = useAutenticacao();
const ehSecretaria = computed(() => auth.temPerfil('secretaria', 'subdirector_administrativo'));
const separadores = computed(() => [
  ...(ehSecretaria.value ? [{ id: 'nova', texto: 'Nova matrícula' }, { id: 'importar', texto: 'Importar lista' }] : []),
  { id: 'lista', texto: 'Matrículas do ano' },
]);
const activo = ref(separadores.value[0].id);
const accao = useAccao();

// Turmas do ano lectivo activo, com as vagas
const turmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });
const vagas = (t) => t.capacidade - t.totalAlunos;
const rotuloTurma = (t) => `${t.designacao} · ${vagas(t) > 0 ? `${vagas(t)} ${vagas(t) === 1 ? 'vaga' : 'vagas'}` : 'cheia'}`;

// ---------------------------------------------------------------- Nova matrícula
const fichaVazia = () => ({
  aluno: { nome: '', dataNascimento: '', sexo: 'F', telefone: '', morada: '', naturalidade: '' },
  comEncarregado: true,
  encarregado: { nome: '', telefone: '', parentesco: 'Mãe' },
  // O acesso ao portal nasce com a matrícula: a conta do encarregado fica logo activa (folha com QR ou WhatsApp)
  acessoPortal: true,
});
const ficha = reactive(fichaVazia());
const turmaFicha = ref('');
const ultima = ref(null);
async function matricular() {
  const aluno = Object.fromEntries(Object.entries(ficha.aluno).filter(([, v]) => v !== ''));
  // Sem telemóvel, o encarregado vai sem número: o acesso ao portal sai como utilizador e palavra-passe
  const { telefone, ...semTelefone } = ficha.encarregado;
  const encarregado = telefone.trim() ? ficha.encarregado : semTelefone;
  const corpo = { aluno, turma: turmaFicha.value,
    ...(ficha.comEncarregado ? { encarregado, acessoPortal: ficha.acessoPortal } : {}) };
  const r = await accao.correr(() => recursoMatriculas.matricularNovo(corpo));
  if (r) {
    ultima.value = r;
    conhecido.value = null;
    Object.assign(ficha, fichaVazia()); // a turma fica escolhida para a matrícula seguinte
    turmas.executar();
    // A lista do ano passa a mostrar a turma onde se matriculou
    if (filtroTurma.value === turmaFicha.value) lista.executar(); else filtroTurma.value = turmaFicha.value;
  }
}

// O número do encarregado já está registado (irmão na escola): fica o mesmo encarregado, com a mesma conta
const conhecido = ref(null);
async function procurarTelefone() {
  conhecido.value = null;
  if (ficha.encarregado.telefone.replace(/\D/g, '').length < 9) return;
  const r = await recursoEncarregados.porTelefone({ telefone: ficha.encarregado.telefone }).catch(() => null);
  conhecido.value = r?.encarregado ?? null;
  if (conhecido.value && !ficha.encarregado.nome) ficha.encarregado.nome = conhecido.value.nome;
}

// ---------------------------------------------------------------- Importar lista
const texto = ref('');
const turmaImport = ref('');
const linhas = computed(() => lerLista(texto.value));
const comErros = computed(() => linhas.value.filter((l) => l.erros.length));
const turmaEscolhida = computed(() => turmas.dados.value.find((t) => t.id === turmaImport.value));
const semVagas = computed(() => turmaEscolhida.value && linhas.value.length > vagas(turmaEscolhida.value));
const resultado = ref(null);
const ficheiro = ref({ nome: '', erro: '', lendo: false });
/** Lê o ficheiro escolhido (Excel ou CSV) e põe a lista na caixa, para conferir antes de importar. */
async function escolherFicheiro(evento) {
  const f = evento.target.files?.[0];
  evento.target.value = ''; // permite escolher outra vez o mesmo ficheiro depois de o corrigir
  if (!f) return;
  resultado.value = null;
  ficheiro.value = { nome: f.name, erro: '', lendo: true };
  try {
    texto.value = await lerFicheiroLista(f);
  } catch (e) {
    texto.value = '';
    ficheiro.value.erro = e instanceof ErroFicheiro ? e.message : 'Não foi possível ler o ficheiro. Escolha um ficheiro Excel (.xlsx) ou CSV.';
  } finally {
    ficheiro.value.lendo = false;
  }
}
function descarregarModelo() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(modeloCsv());
  a.download = 'modelo-lista-alunos.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Porque é que o botão «Importar» ainda não está disponível (no telemóvel não se vê a causa). */
const porQueNao = computed(() => {
  if (!turmaImport.value) return 'Escolha a turma.';
  if (!linhas.value.length) return 'Escolha o ficheiro com a lista de alunos (ou cole a lista na caixa).';
  if (comErros.value.length) return `Corrija ${comErros.value.length === 1 ? 'a linha' : `as ${comErros.value.length} linhas`} a vermelho.`;
  if (semVagas.value) return `A turma só tem ${vagas(turmaEscolhida.value)} vagas para ${linhas.value.length} alunos.`;
  return '';
});
const caixaResultado = ref(null);
async function importar() {
  const alunos = linhas.value.map(({ linha, erros, ...a }) => a);
  resultado.value = null;
  const r = await accao.correr(() => recursoMatriculas.importar({ turma: turmaImport.value, alunos }));
  if (r) {
    resultado.value = r;
    texto.value = '';
    ficheiro.value = { nome: '', erro: '', lendo: false };
    turmas.executar();
    // A lista do ano passa a mostrar a turma para onde se importou
    if (filtroTurma.value === turmaImport.value) lista.executar(); else filtroTurma.value = turmaImport.value;
    // No telemóvel, a confirmação fica no topo do cartão: leva-a para o ecrã
    await nextTick();
    caixaResultado.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

// ---------------------------------------------------------------- Lista do ano
// Só mostra alunos depois de escolhida uma opção: sem escolha, não se pede nem se mostra nada.
// «Todas as turmas» (TODAS) mostra os matriculados de todas, só quando é escolhida.
const TODAS = 'todas';
const filtroTurma = ref('');
const lista = usePedido(() => {
  if (!filtroTurma.value) return Promise.resolve([]);
  return recursoMatriculas.listar(filtroTurma.value === TODAS ? undefined : { turma: filtroTurma.value });
}, { inicial: [], imediato: false });
watch(filtroTurma, () => lista.executar());
const pesquisa = ref('');
const filtradas = computed(() => lista.dados.value.filter((m) =>
  (filtroTurma.value === TODAS || m.turma === filtroTurma.value)
  && (!pesquisa.value || `${m.aluno.nome} ${m.aluno.numeroProcesso}`.toLowerCase().includes(pesquisa.value.toLowerCase()))));
const ESTADOS = { activa: 'text-bg-success', anulada: 'text-bg-secondary', transferida: 'text-bg-warning', concluida: 'text-bg-primary' };
</script>

<template>
  <h1 class="h4 mb-3">Matrículas</h1>
  <ul class="nav nav-tabs mb-3" role="tablist">
    <li v-for="s in separadores" :key="s.id" class="nav-item" role="presentation">
      <button type="button" class="nav-link" :class="{ active: activo === s.id }" role="tab" :aria-selected="activo === s.id"
              @click="activo = s.id; accao.erro.value = null; accao.sucesso.value = ''">{{ s.texto }}</button>
    </li>
  </ul>
  <!-- Na importação, as mensagens aparecem junto ao botão (no telemóvel o topo da página não se vê) -->
  <MensagemAccao v-if="activo !== 'importar'" :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <RegistosPorEnviar :caminhos="['/matriculas']" />

  <EstadoPedido v-if="activo !== 'lista'" :carregando="turmas.carregando.value" :erro="turmas.erro.value"
                :vazio="turmas.dados.value.length === 0" @repetir="turmas.executar()">
    <template #vazio>Ainda não há turmas no ano lectivo activo. O director tem de criar o ano lectivo, as classes e as turmas.</template>

    <!-- Nova matrícula -->
    <form v-if="activo === 'nova'" class="card shadow-sm" @submit.prevent="matricular">
      <div class="card-body">
        <div v-if="ultima" class="alert alert-success py-2" role="status">
          <strong>{{ ultima.aluno.nome }}</strong> matriculado(a) na {{ ultima.turmaDesignacao }} com o processo
          <strong>{{ ultima.aluno.numeroProcesso }}</strong>.
          <RouterLink :to="{ name: 'aluno', params: { id: ultima.aluno.id } }">Abrir a ficha</RouterLink>
        </div>
        <CartaoAcesso v-if="ultima?.acesso" :acesso="ultima.acesso" class="mb-3" @fechar="ultima.acesso = null" />
        <h2 class="h6">Aluno</h2>
        <div class="row g-2 mb-3">
          <div class="col-md-6"><label class="form-label small" for="m-nome">Nome completo</label><input id="m-nome" v-model="ficha.aluno.nome" class="form-control" required minlength="3" /></div>
          <div class="col-6 col-md-3"><label class="form-label small" for="m-nasc">Data de nascimento</label><input id="m-nasc" v-model="ficha.aluno.dataNascimento" type="date" class="form-control" required /></div>
          <div class="col-6 col-md-3"><label class="form-label small" for="m-sexo">Sexo</label>
            <select id="m-sexo" v-model="ficha.aluno.sexo" class="form-select"><option value="F">Feminino</option><option value="M">Masculino</option></select></div>
          <div class="col-md-4"><label class="form-label small" for="m-nat">Naturalidade</label><input id="m-nat" v-model="ficha.aluno.naturalidade" class="form-control" /></div>
          <div class="col-md-4"><label class="form-label small" for="m-tel">Telefone</label><input id="m-tel" v-model="ficha.aluno.telefone" type="tel" class="form-control" placeholder="+244 9xx xxx xxx" /></div>
          <div class="col-md-4"><label class="form-label small" for="m-mor">Morada</label><input id="m-mor" v-model="ficha.aluno.morada" class="form-control" /></div>
        </div>

        <div class="form-check mb-2">
          <input id="m-com-ee" v-model="ficha.comEncarregado" class="form-check-input" type="checkbox" />
          <label class="form-check-label fw-semibold" for="m-com-ee">Encarregado de educação</label>
        </div>
        <div v-if="ficha.comEncarregado" class="row g-2 mb-3">
          <div class="col-md-5"><label class="form-label small" for="m-ee-nome">Nome</label><input id="m-ee-nome" v-model="ficha.encarregado.nome" class="form-control" required minlength="3" /></div>
          <div class="col-md-4"><label class="form-label small" for="m-ee-tel">Telefone <span class="text-body-secondary">(se tiver)</span></label><input id="m-ee-tel" v-model="ficha.encarregado.telefone" type="tel" class="form-control" @change="procurarTelefone" /></div>
          <div class="col-md-3"><label class="form-label small" for="m-ee-par">Parentesco</label><input id="m-ee-par" v-model="ficha.encarregado.parentesco" class="form-control" required /></div>
          <div v-if="conhecido" class="col-12">
            <p class="small alert alert-info py-1 px-2 mb-0" role="status" data-encarregado-conhecido>
              Este número já é de <strong>{{ conhecido.nome }}</strong>
              <template v-if="conhecido.alunos?.length">(encarregado de {{ conhecido.alunos.map((a) => a.nome).join(', ') }})</template>.
              O novo aluno fica ligado ao mesmo encarregado{{ conhecido.acessoPortal ? ' e aparece na conta que ele já tem' : '' }}.
            </p>
          </div>
          <div class="col-12">
            <div class="form-check">
              <input id="m-acesso" v-model="ficha.acessoPortal" class="form-check-input" type="checkbox" />
              <label class="form-check-label" for="m-acesso">Criar o acesso do encarregado ao portal</label>
              <div v-if="ficha.encarregado.telefone.trim()" class="form-text mt-0">A conta fica logo activa: sai uma palavra-passe para entregar em papel (com QR) ou enviar por WhatsApp. No primeiro acesso, o encarregado escolhe a sua.</div>
              <div v-else class="form-text mt-0" data-sem-telefone>Sem telemóvel: o sistema cria o utilizador (n.º de processo do aluno e dois algarismos) e uma palavra-passe para entregar em papel.</div>
            </div>
          </div>
        </div>

        <h2 class="h6">Turma</h2>
        <div class="row g-2">
          <div class="col-md-6">
            <label class="visually-hidden" for="m-turma">Turma</label>
            <select id="m-turma" v-model="turmaFicha" class="form-select" required>
              <option value="" disabled>Escolha a turma</option>
              <option v-for="t in turmas.dados.value" :key="t.id" :value="t.id" :disabled="vagas(t) <= 0">{{ rotuloTurma(t) }}</option>
            </select>
          </div>
        </div>
      </div>
      <div class="card-footer d-flex flex-wrap gap-2 align-items-center">
        <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !turmaFicha">Matricular</button>
        <span class="small text-body-secondary">O n.º de processo é gerado automaticamente. Se alguma coisa falhar, nada fica gravado.</span>
      </div>
    </form>

    <!-- Importar lista -->
    <div v-else-if="activo === 'importar'" class="card shadow-sm">
      <div class="card-body">
        <div v-if="resultado" ref="caixaResultado" class="alert alert-success py-2" role="status">
          {{ resultado.importados }} alunos importados e matriculados na {{ resultado.matriculas[0]?.turmaDesignacao }}.
        </div>
        <div class="row g-2 mb-2">
          <div class="col-md-6"><label class="form-label small" for="i-turma">Turma</label>
            <select id="i-turma" v-model="turmaImport" class="form-select">
              <option value="" disabled>Escolha a turma</option>
              <option v-for="t in turmas.dados.value" :key="t.id" :value="t.id" :disabled="vagas(t) <= 0">{{ rotuloTurma(t) }}</option>
            </select></div>
        </div>
        <div class="border rounded-3 p-3 mb-3 bg-body-tertiary">
          <div class="fw-semibold mb-1">Ficheiro com a lista de alunos</div>
          <p id="i-ficheiro-ajuda" class="small text-body-secondary mb-2">
            Excel (.xlsx) ou CSV, um aluno por linha, com as colunas <strong>Nome, Data de nascimento, Sexo</strong>
            e, se quiser, <strong>Encarregado</strong> e <strong>Telefone do encarregado</strong>.
            Com a linha de títulos no topo, as colunas podem estar por qualquer ordem.
          </p>
          <div class="d-flex flex-wrap gap-2 align-items-center">
            <label class="btn btn-primary mb-0" for="i-ficheiro" :class="{ disabled: ficheiro.lendo }">
              <span v-if="ficheiro.lendo" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
              Escolher ficheiro</label>
            <input id="i-ficheiro" type="file" class="visually-hidden" :accept="ACEITES" aria-describedby="i-ficheiro-ajuda"
                   @change="escolherFicheiro" />
            <button type="button" class="btn btn-link btn-sm" @click="descarregarModelo">Descarregar modelo</button>
          </div>
          <div v-if="ficheiro.erro" class="alert alert-danger py-2 small mt-2 mb-0" role="alert">{{ ficheiro.erro }}</div>
          <div v-else-if="ficheiro.nome && !ficheiro.lendo && linhas.length" class="small text-success-emphasis mt-2" role="status">
            «{{ ficheiro.nome }}»: {{ linhas.length }} {{ linhas.length === 1 ? 'aluno lido' : 'alunos lidos' }}. Confira a tabela abaixo.
          </div>
        </div>

        <details class="mb-2" :open="!!texto && !ficheiro.nome">
          <summary class="small fw-semibold">Ou cole a lista (e corrija-a aqui)</summary>
          <p id="i-formato" class="small text-body-secondary my-2">
            Uma linha por aluno, com os campos separados por <kbd>;</kbd> (ou copiados de uma folha do Excel), nesta ordem:
            <strong>Nome; Data de nascimento; Sexo; Encarregado; Telefone do encarregado</strong>. Por exemplo:
            <code class="d-block mt-1 text-body">Ana Paulo; 01/02/2013; F; Rosa Paulo; 923 000 001</code>
          </p>
          <label class="visually-hidden" for="i-lista">Lista de alunos</label>
          <textarea id="i-lista" v-model="texto" class="form-control font-monospace small" rows="8" aria-describedby="i-formato"
                    autocapitalize="words" autocomplete="off" spellcheck="false" placeholder="Cole ou escreva aqui a lista"
                    @input="resultado = null"></textarea>
        </details>

        <template v-if="linhas.length">
          <div v-rotulos="1" class="table-responsive tabela-cartoes mt-3">
            <table class="table table-sm align-middle mb-0">
              <caption class="small">{{ linhas.length }} {{ linhas.length === 1 ? 'aluno' : 'alunos' }} na lista<template v-if="comErros.length"> · {{ comErros.length }} com erros</template></caption>
              <thead><tr><th>Linha</th><th>Nome</th><th>Nascimento</th><th>Sexo</th><th>Encarregado</th><th class="d-none d-md-table-cell"></th></tr></thead>
              <tbody>
                <tr v-for="l in linhas" :key="l.linha" :class="{ 'table-danger': l.erros.length }">
                  <td>{{ l.linha }}</td>
                  <td>{{ l.nome }}
                    <!-- No telemóvel a tabela desliza para o lado: o erro fica logo debaixo do nome -->
                    <div v-if="l.erros.length" class="small text-danger d-md-none">{{ l.erros.join('; ') }}</div></td><td>{{ l.dataNascimento ? fData(l.dataNascimento) : '—' }}</td>
                  <td>{{ l.sexo ?? '—' }}</td><td class="small">{{ l.encarregadoNome ?? '' }} {{ l.encarregadoTelefone ?? '' }}</td>
                  <td class="small text-danger d-none d-md-table-cell">{{ l.erros.join('; ') }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
      <div class="card-footer">
        <MensagemAccao :erro="accao.erro.value" />
        <div class="d-flex flex-wrap gap-2 align-items-center">
          <button type="button" class="btn btn-primary" :disabled="accao.ocupado.value || !!porQueNao" aria-describedby="i-porque"
                  @click="importar">
            <span v-if="accao.ocupado.value" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
            Importar {{ linhas.length || '' }} {{ linhas.length === 1 ? 'aluno' : 'alunos' }}</button>
          <span id="i-porque" class="small" :class="porQueNao ? 'text-warning-emphasis fw-semibold' : 'text-body-secondary'">
            {{ porQueNao || 'Tudo ou nada: se uma linha falhar, nenhum aluno é importado.' }}</span>
        </div>
      </div>
    </div>
  </EstadoPedido>

  <!-- Matrículas do ano -->
  <template v-if="activo === 'lista'">
    <div class="row g-2 mb-2">
      <div class="col-md-4"><label class="visually-hidden" for="l-turma">Turma</label>
        <select id="l-turma" v-model="filtroTurma" class="form-select">
          <option value="" disabled>Escolha a turma</option>
          <option :value="TODAS">Todas as turmas</option>
          <option v-for="t in turmas.dados.value" :key="t.id" :value="t.id">{{ t.designacao }}</option>
        </select></div>
      <div v-if="filtroTurma" class="col-md-5"><label class="visually-hidden" for="l-pesq">Pesquisar</label>
        <input id="l-pesq" v-model="pesquisa" type="search" class="form-control" placeholder="Pesquisar por nome ou n.º de processo" /></div>
    </div>
    <p v-if="!filtroTurma" class="text-body-secondary">Escolha a turma para ver os alunos matriculados.</p>
    <EstadoPedido v-else :carregando="lista.carregando.value" :erro="lista.erro.value" :vazio="filtradas.length === 0"
                  :texto-vazio="pesquisa ? 'Nenhum aluno desta turma corresponde à pesquisa.' : (filtroTurma === TODAS ? 'Não há matrículas no ano lectivo activo.' : 'Esta turma ainda não tem alunos matriculados.')"
                  @repetir="lista.executar()">
      <div v-rotulos class="table-responsive tabela-cartoes card shadow-sm">
        <table class="table table-sm table-hover mb-0 align-middle">
          <caption class="small px-2">{{ filtradas.length }} matrículas</caption>
          <thead><tr><th>Aluno</th><th>Processo</th><th>Turma</th><th>Tipo</th><th>Estado</th><th>Data</th></tr></thead>
          <tbody>
            <tr v-for="m in filtradas" :key="m.id">
              <td><RouterLink :to="{ name: 'aluno', params: { id: m.aluno.id } }">{{ m.aluno.nome }}</RouterLink></td>
              <td class="small">{{ m.aluno.numeroProcesso }}</td>
              <td><RouterLink :to="{ name: 'turma', params: { id: m.turma } }">{{ m.turmaDesignacao }}</RouterLink></td>
              <td class="small">{{ m.tipo === 'confirmacao' ? 'Confirmação' : 'Matrícula' }}</td>
              <td><span class="badge" :class="ESTADOS[m.estado]">{{ m.estado }}</span></td>
              <td class="small">{{ fData(m.criadoEm) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </EstadoPedido>
  </template>
</template>
