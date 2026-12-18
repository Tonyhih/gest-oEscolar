import { defineStore } from 'pinia';
import { api, configurarCliente, utilizadorDoToken, terminarSessao } from '@/api/cliente.js';
import * as armazem from '@/offline/armazem.js';

const CHAVE = 'gestao-escolar.token';
/** A sessão fica guardada no aparelho até 7 dias (para abrir sem internet); renova-se sempre que há rede. */
export const DURACAO_SESSAO = 7 * 24 * 60 * 60 * 1000;
const RENOVAR_APOS = 60 * 60 * 1000;

// localStorage: { token, em } — «em» é quando foi guardada ou renovada (decisão em 02-arquitetura.md)
function lerGuardada() {
  try {
    sessionStorage.removeItem(CHAVE); // versões antigas guardavam só no separador
    const g = JSON.parse(localStorage.getItem(CHAVE));
    if (g?.token && Date.now() - g.em < DURACAO_SESSAO) return g;
    localStorage.removeItem(CHAVE);
  } catch { /* sem armazenamento */ }
  return null;
}
const ler = () => lerGuardada()?.token ?? null;
const gravar = (t) => {
  try { t ? localStorage.setItem(CHAVE, JSON.stringify({ token: t, em: Date.now() })) : localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ }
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
  state: () => ({ token: ler(), utilizador: null, iniciado: false, acessoMestre: lerMestre() }),

  getters: {
    autenticado: (s) => Boolean(s.token && s.utilizador),
    perfil: (s) => s.utilizador?.perfil ?? null,
    trocaPendente: (s) => Boolean(s.utilizador?.trocarPalavraPasse),
    /** Direcção pedagógica: director e subdirector pedagógico (notas, pautas, turmas, plano de estudos) */
    pedagogica: (s) => ['director', 'subdirector_pedagogico'].includes(s.utilizador?.perfil),
    /** Direcção administrativa: director e subdirector administrativo (matrículas, propinas, documentos) */
    administrativa: (s) => ['director', 'subdirector_administrativo'].includes(s.utilizador?.perfil),
    /** Acesso mestre activo: o director altera as notas de qualquer turma e disciplina */
    mestre: (s) => s.utilizador?.perfil === 'director' && s.acessoMestre,
    /** Palavra-passe gerada pelo sistema e gerida pelo director (o próprio não a troca) */
    senhaGerida: (s) => Boolean(s.utilizador?.senhaGerida),
    /** Professor que dirige pelo menos uma turma */
    ehDirectorTurma: (s) => (s.utilizador?.turmasDirigidas?.length ?? 0) > 0,
  },

  actions: {
    temPerfil(...perfis) {
      return perfis.includes(this.perfil);
    },
    dirige(turmaId) {
      return this.utilizador?.turmasDirigidas?.includes(turmaId) ?? false;
    },

    /** Chamado uma vez, antes da primeira navegação: carrega o perfil se houver token guardado. */
    async iniciar() {
      if (this.iniciado) return;
      this.iniciado = true;
      if (!this.token) return;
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
        gravar(r.token);
      } catch { /* sem rede: tenta mais tarde; sessão inválida: o cliente já trata */ }
    },

    /** @param {string} [perfil] opção escolhida no ecrã de entrada: a API recusa contas de outro perfil */
    async entrar(email, palavraPasse, perfil) {
      const { token, utilizador } = await api.post('/auth/login', { email, palavraPasse, perfil: perfil || undefined });
      this.iniciarSessao({ token, utilizador });
    },

    /** Sessão já aberta pela API (activação da conta ou recuperação da palavra-passe do encarregado). */
    iniciarSessao({ token, utilizador }) {
      this.token = token;
      this.utilizador = utilizador;
      gravar(token);
      // Guarda o perfil para abrir sem internet; os dados de outras contas deste aparelho são apagados
      const uid = utilizadorDoToken(token);
      if (uid) {
        armazem.apagarRespostasDosOutros(uid).catch(() => {});
        armazem.guardarResposta(uid, '/auth/eu', utilizador).catch(() => {});
      }
      window.dispatchEvent(new Event('pjschool:sessao'));
    },

    /** Trocar a palavra-passe termina as outras sessões; a API devolve um token novo para esta. */
    async alterarPalavraPasse(actual, nova) {
      this.iniciarSessao(await api.post('/auth/palavra-passe', { actual, nova }));
    },

    /** Recarrega a sessão (por exemplo, depois de mudar o director de uma turma). */
    async actualizar() {
      this.utilizador = await api.get('/auth/eu');
    },

    definirMestre(activo) {
      this.acessoMestre = Boolean(activo);
      gravarMestre(this.acessoMestre);
    },

    /** «Sair»: termina a sessão e apaga deste aparelho tudo o que a conta guardou (dados e registos por enviar). */
    async sair() {
      const token = this.token;
      const uid = utilizadorDoToken(token);
      this.limpar();
      // O token deixa de valer também no servidor (sem rede, é enviado quando a ligação voltar)
      terminarSessao(token).catch(() => {});
      if (uid) await armazem.apagarUtilizador(uid).catch(() => {});
    },

    /** Sessão expirada ou inválida: o que está guardado fica, para enviar quando a pessoa voltar a entrar. */
    limpar() {
      this.acessoMestre = false;
      gravarMestre(false);
      this.token = null;
      this.utilizador = null;
      gravar(null);
    },
  },
});

/** Liga a store ao cliente HTTP e ao router (chamado em main.js). */
export function ligarSessao(store, router) {
  configurarCliente({
    token: () => store.token,
    sessaoInvalida: (erro) => {
      if (erro.codigo === 'TROCAR_PALAVRA_PASSE') {
        if (store.utilizador) store.utilizador.trocarPalavraPasse = true;
        router.push({ name: 'trocar-palavra-passe' });
        return;
      }
      if (!store.token) return; // falha do próprio login: o formulário mostra a mensagem
      store.limpar();
      router.push({ name: 'entrar', query: { expirou: '1', r: router.currentRoute.value.fullPath } });
    },
  });
}
