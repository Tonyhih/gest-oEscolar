<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { alunos as recursoAlunos } from '@/api/recursos/alunos.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

const auth = useAutenticacao();
const router = useRouter();
const route = useRoute();
// A pesquisa e a turma ficam no endereço: ao voltar da ficha de um aluno, a lista continua na mesma turma.
// «Ver os N resultados» da pesquisa rápida também chega aqui com ?pesquisa=
const doEndereco = () => ({ pesquisa: String(route.query.pesquisa ?? ''), turma: String(route.query.turma ?? '') });
const pesquisa = ref(doEndereco().pesquisa);
const turma = ref(doEndereco().turma);
const pagina = ref(1);

// Turmas do ano lectivo activo (as mesmas a que o perfil já tem acesso)
const turmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });

// Numa rede lenta, a resposta de uma turma escolhida antes não pode aparecer por cima da escolhida agora
let maisRecente;
function pedirAlunos() {
  const pedido = recursoAlunos.listar({
    pesquisa: pesquisa.value || undefined, turma: turma.value || undefined, pagina: pagina.value, limite: 20,
  }).then((r) => (pedido === maisRecente ? r : maisRecente),
    (e) => { if (pedido === maisRecente) throw e; return maisRecente; });
  maisRecente = pedido;
  return pedido;
}
const { dados, carregando, erro, executar } = usePedido(pedirAlunos, { inicial: { dados: [], total: 0, pagina: 1, limite: 20 } });

let espera = null;
function filtrar() {
  clearTimeout(espera);
  espera = null;
  pagina.value = 1;
  executar();
  router.replace({ query: { ...(pesquisa.value ? { pesquisa: pesquisa.value } : {}), ...(turma.value ? { turma: turma.value } : {}) } });
}
function pesquisar() {
  clearTimeout(espera);
  espera = setTimeout(filtrar, 300);
}
onBeforeUnmount(() => clearTimeout(espera));
// Quem abre um aluno logo depois de escrever ainda tem a pesquisa em espera: se ela corresse enquanto a ficha carrega,
// o router.replace anulava a abertura e a página ficava na lista
onBeforeRouteLeave(() => { clearTimeout(espera); espera = null; });
watch(() => route.query, () => {
  if (route.name !== 'alunos' || espera) return;
  const novo = doEndereco();
  if (novo.pesquisa === pesquisa.value && novo.turma === turma.value) return;
  pesquisa.value = novo.pesquisa; turma.value = novo.turma; pagina.value = 1; executar();
});
// Um endereço antigo pode trazer uma turma que já não existe (ou de outro ano): mostra todas
watch(turmas.dados, (lista) => {
  if (turma.value && lista.length && !lista.some((t) => t.id === turma.value)) { turma.value = ''; filtrar(); }
});
const textoVazio = computed(() => {
  if (turma.value) return pesquisa.value ? 'Nenhum aluno desta turma corresponde à pesquisa.' : 'Esta turma ainda não tem alunos matriculados.';
  return pesquisa.value ? 'Nenhum aluno encontrado.' : 'Ainda não há alunos registados.';
});
function irPara(p) { pagina.value = p; executar(); }

const mostrarForm = ref(false);
const accao = useAccao();
const novo = reactive({ nome: '', dataNascimento: '', sexo: 'F', numeroProcesso: '', naturalidade: '', morada: '', telefone: '' });
async function criar() {
  const corpo = Object.fromEntries(Object.entries(novo).filter(([, v]) => v !== ''));
  const r = await accao.correr(() => recursoAlunos.criar(corpo));
  if (r) router.push({ name: 'aluno', params: { id: r.id } });
}
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
    <h1 class="h4 mb-0">Alunos</h1>
    <div class="d-flex flex-wrap gap-2">
      <RouterLink v-if="auth.temPerfil('secretaria', 'director', 'subdirector_administrativo')" class="btn btn-outline-primary"
                  :to="{ name: 'acessos-portal' }">Pedidos de acesso</RouterLink>
      <button v-if="auth.temPerfil('secretaria', 'subdirector_administrativo')" type="button" class="btn btn-primary" @click="mostrarForm = !mostrarForm">
        {{ mostrarForm ? 'Cancelar' : 'Registar aluno' }}
      </button>
    </div>
  </div>

  <form v-if="mostrarForm" class="card card-body shadow-sm mb-3" @submit.prevent="criar">
    <MensagemAccao :erro="accao.erro.value" />
    <div class="row g-2">
      <div class="col-md-6"><label class="form-label" for="a-nome">Nome completo</label><input id="a-nome" v-model="novo.nome" class="form-control" required /></div>
      <div class="col-6 col-md-3"><label class="form-label" for="a-nasc">Data de nascimento</label><input id="a-nasc" v-model="novo.dataNascimento" type="date" class="form-control" required /></div>
      <div class="col-6 col-md-3">
        <label class="form-label" for="a-sexo">Sexo</label>
        <select id="a-sexo" v-model="novo.sexo" class="form-select"><option value="F">Feminino</option><option value="M">Masculino</option></select>
      </div>
      <div class="col-md-3"><label class="form-label" for="a-proc">N.º de processo</label><input id="a-proc" v-model="novo.numeroProcesso" class="form-control" aria-describedby="a-proc-ajuda" />
        <div id="a-proc-ajuda" class="form-text">Deixe vazio para gerar automaticamente.</div></div>
      <div class="col-md-3"><label class="form-label" for="a-nat">Naturalidade</label><input id="a-nat" v-model="novo.naturalidade" class="form-control" /></div>
      <div class="col-md-3"><label class="form-label" for="a-tel">Telefone</label><input id="a-tel" v-model="novo.telefone" type="tel" class="form-control" placeholder="+244 9xx xxx xxx" /></div>
      <div class="col-md-3"><label class="form-label" for="a-mor">Morada</label><input id="a-mor" v-model="novo.morada" class="form-control" /></div>
    </div>
    <div class="mt-3"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Registar</button></div>
  </form>

  <div class="row g-2 mb-2">
    <div class="col-md-4">
      <label for="filtro-turma" class="visually-hidden">Turma</label>
      <select id="filtro-turma" v-model="turma" class="form-select" @change="filtrar">
        <option value="">Todas as turmas</option>
        <option v-for="t in turmas.dados.value" :key="t.id" :value="t.id">{{ t.designacao }}</option>
      </select>
    </div>
    <div class="col-md-8">
      <label for="pesquisa" class="visually-hidden">Pesquisar alunos</label>
      <input id="pesquisa" v-model="pesquisa" type="search" class="form-control" placeholder="Pesquisar por nome ou n.º de processo" @input="pesquisar" />
    </div>
  </div>
  <EstadoPedido :carregando="carregando" :erro="erro" :vazio="dados.dados.length === 0"
                :texto-vazio="textoVazio" @repetir="executar()">
    <div class="list-group shadow-sm">
      <RouterLink v-for="a in dados.dados" :key="a.id" :to="{ name: 'aluno', params: { id: a.id } }"
                  class="list-group-item list-group-item-action d-flex flex-wrap justify-content-between gap-2">
        <span><strong>{{ a.nome }}</strong> <span class="small text-body-secondary">{{ a.numeroProcesso }}</span></span>
        <span class="small">{{ a.turma ?? 'Sem matrícula activa' }}<span v-if="a.estado !== 'activo'" class="badge text-bg-secondary ms-1">inactivo</span></span>
      </RouterLink>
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
