// Corre o gerador fora da página, em Web Workers (um por proposta), e só devolve o que avaliar() confirma.
import { TEMPOS, avaliar, noOposto, postaAMao, temposPorDia } from './problema.js';

const TENTATIVAS = 4;
const REPETICOES = 2; // com um horário válido na mão, quantas vezes mais se procura um que cumpra melhor as preferências da escola
/** A partir de quantas turmas a escola é grande: o cálculo leva tempo que se note, mostra-se o avanço e não se repete à procura de melhor. */
export const TURMAS_GRANDE = 20;
const novoTrabalhador = () => new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });

/** Quantas aulas da turma estão num dia que devia acabar mais cedo (sexta, depois quinta; o sábado só se for preciso). */
const foraDoSitio = (g, porDia) => porDia.reduce((s, n, d) => s + Math.max(0, g.slice(d * TEMPOS, (d + 1) * TEMPOS).filter((k) => k >= 0).length - n), 0);

/**
 * Mais turmas pedem mais trocas, sempre na mesma conta: com um limite igual para todas, uma escola de 100 turmas ficava com
 * dezenas de tempos sozinhos (RF129). Só acima de 200 turmas é que se segura o tempo de espera.
 */
export const passosPara = (nTurmas) => Math.min(64e6, Math.max(1e6, nTurmas * 320000));
/** Ao ajustar parte-se de um horário feito, e ao parar a meio, do que já se tinha: chegam muito menos trocas. */
const passosParaAjustar = (nTurmas) => Math.max(1e6, nTurmas * 40000);
const passosParaAcabar = (nTurmas) => Math.max(5e5, nTurmas * 40000);

/**
 * @param {{ criar?: () => Worker }} [opcoes]
 * @returns {{ gerar: Function, parar: () => void, acabar: () => void }}
 */
export function criarGerador({ criar = novoTrabalhador } = {}) {
  const activos = new Map(); // trabalhador → { parar, acabar }
  const correr = (pedido, aoAvancar, aAcabar) => new Promise((ok, falha) => {
    let ultimo = null; // o último avanço: { feito, calor, grelha }
    let w = null;
    const arrancar = (p) => {
      const este = criar();
      w = este;
      const fim = (fn) => (e) => { este.terminate(); activos.delete(este); fn(e); };
      este.onerror = fim(() => falha(new Error('Não foi possível gerar o horário neste aparelho.')));
      este.onmessage = (e) => {
        if (Array.isArray(e.data)) { fim(() => ok(e.data))(); return; }
        if (este !== w) return;
        ultimo = e.data;
        aoAvancar(ultimo.feito);
      };
      activos.set(este, {
        parar: () => { este.terminate(); falha(new DOMException('Parado', 'AbortError')); },
        // O horário a meio ainda tem muito por arrumar: arruma-se depressa, a partir do ponto em que ficou
        acabar: () => {
          if (p.acabar) return;
          este.terminate();
          activos.delete(este);
          arrancar({ ...p, ...(ultimo ? { partida: ultimo.grelha, calor: ultimo.calor } : {}), passos: aAcabar, acabar: true });
        },
      });
      este.postMessage(p);
    };
    arrancar(pedido);
  });

  let pressa = false; // pediram para parar e ficar com o que há
  return {
    /** Deita fora o que se está a fazer. */
    parar() { for (const { parar } of [...activos.values()]) parar(); activos.clear(); pressa = false; },
    /** Acaba depressa, com um horário que cumpre as regras, a partir do que já está feito. */
    acabar() { pressa = true; for (const { acabar } of [...activos.values()]) acabar(); },
    /**
     * Uma proposta: tenta até cumprir todas as regras, sem tempos sozinhos nem vazios fora do fim da semana. Se isso não
     * der, fica o melhor dos válidos. Devolve a grelha, ou null se não encontrar nenhum. Numa turma trancada, todos os
     * lugares vêm fixos: não conta para o tempo de cálculo nem para o que falta melhorar.
     * @param {(avanco: { feito: number, tentativa: number }) => void} [aoAvancar]
     */
    async gerar(problema, { pesos, fixas, base = null, ajustar = false }, aoAvancar = () => {}) {
      pressa = false;
      const { turmas, livre, professores, espacos = [] } = problema;
      // As aulas postas à mão no período oposto deixam menos tempos no turno da turma: contam-se de novo os de cada dia
      const porDia = turmas.map((t, i) => temposPorDia(t.disciplinas.reduce((n, d) => n + (d.oposto ? 0 : d.carga), 0)
        - (base?.[i] ?? []).filter((k, l) => noOposto(l) && fixas[i][l] && postaAMao(t, k, l)).length, t.sabado));
      const soltas = turmas.map((_, i) => i).filter((i) => fixas[i].some((f) => !f));
      const grande = soltas.length > TURMAS_GRANDE;
      const passos = (ajustar ? passosParaAjustar : passosPara)(soltas.length);
      let melhor = null, menos = Infinity, validos = 0;
      for (let n = 0; n < TENTATIVAS && validos <= (grande || pressa ? 0 : REPETICOES); n += 1) {
        const comPressa = pressa;
        const grelha = await correr({
          nProfessores: professores.length, espacos: espacos.map((e) => e.capacidade), livre, fixas, base, ajustar, pesos,
          turmas: turmas.map(({ turno, sabado, disciplinas }, i) => ({ turno, sabado, porDia: porDia[i],
            disciplinas: disciplinas.map(({ carga, professor, fimDoDia, extremos, oposto, espaco, noEspaco }) => ({ carga, professor, fimDoDia, extremos, oposto, espaco, noEspaco })) })),
          passos: comPressa ? passosParaAcabar(soltas.length) : Math.round(passos * (1 + n / 2)), semente: Math.floor(Math.random() * 2 ** 32),
        }, (feito) => aoAvancar({ feito, tentativa: n + 1 }), passosParaAcabar(soltas.length));
        if (!avaliar(problema, grelha).valido) continue;
        const { isolados } = avaliar({ ...problema, turmas: soltas.map((i) => turmas[i]) }, soltas.map((i) => grelha[i]));
        const falhas = isolados + soltas.reduce((s, i) => s + foraDoSitio(grelha[i], porDia[i]), 0);
        if (!falhas || ajustar) return grelha;
        validos += 1;
        if (falhas < menos) { melhor = grelha; menos = falhas; }
      }
      return melhor;
    },
  };
}
