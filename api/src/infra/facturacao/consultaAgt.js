// O endereço que o código QR da factura abre: a consulta pública de documentos no Quiosque da AGT, com o NIF de quem emitiu e
// o número do documento, os espaços como %20. É só texto impresso: o programa nunca o abre.
//
// O Decreto Executivo 683/25 indica outro endereço, no Portal do Contribuinte e só com o número. Fica o do Quiosque, que é o
// da especificação 2.0 usada nos ensaios com a AGT. Se ela mandar outro, muda-se aqui.
const CONSULTA = 'https://quiosqueagt.minfin.gov.ao/facturacao-eletronica/consultar-fe';

/** @param {{ nif: string, numero: string }} documento */
export function enderecoDeConsulta({ nif, numero }) {
  return `${CONSULTA}?emissor=${encodeURIComponent(nif)}&document=${encodeURIComponent(numero).replaceAll('%2F', '/')}`;
}
