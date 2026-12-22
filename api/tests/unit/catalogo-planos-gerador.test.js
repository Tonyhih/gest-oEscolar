import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lerCsv } from '../../scripts/catalogo/csv.js';
import { gerarSql } from '../../scripts/catalogo/gerar-migracao.js';

const PASTA = new URL('../../dados/planos-curriculares/', import.meta.url);
const ler = (nome) => lerCsv(readFileSync(new URL(nome, PASTA), 'utf8'));
const dados = () => ({ cursos: ler('cursos.csv'), disciplinas: ler('disciplinas.csv'), planos: ler('planos.csv') });

describe('Leitor de CSV do catálogo', () => {
  it('lê aspas, vírgulas dentro de aspas e aspas escapadas', () => {
    expect(lerCsv('a,b\n"x, y","diz ""olá"""\r\n1,\n')).toEqual([{ a: 'x, y', b: 'diz "olá"' }, { a: '1', b: '' }]);
  });
  it('recusa linhas com colunas a mais ou a menos', () => {
    expect(() => lerCsv('a,b\n1,2,3\n')).toThrow(/Linha 2/);
  });
});

describe('Gerador da migração dos dados do catálogo', () => {
  it('a migração 041 é exactamente o que o gerador produz com os CSV (não foi editada à mão)', () => {
    const migracao = readFileSync(new URL('../../migrations/041_catalogo_planos_dados.sql', import.meta.url), 'utf8');
    expect(migracao).toBe(gerarSql(dados()));
  });
  it('escapa as plicas nos nomes', () => {
    const d = dados();
    d.disciplinas[0] = { ...d.disciplinas[0], disciplina: "Língua d'Teste" };
    expect(gerarSql(d)).toContain("'Língua d''Teste'");
  });
  it('recusa uma fonte sem título, uma classe ou uma componente desconhecidas', () => {
    const d = dados();
    expect(() => gerarSql({ ...d, cursos: d.cursos.map((c, i) => (i ? c : { ...c, fonte: 'https://outra.ao/x' })) })).toThrow(/Fonte sem título/);
    expect(() => gerarSql({ ...d, planos: d.planos.map((p, i) => (i ? p : { ...p, classe: '14' })) })).toThrow(/Classe desconhecida/);
    expect(() => gerarSql({ ...d, planos: d.planos.map((p, i) => (i ? p : { ...p, componente: 'x' })) })).toThrow(/Componente desconhecida/);
  });
});
