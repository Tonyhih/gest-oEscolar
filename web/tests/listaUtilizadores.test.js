import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { campoDoTitulo, lerListaUtilizadores, modeloListaUtilizadores, organizarLista, perfilDoTexto } from '@/util/listaUtilizadores.js';
import { lerXlsx } from '@/util/ficheiroLista.js';

const ficheiro = (conteudo, nome) => {
  const bytes = typeof conteudo === 'string' ? new TextEncoder().encode(conteudo) : conteudo;
  return { name: nome, size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
};

describe('lista da equipa em Excel', () => {
  it('reconhece as colunas pelo título, em qualquer ordem', () => {
    expect(['Nome completo', 'Número de agente', 'E-mail', 'Função', 'Telemóvel', 'Outra'].map(campoDoTitulo))
      .toEqual(['nome', 'numeroAgente', 'email', 'perfil', 'telefone', null]);
  });

  it('perfil pelo texto; em branco é professor', () => {
    expect(['', 'Professora', 'Subdirector Pedagógico', 'Sub-director administrativo', 'Secretaria', 'Coordenação', 'Contínuo']
      .map(perfilDoTexto)).toEqual(['professor', 'professor', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', null]);
  });

  it('organiza as linhas e separa as que têm problemas', () => {
    const r = organizarLista([
      ['Lista da equipa (fictícia)'],
      ['Email', 'Nome', 'N.º de agente', 'Perfil', 'Telemóvel'],
      ['Prof.Um@Exemplo.test', 'Professora Um Fictícia', 'AG-1', '', '923 000 111'],
      ['', 'Coordenador Fictício', '', 'Coordenador'],
      ['', 'Sem Agente Fictício', '', ''],
      ['', 'Perfil Estranho', 'AG-3', 'Contínuo'],
      ['mau-email', 'Email Mau Fictício', 'AG-4', ''],
      ['', 'Telemóvel Mau Fictício', 'AG-5', '', '12345'],
      ['', '', '', ''],
    ]);
    expect(r.linhas).toEqual([
      { linha: 1, nome: 'Professora Um Fictícia', numeroAgente: 'AG-1', telefone: '923 000 111', email: 'prof.um@exemplo.test', perfil: 'professor' },
      { linha: 2, nome: 'Coordenador Fictício', numeroAgente: '', telefone: '', email: '', perfil: 'coordenador' },
    ]);
    expect(r.erros.map((e) => [e.linha, e.motivo])).toEqual([
      [3, 'Falta o n.º de agente.'],
      [4, 'Perfil desconhecido: «Contínuo».'],
      [5, 'Email inválido: «mau-email».'],
      [6, 'Telemóvel inválido: «12345».'],
    ]);
  });

  it('sem títulos, lê Nome, N.º de agente, Email e Perfil por esta ordem (CSV)', async () => {
    const r = await lerListaUtilizadores(ficheiro('Ana Fictícia;AG-7;;\r\nBeto Fictício;AG-8;beto@exemplo.test;Secretaria\r\n', 'lista.csv'));
    expect(r.linhas.map((l) => [l.nome, l.numeroAgente, l.email, l.perfil]))
      .toEqual([['Ana Fictícia', 'AG-7', '', 'professor'], ['Beto Fictício', 'AG-8', 'beto@exemplo.test', 'secretaria']]);
  });

  it('o modelo .xlsx abre com os títulos e a lista de perfis', async () => {
    const bytes = modeloListaUtilizadores();
    const folha = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    expect(folha).toContain('type="list"');
    expect(lerXlsx(bytes)[0]).toEqual(['Nome', 'N.º de agente', 'Telemóvel (opcional)', 'Email (opcional)', 'Perfil (opcional)']);
    await expect(lerListaUtilizadores(ficheiro(bytes, 'lista-da-equipa.xlsx'))).rejects.toThrow('Não encontrámos pessoas');
  });

  it('recusa .xls e ficheiros grandes', async () => {
    await expect(lerListaUtilizadores(ficheiro('x', 'lista.xls'))).rejects.toThrow('não é suportado');
    await expect(lerListaUtilizadores({ name: 'a.csv', size: 6 * 1024 * 1024 })).rejects.toThrow('demasiado grande');
  });
});
