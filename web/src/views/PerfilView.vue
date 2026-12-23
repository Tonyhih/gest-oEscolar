<script setup>
import { computed, ref } from 'vue';
import { contas } from '@/api/recursos/acessos.js';
import { professores as recursoProfessores } from '@/api/recursos/academico.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { useAutenticacao, NOMES_PERFIL } from '@/stores/autenticacao.js';
import { corDisciplina, iniciais } from '@/util/disciplinas.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import BloqueioAparelho from '@/components/BloqueioAparelho.vue';

// Perfil do utilizador. O professor vê também a sua ficha (n.º de agente, habilitações) e o que lecciona.
const auth = useAutenticacao();
const u = computed(() => auth.utilizador);
const ehProfessor = auth.perfil === 'professor';
const area = usePedido(() => (ehProfessor ? recursoProfessores.eu() : Promise.resolve(null)));
const a = computed(() => area.dados.value);

// Confirmação do email: só um email confirmado serve para recuperar a palavra-passe («Esqueci a palavra-passe»)
const envio = useAccao();
const ligacaoEnviada = ref(false);
async function enviarConfirmacao() {
  const r = await envio.correr(() => contas.enviarConfirmacaoEmail());
  if (!r) return;
  if (r.estado === 'confirmado') { auth.actualizar().catch(() => {}); return; }
  ligacaoEnviada.value = true;
}
</script>

<template>
  <section class="cartao-azul mb-4">
    <div class="d-flex flex-wrap align-items-center gap-3 position-relative" style="z-index: 1">
      <span class="avatar-grande" aria-hidden="true">{{ iniciais(u.nome) }}</span>
      <div class="min-w-0">
        <p class="texto-suave small mb-1">O meu perfil</p>
        <h1 class="h3 mb-2">{{ u.nome }}</h1>
        <div class="d-flex flex-wrap gap-2">
          <span class="etiqueta-clara">{{ NOMES_PERFIL[auth.perfil] }}</span>
          <span v-if="u.escola" class="etiqueta-clara">{{ u.escola.nome }}</span>
          <span v-if="a?.numeroAgente" class="etiqueta-clara">N.º de agente {{ a.numeroAgente }}</span>
        </div>
      </div>
    </div>
  </section>

  <div class="row g-3">
    <div class="col-lg-7">
      <section class="card shadow-sm mb-3">
        <div class="card-header">Dados da conta</div>
        <div class="card-body">
          <dl class="dados mb-0">
            <dt>Nome</dt><dd>{{ u.nome }}</dd>
            <template v-if="u.nomeUtilizador"><dt>Utilizador</dt><dd class="font-monospace">{{ u.nomeUtilizador }}</dd></template>
            <dt>Email</dt>
            <dd>
              {{ u.email ?? "—" }}
              <span v-if="u.email && u.emailConfirmado" class="badge bg-success-subtle text-success-emphasis ms-1">Confirmado</span>
              <span v-else-if="u.email" class="badge bg-warning-subtle text-warning-emphasis ms-1">Por confirmar</span>
            </dd>
            <dt>Perfil</dt><dd>{{ NOMES_PERFIL[auth.perfil] }}</dd>
            <template v-if="u.escola"><dt>Escola</dt><dd>{{ u.escola.nome }}</dd></template>
          </dl>
          <div v-if="u.email && !u.emailConfirmado" class="confirmar-email mt-3">
            <p class="small mb-2">
              Confirme o email para poder recuperar a palavra-passe se um dia se esquecer dela.
              Enviamos uma ligação para <strong>{{ u.email }}</strong>.
            </p>
            <p v-if="ligacaoEnviada" class="small text-success mb-2" role="status">
              Ligação enviada. Abra o email e carregue em «Confirmar o email» (vale 7 dias).
            </p>
            <MensagemAccao :erro="envio.erro.value" />
            <button type="button" class="btn btn-sm btn-outline-primary" :disabled="envio.ocupado.value" @click="enviarConfirmacao">
              {{ envio.ocupado.value ? 'A enviar…' : ligacaoEnviada ? 'Enviar outra vez' : 'Enviar ligação de confirmação' }}
            </button>
          </div>
        </div>
      </section>

      <section v-if="ehProfessor" class="card shadow-sm mb-3">
        <div class="card-header">Ficha de professor</div>
        <EstadoPedido :carregando="area.carregando.value" :erro="area.erro.value" @repetir="area.executar()">
          <div v-if="a" class="card-body">
            <p v-if="!a.temFicha" class="text-body-secondary mb-0">A sua ficha ainda não foi criada pela direcção.</p>
            <template v-else>
              <dl class="dados">
                <dt>N.º de agente</dt><dd>{{ a.numeroAgente ?? '—' }}</dd>
                <dt>Habilitações</dt><dd>{{ a.habilitacoes ?? '—' }}</dd>
                <dt>Este ano</dt>
                <dd>{{ a.totais.turmas }} turma(s) · {{ a.totais.disciplinas }} disciplina(s) · {{ a.totais.alunos }} alunos</dd>
              </dl>
              <h2 class="h6 mt-3">Turmas e disciplinas</h2>
              <p v-if="a.turmas.length === 0" class="small text-body-secondary mb-0">Sem turmas no ano lectivo activo.</p>
              <ul v-else class="list-unstyled mb-0 turmas">
                <li v-for="t in a.turmas" :key="t.id">
                  <RouterLink :to="{ name: 'turma', params: { id: t.id } }" class="fw-semibold">{{ t.designacao }}</RouterLink>
                  <span v-if="t.ehDirectorTurma" class="badge bg-primary-subtle text-primary-emphasis ms-2">Director(a) de turma</span>
                  <div class="d-flex flex-wrap gap-1 mt-1">
                    <span v-for="d in t.disciplinas" :key="d.id" class="pastilha" :class="corDisciplina(d.sigla)" :title="d.nome">{{ d.sigla }}</span>
                  </div>
                </li>
              </ul>
            </template>
          </div>
        </EstadoPedido>
      </section>
    </div>

    <div class="col-lg-5">
      <section class="card shadow-sm mb-3">
        <div class="card-header">Segurança</div>
        <div class="card-body">
          <p v-if="auth.senhaGerida" class="small text-body-secondary mb-0">
            A sua palavra-passe foi gerada pelo sistema e é gerida pelo director da escola. Não a partilhe com ninguém;
            se precisar de uma nova, peça-a ao director.
          </p>
          <template v-else>
            <p class="small text-body-secondary">Use uma palavra-passe só sua, com pelo menos 8 caracteres. Não a partilhe com ninguém.</p>
            <RouterLink class="btn btn-primary d-inline-flex align-items-center gap-2" :to="{ name: 'trocar-palavra-passe' }">
              <IconeMenu nome="chave" :tamanho="16" />Alterar palavra-passe
            </RouterLink>
          </template>
        </div>
      </section>
      <BloqueioAparelho />
      <section class="card shadow-sm mb-3">
        <div class="card-header">Usar sem internet</div>
        <div class="card-body">
          <p class="small text-body-secondary">Veja o que está guardado neste telemóvel para abrir sem rede e actualize tudo de uma vez.</p>
          <RouterLink class="btn btn-outline-primary btn-sm" :to="{ name: 'sem-internet' }">Disponível sem internet</RouterLink>
        </div>
      </section>
      <div class="nota small text-body-secondary">
        Os seus dados são geridos pela direcção da escola. Se algo estiver errado (nome, email, n.º de agente ou disciplinas),
        peça a correcção à direcção.
      </div>
    </div>
  </div>
</template>

<style scoped>
.min-w-0 { min-width: 0; }
.dados { display: grid; grid-template-columns: max-content 1fr; gap: 0.5rem 1.25rem; }
.dados dt { font-weight: 500; color: var(--bs-secondary-color); }
.dados dd { margin: 0; word-break: break-word; }
.turmas li { padding: 0.6rem 0; border-top: 1px solid var(--ge-borda); }
.turmas li:first-child { border-top: 0; padding-top: 0; }
.pastilha {
  display: inline-block; padding: 0.1rem 0.5rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700;
  background: var(--disc-fundo); color: var(--disc-texto);
}
.nota { padding: 0.9rem 1rem; border-radius: 0.875rem; background: var(--bs-primary-bg-subtle); }
</style>
