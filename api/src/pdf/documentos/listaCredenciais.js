import { novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta } from '../../util/extenso.js';
import { emitidoEm, cabecalhoEscola, linhaInfo, VERMELHO, ou } from './comum.js';

/** Lista confidencial dos utilizadores da escola e das palavras-passe geradas (painel do director). */
export function listaCredenciais(d) {
  const doc = novoDocumento({ titulo: 'Lista de acessos', margem: 30 });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('LISTA DE ACESSOS DA EQUIPA', { align: 'center' });
  doc.font('Times-Bold').fontSize(9).fillColor(VERMELHO).text('USO INTERNO · director', { align: 'center' });
  doc.fillColor('#000').moveDown(0.4);
  linhaInfo(doc, [['Data', dataCurta(d.hoje)], ['Contas', String(d.linhas.length)], ['Emitida por', d.director]], doc.y);
  const larguras = [22, 130, 104, 56, 74, 74];
  tabela(doc, {
    x: esq, y: doc.y + 2, tamanho: 8.5, alturaLinha: 17, fonte: 'Helvetica',
    colunas: [
      { titulo: 'N.º', largura: larguras[0] }, { titulo: 'Nome', largura: larguras[1], alinhar: 'left' },
      { titulo: 'Função', largura: larguras[2], alinhar: 'left' }, { titulo: 'Utilizador', largura: larguras[3] },
      { titulo: 'Telemóvel', largura: larguras[4] }, { titulo: 'Palavra-passe', largura: larguras[5] },
      { titulo: 'Email', largura: util - larguras.reduce((a, b) => a + b, 0), alinhar: 'left' },
    ],
    linhas: d.linhas.map((l, i) => [i + 1, l.activo ? l.nome : `${l.nome} (inactiva)`, l.perfil, l.utilizador, l.telefone ?? '—', l.senha, l.email ?? '—']),
    destacar: (li, ci) => ci === 3,
    cor: (li, ci) => (ci === 5 && !d.linhas[li].gerida ? '#666' : undefined),
  });
  doc.font('Times-Roman').fontSize(8.5).text(
    'Entra-se com o utilizador (4 números) ou com o telemóvel (sem o +244), e a palavra-passe; o email serve só para recuperar '
    + 'a palavra-passe. Por segurança, o sistema não guarda as palavras-passe '
    + 'de forma legível: cada uma é mostrada uma só vez, ao criar a conta ou ao gerar uma nova, para ser entregue à pessoa. '
    + '«Provisória»: gerada pelo sistema, a pessoa escolhe uma só sua no primeiro acesso. «Gerada»: gerada pelo sistema '
    + 'numa conta antiga (fixa). «Própria»: escolhida pelo próprio. Se alguém perder a sua, '
    + 'gere uma nova em Utilizadores › Nova palavra-passe (é provisória).',
    esq, doc.y, { width: util });
  rodape(doc, `${emitidoEm(d)} Uso interno.`);
  return paraBuffer(doc);
}
