import { uniformizarLocal } from '../dominio/angola.js';

// Províncias e municípios gravados em texto livre antes das listas (escolas e naturalidade dos alunos):
// passam a ter o nome oficial quando se reconhecem («HUILA» → «Huíla», «lubango» → «Lubango»). O que não se
// reconhece fica como estava, para não se perder nada; a ficha mostra-o como valor antigo até alguém escolher.
// Corre depois das migrações (scripts/migrar.js); sem nada para mudar, não muda nada.
const ALVOS = [
  { tabela: 'escolas', provincia: 'provincia', municipio: 'municipio' },
  { tabela: 'alunos', provincia: 'provincia_naturalidade', municipio: 'municipio_naturalidade' },
];

/** Devolve quantas linhas mudaram em cada tabela, por exemplo { escolas: 1, alunos: 0 }. */
export async function uniformizarLocais(cliente) {
  const mudadas = {};
  for (const { tabela, provincia, municipio } of ALVOS) {
    mudadas[tabela] = 0;
    const { rows } = await cliente.query(
      `SELECT DISTINCT ${provincia} AS p, ${municipio} AS m FROM ${tabela} WHERE ${provincia} IS NOT NULL`);
    for (const { p, m } of rows) {
      const novo = uniformizarLocal(p, m);
      if (novo.provincia === p && novo.municipio === m) continue;
      const r = await cliente.query(
        `UPDATE ${tabela} SET ${provincia} = $3, ${municipio} = $4
         WHERE ${provincia} = $1 AND ${municipio} IS NOT DISTINCT FROM $2`, [p, m, novo.provincia, novo.municipio]);
      mudadas[tabela] += r.rowCount ?? r.affectedRows ?? 0;
    }
  }
  return mudadas;
}
