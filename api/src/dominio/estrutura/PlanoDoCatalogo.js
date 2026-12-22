import { regra } from '../partilhado/erros.js';

/** Para comparar nomes: sem acentos, sem maiúsculas e sem espaços a mais. */
const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Plano curricular a partir do catálogo nacional: que curso e que disciplinas da escola correspondem a um
 * curso e às disciplinas do catálogo, o que falta criar e com que sigla. Sem SQL nem HTTP.
 *
 * Correspondência: primeiro pela ligação ao catálogo (catalogo_curso, catalogo_disciplina); se não houver,
 * pelo mesmo nome (o curso também pelo mesmo ramo), para não duplicar o que a escola já criou à mão. O que
 * se encontra pelo nome passa a ficar ligado ao catálogo.
 */
export class PlanoDoCatalogo {
  /** A classe da escola serve para esta grelha do catálogo? */
  static exigirClasseDoCurso(classe, curso, grelha) {
    if (!grelha) throw regra(`O curso ${curso.nome} não tem plano curricular para a ${classe.designacao}.`);
    if (classe.ramo !== curso.ramo) throw regra(`O curso ${curso.nome} não é do ramo desta classe.`);
    if (classe.ciclo !== curso.ciclo) throw regra(`O curso ${curso.nome} não é do ciclo desta classe.`);
  }

  /** O curso da escola que corresponde ao curso do catálogo (ou undefined). */
  static cursoDaEscola(cursoCatalogo, cursosEscola) {
    return cursosEscola.find((c) => c.catalogo_curso === cursoCatalogo.codigo)
      ?? cursosEscola.find((c) => !c.catalogo_curso && c.ramo === cursoCatalogo.ramo && normalizar(c.nome) === normalizar(cursoCatalogo.nome));
  }

  /** A disciplina da escola que corresponde à do catálogo (ou undefined): ligação, nome ou nome na fonte. */
  static disciplinaDaEscola(disciplinaCatalogo, disciplinasEscola) {
    const nomes = new Set([disciplinaCatalogo.nome, ...(disciplinaCatalogo.nomes_originais ?? disciplinaCatalogo.nomesOriginais ?? [])].map(normalizar));
    return disciplinasEscola.find((d) => d.catalogo_disciplina === disciplinaCatalogo.codigo)
      ?? disciplinasEscola.find((d) => !d.catalogo_disciplina && nomes.has(normalizar(d.nome)));
  }

  /** A sigla, ou a sigla com um número, que ainda não está usada (a sigla é única na escola). */
  static siglaLivre(sigla, usadas) {
    const ocupadas = new Set([...usadas].map((s) => s.toUpperCase()));
    let livre = sigla;
    for (let n = 2; ocupadas.has(livre.toUpperCase()); n += 1) livre = `${sigla.slice(0, 8)}${n}`;
    return livre;
  }

  /**
   * O que é preciso para gravar o plano.
   * @param {object} p
   * @param {object} p.curso                 o curso do catálogo (snake_case, como da base de dados)
   * @param {Map<string, object>} p.catalogo as disciplinas do catálogo por código
   * @param {object[]} p.cursosEscola        os cursos da escola
   * @param {object[]} p.disciplinasEscola   as disciplinas da escola
   * @param {object[]} p.linhas              as linhas pedidas: { catalogo } ou { disciplina }, com carga, chave e componente
   * @returns {{ curso: null | { id: string, ligar: string | null } | { novo: object },
   *             disciplinasNovas: object[], disciplinasALigar: object[], linhas: object[] }}
   *   cada linha tem `disciplina` (id da escola) ou `nova` (índice em disciplinasNovas); o outro fica null
   */
  static preparar({ curso, catalogo, cursosEscola, disciplinasEscola, linhas }) {
    let cursoDaEscola = null;
    if (curso.com_curso) {
      const existente = PlanoDoCatalogo.cursoDaEscola(curso, cursosEscola);
      cursoDaEscola = existente
        ? { id: existente.id, ligar: existente.catalogo_curso ? null : curso.codigo }
        : { novo: { nome: curso.nome, sigla: PlanoDoCatalogo.siglaLivre(curso.sigla, cursosEscola.map((c) => c.sigla)),
                    ramo: curso.ramo, catalogoCurso: curso.codigo } };
    }

    const idsEscola = new Set(disciplinasEscola.map((d) => d.id));
    const siglas = new Set(disciplinasEscola.map((d) => d.sigla));
    const disciplinasNovas = [];
    const disciplinasALigar = [];
    const resultado = linhas.map((l) => {
      const resto = { cargaHorariaSemanal: l.cargaHorariaSemanal, chave: l.chave ?? false, componente: l.componente ?? null };
      if (l.disciplina) {
        if (!idsEscola.has(l.disciplina)) throw regra('Uma das disciplinas indicadas não é desta escola.');
        return { disciplina: l.disciplina, nova: null, ...resto };
      }
      const doCatalogo = catalogo.get(l.catalogo);
      if (!doCatalogo) throw regra('Uma das disciplinas indicadas não está no catálogo.');
      const existente = PlanoDoCatalogo.disciplinaDaEscola(doCatalogo, disciplinasEscola);
      if (existente) {
        if (!existente.catalogo_disciplina && !disciplinasALigar.some((d) => d.id === existente.id)) {
          disciplinasALigar.push({ id: existente.id, catalogoDisciplina: doCatalogo.codigo });
        }
        return { disciplina: existente.id, nova: null, ...resto };
      }
      const ja = disciplinasNovas.findIndex((d) => d.catalogoDisciplina === doCatalogo.codigo);
      if (ja >= 0) return { disciplina: null, nova: ja, ...resto };
      const sigla = PlanoDoCatalogo.siglaLivre(doCatalogo.sigla, siglas);
      siglas.add(sigla);
      disciplinasNovas.push({ nome: doCatalogo.nome, sigla, catalogoDisciplina: doCatalogo.codigo });
      return { disciplina: null, nova: disciplinasNovas.length - 1, ...resto };
    });
    const chaves = resultado.map((l) => (l.disciplina ? `e:${l.disciplina}` : `n:${l.nova}`));
    if (new Set(chaves).size !== chaves.length) throw regra('Uma disciplina não se pode repetir no mesmo plano.');
    return { curso: cursoDaEscola, disciplinasNovas, disciplinasALigar, linhas: resultado };
  }
}
