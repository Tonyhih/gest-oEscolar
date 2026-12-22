// Catálogo dos documentos escolares de Angola (DE 479/18, DP 227/25, DP 167/23): os modelos de certificados,
// diplomas, declarações e termos, os campos que cada um pede e, para cada curso do catálogo nacional dos planos
// curriculares (c001 a c048), o ciclo do documento e os modelos que usa. Os dados estão em
// src/dados/catalogo-documentos-escolares.json; esta classe só os lê (sem ficheiros, SQL nem HTTP).

/** Ciclo do documento no catálogo → ciclo do certificado no PJschool (coluna documentos.ciclo). */
export const CICLO_PJSCHOOL = Object.freeze({
  primario: 'primario',
  i_ciclo_geral: 'i_ciclo',
  ii_ciclo_geral: 'ii_ciclo_geral',
  ii_ciclo_tecnico: 'ii_ciclo_tecnico',
  i_ciclo_tecnico: 'i_ciclo_tecnico',
  formacao_continua: 'formacao_continua',
});

/** Fórmulas da Classificação Final do Curso no técnico médio (decisão 1): chave guardada na escola → texto. */
export const FORMULAS_CFC = Object.freeze({
  '2pc_pap': '(2 × PC + PAP) / 3',
  '4ma_pap_nec': '(4 × MA + PAP + NEC) / 6',
});

/** A fórmula por omissão, a do modelo oficial (DE 479/18). */
export const FORMULA_CFC_OMISSAO = '2pc_pap';

const congelar = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.values(o).forEach(congelar);
    Object.freeze(o);
  }
  return o;
};

/** Código do curso no catálogo dos planos: 'C001' e 'c001' são o mesmo. */
const codigoCurso = (codigo) => String(codigo ?? '').trim().toLowerCase();

/**
 * Princípio: responsabilidade única (só responde a perguntas sobre o catálogo); os dados entram pelo
 * construtor e ficam imutáveis.
 */
export class CatalogoDocumentos {
  #dados;
  #modelos;
  #cursos;

  /** @param {any} dados  o conteúdo de catalogo-documentos-escolares.json */
  constructor(dados) {
    this.#dados = congelar(structuredClone(dados));
    this.#modelos = new Map(this.#dados.modelos.map((m) => [m.id, m]));
    this.#cursos = new Map(this.#dados.cursos.map((c) => [codigoCurso(c.curso_id), c]));
  }

  static de(dados) { return new CatalogoDocumentos(dados); }

  get versao() { return this.#dados.versao; }

  /** Todos os modelos (certificados, diplomas, declarações e termos), pela ordem do catálogo. */
  get modelos() { return this.#dados.modelos; }

  /** Os cursos do catálogo dos planos, pela ordem do catálogo. */
  get cursos() { return this.#dados.cursos; }

  /** As decisões tomadas pelo responsável do projecto (n.º 1 a 8). */
  get decisoes() { return this.#dados.decisoes; }

  /** Os campos que os modelos pedem e onde estão no PJschool. */
  get campos() { return this.#dados.campos; }

  modelo(id) { return this.#modelos.get(id) ?? null; }

  curso(codigo) { return this.#cursos.get(codigoCurso(codigo)) ?? null; }

  /** O ciclo do certificado no PJschool para um curso do catálogo (null se o curso não existir). */
  cicloDoCurso(codigo) {
    const c = this.curso(codigo);
    return c ? CICLO_PJSCHOOL[c.ciclo_documento] ?? null : null;
  }

  /** Os modelos que um curso usa (certificado, diploma, declarações, termos). */
  modelosDoCurso(codigo) {
    return (this.curso(codigo)?.modelos ?? []).map((id) => this.modelo(id)).filter(Boolean);
  }

  /** O modelo de certificado de um curso (o primeiro modelo do tipo certificado). */
  certificadoDoCurso(codigo) {
    return this.modelosDoCurso(codigo).find((m) => m.tipo === 'certificado') ?? null;
  }

  /** Quem dá o visto no canto superior esquerdo do certificado do ciclo (texto do modelo) ou null. */
  vistoDoCiclo(cicloPjschool) {
    const ciclo = Object.entries(CICLO_PJSCHOOL).find(([, v]) => v === cicloPjschool)?.[0];
    const m = this.modelos.find((x) => x.tipo === 'certificado' && x.aplica_a.includes(ciclo));
    return m?.visto ?? null;
  }
}
