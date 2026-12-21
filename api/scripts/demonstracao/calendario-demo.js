// Calendário dos dados de DEMONSTRAÇÃO e de teste, calculado a partir de hoje.
// O 1.º trimestre (o único aberto) contém sempre o dia de hoje: começou no dia 1 do mês de há dois meses
// (61 a 92 dias atrás) e fecha daqui a 30 dias.
// Assim os dados não "envelhecem": faltas, notas e pagamentos de exemplo caem sempre num trimestre válido.

const DIA = 86400000;
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** @param {Date|string} [referencia] o dia de hoje (para testes) */
export function calendarioDemo(referencia = new Date()) {
  const hoje = Date.parse(new Date(referencia).toISOString().slice(0, 10));
  const d = new Date(hoje);
  const i1 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 1);
  const f1 = hoje + 30 * DIA;
  const i2 = f1 + 15 * DIA;
  const f2 = i2 + 90 * DIA;
  const i3 = f2 + 10 * DIA;
  const f3 = i3 + 90 * DIA;
  const ano = new Date(i1).getUTCFullYear();
  return {
    hoje: iso(hoje),
    designacao: `${ano}/${ano + 1}`,
    /** Os dois anos lectivos anteriores (para o histórico de demonstração) */
    anteriores: [`${ano - 2}/${ano - 1}`, `${ano - 1}/${ano}`],
    trimestres: [[iso(i1), iso(f1)], [iso(i2), iso(f2)], [iso(i3), iso(f3)]],
    /** Dia `n` do 1.º trimestre (0 = primeiro dia). De 0 a 60 é sempre um dia passado dentro do trimestre aberto. */
    dia: (n) => iso(i1 + n * DIA),
    /** Dia `n` do 3.º trimestre (sempre no futuro) */
    dia3: (n) => iso(i3 + n * DIA),
    /** Mês `k` do ano lectivo (0 = mês em que começa; 0 e 1 já passaram, 2 é o mês corrente) */
    mes: (k) => {
      const m = new Date(Date.UTC(new Date(i1).getUTCFullYear(), new Date(i1).getUTCMonth() + k, 1));
      const numero = m.getUTCMonth() + 1;
      return { numero, ano: m.getUTCFullYear(), nome: MESES[numero - 1], iso: iso(m.getTime()).slice(0, 7) };
    },
  };
}
