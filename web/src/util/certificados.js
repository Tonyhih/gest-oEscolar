// Certificados dos ciclos (modelos do MED): textos e escolhas do ecrã «Documentos» da ficha do aluno.

export const CICLOS = {
  primario: 'Ensino Primário (2.ª, 4.ª e 6.ª classes)',
  i_ciclo: 'I Ciclo do Ensino Secundário (7.ª, 8.ª e 9.ª classes)',
  ii_ciclo_geral: 'II Ciclo do Ensino Secundário Geral (10.ª, 11.ª e 12.ª classes)',
  ii_ciclo_tecnico: 'II Ciclo Técnico-Profissional (10.ª a 13.ª classes)',
  i_ciclo_tecnico: 'Formação Profissional Básica (7.ª, 8.ª e 9.ª classes, curso técnico)',
  formacao_continua: 'Formação contínua (Agregação Pedagógica, cursos de curta duração)',
};
export const CICLOS_CURTOS = {
  primario: 'Ensino Primário', i_ciclo: 'I Ciclo', ii_ciclo_geral: 'II Ciclo geral', ii_ciclo_tecnico: 'II Ciclo técnico-profissional',
  i_ciclo_tecnico: 'Formação Profissional Básica',
  formacao_continua: 'Formação contínua',
};
export const COMPONENTES = {
  geral: 'Formação Geral', especifica: 'Formação Específica', opcao: 'Opção',
  sociocultural: 'Sociocultural', cientifica: 'Científica', tecnica: 'Técnica, Tecnológica e Prática',
};
/** Componentes que fazem sentido em cada ramo do II Ciclo (para o plano curricular). */
export const COMPONENTES_RAMO = {
  geral: ['geral', 'especifica', 'opcao'],
  tecnico_profissional: ['sociocultural', 'cientifica', 'tecnica'],
};

/** O ciclo do certificado mais provável, pela matrícula mais recente (não anulada) do aluno. */
export function cicloSugerido(matriculas = []) {
  const m = matriculas.find((x) => x.estado !== 'anulada' && x.classe);
  if (!m) return 'i_ciclo';
  const n = Number(m.classe);
  if (Number.isNaN(n)) return 'primario'; // Iniciação
  if (n <= 6) return 'primario';
  if (n <= 9) return m.ramo === 'tecnico_profissional' ? 'i_ciclo_tecnico' : 'i_ciclo';
  return m.ramo === 'tecnico_profissional' ? 'ii_ciclo_tecnico' : 'ii_ciclo_geral';
}

/** Frase para cada item em falta devolvido pela prévia do certificado. */
export function textoFalta(f) {
  if (/^notas /.test(f)) return `Faltam as ${f}.`;
  if (/^nota /.test(f)) return `Falta a ${f}.`;
  if (/^curso /.test(f)) return `Falta o ${f}.`;
  return `${f[0].toUpperCase()}${f.slice(1)}.`;
}

/** Célula da prévia: «—» onde a disciplina não existe nessa classe (ou é uma opção não escolhida). */
export function celulaPrevia(d, i) {
  if (d.naoFrequentada || d.existe?.[i] === false) return '—';
  return d.notas[i] ?? '…';
}

/** «Falta o nome do pai», «Falta a data de emissão do B.I.» */
export function textoDadoEmFalta(f) {
  return `Falta ${/^(data|naturalidade|província|nacionalidade)/.test(f) ? 'a' : 'o'} ${f}`;
}

/** Formulário vazio da formação contínua (o PJschool não tem turmas destes cursos: a secretaria escreve os módulos). */
export const formacaoVazia = () => ({
  curso: '', dataConclusao: '', horas: '', creditos: '', coordenador: '', formador: '', certidaoFormador: '', accaoFormativa: '',
  modulos: [{ nome: '', modalidade: 'Presencial', classificacao: '' }],
});

/** O formulário da formação contínua como a API o pede: números, sem módulos vazios nem campos em branco. */
export function corpoFormacao(f) {
  const texto = (v) => (String(v ?? '').trim() || undefined);
  const numero = (v) => (v === '' || v === null || v === undefined ? undefined : Number(v));
  return {
    curso: texto(f.curso), dataConclusao: texto(f.dataConclusao), horas: numero(f.horas), creditos: numero(f.creditos),
    coordenador: texto(f.coordenador), formador: texto(f.formador), certidaoFormador: texto(f.certidaoFormador),
    accaoFormativa: texto(f.accaoFormativa),
    modulos: f.modulos.filter((m) => String(m.nome ?? '').trim())
      .map((m) => ({ nome: m.nome.trim(), modalidade: texto(m.modalidade), classificacao: numero(m.classificacao) })),
  };
}

/** Já se pode emitir: curso, data, horas e pelo menos um módulo, todos com classificação de 0 a 20. */
export function formacaoCompleta(f) {
  const c = corpoFormacao(f);
  const nota = (v) => typeof v === 'number' && v >= 0 && v <= 20;
  return Boolean(c.curso && c.dataConclusao && c.horas > 0 && c.modulos.length && c.modulos.every((m) => nota(m.classificacao)));
}
