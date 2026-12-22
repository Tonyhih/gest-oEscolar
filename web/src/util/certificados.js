// Certificados dos ciclos (modelos do MED): textos e escolhas do ecrã «Documentos» da ficha do aluno.

export const CICLOS = {
  primario: 'Ensino Primário (2.ª, 4.ª e 6.ª classes)',
  i_ciclo: 'I Ciclo do Ensino Secundário (7.ª, 8.ª e 9.ª classes)',
  ii_ciclo_geral: 'II Ciclo do Ensino Secundário Geral (10.ª, 11.ª e 12.ª classes)',
  ii_ciclo_tecnico: 'II Ciclo Técnico-Profissional (10.ª a 13.ª classes)',
  i_ciclo_tecnico: 'Formação Profissional Básica (7.ª, 8.ª e 9.ª classes, curso técnico)',
};
export const CICLOS_CURTOS = {
  primario: 'Ensino Primário', i_ciclo: 'I Ciclo', ii_ciclo_geral: 'II Ciclo geral', ii_ciclo_tecnico: 'II Ciclo técnico-profissional',
  i_ciclo_tecnico: 'Formação Profissional Básica',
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
