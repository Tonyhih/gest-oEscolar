// Textos da facturação electrónica: os códigos vêm da API (dominio/facturacao/DadosFiscais.js).

export const REGIMES_IVA = { geral: 'Regime Geral', simplificado: 'Regime Simplificado', exclusao: 'Regime de Exclusão' };

export const MODOS = {
  factura_recibo: 'Factura-recibo quando se paga',
  factura_e_recibo: 'Factura todos os meses e recibo quando se paga',
};

/** Como a escola factura o que a lei deixa em dúvida (dominio/facturacao/RegrasFiscais.js). A primeira opção de cada uma é a que vale enquanto ninguém a mudar. */
export const REGRAS = {
  multaIva: { titulo: 'IVA da multa por atraso', opcoes: { segue_servico: 'O mesmo da cobrança em atraso', taxa_normal: 'Sempre 14%', nao_sujeita: 'Sem IVA: não sujeita' } },
  adiantados: { titulo: 'Meses pagos adiantados', opcoes: { factura_adiantamento: 'Factura de adiantamento, e uma factura por mês quando ele começa', factura_recibo: 'Tudo na mesma factura-recibo' } },
  papelData: { titulo: 'Data electrónica de uma factura em papel', opcoes: { registo: 'O dia em que se regista', papel: 'O dia que está no papel' } },
  recusaComprador: { titulo: 'Factura recusada pelo encarregado', opcoes: { mantem: 'Pode manter-se, se estiver certa', exige_nota: 'Anula-se sempre com nota de crédito' } },
  cabindaTaxaBens: { titulo: 'Cabinda: IVA dos bens', opcoes: { 1: '1%', 2: '2%' }, numero: true, cabinda: true },
  cabindaServicos: { titulo: 'Cabinda: IVA dos serviços', opcoes: { nacional: 'O do resto do país', reduzida: 'O mesmo dos bens' }, cabinda: true },
};
/** As quatro condições da taxa de 7% nas refeições (Código do IVA, artigo 19.º, n.º 2). */
export const CONDICOES_RESTAURACAO = {
  imoveis: 'Inscreveu todos os imóveis que são dela ou que usa na actividade',
  veiculos: 'Inscreveu todos os veículos motorizados que são dela ou que usa na actividade',
  facturas_electronicas: 'Emite as facturas por um sistema electrónico',
  declaracoes: 'Entregou as declarações fiscais dos anos anteriores',
};

/** Porque é que um pagamento ficou por facturar (dominio/facturacao/SituacaoDaEmissao.js). */
const SEM_FACTURA = { emissao_parada: 'a emissão de facturas está parada', sem_comunicacao: 'há mais de 60 dias que a AGT não responde',
  reposicao: 'foi reposta uma cópia da base de dados' };
export const textoSemFactura = ({ motivos }) => `Por facturar: ${motivos.map((m) => SEM_FACTURA[m] ?? m).join(' e ')}`;

/** O nome do ficheiro: 'factura-FR-FRA1-42.pdf', com «-talao», ou 'nota-credito-NC-NCA1-3.pdf'. */
export const nomeFactura = (numero, formato) => `${numero.startsWith('NC ') ? 'nota-credito' : 'factura'}-${numero.replace(/[^A-Za-z0-9]+/g, '-')}${formato === 'talao' ? '-talao' : ''}.pdf`;

/** O motivo de uma nota de crédito vai para a AGT, com «Anulação» ou «Rectificação» à frente: ela não aceita mais do que isto. */
export const MOTIVO_MAXIMO = 46;

/** Em que passo está um documento que ainda não tem resposta da AGT. */
export const PASSOS = { por_assinar: 'por assinar', por_enviar: 'por enviar', parado: 'parado', enviado: 'enviado, à espera da resposta' };

/** O que dizer de uma factura além do número, na ficha e no portal: vazio enquanto não houver nada de especial. */
export function situacaoFactura({ estado, substitui }) {
  if (estado === 'anulado') return 'Anulada por uma nota de crédito.';
  if (estado === 'rejeitado') return 'A AGT não a aceitou: não se pode entregar. A direcção emite outra no lugar dela.';
  return substitui ? `Substitui a ${substitui}, que a AGT não aceitou.` : '';
}

/** Porque é que a escola não pode emitir facturas agora (dominio/facturacao/SituacaoDaEmissao.js), para quem recebe um pagamento. */
export const IMPEDIMENTOS = {
  emissao_parada: 'A emissão de facturas está parada.',
  sem_comunicacao: 'A emissão de facturas está parada: há mais de 60 dias que a AGT não responde, e a lei manda parar.',
  reposicao: 'A emissão de facturas está fechada enquanto a AGT não confirma os últimos números.',
};

const TIPOS = { FR: 'Factura-recibo', FA: 'Factura de adiantamento', FT: 'Factura', NC: 'Nota de crédito' };
/** O tipo de um documento em palavras, pelo código ou pelo número dele («FA FAA1/3»). */
export const nomeTipo = (tipoOuNumero) => TIPOS[tipoOuNumero.slice(0, 2)] ?? 'Factura';

/** As facturas de um pagamento: a principal e as outras, quando teve meses adiantados. */
export const facturasDe = (p) => [p.factura, ...(p.outrasFacturas ?? [])].filter(Boolean);

/** Uma série em palavras: «Factura-recibo», «Nota de crédito, para quando a AGT não responde», «Factura-recibo, para o que vem do papel». */
export const nomeSerie = ({ tipo, contingencia, recuperacao }) => `${nomeTipo(tipo)}${
  contingencia ? ', para quando a AGT não responde' : recuperacao ? ', para o que vem do papel' : ''}`;

/** O que a comparação diária encontrou, e o que o director faz com isso. */
export const DIFERENCAS = {
  falta_na_agt: { titulo: 'A AGT não a tem', texto: 'O PJschool tem-na como aceite, e ela não aparece na lista da AGT. Avise a equipa do PJschool.' },
  so_na_agt: { titulo: 'Só a AGT a tem', texto: 'Não foi emitida por esta base de dados. Avise a equipa do PJschool.' },
  valor: { titulo: 'O valor não é o mesmo', texto: 'Avise a equipa do PJschool.' },
};

/** Porque é que os envios à AGT pararam, em palavras do director. */
export const PARAGENS = {
  chave: 'A chave da AGT guardada no PJschool não serve. Confirme-a no portal da AGT e guarde-a de novo em Configuração › Dados fiscais.',
  adesao: 'A AGT diz que a escola ainda não aderiu à facturação electrónica, ou que o NIF não está activo. Trate disso no portal da AGT e avise depois a equipa do PJschool.',
  programa: 'A AGT não está a reconhecer o PJschool. A equipa do PJschool está a tratar disso.',
  serie: 'Uma das séries de facturação não serve. A equipa do PJschool está a tratar disso.',
  tecnico: 'A AGT recusou um pedido. A equipa do PJschool está a tratar disso.',
};

/**
 * O que a verificação das facturas encontrou (dominio/facturacao/CadeiaFiscal.js), uma frase por problema.
 * @param {{ tipo: string, serie: string, de: number, ate: number }} p
 */
export function textoProblema({ tipo, serie, de, ate }) {
  const numeros = de === ate ? `${serie}/${de}` : `${serie}/${de} a ${ate}`;
  switch (tipo) {
    case 'alterado': return `${numeros}: o conteúdo foi alterado depois de emitida.`;
    case 'ligacao': return `${numeros}: a factura que vem antes desta foi trocada.`;
    case 'refeito': return `${numeros}: não é a mesma factura que a verificação anterior viu.`;
    case 'assinatura': return `${numeros}: a assinatura não corresponde à factura.`;
    case 'em_falta': return `${numeros}: ${de === ate ? 'falta esta factura' : 'faltam estas facturas'}.`;
    case 'a_mais': return `${numeros}: a série não deu este número.`;
    default: return `${numeros}: ${tipo}.`;
  }
}

/** O que falta para a escola poder facturar. */
export const EM_FALTA = {
  dados_fiscais: 'Gravar os dados fiscais da escola.',
  codigo_actividade: 'Indicar o código de actividade.',
  adesao_agt: 'Aderir à facturação electrónica na AGT e indicar aqui a data.',
  chave: 'Guardar a chave que a AGT deu à escola.',
  estabelecimento: 'Registar pelo menos um estabelecimento activo.',
  codigo_estabelecimento: 'Indicar o código que a AGT deu ao estabelecimento.',
  rubricas: 'Dizer o que é cada rubrica do preçário e que IVA leva.',
};

/**
 * O que uma rubrica pode ser: junta o tipo de operação da AGT e o tratamento de IVA numa só escolha, para o director
 * não ter de conhecer os códigos. São as combinações que a API aceita (dominio/facturacao/FiscalidadeRubrica.js).
 */
export const FISCALIDADES = [
  { tipoOperacao: 'SE', tratamentoIva: 'isento_ensino', texto: 'Ensino (propina, matrícula, emolumento): isento' },
  { tipoOperacao: 'SE', tratamentoIva: 'taxa_normal', texto: 'Ensino sem direito à isenção: 14%' },
  { tipoOperacao: 'TB', tratamentoIva: 'isento_livros', texto: 'Livros: isento' },
  { tipoOperacao: 'TB', tratamentoIva: 'taxa_normal', texto: 'Uniformes, material e outros bens: 14%' },
  { tipoOperacao: 'STP', tratamentoIva: 'isento_transporte', texto: 'Transporte colectivo de passageiros: isento' },
  { tipoOperacao: 'STP', tratamentoIva: 'taxa_normal', texto: 'Outro transporte de alunos: 14%' },
  { tipoOperacao: 'SHS', tratamentoIva: 'taxa_normal', texto: 'Refeições e alojamento: 14%' },
  { tipoOperacao: 'SHS', tratamentoIva: 'taxa_restauracao', texto: 'Refeições a 7%, com as quatro condições confirmadas (senão, 14%)' },
  { tipoOperacao: 'SG', tratamentoIva: 'taxa_normal', texto: 'Outro serviço: 14%' },
];

/** O valor da escolha numa lista ('' se a rubrica não tiver). */
export const chaveFiscalidade = (f) => (f ? `${f.tipoOperacao}|${f.tratamentoIva}` : '');

/** O que a linha da factura vai dizer do IVA. */
export const textoImposto = (i) => (i.mencao ? `${i.mencao} (${i.codigoIsencao})` : `IVA de ${i.taxa}%`);
