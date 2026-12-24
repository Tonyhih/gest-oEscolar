import { effectScope, watch } from 'vue';
import { defineStore } from 'pinia';
import { painelDe } from '@/util/paineisAntigos.js';
import { api, configurarCliente, utilizadorDoToken, terminarSessao } from '@/api/cliente.js';
import * as armazem from '@/offline/armazem.js';
import { apagarMotivo } from '@/util/motivoSessao.js';
import { apagarBloqueio, marcarActividade, pinAntigo, semUsoHaMuito, temPin } from '@/util/bloqueio.js';

const CHAVE = 'gestao-escolar.token';
/** A sessão fica guardada no aparelho até 7 dias (para abrir sem internet); renova-se sempre que há rede. */
export const DURACAO_SESSAO = 7 * 24 * 60 * 60 * 1000;
const RENOVAR_APOS = 60 * 60 * 1000;

/** O próprio token já expirou (a API limita-o a 7 dias desde a palavra-passe): conta também sem internet. */
function tokenExpirado(token) {
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isInteger(exp) && exp * 1000 <= Date.now();
  } catch { return false; }
}

/** Quando o token deixa de valer (exp, em ms), ou null se não se souber. */
function expiraEm(token) {
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isInteger(exp) ? exp * 1000 : null;
  } catch { return null; }
}

/**
 * Quando acaba a sessão guardada neste aparelho: o que vier primeiro entre o fim do token (7 dias desde a
 * palavra-passe, na API) e 7 dias desde a última renovação (sem rede). Depois disso é preciso entrar de novo
 * com a palavra-passe, com internet. Null sem sessão guardada.
 */
export function fimDaSessao(guardada = lerGuardada()) {
  if (!guardada?.token) return null;
  const limites = [guardada.em + DURACAO_SESSAO, expiraEm(guardada.token)].filter((x) => Number.isFinite(x));
  return limites.length ? Math.min(...limites) : null;
}

// localStorage: { token, em, conta } — «em» é quando foi guardada ou renovada (decisão em 02-arquitetura.md);
// «conta» é o que a pessoa escreveu para entrar (utilizador, telemóvel, n.º de processo ou email)
function lerGuardada() {
  try {
    sessionStorage.removeItem(CHAVE); // versões antigas guardavam só no separador
    const g = JSON.parse(localStorage.getItem(CHAVE));
    if (g?.token && Date.now() - g.em < DURACAO_SESSAO && !tokenExpirado(g.token)) return g;
    localStorage.removeItem(CHAVE);
  } catch { /* sem armazenamento */ }
  return null;
}
const ler = () => lerGuardada()?.token ?? null;
const TOKEN_INICIAL = ler();
const CONTA_INICIAL = lerGuardada()?.conta ?? null;
const gravar = (t, conta) => {
  try { t ? localStorage.setItem(CHAVE, JSON.stringify({ token: t, em: Date.now(), conta: conta ?? undefined })) : localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ }
};
// Acesso mestre do director (alterar todas as notas): ligado só nesta sessão do separador
const CHAVE_MESTRE = 'gestao-escolar.mestre';
const lerMestre = () => { try { return sessionStorage.getItem(CHAVE_MESTRE) === '1'; } catch { return false; } };
const gravarMestre = (v) => { try { v ? sessionStorage.setItem(CHAVE_MESTRE, '1') : sessionStorage.removeItem(CHAVE_MESTRE); } catch { /* sem armazenamento */ } };

export const NOMES_PERFIL = {
  admin_plataforma: 'Administração da plataforma',
  director: 'Director(a)',
  subdirector_pedagogico: 'Subdirector(a) pedagógico(a)',
  subdirector_administrativo: 'Subdirector(a) administrativo(a)',
  secretaria: 'Secretaria',
  coordenador: 'Coordenação',
  professor: 'Professor(a)',
  encarregado: 'Encarregado(a) de educação',
  aluno: 'Aluno(a)',
};

export const useAutenticacao = defineStore('autenticacao', {
  state: () => ({
    token: TOKEN_INICIAL, conta: CONTA_INICIAL, utilizador: null, iniciado: false, acessoMestre: lerMestre(),
    // Bloqueio do aparelho (util/bloqueio.js): com a sessão guardada e mais de 5 minutos sem uso, pede o PIN
    comPin: temPin(utilizadorDoToken(TOKEN_INICIAL)),
    // PIN de outro tamanho (os de 8): desbloqueia, e logo a seguir pede-se um PIN novo de 6
    pinAntigo: pinAntigo(utilizadorDoToken(TOKEN_INICIAL)),
    bloqueado: Boolean(TOKEN_INICIAL) && semUsoHaMuito(),
  }),

  getters: {
    autenticado: (s) => Boolean(s.token && s.utilizador),
    perfil: (s) => s.utilizador?.perfil ?? null,
    /** Direcção pedagógica: director e subdirector pedagógico (notas, pautas, turmas, plano de estudos) */
    pedagogica: (s) => ['director', 'subdirector_pedagogico'].includes(s.utilizador?.perfil),
    /** Direcção administrativa: director e subdirector administrativo (matrículas, propinas, documentos) */
    administrativa: (s) => ['director', 'subdirector_administrativo'].includes(s.utilizador?.perfil),
    /** Acesso mestre activo: o director altera as notas de qualquer turma e disciplina */
    mestre: (s) => s.utilizador?.perfil === 'director' && s.acessoMestre,
    uid: (s) => utilizadorDoToken(s.token),
    /**
     * Com que esta pessoa entra, para os formulários que pedem a palavra-passe já com a sessão aberta: é por aqui que o
     * telemóvel sabe de que conta é a palavra-passe que vai guardar. O que escreveu ao entrar; nas sessões abertas
     * antes de isso ficar guardado, o utilizador, o telemóvel ou o email da conta.
     */
    contaDeEntrada: (s) => s.conta ?? s.utilizador?.nomeUtilizador ?? s.utilizador?.telefone ?? s.utilizador?.email ?? '',
    /**
     * O ecrã por cima da aplicação: 'desbloquear' (pede o PIN ou a digital), 'criar' (logo depois de entrar,
     * define o PIN deste aparelho) ou null.
     */
    ecraBloqueio: (s) => {
      if (!s.token || !s.utilizador) return null;
      if (s.bloqueado && s.comPin) return 'desbloquear';
      if (!s.comPin || s.pinAntigo) return 'criar';
      return null;
    },
    /** Professor que dirige pelo menos uma turma */
    ehDirectorTurma: (s) => (s.utilizador?.turmasDirigidas?.length ?? 0) > 0,
    /**
     * O que o perfil vê: a página inicial (vista) e as páginas que abre. Vem da API (perfil.painel(), Fase 2);
     * numa sessão guardada antes disso, o do perfil (util/paineisAntigos.js).
     */
    painel: (s) => painelDe(s.utilizador),
  },

  actions: {
    temPerfil(...perfis) {
      return perfis.includes(this.perfil);
    },
    /** O perfil abre esta página (nome da rota)? A API volta a verificar as permissões. */
    podeVer(pagina) {
      return this.painel.paginas.includes(pagina);
    },
    dirige(turmaId) {
      return this.utilizador?.turmasDirigidas?.includes(turmaId) ?? false;
    },

    /** Chamado uma vez, antes da primeira navegação: carrega o perfil se houver token guardado. */
    async iniciar() {
      if (this.iniciado) return;
      this.iniciado = true;
      if (!this.token) return;
      // Sessão guardada sem PIN neste aparelho e parada há mais de 5 minutos: é preciso a palavra-passe
      if (!this.comPin && this.bloqueado) { this.terminarNoAparelho(); return; }
      try {
        // Sem internet, vem do que ficou guardado no aparelho
        this.utilizador = await api.get('/auth/eu');
      } catch (e) {
        // Sem rede e sem dados guardados: a sessão fica, para quando a ligação voltar
        if (e.codigo !== 'SEM_LIGACAO') this.limpar();
        return;
      }
      this.renovar();
    },

    /** Troca o token por um novo enquanto há rede (a sessão guardada no aparelho não expira a meio do uso). */
    async renovar(forcar = false) {
      const g = lerGuardada();
      if (!g || (!forcar && Date.now() - g.em < RENOVAR_APOS) || navigator.onLine === false) return;
      try {
        const r = await api.post('/auth/renovar', undefined, undefined, { fila: false });
        if (utilizadorDoToken(r.token) !== utilizadorDoToken(this.token)) return;
        this.token = r.token;
        this.utilizador = r.utilizador;
        gravar(r.token, this.conta);
      } catch { /* sem rede: tenta mais tarde; sessão inválida: o cliente já trata */ }
    },

    /** @param {string} [perfil] opção escolhida no ecrã de entrada: a API recusa contas de outro perfil */
    async entrar(email, palavraPasse, perfil) {
      const { token, utilizador } = await api.post('/auth/login', { email, palavraPasse, perfil: perfil || undefined });
      this.iniciarSessao({ token, utilizador, conta: email });
    },

    /** Sessão já aberta pela API (activação da conta ou recuperação da palavra-passe do encarregado). */
    iniciarSessao({ token, utilizador, conta }) {
      // Sem «conta» (mudança da palavra-passe), continua a da sessão aberta, se for da mesma pessoa
      this.conta = conta || (utilizadorDoToken(token) === utilizadorDoToken(this.token) ? this.conta : null);
      this.token = token;
      this.utilizador = utilizador;
      gravar(token, this.conta);
      // Acabou de entrar com a palavra-passe (ou um código): desbloqueado; sem PIN neste aparelho, pede-o já
      marcarActividade();
      this.bloqueado = false;
      this.comPin = temPin(utilizadorDoToken(token));
      this.pinAntigo = pinAntigo(utilizadorDoToken(token));
      // Guarda o perfil para abrir sem internet; os dados de outras contas deste aparelho são apagados
      const uid = utilizadorDoToken(token);
      if (uid) {
        armazem.apagarRespostasDosOutros(uid).catch(() => {});
        armazem.guardarResposta(uid, '/auth/eu', utilizador).catch(() => {});
      }
      window.dispatchEvent(new Event('pjschool:sessao'));
    },

    /** Trocar a palavra-passe termina as outras sessões; a API devolve um token novo para esta. */
    /** Devolve o código de recuperação, quando o aluno ou o encarregado muda a palavra-passe que a escola lhe deu. */
    async alterarPalavraPasse(actual, nova) {
      const r = await api.post('/auth/palavra-passe', { actual, nova });
      this.iniciarSessao(r);
      return r.codigoRecuperacao ?? null;
    },

    /** Recarrega a sessão (por exemplo, depois de mudar o director de uma turma). */
    async actualizar() {
      this.utilizador = await api.get('/auth/eu');
    },

    definirMestre(activo) {
      this.acessoMestre = Boolean(activo);
      gravarMestre(this.acessoMestre);
    },

    /**
     * «Sair»: termina a sessão e apaga deste aparelho os dados da conta (respostas guardadas e registos por enviar).
     * O PIN fica: cria-se uma vez por aparelho e, sem sessão, não abre nada (para entrar é preciso a palavra-passe).
     * Só se apaga com o PIN esquecido ou as tentativas esgotadas (terminarNoAparelho).
     */
    async sair() {
      const token = this.token;
      const uid = utilizadorDoToken(token);
      this.limpar();
      // O token deixa de valer também no servidor (sem rede, é enviado quando a ligação voltar)
      terminarSessao(token).catch(() => {});
      if (uid) await armazem.apagarUtilizador(uid).catch(() => {});
    },

    // ------------------------------------------------------------------ Bloqueio do aparelho

    /** A aplicação está a ser usada: conta como actividade (não enquanto está bloqueada). */
    tocar() {
      if (this.token && !this.bloqueado) marcarActividade();
    },

    /**
     * Ao abrir, ao voltar ao primeiro plano e de 15 em 15 s: mais de 5 minutos sem uso bloqueia.
     * Sem PIN definido não há como desbloquear: a sessão termina. Devolve 'terminada' nesse caso.
     */
    avaliarBloqueio() {
      if (!this.token || this.bloqueado || !semUsoHaMuito()) return null;
      if (!this.comPin) { this.terminarNoAparelho(); return 'terminada'; }
      this.bloqueado = true;
      return 'bloqueada';
    },

    desbloquear() {
      marcarActividade();
      this.bloqueado = false;
    },

    pinDefinido() {
      marcarActividade();
      this.comPin = true;
      this.pinAntigo = false;
      this.bloqueado = false;
    },

    /**
     * PIN esquecido, tentativas esgotadas ou sem PIN: termina a sessão neste aparelho (também no servidor) e
     * apaga o PIN. Os registos feitos sem internet ficam, para enviar quando a pessoa voltar a entrar.
     */
    terminarNoAparelho() {
      const token = this.token;
      const uid = utilizadorDoToken(token);
      if (uid) apagarBloqueio(uid);
      this.limpar();
      terminarSessao(token).catch(() => {});
    },

    /**
     * Sessão expirada ou inválida: os dados consultados saem do aparelho (num telemóvel perdido não ficam notas nem
     * propinas à vista); os registos por enviar ficam, para seguirem quando a pessoa voltar a entrar.
     */
    limpar() {
      const uid = utilizadorDoToken(this.token);
      if (uid) armazem.apagarRespostasDe(uid).catch(() => {});
      this.acessoMestre = false;
      gravarMestre(false);
      apagarMotivo();
      this.token = null;
      this.conta = null;
      this.utilizador = null;
      this.bloqueado = false;
      this.comPin = false;
      this.pinAntigo = false;
      gravar(null);
    },
  },
});

/**
 * Vigia o tempo sem uso (chamado em main.js): toques, teclas e deslizar contam como uso; ao voltar ao
 * primeiro plano e de 15 em 15 segundos verifica se passaram 5 minutos.
 */
export function vigiarBloqueio(store, router) {
  let ultimo = 0;
  const tocar = () => {
    const agora = Date.now();
    if (agora - ultimo < 5000) return; // no máximo uma escrita a cada 5 s
    ultimo = agora;
    store.tocar();
  };
  for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll']) {
    window.addEventListener(ev, tocar, { passive: true, capture: true });
  }
  const avaliar = () => {
    if (store.avaliarBloqueio() === 'terminada') {
      router.push({ name: 'entrar', query: { expirou: '1', r: router.currentRoute.value.fullPath } });
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return; // a última actividade já ficou gravada
    avaliar();
  });
  window.addEventListener('pageshow', avaliar);
  setInterval(avaliar, 15_000);
}

/**
 * Com o ecrã do PIN à frente, uma promessa que se cumpre quando ele sai (PIN certo, PIN criado ou sessão terminada);
 * null sem ele. O cliente HTTP espera por ela antes de cada consulta. O effectScope próprio é para a espera não
 * acabar com o componente que fez o pedido.
 */
function pinPedido(store) {
  if (!store.ecraBloqueio) return null;
  return new Promise((resolver) => {
    const ambito = effectScope(true);
    ambito.run(() => watch(() => store.ecraBloqueio, (ecra) => {
      if (ecra) return; // do PIN antigo passa-se a escolher um novo: continua à espera
      ambito.stop();
      resolver();
    }, { flush: 'sync' }));
  });
}

/** Liga a store ao cliente HTTP e ao router (chamado em main.js). */
export function ligarSessao(store, router) {
  configurarCliente({
    token: () => store.token,
    pinPedido: () => pinPedido(store),
    sessaoInvalida: () => {
      if (!store.token) return; // falha do próprio login: o formulário mostra a mensagem
      store.limpar();
      router.push({ name: 'entrar', query: { expirou: '1', r: router.currentRoute.value.fullPath } });
    },
  });
}
