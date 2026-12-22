import { computed, toValue } from 'vue';
import { lerNota } from '@/util/formatar.js';
import { macPonderada, mtDe, PESOS_AC } from '@/util/avaliacao.js';

/** Texto de uma nota para o campo da grelha: vazio sem nota, vírgula decimal ("12,5"). */
export const textoDaNota = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));

/**
 * Regras da grelha de notas partilhadas pela pauta da turma (NotasView) e pelo lançamento do professor
 * (LancarNotasView): a escala e a nota mínima da classe, o estado do trimestre, a validação de cada célula e o
 * MAC e a MT previstos enquanto se escreve (os oficiais são calculados pelo servidor ao gravar).
 *
 * As duas vistas guardam os campos editados de maneira diferente, por isso dizem onde estão:
 * - `avaliacao`: a configuração da classe ({ escalaMaxima, notaMinimaAprovacao, pesosAc }), ref ou getter;
 * - `linhas`: as linhas da grelha (cada uma com `ed`, os campos em texto), ref ou getter;
 * - `estadoTrimestre`: o trimestre no ano lectivo ({ aberto }), usado quando a grelha não tem alunos;
 * - `podeEditar`: getter, porque cada vista decide quem edita (pode depender de `publicada` e `abertoNaTurma`);
 * - `soMac`: ref ou getter, verdadeiro quando o trimestre não tem provas (MT = MAC);
 * - `campos`: { acs(l), npp(l), npt(l) }, os textos das AC e das provas de uma linha.
 */
export function useGrelhaNotas({ avaliacao, linhas, estadoTrimestre, podeEditar, soMac, campos }) {
  const escala = computed(() => toValue(avaliacao)?.escalaMaxima ?? 20);
  const minima = computed(() => toValue(avaliacao)?.notaMinimaAprovacao ?? 10);
  const pesos = computed(() => toValue(avaliacao)?.pesosAc ?? PESOS_AC);

  const primeira = () => toValue(linhas)?.[0];
  const publicada = computed(() => primeira()?.publicada ?? false);
  // Aberto nesta turma: a grelha diz (conta o prazo prolongado da turma); sem alunos, vale o do ano lectivo
  const abertoNaTurma = computed(() => primeira()?.aberto ?? Boolean(toValue(estadoTrimestre)?.aberto));

  /** Erro de uma célula: não é número ou está fora da escala da classe. */
  function erroCelula(valor) {
    const n = lerNota(valor);
    if (n === null) return '';
    if (Number.isNaN(n)) return 'Não é um número';
    if (n < 0 || n > escala.value) return `Entre 0 e ${escala.value}`;
    return '';
  }
  const negativa = (v) => v !== null && v !== undefined && v < minima.value;

  /** Nota antiga, lançada antes da avaliação contínua: tem MAC mas nenhuma AC. */
  const macAntigo = (l) => l.mac !== null && l.ac.every((a) => a === null);

  /** MAC previsto. Sem AC escritas, uma nota antiga mantém o MAC que tinha. */
  function macPrevisto(l) {
    if (!podeEditar()) return l.mac;
    const acs = campos.acs(l).map(lerNota);
    if (acs.every((a) => a === null)) return macAntigo(l) ? l.mac : null;
    return macPonderada(acs, pesos.value);
  }
  /** MT prevista: sem provas é o MAC; com provas, a média do MAC, da NPP e da NPT. */
  function mtPrevista(l) {
    if (!podeEditar()) return l.mt;
    return toValue(soMac) ? macPrevisto(l) : mtDe(macPrevisto(l), lerNota(campos.npp(l)), lerNota(campos.npt(l)));
  }

  return { escala, minima, pesos, publicada, abertoNaTurma, erroCelula, negativa, macAntigo, macPrevisto, mtPrevista };
}
