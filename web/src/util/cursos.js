/**
 * A classe tem planos e turmas por curso? O II Ciclo tem sempre curso (no geral, a área); o técnico-profissional
 * também no I Ciclo (cursos técnicos básicos, 7.ª a 9.ª). O Primário e o I Ciclo geral têm um plano por classe.
 */
export const classeComCurso = (classe) => classe?.ciclo === 'ii_ciclo' || classe?.ramo === 'tecnico_profissional';

/** O ramo pode escolher-se no I e no II Ciclo; o Primário é só geral e a 13.ª só técnico-profissional. */
export const ramoEscolhivel = (codigo, ciclo) => codigo !== '13' && (ciclo === 'i_ciclo' || ciclo === 'ii_ciclo');
