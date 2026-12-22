<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { alunos as recursoAlunos } from '@/api/recursos/alunos.js';
import { partesRealce } from '@/util/pesquisa.js';
import IconeMenu from '@/components/IconeMenu.vue';

// Pesquisa rápida no menu: escreve-se o nome ou o n.º de processo e abre-se a ficha do aluno.
// Atalho: «/» ou Ctrl+K em qualquer página.
const LIMITE = 6;
const router = useRouter();
const entrada = ref(null);
const termo = ref('');
const resultados = ref([]);
const total = ref(0);
const estado = ref('parado'); // parado | aprocurar | pronto | erro
const activo = ref(-1);
const aberta = ref(false);

const curto = computed(() => termo.value.trim().length < 2);
const mostrar = computed(() => aberta.value && termo.value.trim().length > 0);
const idOpcao = (i) => `pesquisa-rapida-${i}`;

let espera;
let pedido = 0;
function escrever() {
  aberta.value = true;
  activo.value = -1;
  clearTimeout(espera);
  if (curto.value) { resultados.value = []; estado.value = 'parado'; return; }
  estado.value = 'aprocurar';
  espera = setTimeout(procurar, 250);
}
async function procurar() {
  const meu = ++pedido;
  const procura = termo.value.trim();
  try {
    const r = await recursoAlunos.listar({ pesquisa: procura, limite: LIMITE });
    if (meu !== pedido) return; // chegou uma resposta antiga: ignora-se
    resultados.value = r.dados;
    total.value = r.total;
    activo.value = r.dados.length ? 0 : -1;
    estado.value = 'pronto';
  } catch {
    if (meu === pedido) estado.value = 'erro';
  }
}

function limpar() {
  clearTimeout(espera);
  pedido++;
  termo.value = '';
  resultados.value = [];
  estado.value = 'parado';
  aberta.value = false;
}
function abrirAluno(a) {
  limpar();
  entrada.value?.blur();
  router.push({ name: 'aluno', params: { id: a.id } });
}
function verTodos() {
  const procura = termo.value.trim();
  limpar();
  entrada.value?.blur();
  router.push({ name: 'alunos', query: { pesquisa: procura } });
}

// Setas para escolher, Enter para abrir, Esc para fechar
function tecla(e) {
  const n = resultados.value.length;
  if (e.key === 'ArrowDown' && n) { e.preventDefault(); aberta.value = true; activo.value = (activo.value + 1) % n; }
  else if (e.key === 'ArrowUp' && n) { e.preventDefault(); activo.value = (activo.value - 1 + n) % n; }
  else if (e.key === 'Enter') {
    e.preventDefault();
    if (estado.value === 'pronto' && resultados.value[activo.value]) abrirAluno(resultados.value[activo.value]);
    else if (!curto.value) { clearTimeout(espera); procurar(); }
  } else if (e.key === 'Escape') {
    if (termo.value) { e.stopPropagation(); limpar(); } else entrada.value?.blur();
  }
}

// Fecha a lista ao sair da caixa (depois de um clique num resultado ter tempo de contar)
function sair() { setTimeout(() => { if (document.activeElement !== entrada.value) aberta.value = false; }, 150); }

function atalho(e) {
  const alvo = e.target;
  const aEscrever = alvo instanceof HTMLElement && (alvo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName));
  if ((e.key === '/' && !aEscrever && !e.ctrlKey && !e.metaKey && !e.altKey) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
    if (!entrada.value || entrada.value.offsetParent === null) return; // escondida (menu do telemóvel fechado)
    e.preventDefault();
    entrada.value.focus();
    entrada.value.select();
  }
}
onMounted(() => document.addEventListener('keydown', atalho));
onBeforeUnmount(() => { document.removeEventListener('keydown', atalho); clearTimeout(espera); });

defineExpose({ focar: () => entrada.value?.focus() });
</script>

<template>
  <div class="pesquisa-rapida" role="search">
    <label for="pesquisa-rapida" class="visually-hidden">Pesquisa rápida</label>
    <div class="caixa">
      <IconeMenu nome="pesquisa" :tamanho="17" class="lupa" />
      <input id="pesquisa-rapida" ref="entrada" v-model="termo" type="search" autocomplete="off" spellcheck="false"
             placeholder="Pesquisar aluno…" title="Nome ou n.º de processo do aluno" role="combobox" aria-autocomplete="list" aria-controls="pesquisa-rapida-lista"
             :aria-expanded="mostrar && resultados.length > 0"
             :aria-activedescendant="mostrar && activo >= 0 ? idOpcao(activo) : undefined"
             @input="escrever" @keydown="tecla" @focus="aberta = true" @blur="sair" />
      <kbd v-if="!termo" class="atalho-tecla d-none d-lg-inline" title="Carregue em / para pesquisar">/</kbd>
    </div>

    <div v-show="mostrar" class="resultados">
      <ul v-if="resultados.length" id="pesquisa-rapida-lista" role="listbox" aria-label="Resultados">
        <li v-for="(a, i) in resultados" :id="idOpcao(i)" :key="a.id" role="option" :aria-selected="i === activo"
            :class="{ activo: i === activo }" @mousedown.prevent="abrirAluno(a)" @mousemove="activo = i">
          <span class="nome"><template v-for="(p, k) in partesRealce(a.nome, termo)" :key="k"><mark v-if="p.realce">{{ p.texto }}</mark><template v-else>{{ p.texto }}</template></template></span>
          <span class="extra">
            <template v-for="(p, k) in partesRealce(a.numeroProcesso, termo)" :key="k"><mark v-if="p.realce">{{ p.texto }}</mark><template v-else>{{ p.texto }}</template></template>
            · {{ a.turma ?? 'sem turma' }}<template v-if="a.estado !== 'activo'"> · inactivo</template>
          </span>
        </li>
      </ul>
      <p class="aviso" aria-live="polite">
        <template v-if="curto">Escreva pelo menos 2 letras.</template>
        <template v-else-if="estado === 'aprocurar' && !resultados.length">A procurar…</template>
        <template v-else-if="estado === 'erro'">Não foi possível pesquisar. Verifique a ligação.</template>
        <template v-else-if="estado === 'pronto' && !resultados.length">Nenhum aluno encontrado.</template>
        <button v-else-if="estado === 'pronto' && total > resultados.length" type="button" class="ver-todos"
                @mousedown.prevent="verTodos">Ver os {{ total }} resultados</button>
      </p>
    </div>
  </div>
</template>

<style scoped>
.caixa { position: relative; display: flex; align-items: center; }
.lupa { position: absolute; left: 0.75rem; color: #e3f2fd; pointer-events: none; }
input {
  width: 100%; min-height: 42px; padding: 0 2.25rem 0 2.4rem; border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.07); color: #fff; font-size: 0.875rem;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}
input::placeholder { color: #e3f2fd; }
input:focus { outline: none; border-color: var(--ge-amarelo); background: rgba(255, 255, 255, 0.11); box-shadow: 0 0 0 3px rgba(251, 188, 5, 0.25); }
input::-webkit-search-cancel-button { filter: invert(1); opacity: 0.6; }
.atalho-tecla {
  position: absolute; right: 0.6rem; padding: 0 0.4rem; border-radius: 5px; font-size: 0.7rem; line-height: 1.3rem;
  background: rgba(255, 255, 255, 0.1); color: #e3f2fd; border: 1px solid rgba(255, 255, 255, 0.16); box-shadow: none;
}

/* Os resultados ficam por baixo da caixa, dentro do menu (empurram os itens) */
.resultados { margin-top: 0.4rem; border-radius: 10px; background: rgba(255, 255, 255, 0.06); overflow: hidden; }
ul { list-style: none; margin: 0; padding: 0.25rem; }
li {
  position: relative; display: flex; flex-direction: column; gap: 1px; padding: 0.45rem 0.65rem;
  border-radius: 8px; cursor: pointer; color: var(--ge-lateral-texto); line-height: 1.25;
}
li.activo { background: rgba(255, 255, 255, 0.11); color: #fff; }
li.activo::before {
  content: ''; position: absolute; left: 0; top: 7px; bottom: 7px; width: 3px; border-radius: 0 3px 3px 0; background: var(--ge-amarelo);
}
.nome { font-size: 0.875rem; font-weight: 600; color: #fff; overflow-wrap: anywhere; }
.extra { font-size: 0.75rem; color: #e3f2fd; }
mark { padding: 0; background: none; color: var(--ge-amarelo-texto); }
.aviso { margin: 0; padding: 0 0.9rem; font-size: 0.78rem; color: #e3f2fd; }
.aviso:not(:empty) { padding-block: 0.55rem 0.6rem; }
ul + .aviso:not(:empty) { padding-top: 0.15rem; }
.ver-todos { padding: 0; border: 0; background: none; color: var(--ge-amarelo-texto); font-weight: 600; font-size: 0.78rem; }
.ver-todos:hover { text-decoration: underline; }
</style>
