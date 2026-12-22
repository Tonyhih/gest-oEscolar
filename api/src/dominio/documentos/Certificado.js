import { NOTAS_DA_FORMULA, classificacaoFinalCurso, mediaArredondada, notaArredondadaOuNula } from '../avaliacao/MediasCertificado.js';

// Certificados (modelos do MED): Ensino Primário (2.ª, 4.ª e 6.ª), I Ciclo (7.ª, 8.ª e 9.ª), II Ciclo geral
// (10.ª, 11.ª e 12.ª), II Ciclo técnico-profissional (10.ª a 13.ª: as notas das disciplinas são da 10.ª à 12.ª;
// a 13.ª é o estágio) e Formação Profissional Básica (I Ciclo técnico, 7.ª a 9.ª, com a Prova de Aptidão
// Técnica). Regras sem SQL nem HTTP (saíram de services/documentos.js na Fase 3).

export const CLASSES_CICLO = {
  primario: ['2', '4', '6'], i_ciclo: ['7', '8', '9'], ii_ciclo_geral: ['10', '11', '12'], ii_ciclo_tecnico: ['10', '11', '12'],
  i_ciclo_tecnico: ['7', '8', '9'],
};
export const II_CICLO = ['ii_ciclo_geral', 'ii_ciclo_tecnico'];
/** Ciclos com curso (área ou especialidade) no certificado e o ramo que o curso tem de ter. */
const RAMO_CICLO = { ii_ciclo_geral: 'geral', ii_ciclo_tecnico: 'tecnico_profissional', i_ciclo_tecnico: 'tecnico_profissional' };
/** Ciclos técnicos: a Classificação Final do Curso junta a média das disciplinas e a prova (PAP no médio, PAT no básico). */
const CICLO_TECNICO = ['ii_ciclo_tecnico', 'i_ciclo_tecnico'];
/** Componentes de formação, pela ordem em que aparecem no certificado. */
export const COMPONENTES = {
  ii_ciclo_geral: [['geral', 'Formação Geral'], ['especifica', 'Formação Específica'], ['opcao', 'Opção']],
  ii_ciclo_tecnico: [['sociocultural', 'Componente Sociocultural'], ['cientifica', 'Componente Científica'],
    ['tecnica', 'Componentes Técnica, Tecnológica e Prática']],
  // Formação Profissional Básica (DE 479/18): os componentes dos planos do I Ciclo técnico no catálogo nacional
  i_ciclo_tecnico: [['geral', 'Formação Geral'], ['especifica', 'Formação Específica'], ['tecnica', 'Formação Técnica, Tecnológica e Prática']],
};
/** Dados pessoais que o certificado leva. */
export const CAMPOS_ALUNO = {
  nomePai: 'nome do pai', nomeMae: 'nome da mãe', naturalidade: 'naturalidade',
  municipioNaturalidade: 'município de naturalidade', provinciaNaturalidade: 'província de naturalidade',
  documentoNumero: 'número do B.I./passaporte', documentoEmissaoLocal: 'local de emissão do B.I.', documentoEmissaoData: 'data de emissão do B.I.',
};

/**
 * As notas do aluno nas classes de um ciclo, juntadas pelo caso de uso (sistema e histórico escolar). As
 * chaves de `existe` e `notas` são «disciplina|classe». Princípio: responsabilidade única (só junta e
 * calcula); aberto/fechado (um ciclo novo é uma entrada em CLASSES_CICLO e, se tiver, em COMPONENTES).
 */
export class Certificado {
  /** Classes do ciclo, pela ordem do certificado. */
  static classes(ciclo) { return CLASSES_CICLO[ciclo]; }
  static temCurso(ciclo) { return Boolean(RAMO_CICLO[ciclo]); }
  static eTecnico(ciclo) { return CICLO_TECNICO.includes(ciclo); }
  static temComponentes(ciclo) { return Boolean(COMPONENTES[ciclo]); }

  /**
   * Prepara o certificado e diz o que falta: as notas finais de cada classe do ciclo e os dados pessoais.
   * A média de cada disciplina é a média das notas finais das classes em que a disciplina existe (no plano
   * curricular ou no histórico), arredondada à unidade; nas outras classes o certificado mostra «—».
   * A média geral é a média das médias das disciplinas, também arredondada à unidade.
   * No técnico-profissional, essa é a Média Anual (MA, no modelo oficial PC) e a Classificação Final do Curso é a da
   * fórmula da escola: (2 × PC + PAP) / 3 ou (4 × MA + PAP + NEC) / 6. Sem fórmula, a segunda, como até agora.
   *
   * @param {object} p
   * @param {string} p.ciclo
   * @param {object} p.aluno
   * @param {Map<string, {ano: string}>} p.porClasse    classes com matrícula no sistema
   * @param {Map<string, string>} p.doHistorico         classes do histórico escolar → ano
   * @param {Map<string, string>} p.ordem               disciplina → nome, pela ordem da última classe
   * @param {Set<string>} p.existe
   * @param {Map<string, any>} p.notas
   * @param {Map<string, string>} p.componentes          disciplina → componente de formação
   * @param {{nome: string, ramo: string}|null} p.curso
   * @param {{nota: any, tfc_nota: any, ano: string}|null} [p.estagio]
   * @param {'2pc_pap'|'4ma_pap_nec'} [p.formula]  fórmula da Classificação Final do Curso (técnico-profissional)
   */
  static previa({ ciclo, aluno, porClasse, doHistorico, ordem, existe, notas, componentes, curso, estagio = null, formula = '4ma_pap_nec' }) {
    const codigos = CLASSES_CICLO[ciclo];
    let disciplinas = [...ordem].map(([id, nome]) => {
      const valores = codigos.map((c) => (existe.has(`${id}|${c}`) ? notas.get(`${id}|${c}`) ?? null : null));
      const devidas = codigos.filter((c) => existe.has(`${id}|${c}`)).length;
      const presentes = valores.filter((v) => v !== null);
      const componente = componentes.get(id) ?? null;
      return {
        id, nome, componente, notas: valores,
        // «—» no certificado: a disciplina não existe nessa classe
        existe: codigos.map((c) => existe.has(`${id}|${c}`)),
        media: presentes.length && presentes.length === devidas ? mediaArredondada(presentes) : null,
        // Disciplina de opção sem nenhuma nota: o aluno escolheu outra
        naoFrequentada: componente === 'opcao' && presentes.length === 0,
      };
    });
    // Ordem do certificado: por componente de formação (os que não têm componente no fim)
    if (COMPONENTES[ciclo]) {
      const pos = new Map(COMPONENTES[ciclo].map(([k], i) => [k, i]));
      disciplinas = disciplinas.map((d, i) => /** @type {[typeof d, number]} */ ([d, i]))
        .sort(([a, i], [b, j]) => (pos.get(a.componente) ?? 99) - (pos.get(b.componente) ?? 99) || i - j).map(([d]) => d);
    }
    const contam = disciplinas.filter((d) => !d.naoFrequentada);
    const completas = contam.length > 0 && contam.every((d) => d.media !== null);
    let mediaGeral = completas ? mediaArredondada(contam.map((d) => d.media)) : null;

    const emFalta = [];
    for (const c of codigos) {
      if (!porClasse.has(c) && !doHistorico.has(c)) emFalta.push(`notas da ${c}.ª classe (matrícula no sistema ou histórico escolar)`);
    }
    if (!completas && emFalta.length === 0) {
      const sem = contam.filter((d) => d.media === null).map((d) => d.nome);
      emFalta.push(sem.length ? `notas finais de ${sem.join(', ')}` : 'notas finais de todas as disciplinas, em todas as classes do ciclo');
    }
    if (RAMO_CICLO[ciclo]) {
      const nomeCiclo = ciclo === 'i_ciclo_tecnico' ? 'I Ciclo' : 'II Ciclo';
      if (!curso) emFalta.push(`curso do aluno (matrícula no sistema numa classe do ${nomeCiclo})`);
      else if (curso.ramo !== RAMO_CICLO[ciclo]) {
        const outro = ciclo === 'i_ciclo_tecnico' ? 'o certificado do I Ciclo geral'
          : curso.ramo === 'geral' ? 'o certificado do II Ciclo geral' : 'o certificado do II Ciclo técnico-profissional';
        emFalta.push(curso.ramo === 'geral'
          ? `o curso ${curso.nome} é do ensino geral: escolha ${outro}`
          : `o curso ${curso.nome} é técnico-profissional: escolha ${outro}`);
      }
    }

    // Técnico-profissional: Média Anual (MA), Prova de Aptidão Profissional (PAP), Estágio Curricular (NEC).
    // Formação Profissional Básica: só a fórmula do modelo, (2 × PC + PAP) / 3, com a Prova de Aptidão Técnica.
    let tecnico = null;
    let anoEstagio = null;
    if (ciclo === 'i_ciclo_tecnico') {
      const pap = notaArredondadaOuNula(estagio?.tfc_nota);
      if (pap === null) emFalta.push('nota da prova de aptidão técnica (PAT: nota do TFC)');
      const ma = mediaGeral;
      const cfc = classificacaoFinalCurso({ ma, pap, nec: null }, '2pc_pap');
      tecnico = { ma, pap, nec: null, cfc, formula: '2pc_pap' };
      mediaGeral = cfc;
      anoEstagio = estagio?.ano ?? null;
    }
    if (ciclo === 'ii_ciclo_tecnico') {
      const nec = notaArredondadaOuNula(estagio?.nota);
      const pap = notaArredondadaOuNula(estagio?.tfc_nota);
      const usa = NOTAS_DA_FORMULA[formula] ?? NOTAS_DA_FORMULA['4ma_pap_nec'];
      if (nec === null && usa.includes('nec')) emFalta.push('nota do estágio curricular (NEC)');
      if (pap === null) emFalta.push('nota da prova de aptidão profissional (PAP: nota do TFC)');
      const ma = mediaGeral;
      const cfc = classificacaoFinalCurso({ ma, pap, nec }, formula);
      tecnico = { ma, pap, nec, cfc, formula };
      mediaGeral = cfc;
      anoEstagio = estagio?.ano ?? null;
    }

    const dadosEmFalta = Object.entries(CAMPOS_ALUNO).filter(([k]) => !aluno[k]).map(([, v]) => v);
    const ultima = porClasse.get(codigos.at(-1));

    return {
      ciclo, aluno,
      classes: codigos.map((codigo) => ({
        codigo, ano: porClasse.get(codigo)?.ano ?? doHistorico.get(codigo) ?? null,
        origem: porClasse.has(codigo) ? 'sistema' : doHistorico.has(codigo) ? 'historico' : null,
      })),
      curso: curso ? { nome: curso.nome, ramo: curso.ramo } : null,
      componentes: COMPONENTES[ciclo]?.map(([chave, nome]) => ({ chave, nome })) ?? null,
      disciplinas, mediaGeral, tecnico,
      anoConclusao: anoEstagio ?? ultima?.ano ?? doHistorico.get(codigos.at(-1)) ?? null,
      emFalta, dadosEmFalta, completo: emFalta.length === 0 && dadosEmFalta.length === 0,
    };
  }
}
