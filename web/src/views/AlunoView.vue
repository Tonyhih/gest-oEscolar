<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { anosLectivos } from '@/api/recursos/estrutura.js';
import { alunos as recursoAlunos, encarregados as recursoEncarregados, matriculas as recursoMatriculas } from '@/api/recursos/alunos.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { data as fData, kz } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import RegistosPorEnviar from '@/components/RegistosPorEnviar.vue';
import DocumentosAluno from '@/components/DocumentosAluno.vue';
import HistoricoAluno from '@/components/HistoricoAluno.vue';
import FinancasAluno from '@/components/FinancasAluno.vue';
import CartaoAcesso from '@/components/CartaoAcesso.vue';
import CartaoAcessoAluno from '@/components/CartaoAcessoAluno.vue';
import { ESTADOS_ACESSO } from '@/util/acessoPortal.js';
import EscolherLocal from '@/components/EscolherLocal.vue';

const props = defineProps({ id: { type: String, required: true } });
const auth = useAutenticacao();
const ehSecretaria = computed(() => auth.temPerfil('secretaria', 'subdirector_administrativo'));
const podeDarAcesso = computed(() => auth.temPerfil('secretaria', 'director', 'subdirector_administrativo'));
const { dados: aluno, carregando, erro, executar } = usePedido(() => recursoAlunos.obter(props.id));
// A pesquisa rápida pode abrir outro aluno sem sair desta página
watch(() => props.id, () => { edicao.value = null; novoEE.value = false; cartaoAluno.value = null; cartao.value = null; dividas.value = null; executar(); });

// Separadores: o escolhido fica no endereço (?separador=), para voltar ao mesmo sítio
const route = useRoute();
const router = useRouter();
const separadores = computed(() => [
  { id: 'dados', texto: 'Dados' },
  { id: 'matriculas', texto: 'Matrículas' },
  ...(podeDarAcesso.value ? [{ id: 'documentos', texto: 'Documentos' }, { id: 'pagamentos', texto: 'Pagamentos' }] : []),
]);
const activo = computed(() => (separadores.value.some((s) => s.id === route.query.separador) ? route.query.separador : 'dados'));
// Os documentos só carregam quando se abre o separador; depois ficam montados
const visitados = reactive(new Set([activo.value]));
watch(activo, (id) => visitados.add(id));
function abrir(id, foco = false) {
  if (id !== activo.value) router.replace({ query: { ...route.query, separador: id === 'dados' ? undefined : id } });
  if (foco) setTimeout(() => document.getElementById(`sep-${id}`)?.focus());
}
// Setas, Home e End mudam de separador (padrão ARIA dos separadores)
function teclaSeparador(e) {
  const ids = separadores.value.map((s) => s.id);
  const i = ids.indexOf(activo.value);
  const novo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: ids.length - 1 }[e.key];
  if (novo === undefined) return;
  e.preventDefault();
  abrir(ids[(novo + ids.length) % ids.length], true);
}

// Resumo no cabeçalho da ficha
const iniciais = computed(() => (aluno.value?.nome ?? '').split(/\s+/).filter(Boolean)
  .filter((_, i, l) => i === 0 || i === l.length - 1).map((p) => p[0]).join('').toUpperCase());
const turmaActual = computed(() => aluno.value?.matriculas?.find((m) => m.estado === 'activa'));
const idade = computed(() => {
  const n = aluno.value?.dataNascimento;
  if (!n) return null;
  const d = new Date(n);
  const h = new Date();
  return h.getFullYear() - d.getFullYear() - (h < new Date(h.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
});
const principal = computed(() => aluno.value?.encarregados?.find((e) => e.principal) ?? aluno.value?.encarregados?.[0]);
// Dívida (vem do separador «Pagamentos», que carrega logo para se ver o aviso)
const dividas = ref(null);

// Acesso do aluno ao portal: a conta fica logo activa; o aluno entra com o n.º de processo e a palavra-passe da folha
const cartaoAluno = ref(null);
const NOVA_PALAVRA_PASSE = (nome) => `${nome} já tem conta no portal. Gerar uma palavra-passe nova? `
  + 'A anterior (e a folha anterior) deixa de servir e as sessões abertas terminam.';
async function codigoAluno() {
  const a = aluno.value;
  if (a.acessoPortal && !confirm(NOVA_PALAVRA_PASSE(a.nome))) return;
  const r = await accao.correr(() => recursoAlunos.darAcessoPortal(a.id));
  if (r) { cartaoAluno.value = r; executar(); }
}
const accao = useAccao();

// Acesso do encarregado: a conta fica logo activa (telemóvel e palavra-passe provisória, em papel ou por WhatsApp)
const cartao = ref(null);
async function codigoAcesso(e) {
  if (e.acessoPortal && !confirm(NOVA_PALAVRA_PASSE(e.nome))) return;
  const r = await accao.correr(() => recursoEncarregados.codigoAcesso(e.id));
  if (r) { cartao.value = r; executar(); }
}
// Sem telemóvel: o sistema gera o utilizador (n.º de processo deste aluno + dois algarismos) e a palavra-passe
async function utilizadorPortal(e) {
  if (e.acessoPortal && !confirm(`Gerar outra palavra-passe para ${e.nome}? A actual deixa de servir.`)) return;
  const r = await accao.correr(() => recursoEncarregados.criarUtilizadorPortal(e.id, { aluno: props.id }));
  if (r) { cartao.value = r; executar(); }
}

// Edição dos dados pessoais
const edicao = ref(null);
function editar() {
  abrir('dados');
  const a = aluno.value;
  edicao.value = { nome: a.nome, dataNascimento: a.dataNascimento?.slice(0, 10), sexo: a.sexo, naturalidade: a.naturalidade ?? '',
                   morada: a.morada ?? '', telefone: a.telefone ?? '', nomePai: a.nomePai ?? '', nomeMae: a.nomeMae ?? '',
                   municipioNaturalidade: a.municipioNaturalidade ?? '', provinciaNaturalidade: a.provinciaNaturalidade ?? '',
                   nacionalidade: a.nacionalidade ?? 'Angolana', documentoTipo: a.documentoTipo ?? 'bi', documentoNumero: a.documentoNumero ?? '',
                   documentoEmissaoLocal: a.documentoEmissaoLocal ?? '', documentoEmissaoData: a.documentoEmissaoData ?? '',
                   documentoEmissaoEntidade: a.documentoEmissaoEntidade ?? '' };
}
async function gravar() {
  const { documentoTipo, documentoNumero, ...resto } = edicao.value;
  const corpo = Object.fromEntries(Object.entries(resto).filter(([, v]) => v !== ''));
  if (documentoNumero) corpo.documento = { tipo: documentoTipo, numero: documentoNumero };
  const r = await accao.correr(() => recursoAlunos.actualizar(props.id, corpo), 'Dados gravados.');
  if (r) { aluno.value = r; edicao.value = null; }
}

// Encarregados (RF16)
const ee = reactive({ nome: '', telefone: '', parentesco: 'Mãe' });
const novoEE = ref(false);
// O mesmo número já está registado (pai ou mãe de um irmão): fica ligado ao mesmo encarregado e à mesma conta
const conhecido = ref(null);
async function procurarTelefone() {
  conhecido.value = null;
  if (ee.telefone.replace(/\D/g, '').length < 9) return;
  const r = await recursoEncarregados.porTelefone({ telefone: ee.telefone }).catch(() => null);
  conhecido.value = r?.encarregado ?? null;
  if (conhecido.value && !ee.nome) ee.nome = conhecido.value.nome;
}
async function acrescentarEncarregado() {
  const r = await accao.correr(async () => {
    const novo = await recursoEncarregados.criar({ nome: ee.nome, ...(ee.telefone.trim() ? { telefone: ee.telefone } : {}) });
    const lista = aluno.value.encarregados.map((x) => ({ encarregado: x.encarregado.id, parentesco: x.parentesco, principal: x.principal }));
    if (lista.some((x) => x.encarregado === novo.id)) return aluno.value; // já é encarregado deste aluno
    lista.push({ encarregado: novo.id, parentesco: ee.parentesco, principal: lista.length === 0 });
    return recursoAlunos.gravarEncarregados(props.id, lista);
  }, 'Encarregado acrescentado.');
  if (r) { aluno.value = r; novoEE.value = false; conhecido.value = null; Object.assign(ee, { nome: '', telefone: '', parentesco: 'Mãe' }); }
}

// Confirmação de matrícula noutro ano lectivo (RF22)
const ultima = computed(() => aluno.value?.matriculas?.find((m) => ['activa', 'concluida'].includes(m.estado)));
const anos = usePedido(() => (ehSecretaria.value ? anosLectivos.listar() : Promise.resolve([])), { inicial: [] });
const anoNovo = ref('');
const turmasAno = ref([]);
const turmaNova = ref('');
async function escolherAno() {
  turmaNova.value = '';
  turmasAno.value = anoNovo.value ? await recursoTurmas.listar({ anoLectivo: anoNovo.value }) : [];
}
async function confirmar() {
  await accao.correr(() => recursoMatriculas.confirmar({ matriculaAnterior: ultima.value.id, turma: turmaNova.value }),
    'Matrícula confirmada.');
  if (!accao.erro.value) { anoNovo.value = ''; turmasAno.value = []; executar(); }
}
</script>

<template>
  <RouterLink v-if="auth.perfil !== 'professor'" :to="{ name: 'alunos' }" class="small">&larr; Alunos</RouterLink>
  <EstadoPedido :carregando="carregando" :erro="erro" @repetir="executar()">
    <template v-if="aluno">
      <header class="ficha-topo">
        <span class="ficha-avatar" aria-hidden="true">{{ iniciais }}</span>
        <div class="ficha-titulo">
          <h1 class="h4 mb-1">{{ aluno.nome }}</h1>
          <div class="ficha-resumo">
            <span>Processo <strong>{{ aluno.numeroProcesso }}</strong></span>
            <span v-if="turmaActual">
              <RouterLink :to="{ name: 'turma', params: { id: turmaActual.turma } }">{{ turmaActual.turmaDesignacao }}</RouterLink>
              · {{ turmaActual.anoLectivoDesignacao }}</span>
            <span v-else class="text-body-secondary">Sem matrícula activa</span>
            <span v-if="idade !== null">{{ idade }} anos</span>
            <span v-if="principal">EE: {{ principal.encarregado.nome }}
              <a v-if="principal.encarregado.telefone" :href="`tel:${principal.encarregado.telefone}`">{{ principal.encarregado.telefone }}</a></span>
            <span v-if="aluno.estado !== 'activo'" class="badge text-bg-secondary">inactivo</span>
          </div>
        </div>
        <button v-if="ehSecretaria && !edicao" type="button" class="btn btn-outline-primary ms-auto" @click="editar">Editar dados</button>
      </header>
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
      <!-- A ficha, os pagamentos e as matrículas deste aluno feitos sem internet -->
      <RegistosPorEnviar :caminhos="[`/alunos/${id}`, '/matriculas']" :filtro="(i) => i.caminho.startsWith(`/alunos/${id}`) || i.corpo?.aluno === id" />
      <CartaoAcessoAluno v-if="cartaoAluno" :acesso="cartaoAluno" class="mb-3" @fechar="cartaoAluno = null" />
      <CartaoAcesso v-if="cartao" :acesso="cartao" class="mb-3" @fechar="cartao = null" />

      <ul class="nav nav-tabs ficha-separadores mb-3" role="tablist" aria-label="Ficha do aluno" @keydown="teclaSeparador">
        <li v-for="sep in separadores" :key="sep.id" class="nav-item" role="presentation">
          <button :id="`sep-${sep.id}`" type="button" class="nav-link" :class="{ active: activo === sep.id }" role="tab"
                  :aria-selected="activo === sep.id" :aria-controls="`painel-${sep.id}`" :tabindex="activo === sep.id ? 0 : -1"
                  @click="abrir(sep.id)">
            {{ sep.texto }}
            <span v-if="sep.id === 'matriculas' && aluno.matriculas?.length" class="contagem">{{ aluno.matriculas.length }}</span>
            <span v-if="sep.id === 'pagamentos' && dividas?.emAtraso > 0" class="badge text-bg-danger" :title="`Em dívida: ${kz(dividas.emAtraso)}`">em dívida</span>
          </button>
        </li>
      </ul>

      <!-- Dados pessoais e encarregados -->
      <div v-show="activo === 'dados'" id="painel-dados" class="row g-3" role="tabpanel" aria-labelledby="sep-dados">
        <section class="col-lg-6">
          <div class="card shadow-sm h-100">
            <div class="card-header d-flex justify-content-between align-items-center">
              <span>Dados pessoais</span>
              <span class="d-flex align-items-center gap-2">
                <span v-if="aluno.acessoPortal" class="badge text-bg-light border">aluno com acesso ao portal</span>
                <button v-if="podeDarAcesso" type="button" class="btn btn-sm btn-link p-0" data-codigo-aluno @click="codigoAluno">
                  {{ aluno.acessoPortal ? 'Nova palavra-passe do aluno' : 'Dar acesso ao portal ao aluno' }}</button>
              </span>
            </div>
            <form v-if="edicao" class="card-body" @submit.prevent="gravar">
              <div class="row g-2">
                <div class="col-12"><label class="form-label" for="ed-nome">Nome</label><input id="ed-nome" v-model="edicao.nome" class="form-control" required /></div>
                <div class="col-6"><label class="form-label" for="ed-nasc">Nascimento</label><input id="ed-nasc" v-model="edicao.dataNascimento" type="date" class="form-control" required /></div>
                <div class="col-6"><label class="form-label" for="ed-sexo">Sexo</label>
                  <select id="ed-sexo" v-model="edicao.sexo" class="form-select"><option value="F">Feminino</option><option value="M">Masculino</option></select></div>
                <div class="col-6"><label class="form-label" for="ed-nat">Naturalidade</label><input id="ed-nat" v-model="edicao.naturalidade" class="form-control" /></div>
                <div class="col-6"><label class="form-label" for="ed-tel">Telefone</label><input id="ed-tel" v-model="edicao.telefone" class="form-control" /></div>
                <div class="col-12"><label class="form-label" for="ed-mor">Morada</label><input id="ed-mor" v-model="edicao.morada" class="form-control" /></div>
                <div class="col-6"><label class="form-label" for="ed-pai">Nome do pai</label><input id="ed-pai" v-model="edicao.nomePai" class="form-control" /></div>
                <div class="col-6"><label class="form-label" for="ed-mae">Nome da mãe</label><input id="ed-mae" v-model="edicao.nomeMae" class="form-control" /></div>
                <EscolherLocal id="ed-natural" v-model:provincia="edicao.provinciaNaturalidade" v-model:municipio="edicao.municipioNaturalidade"
                               rotulo-provincia="Província de naturalidade" rotulo-municipio="Município de naturalidade" permitir-outro coluna="col-6" />
                <div class="col-6"><label class="form-label" for="ed-nac">Nacionalidade</label><input id="ed-nac" v-model="edicao.nacionalidade" class="form-control" /></div>
                <div class="col-4"><label class="form-label" for="ed-dtipo">Documento</label>
                  <select id="ed-dtipo" v-model="edicao.documentoTipo" class="form-select"><option value="bi">B.I.</option><option value="cedula">Cédula</option><option value="passaporte">Passaporte</option></select></div>
                <div class="col-8"><label class="form-label" for="ed-dnum">N.º do documento</label><input id="ed-dnum" v-model="edicao.documentoNumero" class="form-control" /></div>
                <div class="col-12"><label class="form-label" for="ed-dent">Passado por</label><input id="ed-dent" v-model="edicao.documentoEmissaoEntidade" class="form-control" placeholder="Arquivo de Identificação" maxlength="120" /></div>
                <div class="col-6"><label class="form-label" for="ed-dloc">Emitido pelo arquivo de</label><input id="ed-dloc" v-model="edicao.documentoEmissaoLocal" class="form-control" placeholder="Ex.: Luanda" /></div>
                <div class="col-6"><label class="form-label" for="ed-ddata">Data de emissão</label><input id="ed-ddata" v-model="edicao.documentoEmissaoData" type="date" class="form-control" /></div>
              </div>
              <div class="mt-3 d-flex gap-2"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar</button>
                <button type="button" class="btn btn-outline-secondary" @click="edicao = null">Cancelar</button></div>
            </form>
            <dl v-else class="card-body row mb-0">
              <dt class="col-5">Data de nascimento</dt><dd class="col-7">{{ fData(aluno.dataNascimento) }}</dd>
              <dt class="col-5">Sexo</dt><dd class="col-7">{{ aluno.sexo === 'F' ? 'Feminino' : 'Masculino' }}</dd>
              <template v-if="'morada' in aluno">
                <dt class="col-5">Naturalidade</dt><dd class="col-7">{{ aluno.naturalidade ?? '—' }}</dd>
                <dt class="col-5">Telefone</dt><dd class="col-7">{{ aluno.telefone ?? '—' }}</dd>
                <dt class="col-5">Morada</dt><dd class="col-7">{{ aluno.morada ?? '—' }}</dd>
                <dt class="col-5">Filiação</dt><dd class="col-7">{{ [aluno.nomePai, aluno.nomeMae].filter(Boolean).join(' e ') || '—' }}</dd>
                <dt class="col-5">Município / Província</dt><dd class="col-7">{{ [aluno.municipioNaturalidade, aluno.provinciaNaturalidade].filter(Boolean).join(', ') || '—' }}</dd>
                <dt class="col-5">Nacionalidade</dt><dd class="col-7">{{ aluno.nacionalidade ?? '—' }}</dd>
                <dt class="col-5">Documento</dt><dd class="col-7">{{ aluno.documentoNumero ? `${{ bi: 'B.I.', cedula: 'Cédula', passaporte: 'Passaporte' }[aluno.documentoTipo]} ${aluno.documentoNumero}` : '—' }}<template v-if="aluno.documentoEmissaoLocal"><br /><span class="small text-body-secondary">{{ aluno.documentoEmissaoLocal }}, {{ fData(aluno.documentoEmissaoData) }}</span></template></dd>
              </template>
            </dl>
          </div>
        </section>

        <section class="col-lg-6">
          <div class="card shadow-sm h-100">
            <div class="card-header d-flex justify-content-between align-items-center">
              <span>Encarregados de educação</span>
              <button v-if="ehSecretaria && !novoEE" type="button" class="btn btn-sm btn-link p-0" @click="novoEE = true">Acrescentar encarregado</button>
            </div>
            <ul class="list-group list-group-flush">
              <li v-for="e in aluno.encarregados" :key="e.encarregado.id" class="list-group-item">
                <strong>{{ e.encarregado.nome }}</strong> <span class="text-body-secondary">({{ e.parentesco }})</span>
                <span v-if="e.principal" class="badge text-bg-success ms-1">principal</span><br />
                <a v-if="e.encarregado.telefone" :href="`tel:${e.encarregado.telefone}`" class="small">{{ e.encarregado.telefone }}</a>
                <span v-else class="small text-body-secondary" data-sem-telefone>sem telemóvel</span>
                <span v-if="ESTADOS_ACESSO[e.encarregado.estadoAcesso]" class="badge ms-2" :class="ESTADOS_ACESSO[e.encarregado.estadoAcesso].classe"
                      data-estado-acesso>{{ ESTADOS_ACESSO[e.encarregado.estadoAcesso].texto }}</span>
                <!-- Duas formas de dar acesso (a conta fica logo activa): com telemóvel (o número e uma palavra-passe provisória) ou sem telemóvel (utilizador gerado) -->
                <template v-if="podeDarAcesso && e.encarregado.telefone">
                  <button v-if="e.encarregado.estadoAcesso === 'activo'" type="button" class="btn btn-sm btn-link p-0 ms-2 small"
                          @click="codigoAcesso(e.encarregado)">Nova palavra-passe</button>
                  <template v-else>
                    <button type="button" class="btn btn-sm btn-link p-0 ms-2" @click="codigoAcesso(e.encarregado)">
                      {{ e.encarregado.estadoAcesso === 'codigo' ? 'Gerar outra palavra-passe' : 'Dar acesso com o telemóvel' }}</button>
                    <button v-if="!e.encarregado.acessoPortal" type="button" class="btn btn-sm btn-link p-0 ms-2 small" data-criar-utilizador
                            @click="utilizadorPortal(e.encarregado)">ou criar utilizador</button>
                  </template>
                </template>
                <template v-else-if="podeDarAcesso">
                  <button type="button" class="btn btn-sm btn-link p-0 ms-2" data-criar-utilizador @click="utilizadorPortal(e.encarregado)">
                    {{ e.encarregado.estadoAcesso === 'activo' ? 'Nova palavra-passe' : 'Criar utilizador' }}</button>
                </template>
              </li>
              <li v-if="!aluno.encarregados.length" class="list-group-item text-body-secondary">Sem encarregados registados.</li>
            </ul>
            <form v-if="ehSecretaria && novoEE" class="card-body border-top" @submit.prevent="acrescentarEncarregado">
              <div class="row g-2">
                <div class="col-md-5"><label class="form-label small" for="ee-nome">Nome</label><input id="ee-nome" v-model="ee.nome" class="form-control form-control-sm" required /></div>
                <div class="col-md-4"><label class="form-label small" for="ee-tel">Telefone <span class="text-body-secondary">(se tiver)</span></label><input id="ee-tel" v-model="ee.telefone" type="tel" class="form-control form-control-sm" @change="procurarTelefone" /></div>
                <div class="col-md-3"><label class="form-label small" for="ee-par">Parentesco</label><input id="ee-par" v-model="ee.parentesco" class="form-control form-control-sm" required /></div>
              </div>
              <p v-if="conhecido" class="small alert alert-info py-1 px-2 mt-2 mb-0" role="status" data-encarregado-conhecido>
                Este número já é de <strong>{{ conhecido.nome }}</strong>
                <template v-if="conhecido.alunos?.length">(encarregado de {{ conhecido.alunos.map((a) => a.nome).join(', ') }})</template>.
                Fica ligado ao mesmo encarregado{{ conhecido.acessoPortal ? ', que passa a ver também este aluno no portal' : '' }}.
              </p>
              <div class="d-flex gap-2 mt-2">
                <button type="submit" class="btn btn-sm btn-outline-primary" :disabled="accao.ocupado.value">Acrescentar</button>
                <button type="button" class="btn btn-sm btn-link" @click="novoEE = false">Cancelar</button>
              </div>
            </form>
          </div>
        </section>
      </div>

      <!-- Matrículas e histórico escolar -->
      <div v-show="activo === 'matriculas'" id="painel-matriculas" class="painel" role="tabpanel" aria-labelledby="sep-matriculas">
          <div v-if="aluno.matriculas" class="card shadow-sm">
            <div class="card-header">Matrículas</div>
            <ul class="list-group list-group-flush">
              <li v-for="m in aluno.matriculas" :key="m.id" class="list-group-item d-flex justify-content-between">
                <span>{{ m.anoLectivoDesignacao }} · <RouterLink :to="{ name: 'turma', params: { id: m.turma } }">{{ m.turmaDesignacao }}</RouterLink></span>
                <span class="small">{{ m.tipo === 'confirmacao' ? 'Confirmação' : 'Matrícula' }} ·
                  <span :class="m.estado === 'activa' ? 'text-success' : 'text-body-secondary'">{{ m.estado }}</span></span>
              </li>
              <li v-if="!aluno.matriculas.length" class="list-group-item text-body-secondary">Ainda sem matrícula. Matricule a partir da página da turma.</li>
            </ul>
            <form v-if="ehSecretaria && ultima" class="card-body border-top" @submit.prevent="confirmar">
              <h2 class="h6">Confirmar matrícula noutro ano lectivo</h2>
              <div class="row g-2">
                <div class="col-6"><label class="form-label small" for="cf-ano">Ano lectivo</label>
                  <select id="cf-ano" v-model="anoNovo" class="form-select form-select-sm" @change="escolherAno">
                    <option value="">—</option>
                    <option v-for="a in anos.dados.value.filter((x) => x.id !== ultima.anoLectivo)" :key="a.id" :value="a.id">{{ a.designacao }}</option>
                  </select></div>
                <div class="col-6"><label class="form-label small" for="cf-turma">Turma</label>
                  <select id="cf-turma" v-model="turmaNova" class="form-select form-select-sm" :disabled="!turmasAno.length">
                    <option value="">—</option>
                    <option v-for="t in turmasAno" :key="t.id" :value="t.id">{{ t.designacao }} ({{ t.totalAlunos }}/{{ t.capacidade }})</option>
                  </select></div>
              </div>
              <p v-if="anoNovo && !turmasAno.length" class="small text-body-secondary mt-2 mb-0">Esse ano lectivo ainda não tem turmas.</p>
              <button type="submit" class="btn btn-sm btn-outline-primary mt-2" :disabled="!turmaNova || accao.ocupado.value">Confirmar</button>
            </form>
          </div>
          <HistoricoAluno v-if="podeDarAcesso && visitados.has('matriculas')" :key="aluno.id" :aluno="aluno" />
      </div>

      <template v-if="podeDarAcesso">
        <div v-show="activo === 'documentos'" id="painel-documentos" class="painel" role="tabpanel" aria-labelledby="sep-documentos">
          <DocumentosAluno v-if="visitados.has('documentos')" :key="aluno.id" :aluno="aluno" />
        </div>
        <div v-show="activo === 'pagamentos'" id="painel-pagamentos" class="painel" role="tabpanel" aria-labelledby="sep-pagamentos">
          <FinancasAluno :key="aluno.id" :aluno-id="aluno.id" @totais="dividas = $event" />
        </div>
      </template>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.ficha-topo { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem 1rem; margin: 0.5rem 0 1rem; }
.ficha-avatar {
  width: 52px; height: 52px; flex: none; border-radius: 50%;
  background: var(--ge-azul); color: #fff; font-weight: 700; font-size: 1.05rem;
  display: flex; align-items: center; justify-content: center;
}
.ficha-titulo { min-width: 0; flex: 1 1 12rem; }
.ficha-resumo { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; font-size: 0.875rem; color: var(--bs-secondary-color); }
.ficha-resumo strong { color: var(--bs-body-color); }
/* No telemóvel os separadores deslizam na horizontal em vez de partir a linha */
.ficha-separadores { flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.ficha-separadores .nav-link { white-space: nowrap; display: inline-flex; align-items: center; gap: 0.4rem; }
.contagem {
  min-width: 1.4rem; padding: 0 0.35rem; border-radius: 999px; font-size: 0.75rem; line-height: 1.4rem;
  background: var(--bs-secondary-bg); color: var(--bs-secondary-color); text-align: center;
}
.nav-link.active .contagem { background: var(--bs-primary-bg-subtle); color: var(--bs-primary); }
@media (max-width: 575.98px) {
  .ficha-avatar { width: 44px; height: 44px; font-size: 0.95rem; }
  .ficha-topo h1 { font-size: 1.2rem; }
  /* Os quatro separadores cabem na largura do telemóvel */
  .ficha-separadores .nav-item { flex: 1 1 auto; }
  .ficha-separadores .nav-link { width: 100%; justify-content: center; padding-inline: 0.4rem; font-size: 0.85rem; }
  .ficha-separadores .contagem { display: none; }
}
/* Os cartões dos separadores não precisam da margem de cima do primeiro */
.painel > :deep(.card:first-child) { margin-top: 0 !important; }
</style>
