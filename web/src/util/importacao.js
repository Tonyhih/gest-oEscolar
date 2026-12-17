// Lê a lista de alunos colada pela secretaria (do Excel, de um CSV ou escrita à mão).
// Uma linha por aluno: Nome; Data de nascimento; Sexo; Encarregado; Telefone do encarregado
// Separadores aceites: ponto e vírgula, tabulação (cópia do Excel) ou vírgula.

function separador(linha) {
  if (linha.includes(';')) return ';';
  if (linha.includes('\t')) return '\t';
  return ',';
}

/**
 * Data de nascimento → 'aaaa-mm-dd' (ou null se for inválida). Aceita 'dd/mm/aaaa', 'd-m-aaaa', 'dd.mm.aaaa',
 * 'aaaa-mm-dd', o ano com dois dígitos ('01/02/13' → 2013) e o número de série de uma data do Excel (ex.: 41306).
 */
export function lerData(texto, hoje = new Date()) {
  const t = String(texto ?? '').trim();
  let a, m, d;
  let r = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (r) [, a, m, d] = r;
  else if ((r = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    [, d, m, a] = r;
    if (a.length === 2) {
      // Dois dígitos: deste século se não passar do ano actual, senão do anterior
      const seculo = Math.floor(hoje.getFullYear() / 100) * 100;
      a = String(+a + seculo > hoje.getFullYear() ? +a + seculo - 100 : +a + seculo);
    }
  } else if (/^\d{5}$/.test(t)) {
    // Número de série do Excel (dias desde 30/12/1899), quando a célula não foi copiada como texto
    const data = new Date(Date.UTC(1899, 11, 30) + Number(t) * 86400000);
    [a, m, d] = [data.getUTCFullYear(), data.getUTCMonth() + 1, data.getUTCDate()].map(String);
  } else return null;
  const data = new Date(Date.UTC(+a, +m - 1, +d));
  if (data.getUTCFullYear() !== +a || data.getUTCMonth() !== +m - 1 || data.getUTCDate() !== +d) return null;
  if (+a < 1900 || data > hoje) return null;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function lerSexo(texto) {
  const t = String(texto ?? '').trim().toUpperCase().replace(/\.$/, '');
  if (['M', 'MASC', 'MASCULINO', 'H', 'HOMEM', 'RAPAZ'].includes(t)) return 'M';
  if (['F', 'FEM', 'FEMININO', 'MULHER', 'RAPARIGA'].includes(t)) return 'F';
  return null;
}

/** Linha de cabeçalho (Nome; Data de nascimento; …), com ou sem a coluna do número. */
const ehCabecalho = (campos) => campos.some((c) => /^(nome( completo)?( do aluno)?|n\.?\s?º|n\.?\s?o|número)$/i.test(c));

/**
 * @returns {{ linha: number, nome: string, dataNascimento: string|null, sexo: string|null,
 *             encarregadoNome?: string, encarregadoTelefone?: string, erros: string[] }[]}
 */
export function lerLista(texto) {
  return String(texto ?? '')
    .split(/\r?\n/)
    .map((l, i) => ({ texto: l.replace(/^ +|\s+$/g, ''), linha: i + 1 })) // a tabulação inicial marca uma célula vazia
    .map((l) => ({ ...l, campos: l.texto.split(separador(l.texto)).map((c) => c.trim()) }))
    .filter((l) => l.texto && !ehCabecalho(l.campos)) // ignora linhas vazias e o cabeçalho
    .map(({ campos, linha }) => {
      // Listas do Excel com a coluna do número de ordem (1; Ana Paulo; …): o número não conta
      if (campos.length > 1 && /^\d{1,4}\.?$/.test(campos[0]) && /[a-zà-ú]/i.test(campos[1])) campos = campos.slice(1);
      const [nome = '', nasc = '', sexo = '', ee = '', tel = ''] = campos;
      const r = { linha, nome, dataNascimento: lerData(nasc), sexo: lerSexo(sexo), erros: [] };
      if (nome.length < 3) r.erros.push('nome em falta');
      if (!r.dataNascimento) r.erros.push(nasc ? `data de nascimento inválida: «${nasc}» (use dd/mm/aaaa)` : 'falta a data de nascimento');
      if (!r.sexo) r.erros.push(sexo ? `sexo inválido: «${sexo}» (use M ou F)` : 'falta o sexo (M ou F)');
      if (ee || tel) {
        if (ee.length < 3) r.erros.push('encarregado: falta o nome');
        else if (tel.replace(/\D/g, '').length < 9) r.erros.push('encarregado: falta um telefone válido (9 dígitos)');
        else Object.assign(r, { encarregadoNome: ee, encarregadoTelefone: tel });
      }
      return r;
    });
}
