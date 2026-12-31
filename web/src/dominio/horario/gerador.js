// Corre o gerador fora da página, em Web Workers (um por proposta), e só devolve o que avaliar() confirma.
import { TEMPOS, avaliar, noOposto, postaAMao, temposPorDia } from './problema.js';

const TENTATIVAS = 4;
const REPETICOES = 2; // com um horário válido na mão, quantas vezes mais se procura um que cumpra melhor as preferências da escola
const novoTrabalhador = () => new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });

/** Quantas aulas da turma estão num dia que devia acabar mais cedo (sexta, depois quinta; o sábado só se for preciso). */
const foraDoSitio = (g, porDia) => porDia.reduce((s, n, d) => s + Math.max(0, g.slice(d * TEMPOS, (d + 1) * TEMPOS).filter((k) => k >= 0).length - n), 0);

/** Mais turmas pedem mais trocas; o limite segura o tempo de espera nos aparelhos mais lentos. */
export const passosPara = (nTurmas) => Math.min(8e6, Math.max(1e6, nTurmas * 190000));

/**
 * @param {{ criar?: () => Worker }} [opcoes]
 * @returns {{ gerar: Function, parar: () => void }}
 */
export function criarGerador({ criar = novoTrabalhador } = {}) {
  const activos = new Map();
  const correr = (pedido) => new Promise((ok, falha) => {
    const w = criar();
    const fim = (fn) => (e) => { w.terminate(); activos.delete(w); fn(e); };
    activos.set(w, () => { w.terminate(); falha(new DOMException('Parado', 'AbortError')); });
    w.onmessage = fim((e) => ok(e.data));
    w.onerror = fim(() => falha(new Error('Não foi possível gerar o horário neste aparelho.')));
    w.postMessage(pedido);
  });

  return {
    parar() { for (const parar of [...activos.values()]) parar(); activos.clear(); },
    /**
     * Uma proposta: tenta até cumprir todas as regras, sem tempos sozinhos nem vazios fora do fim da semana. Se isso não
     * der, fica o melhor dos válidos. Devolve a grelha, ou null se não encontrar nenhum.
     */
    async gerar(problema, { pesos, fixas, base = null, ajustar = false }) {
      const { turmas, livre, professores } = problema;
      // As aulas postas à mão no período oposto deixam menos tempos no turno da turma: contam-se de novo os de cada dia
      const porDia = turmas.map((t, i) => temposPorDia(t.disciplinas.reduce((n, d) => n + (d.oposto ? 0 : d.carga), 0)
        - (base?.[i] ?? []).filter((k, l) => noOposto(l) && fixas[i][l] && postaAMao(t, k, l)).length, t.sabado));
      let melhor = null, menos = Infinity, validos = 0;
      for (let n = 0; n < TENTATIVAS && validos <= REPETICOES; n += 1) {
        const grelha = await correr({
          nProfessores: professores.length, livre, fixas, base, ajustar, pesos,
          turmas: turmas.map(({ turno, sabado, intervalo, disciplinas }, i) => ({ turno, sabado, intervalo, porDia: porDia[i],
            disciplinas: disciplinas.map(({ carga, professor, fimDoDia, extremos, oposto }) => ({ carga, professor, fimDoDia, extremos, oposto })) })),
          passos: Math.round(passosPara(turmas.length) * (1 + n / 2)), semente: Math.floor(Math.random() * 2 ** 32),
        });
        const { valido, isolados, tresAMais } = avaliar(problema, grelha);
        if (!valido) continue;
        const falhas = isolados + tresAMais + grelha.reduce((s, g, t) => s + foraDoSitio(g, porDia[t]), 0);
        if (!falhas || ajustar) return grelha;
        validos += 1;
        if (falhas < menos) { melhor = grelha; menos = falhas; }
      }
      return melhor;
    },
  };
}
