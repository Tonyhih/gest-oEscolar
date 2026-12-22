<script setup>
// Secções do meio da apresentação do PJschool no ecrã de entrada (apresentação): os perfis, as funcionalidades, os
// factos em resumo e como funciona. Os botões dos perfis só avisam EntrarView («entrar» e «ajuda»). As secções têm a
// classe «revelar»: EntrarView observa-as e acrescenta «visivel» quando entram no ecrã.
import IconeMenu from '@/components/IconeMenu.vue';
import { PERFIS_ENTRADA, ORDEM_PERFIS } from '@/util/perfisEntrada.js';

defineEmits(['entrar', 'ajuda']);

const FUNCIONALIDADES = [
  { icone: 'notas', titulo: 'Avaliação contínua', texto: 'Cinco AV por trimestre, MAC ponderado, provas e MT calculadas pelo sistema.' },
  { icone: 'mapa-geral', titulo: 'Pautas e mapa geral', texto: 'Mini-pautas, pautas trimestrais e finais em PDF, prontas a afixar.' },
  { icone: 'conselho', titulo: 'Conselho de notas', texto: 'Votos, acta e relatório do fim do ano, conduzidos pelo director de turma.' },
  { icone: 'presencas', titulo: 'Faltas e avisos', texto: 'Faltas por aula e faltas vermelhas, com aviso ao encarregado no portal.' },
  { icone: 'matriculas', titulo: 'Matrículas', texto: 'Ficha do aluno novo, confirmação no ano seguinte e importação de listas.' },
  { icone: 'pagamentos', titulo: 'Propinas e recibos', texto: 'Preçário, mensalidades, dívidas por turma e recibos com número.' },
  { icone: 'carga-horaria', titulo: 'Carga horária', texto: 'Horas por semana de cada disciplina, por classe e curso, e a distribuição dos professores.' },
  { icone: 'portal', titulo: 'Portal da família', texto: 'Notas publicadas, faltas, provas e propinas para alunos e encarregados.' },
];
const PASSOS = [
  { titulo: 'A direcção prepara o ano', texto: 'Ano lectivo, trimestres, classes, turmas e professores de cada disciplina.' },
  { titulo: 'Os professores lançam', texto: 'Avaliações contínuas, provas e faltas, na grelha da turma, no computador ou no telemóvel.' },
  { titulo: 'A família acompanha', texto: 'Depois de publicadas, as notas aparecem no portal do aluno e do encarregado.' },
];
const FACTOS = [
  { valor: 'Iniciação à 13.ª', texto: 'classes do ensino geral e técnico-profissional' },
  { valor: '0–10 e 0–20', texto: 'escalas de avaliação por classe' },
  { valor: '5 perfis', texto: 'cada pessoa vê só o que lhe diz respeito' },
  { valor: 'PDF', texto: 'pautas, recibos, declarações e certificados' },
];
</script>

<template>
  <section id="perfis" class="seccao">
    <div class="cabeca-seccao revelar">
      <p class="sobretitulo-escuro">Um sistema, cinco perfis</p>
      <h2>Escolha o seu perfil</h2>
      <p>Cada pessoa entra com o seu utilizador e vê apenas o que lhe diz respeito.</p>
    </div>
    <div class="grelha-perfis">
      <article v-for="(chave, i) in ORDEM_PERFIS" :key="chave" class="cartao-perfil revelar" :style="{ transitionDelay: `${i * 70}ms` }">
        <span class="cartao-icone"><IconeMenu :nome="PERFIS_ENTRADA[chave].icone" :tamanho="24" /></span>
        <h3>{{ PERFIS_ENTRADA[chave].nome }}</h3>
        <p>{{ PERFIS_ENTRADA[chave].texto }}</p>
        <div class="cartao-accoes">
          <button type="button" class="btn btn-primary btn-sm" @click="$emit('entrar', chave)">Entrar como {{ PERFIS_ENTRADA[chave].nome.toLowerCase() }}</button>
          <button type="button" class="btn btn-link btn-sm" :aria-label="`Como aceder: ${PERFIS_ENTRADA[chave].nome}`" @click="$emit('ajuda', chave)">Como aceder</button>
        </div>
      </article>
    </div>
  </section>

  <section id="funcionalidades" class="seccao seccao-clara">
    <div class="cabeca-seccao revelar">
      <p class="sobretitulo-escuro">Funcionalidades</p>
      <h2>Tudo o que a escola precisa, num só lugar</h2>
      <p>Feito para o sistema de ensino angolano: da matrícula à pauta final.</p>
    </div>
    <div class="grelha-funcionalidades">
      <article v-for="(f, i) in FUNCIONALIDADES" :key="f.titulo" class="funcionalidade revelar" :style="{ transitionDelay: `${(i % 4) * 70}ms` }">
        <span class="func-icone"><IconeMenu :nome="f.icone" :tamanho="22" /></span>
        <h3>{{ f.titulo }}</h3>
        <p>{{ f.texto }}</p>
      </article>
    </div>
  </section>

  <section class="factos" aria-label="Em resumo">
    <div v-for="f in FACTOS" :key="f.valor" class="facto revelar">
      <strong>{{ f.valor }}</strong><span>{{ f.texto }}</span>
    </div>
  </section>

  <section id="como-funciona" class="seccao">
    <div class="cabeca-seccao revelar">
      <p class="sobretitulo-escuro">Como funciona</p>
      <h2>Três passos, do início ao fim do ano</h2>
    </div>
    <ol class="passos-landing">
      <li v-for="(s, i) in PASSOS" :key="s.titulo" class="revelar" :style="{ transitionDelay: `${i * 90}ms` }">
        <span class="passo-numero">{{ i + 1 }}</span>
        <h3>{{ s.titulo }}</h3>
        <p>{{ s.texto }}</p>
      </li>
    </ol>
  </section>
</template>

<style scoped>
/* Secções */
.seccao { padding: 4rem 1.25rem; max-width: 76rem; margin: 0 auto; }
.seccao-clara { max-width: none; background: var(--ge-painel); border-block: 1px solid var(--ge-painel-borda); }
.seccao-clara > * { max-width: 76rem; margin-inline: auto; }
.cabeca-seccao { text-align: center; max-width: 40rem; margin: 0 auto 2.5rem; }
.cabeca-seccao h2 { font-family: var(--bs-body-font-family); font-weight: 800; font-size: clamp(1.7rem, 4vw, 2.4rem); color: var(--bs-primary); }
:root[data-bs-theme='dark'] .cabeca-seccao h2 { color: #fff; }
.cabeca-seccao p { color: var(--bs-secondary-color); font-size: 1.05rem; margin: 0; }
.sobretitulo-escuro { font-size: 0.8125rem !important; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #8a5a00 !important; margin-bottom: 0.5rem !important; }

.grelha-perfis { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); }
.cartao-perfil {
  display: flex; flex-direction: column; padding: 1.4rem; border-radius: 1.1rem; background: var(--bs-body-bg);
  border: 1px solid var(--ge-borda); transition: transform 0.2s ease, box-shadow 0.2s ease, opacity 0.5s ease;
}
.cartao-perfil:hover { transform: translateY(-4px); box-shadow: 0 14px 34px rgba(16, 35, 58, 0.1); }
.cartao-icone {
  display: inline-flex; align-items: center; justify-content: center; width: 3rem; height: 3rem; border-radius: 0.9rem;
  background: var(--ge-azul); color: #fff; margin-bottom: 1rem; transition: background-color 0.2s ease, color 0.2s ease;
}
.cartao-perfil:hover .cartao-icone { background: var(--ge-amarelo); color: #0d2a52; }
.cartao-perfil h3 { font-size: 1.2rem; font-weight: 700; }
.cartao-perfil p { font-size: 0.9rem; color: var(--bs-secondary-color); flex: 1; }
.cartao-accoes { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; }

.grelha-funcionalidades { display: grid; gap: 1rem; grid-template-columns: 1fr; }
@media (min-width: 576px) { .grelha-funcionalidades { grid-template-columns: repeat(2, 1fr); } }
@media (min-width: 992px) { .grelha-funcionalidades { grid-template-columns: repeat(4, 1fr); } }
.funcionalidade { padding: 1.4rem; border-radius: 1.1rem; background: var(--bs-body-bg); border: 1px solid var(--ge-borda); }
.func-icone {
  display: inline-flex; align-items: center; justify-content: center; width: 2.75rem; height: 2.75rem; border-radius: 0.8rem;
  background: #fdf0d5; color: #8a5a00; margin-bottom: 0.9rem;
}
.funcionalidade h3 { font-size: 1.05rem; font-weight: 700; }
.funcionalidade p { font-size: 0.9rem; color: var(--bs-secondary-color); margin: 0; }

.factos {
  display: grid; gap: 1px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); margin: var(--margem); border-radius: 18px; overflow: hidden;
  background: rgba(255, 255, 255, 0.1);
}
.facto { display: flex; flex-direction: column; gap: 0.25rem; padding: 1.75rem 1.5rem; background: var(--ge-azul-fundo); color: #e3f2fd; }
.facto strong { font-family: var(--bs-body-font-family); font-weight: 800; font-size: 1.6rem; color: var(--ge-amarelo-texto); }

.passos-landing { list-style: none; padding: 0; margin: 0; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.passos-landing li { position: relative; padding: 1.5rem; border-radius: 1.1rem; background: var(--bs-body-bg); border: 1px solid var(--ge-borda); }
.passo-numero {
  display: inline-flex; align-items: center; justify-content: center; width: 2.5rem; height: 2.5rem; border-radius: 50%;
  background: var(--ge-amarelo); color: #0d2a52; font-weight: 800; margin-bottom: 0.9rem;
}
.passos-landing h3 { font-size: 1.1rem; font-weight: 700; }
.passos-landing p { color: var(--bs-secondary-color); margin: 0; font-size: 0.95rem; }

/* Aparecem ao descer a página (a classe «visivel» é posta por EntrarView) */
.revelar { opacity: 0; transform: translateY(18px); transition: opacity 0.6s ease, transform 0.6s ease; }
.revelar.visivel { opacity: 1; transform: none; }

@media (max-width: 575.98px) {
  .seccao { padding: 3rem 1rem; }
}
@media (prefers-reduced-motion: reduce) {
  .revelar { opacity: 1; transform: none; transition: none; }
  .cartao-perfil { transition: none; }
}
</style>
