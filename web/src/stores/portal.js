import { defineStore } from 'pinia';
import { api } from '@/api/cliente.js';
import { comunicados as recursoComunicados } from '@/api/recursos/comunicados.js';

// Portal do encarregado e do aluno: os educandos, o educando escolhido, o resumo de cada um e os avisos.
// Fica num só sítio para todas as páginas do portal (Início, Notas, Faltas...) e para o menu,
// que esconde as Propinas quando a escola não as mostra e conta os avisos por ler.
export const usePortal = defineStore('portal', {
  state: () => ({
    dono: null,
    educandos: [], educandosCarregados: false, carregandoEducandos: false, erroEducandos: null,
    escolhido: '',
    resumos: {}, carregandoResumo: false, erroResumo: null,
    avisos: { naoLidos: 0, avisos: [] }, carregandoAvisos: false,
    // Comunicados livres da direcção (toda a conta; não dependem do educando escolhido)
    comunicados: { naoLidos: 0, comunicados: [] }, carregandoComunicados: false,
  }),
  getters: {
    resumo: (s) => s.resumos[s.escolhido] ?? null,
    /** Avisos do educando escolhido (todos, se ainda não há escolha). */
    avisosDoAluno: (s) => (s.avisos?.avisos ?? []).filter((a) => !s.escolhido || a.alunoId === s.escolhido),
    avisosNaoLidos() { return this.avisosDoAluno.filter((a) => !a.lido).length; },
    /** Comunicados por ler da conta. */
    comunicadosNaoLidos: (s) => (s.comunicados?.comunicados ?? []).filter((c) => !c.lido).length,
    /** Total por ler (avisos + comunicados): o número ao lado de «Avisos» no menu. */
    naoLidos() { return this.avisosNaoLidos + this.comunicadosNaoLidos; },
  },
  actions: {
    /** Outra conta no mesmo aparelho: esquece o que era da anterior. */
    preparar(dono) {
      if (this.dono === dono) return;
      this.$reset();
      this.dono = dono;
    },
    async carregarEducandos(preferido) {
      this.carregandoEducandos = true;
      this.erroEducandos = null;
      try {
        this.educandos = await api.get('/portal/educandos');
        this.educandosCarregados = true;
        const ids = this.educandos.map((a) => a.id);
        if (preferido && ids.includes(preferido)) this.escolhido = preferido;
        else if (!ids.includes(this.escolhido)) this.escolhido = ids[0] ?? '';
      } catch (e) {
        this.erroEducandos = e;
      } finally {
        this.carregandoEducandos = false;
      }
      if (this.escolhido) await this.carregarResumo();
    },
    async carregarResumo() {
      const id = this.escolhido;
      if (!id) return;
      this.carregandoResumo = true;
      this.erroResumo = null;
      try {
        const r = await api.get(`/portal/alunos/${id}`);
        this.resumos = { ...this.resumos, [id]: r };
      } catch (e) {
        if (id === this.escolhido) this.erroResumo = e;
      } finally {
        if (id === this.escolhido) this.carregandoResumo = false;
      }
    },
    async escolher(id) {
      if (id === this.escolhido) return;
      this.escolhido = id;
      this.erroResumo = null;
      await this.carregarResumo();
    },
    async carregarAvisos() {
      this.carregandoAvisos = true;
      try { this.avisos = await api.get('/portal/avisos'); } catch { /* sem rede: ficam os anteriores */ } finally { this.carregandoAvisos = false; }
    },
    async marcarLidos(ids) {
      if (!ids.length) return;
      try { this.avisos = await api.post('/portal/avisos/lidos', { avisos: ids }); } catch { /* volta a tentar na próxima abertura */ }
    },
    async carregarComunicados() {
      this.carregandoComunicados = true;
      try { this.comunicados = await recursoComunicados.doPortal(); } catch { /* sem rede: ficam os anteriores */ } finally { this.carregandoComunicados = false; }
    },
    /** Marca comunicados como lidos (ou todos, com []); «confirmar» para os que o exigem. */
    async marcarComunicadosLidos(ids = [], confirmar = false) {
      try {
        this.comunicados = await recursoComunicados.marcarLidos({ ...(ids.length ? { comunicados: ids } : {}), confirmar });
      } catch { /* volta a tentar na próxima abertura */ }
    },
  },
});
