// Corre o gerador fora da página, em Web Workers (um por proposta), e só devolve o que avaliar() confirma.
import { avaliar } from './problema.js';

const TENTATIVAS = 4;
const novoTrabalhador = () => new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });

/** Mais turmas pedem mais trocas; o limite segura o tempo de espera nos aparelhos mais lentos. */
export const passosPara = (nTurmas) => Math.min(10e6, Math.max(1e6, nTurmas * 250000));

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
    /** Uma proposta: tenta até cumprir todas as regras. Devolve a grelha, ou null se não encontrar. */
    async gerar(problema, { pesos, fixas, base = null, ajustar = false }) {
      const { turmas, livre, professores } = problema;
      for (let n = 0; n < TENTATIVAS; n += 1) {
        const grelha = await correr({
          nProfessores: professores.length, livre, fixas, base, ajustar, pesos,
          turmas: turmas.map(({ turno, sabado, disciplinas }) => ({ turno, sabado,
            disciplinas: disciplinas.map(({ carga, professor, fimDoDia, extremos }) => ({ carga, professor, fimDoDia, extremos })) })),
          passos: Math.round(passosPara(turmas.length) * (1 + n / 2)), semente: Math.floor(Math.random() * 2 ** 32),
        });
        if (avaliar(problema, grelha).valido) return grelha;
      }
      return null;
    },
  };
}
