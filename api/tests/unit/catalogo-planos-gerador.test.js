import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lerCsv } from '../../scripts/catalogo/csv.js';
import { gerarSql, lerDados, lerCatalogo, siglaDoCurso } from '../../scripts/catalogo/gerar-migracao.js';
import { TOTAIS_FORMACAO_PROFESSORES } from '../../scripts/catalogo/fontes.js';

const dados = () => lerDados();
const mudarPrimeira = (mudanca) => dados().map((l, i) => (i ? l : { ...l, ...mudanca }));

describe('Leitor de CSV do catálogo', () => {
  it('lê aspas, vírgulas dentro de aspas e aspas escapadas', () => {
    expect(lerCsv('a,b\n"x, y","diz ""olá"""\r\n1,\n')).toEqual([{ a: 'x, y', b: 'diz "olá"' }, { a: '1', b: '' }]);
  });
  it('recusa linhas com colunas a mais ou a menos', () => {
    expect(() => lerCsv('a,b\n1,2,3\n')).toThrow(/Linha 2/);
  });
});

describe('Gerador da migração dos dados do catálogo', () => {
  it('a migração mais recente dos dados (056) é exactamente o que o gerador produz com os CSV (não foi editada à mão)', () => {
    const migracao = readFileSync(new URL('../../migrations/056_catalogo_formacao_professores_2019.sql', import.meta.url), 'utf8');
    expect(migracao).toBe(gerarSql(dados()));
  });
  it('uma grelha com componentes de fontes diferentes fica com a fonte da componente técnica', () => {
    const { grelhas } = lerCatalogo(dados());
    const fisio10 = grelhas.find((g) => g.curso === 'C047' && g.classe === '10');
    expect(new Set(fisio10.linhas.map((l) => l.fonte)).size).toBe(2);
    expect(fisio10.fonte.codigo).toBe('eftsb-fisioterapia');
    expect(gerarSql(dados())).toContain("('its-luanda-proposta-2022',");
  });
  it('escapa as plicas nos nomes', () => {
    const d = dados();
    const id = d[0].disciplina_id;
    expect(gerarSql(d.map((l) => (l.disciplina_id === id ? { ...l, disciplina: "Língua d'Teste" } : l)))).toContain("'Língua d''Teste'");
  });
  it('recusa uma fonte sem título, uma classe, uma componente ou tempos desconhecidos', () => {
    expect(() => gerarSql(mudarPrimeira({ fonte: 'https://outra.ao/x' }))).toThrow(/Fonte sem título/);
    expect(() => gerarSql(mudarPrimeira({ classe: '14' }))).toThrow(/Classe desconhecida/);
    expect(() => gerarSql(mudarPrimeira({ componente: 'x' }))).toThrow(/Componente desconhecida/);
    expect(() => gerarSql(mudarPrimeira({ tempos_semanais: '3,5' }))).toThrow(/Tempos inválidos/);
  });
  it('deixa a agregação pedagógica de fora e marca incompleta a grelha com tempos em falta', () => {
    const { cursos, grelhas } = lerCatalogo(dados());
    expect(cursos.some((c) => /Agregação/.test(c.nome))).toBe(false);
    expect(grelhas.every((g) => g.completo)).toBe(true);
    const [primeira] = lerCatalogo(mudarPrimeira({ tempos_semanais: '' })).grelhas;
    expect(primeira.completo).toBe(false);
    expect(new Set(cursos.map((c) => c.sigla)).size).toBe(cursos.length);
  });
  it('aceita a Iniciação e explica os totais da Formação de Professores do I Ciclo', () => {
    const { cursos, grelhas } = lerCatalogo(dados());
    const ini = grelhas.find((g) => g.curso === 'C049' && g.classe === 'INI');
    expect(ini.linhas.map((l) => [l.disciplina, Number(l.tempos_semanais)])).toEqual([
      ['Comunicação Linguística', 5], ['Representação Matemática', 4], ['Meio Físico e Social', 3],
      ['Expressão Plástica', 2], ['Expressão Musical', 2], ['Expressão Motora', 1]]);
    const fp = cursos.filter((c) => c.area === 'Formação de Professores');
    expect(fp.map((c) => c.sigla)).toEqual(['PEMC', 'FEMC', 'IEMC', 'MF', 'HG', 'BQ', 'EVP', 'EF2', 'PE', 'EP2']);
    expect(grelhas.filter((g) => /^C05[0-7]$/.test(g.curso)).length).toBe(32);
    const sql = gerarSql(dados());
    expect(sql).toContain("('c050', '10', 'inide-ensino-secundario-pedagogico-2019', true, 32, 'A fonte põe Necessidades Educativas Especiais");
    // A soma de cada grelha confere com a tabela dos totais em fontes.js
    for (const [curso, { soma }] of Object.entries(TOTAIS_FORMACAO_PROFESSORES)) {
      ['10', '11', '12', '13'].forEach((classe, i) => {
        const g = grelhas.find((x) => x.curso === curso && x.classe === classe);
        expect(g.linhas.reduce((t, l) => t + Number(l.tempos_semanais), 0)).toBe(soma[i]);
      });
    }
    expect(sql).toContain("('c049', 'INI', 'med-iniciacao-2021', true, NULL, NULL)");
  });
  it('sugere as siglas dos cursos', () => {
    expect(siglaDoCurso('Técnico de Contabilidade')).toBe('CON');
    expect(siglaDoCurso('Técnico de Gestão de Recursos Humanos')).toBe('GRH');
    expect(siglaDoCurso('Técnico de Contabilidade (pós-laboral)')).toBe('CONPL');
    expect(siglaDoCurso('Auxiliar de Construção Civil / Pedreiro')).toBe('PED');
  });
});
