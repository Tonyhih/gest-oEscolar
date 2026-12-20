import { describe, it, expect, beforeAll } from 'vitest';
import { criarBd } from './ajuda.js';
import { uniformizarLocais } from '../../src/bd/locais.js';

// Locais em texto livre gravados antes das listas: os que se reconhecem passam ao nome oficial; os outros ficam
let bd;
const escola = (codigo, provincia, municipio) => bd.query(
  `INSERT INTO escolas (codigo, nome, provincia, municipio, natureza, ciclos) VALUES ($1, $1, $2, $3, 'publica', '{i_ciclo}')`,
  [codigo, provincia, municipio]);
const local = async (codigo) => (await bd.query('SELECT provincia, municipio FROM escolas WHERE codigo = $1', [codigo])).rows[0];

beforeAll(async () => {
  bd = await criarBd({ comSeed: true });
  await escola('HL-01', 'HUILA', 'Lubango');
  await escola('HL-02', 'huila', 'Bairro Comandante Cowboy');
  await escola('CC-01', 'Cuando Cubango', 'Menongue');
  await escola('XX-01', 'Província X', 'Sítio Y');
  const { id } = (await bd.query(`SELECT id FROM escolas WHERE codigo = 'HL-01'`)).rows[0];
  await bd.query(`INSERT INTO alunos (escola_id, numero_processo, nome, data_nascimento, sexo, provincia_naturalidade, municipio_naturalidade)
                  VALUES ($1, 'L-1', 'Aluno Um', '2010-01-01', 'M', 'BENGUELA', 'lobito'),
                         ($1, 'L-2', 'Aluno Dois', '2010-01-01', 'F', NULL, 'Lubango'),
                         ($1, 'L-3', 'Aluno Três', '2010-01-01', 'F', 'Lisboa', 'Lisboa')`, [id]);
});

describe('Uniformizar os locais antigos', () => {
  it('muda só o que reconhece e não perde nada', async () => {
    const r = await uniformizarLocais(bd);
    expect(r).toEqual({ escolas: 3, alunos: 1 });
    expect(await local('HL-01')).toEqual({ provincia: 'Huíla', municipio: 'Lubango' });
    expect(await local('HL-02')).toEqual({ provincia: 'Huíla', municipio: 'Bairro Comandante Cowboy' });
    expect(await local('CC-01')).toEqual({ provincia: 'Cubango', municipio: 'Menongue' });
    expect(await local('XX-01')).toEqual({ provincia: 'Província X', municipio: 'Sítio Y' });
    const alunos = (await bd.query(`SELECT numero_processo AS n, provincia_naturalidade AS p, municipio_naturalidade AS m
                                    FROM alunos WHERE numero_processo LIKE 'L-%' ORDER BY 1`)).rows;
    expect(alunos).toEqual([
      { n: 'L-1', p: 'Benguela', m: 'Lobito' },
      { n: 'L-2', p: null, m: 'Lubango' },
      { n: 'L-3', p: 'Lisboa', m: 'Lisboa' },
    ]);
  });

  it('da segunda vez não há nada para mudar', async () => {
    expect(await uniformizarLocais(bd)).toEqual({ escolas: 0, alunos: 0 });
  });
});
