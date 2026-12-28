<script setup>
import { computed, ref } from 'vue';
import { inicio as recursoInicio } from '@/api/recursos/academico.js';
import { usePedido } from '@/composables/usePedido.js';
import { useAutenticacao, NOMES_PERFIL } from '@/stores/autenticacao.js';
import { iniciais, primeiroNome } from '@/util/disciplinas.js';
import { kz } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import InicioPedagogico from '@/components/InicioPedagogico.vue';
import InicioAdministrativo from '@/components/InicioAdministrativo.vue';
import TransicaoClasses from '@/components/TransicaoClasses.vue';
import QuadroHonra from '@/components/QuadroHonra.vue';
import { PERFIS_QUADRO_ESPECIAL } from '@/util/quadroHonra.js';
import { vOnda } from '@/directivas/onda.js';
import { useLogotipo } from '@/composables/useLogotipo.js';

// Início da direcção, secretaria e coordenação: a escola num relance e o que precisa de atenção.
// Na direcção pedagógica (director e subdirector pedagógico) é o único início: junta o trimestre, as finanças e a
// transição por classe (antes na página «Painel»); os atalhos e a grelha das turmas saem, porque repetem o menu e
// a página Turmas. O subdirector administrativo tem o mesmo painel do director (sem os atalhos nem a grelha das
// turmas), só com as partes das suas páginas. A secretaria e a coordenação mantêm os atalhos e as turmas do ano lectivo.
const auth = useAutenticacao();
const { imagem: logotipo } = useLogotipo();
const perfil = auth.perfil;
const inicio = usePedido(() => recursoInicio.escola());
const e = computed(() => inicio.dados.value);

const ATALHOS = {
  secretaria: [
    { chave: 'matriculas', titulo: 'Matrículas', texto: 'Aluno novo ou lista', to: { name: 'matriculas' } },
    { chave: 'alunos', titulo: 'Alunos', texto: 'Processos e encarregados', to: { name: 'alunos' } },
    { chave: 'pagamentos', titulo: 'Pagamentos', texto: 'Receber e emitir recibos', to: { name: 'pagamentos' } },
    { chave: 'pedidos-documentos', titulo: 'Documentos', texto: 'Pedidos por tratar', to: { name: 'pedidos-documentos' } },
    { chave: 'turmas', titulo: 'Turmas', texto: 'Criar e matricular', to: { name: 'turmas' } },
    { chave: 'estagios', titulo: 'Estágios', texto: 'Estágio e TFC', to: { name: 'estagios' } },
  ],
  coordenador: [
    { chave: 'configuracao', titulo: 'Cursos e planos', texto: 'Disciplinas-chave', to: { name: 'configuracao' } },
    { chave: 'turmas', titulo: 'Turmas', texto: 'Atribuir professores', to: { name: 'turmas' } },
    { chave: 'alunos', titulo: 'Alunos', texto: 'Consultar processos', to: { name: 'alunos' } },
    { chave: 'estagios', titulo: 'Estágios', texto: 'Estágio e TFC', to: { name: 'estagios' } },
  ],
};
const CORES = ['disc-cor-0', 'disc-cor-1', 'disc-cor-2', 'disc-cor-5', 'disc-cor-4', 'disc-cor-3'];
const atalhos = (ATALHOS[perfil] ?? []).map((a, i) => ({ ...a, cor: CORES[i % CORES.length] }));

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** O que precisa de atenção, conforme o perfil; só aparecem os itens com algo por fazer. Cada aviso abre a página já filtrada. */
const atencao = computed(() => {
  const x = e.value;
  if (!x?.pendencias) return [];
  const p = x.pendencias;
  const itens = [];
  if (auth.pedagogica && x.trimestre && p.porPublicar) {
    itens.push({ chave: 'publicar', icone: 'notas', cor: 'disc-cor-1', to: { name: 'acompanhamento', query: { separador: 'lancamento', publicar: '1' } },
                 titulo: `${x.trimestre.numero}.º trimestre por publicar`,
                 texto: `${plural(p.porPublicar, 'turma ainda não publicou', 'turmas ainda não publicaram')} as notas.` });
  }
  if ((auth.pedagogica || perfil === 'coordenador') && p.disciplinasPorAtribuir) {
    itens.push({ chave: 'atribuir', icone: 'turmas', cor: 'disc-cor-4', to: { name: 'distribuicao', query: { sem: '1' } },
                 titulo: 'Disciplinas sem professor',
                 texto: `${plural(p.disciplinasPorAtribuir, 'disciplina do plano ainda não tem', 'disciplinas do plano ainda não têm')} professor atribuído.` });
  }
  if (auth.pedagogica && p.turmasSemDirector) {
    itens.push({ chave: 'dt', icone: 'direccao-turma', cor: 'disc-cor-0', to: { name: 'turmas', query: { filtro: 'sem-dt' } },
                 titulo: 'Turmas sem director de turma', texto: `${plural(p.turmasSemDirector, 'turma', 'turmas')} sem director de turma.` });
  }
  if ((auth.administrativa || perfil === 'secretaria') && p.turmasCheias) {
    itens.push({ chave: 'cheias', icone: 'matriculas', cor: 'disc-cor-5', to: { name: 'turmas', query: { filtro: 'cheias' } },
                 titulo: 'Turmas cheias', texto: `${plural(p.turmasCheias, 'turma chegou', 'turmas chegaram')} à lotação máxima.` });
  }
  if (p.pedidosAcesso) {
    itens.push({ chave: 'pedidos-acesso', icone: 'alunos', cor: 'disc-cor-2', to: { name: 'acessos-portal' },
                 titulo: 'Pedidos de acesso ao portal',
                 texto: `${plural(p.pedidosAcesso, 'encarregado pediu', 'encarregados pediram')} acesso. Confirme e envie o código.` });
  }
  const pd = p.pedidosDocumentos;
  if (pd && pd.pendentes + pd.prontos) {
    itens.push({ chave: 'pedidos-documentos', icone: 'pedidos-documentos', cor: 'disc-cor-1', to: { name: 'pedidos-documentos' },
                 titulo: 'Pedidos de documentos',
                 texto: [pd.pendentes ? plural(pd.pendentes, 'pendente', 'pendentes') : '', pd.prontos ? `${plural(pd.prontos, 'pronto', 'prontos')} por entregar` : '']
                   .filter(Boolean).join(' · ') + '.' });
  }
  const f = p.facturas; // só o director, e só com a facturação electrónica ligada
  if (f) {
    itens.push({ chave: 'facturas', icone: 'pagamentos', cor: 'disc-cor-3', to: { name: 'pagamentos', query: { separador: 'facturas' } },
                 titulo: 'Facturas por resolver na AGT',
                 texto: [f.rejeitados ? plural(f.rejeitados, 'recusada', 'recusadas') : '', f.atrasados ? `${f.atrasados} há mais de 12 horas sem resposta` : '',
                   f.paragens ? 'os envios estão parados' : '', f.impedimento ? 'não se pode emitir' : '',
                   f.diasSemComunicar ? `há ${f.diasSemComunicar} dias sem resposta da AGT` : '', f.contingencias ? 'falta avisar a AGT de que emitiu em contingência' : '',
                   f.recusadas ? `${plural(f.recusadas, 'recusada', 'recusadas')} pelo encarregado` : '',
                   f.porFacturar ? `${plural(f.porFacturar, 'pagamento', 'pagamentos')} por facturar com o prazo a acabar` : '',
                   f.adiantamentos ? 'há meses adiantados por facturar' : '',
                   f.diferencas ? plural(f.diferencas, 'diferença com a AGT', 'diferenças com a AGT') : ''].filter(Boolean).join(' · ') + '.' });
  }
  if (x.financas?.alunosEmDivida) {
    itens.push({ chave: 'dividas', icone: 'pagamentos', cor: 'disc-cor-3', to: { name: 'pagamentos' },
                 titulo: 'Propinas em atraso',
                 texto: `${plural(x.financas.alunosEmDivida, 'aluno deve', 'alunos devem')} ${kz(x.financas.emAtraso)}.` });
  }
  return itens;
});

/** O cartão simples das propinas fica para a secretaria; a direcção administrativa tem o seu (InicioAdministrativo). */
const cartaoPropinas = computed(() => !!e.value?.financas && !auth.administrativa);

const nomeMes = computed(() => {
  const m = e.value?.financas?.mes;
  if (!m) return '';
  const [a, n] = m.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-PT', { month: 'long' }).format(new Date(a, n - 1, 1));
});

// Turmas: procura rápida quando há muitas
const procura = ref('');
const turmasVisiveis = computed(() => {
  const lista = e.value?.turmas ?? [];
  const q = procura.value.trim().toLowerCase();
  return q ? lista.filter((t) => t.designacao.toLowerCase().includes(q) || (t.directorTurma ?? '').toLowerCase().includes(q)) : lista;
});
const lotacao = (t) => Math.min(100, Math.round((100 * t.totalAlunos) / Math.max(1, t.capacidade)));
</script>

<template>
  <EstadoPedido :carregando="inicio.carregando.value" :erro="inicio.erro.value" @repetir="inicio.executar()">
    <template v-if="e">
      <!-- A escola num relance -->
      <section class="cartao-azul mb-4">
        <div class="d-flex flex-wrap align-items-center gap-3 position-relative" style="z-index: 1">
          <!-- Com logótipo, a escola aparece aqui; sem ele, as iniciais de quem entrou -->
          <span v-if="logotipo" class="avatar-grande avatar-logotipo"><img :src="logotipo" :alt="`Logótipo de ${auth.utilizador.escola?.nome ?? 'escola'}`" /></span>
          <span v-else class="avatar-grande" aria-hidden="true">{{ iniciais(auth.utilizador.nome) }}</span>
          <div class="flex-grow-1 min-w-0">
            <p class="texto-suave small mb-1">{{ NOMES_PERFIL[perfil] }}<template v-if="auth.utilizador.escola"> · {{ auth.utilizador.escola.nome }}</template></p>
            <h1 class="h3 mb-2">Olá, {{ primeiroNome(auth.utilizador.nome) }}</h1>
            <div class="d-flex flex-wrap gap-2">
              <span v-if="e.anoLectivo" class="etiqueta-clara">Ano lectivo {{ e.anoLectivo.designacao }}</span>
              <span v-if="e.trimestre" class="etiqueta-clara">
                {{ e.trimestre.numero }}.º trimestre · {{ e.trimestre.aberto ? 'aberto para notas' : 'fechado' }}
              </span>
            </div>
          </div>
          <dl class="numeros mb-0">
            <div><dt>Alunos</dt><dd>{{ e.totais.alunos }}</dd></div>
            <div><dt>Turmas</dt><dd>{{ e.totais.turmas }}</dd></div>
            <div><dt>Professores</dt><dd>{{ e.totais.professores }}</dd></div>
          </dl>
        </div>
      </section>

      <div v-if="!e.anoLectivo" class="alert alert-warning d-flex flex-wrap align-items-center justify-content-between gap-2">
        <span>Ainda não há um ano lectivo activo. Sem ele não se criam turmas nem matrículas.</span>
        <RouterLink v-if="auth.pedagogica" class="btn btn-sm btn-warning" :to="{ name: 'configuracao' }">Configurar o ano lectivo</RouterLink>
      </div>

      <div class="row g-4 mb-4">
        <!-- Precisa de atenção -->
        <section v-if="e.anoLectivo" class="col-12" :class="{ 'col-xl-7': cartaoPropinas }" aria-labelledby="titulo-atencao">
          <h2 id="titulo-atencao" class="h5 mb-3">Precisa de atenção</h2>
          <div v-if="atencao.length === 0" class="tudo-em-dia">
            <span class="tudo-icone" aria-hidden="true">✓</span>
            <span><strong>Tudo em dia.</strong> Não há nada pendente neste momento.</span>
          </div>
          <ul v-else class="lista-atencao list-unstyled mb-0">
            <li v-for="i in atencao" :key="i.chave">
              <RouterLink v-onda :to="i.to" class="item-atencao">
                <span class="atalho-icone mb-0" :class="i.cor"><IconeMenu :nome="i.icone" :tamanho="20" /></span>
                <span class="min-w-0 flex-grow-1">
                  <span class="d-block fw-semibold">{{ i.titulo }}</span>
                  <span class="d-block small text-body-secondary">{{ i.texto }}</span>
                </span>
                <IconeMenu nome="seta" :tamanho="18" class="text-body-tertiary flex-none" />
              </RouterLink>
            </li>
          </ul>
        </section>

        <!-- Propinas do mês -->
        <section v-if="cartaoPropinas" class="col-12" :class="{ 'col-xl-5': e.anoLectivo }" aria-labelledby="titulo-propinas">
          <h2 id="titulo-propinas" class="h5 mb-3">Propinas</h2>
          <div class="card">
            <div class="card-body d-grid gap-3 propinas">
              <div>
                <div class="small text-body-secondary">Recebido em {{ nomeMes }}</div>
                <div class="valor text-success">{{ kz(e.financas.recebidoMes) }}</div>
                <div class="small text-body-secondary">{{ plural(e.financas.pagamentosMes, 'pagamento', 'pagamentos') }}</div>
              </div>
              <div>
                <div class="small text-body-secondary">Em atraso</div>
                <div class="valor" :class="e.financas.emAtraso ? 'text-danger' : ''">{{ kz(e.financas.emAtraso) }}</div>
                <div class="small text-body-secondary">{{ plural(e.financas.alunosEmDivida, 'aluno', 'alunos') }}</div>
              </div>
            </div>
            <div class="card-footer bg-transparent">
              <RouterLink :to="{ name: 'pagamentos' }" class="small fw-semibold">Abrir os pagamentos</RouterLink>
            </div>
          </div>
        </section>
      </div>

      <!-- Quadro de honra: os melhores alunos da escola inteira (médias de 15 ou mais, por trimestre ou no ano), ou de uma turma -->
      <QuadroHonra v-if="e.anoLectivo" url="/quadro-honra" ambito="Os melhores alunos da escola"
                   :ligacao-especial="PERFIS_QUADRO_ESPECIAL.includes(perfil)" class="mb-4" />

      <!-- Início próprio da direcção: pedagógico (director e subdirector pedagógico), finanças e secretaria (director e subdirector administrativo) -->
      <InicioPedagogico v-if="auth.pedagogica && e.anoLectivo" />
      <InicioAdministrativo v-if="auth.administrativa" :pedidos-documentos="e.pendencias?.pedidosDocumentos" />
      <TransicaoClasses v-if="auth.pedagogica && e.anoLectivo" />

      <!-- Acesso rápido: só secretaria e coordenação (a direcção — director e subdirectores — tem o mesmo painel, sem atalhos) -->
      <template v-if="atalhos.length">
      <h2 class="h5 mb-3">Acesso rápido</h2>
      <div class="atalhos mb-4">
        <RouterLink v-for="t in atalhos" :key="t.chave" v-onda :to="t.to" class="atalho">
          <span class="atalho-icone" :class="t.cor"><IconeMenu :nome="t.chave" :tamanho="22" /></span>
          <span class="atalho-titulo">{{ t.titulo }}</span>
          <span class="atalho-texto">{{ t.texto }}</span>
        </RouterLink>
      </div>
      </template>

      <!-- Turmas do ano lectivo: só secretaria e coordenação (na direcção estão na página Turmas) -->
      <section v-if="e.anoLectivo && !auth.pedagogica && !auth.administrativa" aria-labelledby="titulo-turmas">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 id="titulo-turmas" class="h5 mb-0">Turmas do ano lectivo</h2>
          <input v-if="e.turmas.length > 6" v-model="procura" type="search" class="form-control form-control-sm procura"
                 placeholder="Procurar turma ou director" aria-label="Procurar turma ou director de turma">
        </div>
        <div v-if="e.turmas.length === 0" class="vazio text-body-secondary small">Ainda não há turmas neste ano lectivo.</div>
        <div v-else-if="turmasVisiveis.length === 0" class="vazio text-body-secondary small">Nenhuma turma corresponde à procura.</div>
        <div v-else class="row g-3">
          <div v-for="t in turmasVisiveis" :key="t.id" class="col-12 col-md-6 col-xxl-4">
            <RouterLink :to="{ name: 'turma', params: { id: t.id } }" class="card h-100 cartao-turma text-decoration-none">
              <div class="card-body">
                <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                  <h3 class="h6 mb-0 text-primary-emphasis">{{ t.designacao }}</h3>
                  <span v-if="t.sala" class="badge text-bg-light border flex-none" :title="`Sala: ${t.sala}`">{{ t.sala }}</span>
                </div>
                <p class="small mb-3" :class="t.directorTurma ? 'text-body-secondary' : 'text-warning-emphasis'">
                  {{ t.directorTurma ? `DT: ${t.directorTurma}` : 'Sem director de turma' }}
                </p>
                <div class="d-flex justify-content-between small mb-1">
                  <span class="text-body-secondary">Lotação</span>
                  <span class="fw-semibold text-body">{{ t.totalAlunos }}/{{ t.capacidade }} alunos</span>
                </div>
                <div class="progress mb-3" role="progressbar" :aria-label="`Lotação de ${t.designacao}`"
                     :aria-valuenow="lotacao(t)" aria-valuemin="0" aria-valuemax="100" style="height: 0.45rem">
                  <div class="progress-bar" :class="lotacao(t) >= 100 ? 'bg-danger' : lotacao(t) >= 90 ? 'bg-warning' : ''"
                       :style="{ width: `${lotacao(t)}%` }"></div>
                </div>
                <div class="d-flex flex-wrap align-items-center gap-1">
                  <template v-if="t.avaliacao === 'numerica'">
                    <span v-for="n in 3" :key="n" class="tri" :class="{ publicado: t.publicados.includes(n) }"
                          :title="t.publicados.includes(n) ? `${n}.º trimestre publicado` : `${n}.º trimestre por publicar`">
                      <span class="visually-hidden">{{ t.publicados.includes(n) ? `${n}.º trimestre publicado` : `${n}.º trimestre por publicar` }}</span>
                      <span aria-hidden="true">{{ n }}.º{{ t.publicados.includes(n) ? ' ✓' : '' }}</span>
                    </span>
                  </template>
                  <span v-else class="tri">{{ t.avaliacao === 'estagio' ? 'Estágio e TFC' : 'Avaliação descritiva' }}</span>
                  <span v-if="t.disciplinasPorAtribuir" class="badge rounded-pill text-bg-warning ms-auto">
                    {{ plural(t.disciplinasPorAtribuir, 'disciplina', 'disciplinas') }} sem professor
                  </span>
                </div>
              </div>
            </RouterLink>
          </div>
        </div>
      </section>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.min-w-0 { min-width: 0; }
.flex-none { flex: none; }
.lista-atencao { display: grid; gap: 0.5rem; }
.item-atencao {
  display: flex; align-items: center; gap: 0.85rem; padding: 0.75rem 1rem; border-radius: 0.875rem;
  background: var(--bs-body-bg); border: 1px solid var(--ge-borda); color: var(--bs-body-color); text-decoration: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.item-atencao:hover { border-color: var(--bs-primary-border-subtle); box-shadow: 0 6px 18px rgba(16, 35, 58, 0.07); }
.tudo-em-dia {
  display: flex; align-items: center; gap: 0.75rem; padding: 1rem; border-radius: 0.875rem;
  background: var(--bs-success-bg-subtle); color: var(--bs-success-text-emphasis); border: 1px solid var(--bs-success-border-subtle);
}
.tudo-icone {
  display: inline-flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; border-radius: 50%;
  background: var(--bs-success); color: #fff; font-weight: 700; flex: none;
}
.propinas { grid-template-columns: 1fr 1fr; }
.valor { font-size: var(--ge-fs-20); font-weight: 800; line-height: 1.3; }
.procura { max-width: 16rem; }
.cartao-turma { transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease; }
.cartao-turma:hover { border-color: var(--bs-primary-border-subtle); box-shadow: 0 6px 18px rgba(16, 35, 58, 0.07); transform: translateY(-2px); }
.tri {
  display: inline-block; padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600;
  background: var(--bs-tertiary-bg); color: var(--bs-secondary-color); border: 1px solid var(--bs-border-color);
}
.tri.publicado { background: var(--bs-success-bg-subtle); color: var(--bs-success-text-emphasis); border-color: var(--bs-success-border-subtle); }
.vazio { padding: 1.25rem; border: 1px dashed var(--bs-border-color); border-radius: 0.875rem; text-align: center; }
@media (max-width: 575.98px) { .procura { max-width: none; } }
@media (prefers-reduced-motion: reduce) {
  .item-atencao, .cartao-turma { transition: none; }
  .cartao-turma:hover { transform: none; }
}
</style>
