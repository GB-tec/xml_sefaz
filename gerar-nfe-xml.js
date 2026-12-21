/**
 * gerar-nfe-xml.js
 * -----------------------------------------------------------------------
 * Gera um XML no padrão NFe layout 4.00 (SEFAZ) a partir de dados extraídos
 * da tela "Consulta Completa NF-e" do portal da SEFAZ-MT.
 *
 * IMPORTANTE:
 * - Este XML NÃO contém o bloco <Signature> (assinatura digital XML-DSig).
 *   A assinatura só pode ser gerada com o certificado digital A1/A3 do
 *   emitente — não é reconstruível a partir da tela de consulta.
 * - Também não reproduz o <protNFe> oficial byte-a-byte (esse vem do
 *   XML autorizado real). Os dados de protocolo aqui são informativos,
 *   extraídos da própria consulta.
 * - Use este script para: reimportação em sistema interno, testes,
 *   geração de layout de referência. Para o XML fiscal oficial, baixe
 *   sempre via "Download XML e-CNPJ" no portal da SEFAZ.
 *
 * Uso:
 *   node gerar-nfe-xml.js > nfe-3103900709.xml
 * -----------------------------------------------------------------------
 */

// ----------------------------------------------------------------------
// 1. DADOS DA NOTA (extraídos da Consulta Completa NF-e)
//    -> Edite este objeto para gerar outras notas.
// ----------------------------------------------------------------------
const nfe = {
  chave: "51260747443447000107550020000000031039007095",
  ide: {
    cUF: "51", // MT
    natOp: "VENDA 5101",
    mod: "55",
    serie: "2",
    nNF: "3",
    dhEmi: "2026-07-27T09:18:00-04:00",
    tpNF: "1", // 1-Saída
    idDest: "1", // Operação Interna
    cMunFG: "5107909", // Sinop
    tpImp: "1",
    tpEmis: "1",
    tpAmb: "1", // 1-Produção
    finNFe: "1", // Normal
    indFinal: "1", // Consumidor final
    indPres: "0", // Não se aplica
    procEmi: "3",
    verProc: "4.01_sebrae_b055",
  },
  emit: {
    CNPJ: "47443447000107",
    xNome: "GRAMADO SERRALHERIA E MATERIAIS DE CONSTRUCAO LTDA",
    xFant: "GRAMADO SERRALHERIA",
    xLgr: "avenida das sibipirunas",
    nro: "7206",
    xBairro: "jardim gramado",
    cMun: "5107909",
    xMun: "Sinop",
    UF: "MT",
    CEP: "78550592",
    cPais: "1058",
    xPais: "BRASIL",
    fone: "66999965097",
    IE: "00139550739",
    IM: "0000",
    CNAE: "2542000",
    CRT: "1", // 1-Simples Nacional
  },
  dest: {
    CNPJ: "54144724000138",
    xNome: "SPL 504 SINOP EMPREENDIMENTOS IMOBILIARIOS SPE LTDA",
    xLgr: "RUA DAS AROEIRAS",
    nro: "805",
    xBairro: "SETOR COMERCIAL",
    cMun: "5107909",
    xMun: "Sinop",
    UF: "MT",
    CEP: "78550224",
    cPais: "1058",
    xPais: "BRASIL",
    fone: "3125132250",
    indIEDest: "9", // Não contribuinte
  },
  det: [
    {
      nItem: "1",
      cProd: "019",
      cEAN: "SEM GTIN",
      xProd:
        "CHAPAS DOBRADAS 290M E CANTONEIRA DOBRADAS 90M",
      NCM: "76109000",
      CFOP: "5101",
      uCom: "UN",
      qCom: "1.0000",
      vProd: "14000.00",
      cEANTrib: "SEM GTIN",
      uTrib: "UN",
      qTrib: "1.0000",
      vUnTrib: "14000.0000000000",
      indTot: "1",
      // ICMS Simples Nacional
      orig: "0",
      CSOSN: "102",
      // IPI
      CST_IPI: "53",
      cEnq: "999",
      // PIS
      CST_PIS: "99",
      // COFINS
      CST_COFINS: "99",
    },
  ],
  total: {
    vBC: "0.00",
    vICMS: "0.00",
    vICMSDeson: "0.00",
    vFCP: "0.00",
    vBCST: "0.00",
    vST: "0.00",
    vFCPST: "0.00",
    vFCPSTRet: "0.00",
    vProd: "14000.00",
    vFrete: "0.00",
    vSeg: "0.00",
    vDesc: "0.00",
    vII: "0.00",
    vIPI: "0.00",
    vIPIDevol: "0.00",
    vPIS: "0.00",
    vCOFINS: "0.00",
    vOutro: "0.00",
    vNF: "14000.00",
    vTotTrib: "0.00",
  },
  transp: {
    modFrete: "9", // Sem ocorrência de transporte
  },
  pag: [
    {
      indPag: "0", // à vista
      tPag: "01", // dinheiro
      vPag: "14000.00",
    },
  ],
  infAdic: {
    infCpl:
      "EMPRESA OPTANTE PELO SIMPLES NACIONAL. BANCO SICREDI CONTA: 76327-4 " +
      "AGENCIA: 0812 PIX CNPJ: 47.443.447/0001-07 - GRAMADO SERRALHERIA E " +
      "MATERIAIS DE CONSTRUCAO LTDA (SPL 504 SINOP EMPREENDIMENTOS " +
      "IMOBILIARIOS SPE LTDA CNO 504)",
  },
  protocolo: {
    tpAmb: "1",
    verAplic: "SVRS",
    nProt: "151260068794606",
    digVal: "ja3RD0XPdc42+iE9tvSA3UOcz2I=",
    dhRecbto: "2026-07-27T09:24:08-04:00",
    cStat: "100",
    xMotivo: "Autorizado o uso da NF-e",
  },
};

// ----------------------------------------------------------------------
// 2. Helpers
// ----------------------------------------------------------------------
function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
function tag(name, value) {
  return value !== undefined && value !== null && value !== ""
    ? `<${name}>${esc(value)}</${name}>`
    : "";
}

// ----------------------------------------------------------------------
// 3. Montagem do XML
// ----------------------------------------------------------------------
function buildIde(ide) {
  return `<ide>
${tag("cUF", ide.cUF)}
${tag("cNF", "10390070")}
${tag("natOp", ide.natOp)}
${tag("mod", ide.mod)}
${tag("serie", ide.serie)}
${tag("nNF", ide.nNF)}
${tag("dhEmi", ide.dhEmi)}
${tag("tpNF", ide.tpNF)}
${tag("idDest", ide.idDest)}
${tag("cMunFG", ide.cMunFG)}
${tag("tpImp", ide.tpImp)}
${tag("tpEmis", ide.tpEmis)}
${tag("cDV", "5")}
${tag("tpAmb", ide.tpAmb)}
${tag("finNFe", ide.finNFe)}
${tag("indFinal", ide.indFinal)}
${tag("indPres", ide.indPres)}
${tag("indIntermed", "0")}
${tag("procEmi", ide.procEmi)}
${tag("verProc", ide.verProc)}
</ide>`;
}

function buildEnderEmit(e) {
  return `<enderEmit>
${tag("xLgr", e.xLgr)}
${tag("nro", e.nro)}
${tag("xBairro", e.xBairro)}
${tag("cMun", e.cMun)}
${tag("xMun", e.xMun)}
${tag("UF", e.UF)}
${tag("CEP", e.CEP)}
${tag("cPais", e.cPais)}
${tag("xPais", e.xPais)}
${tag("fone", e.fone)}
</enderEmit>`;
}

function buildEmit(e) {
  return `<emit>
${tag("CNPJ", e.CNPJ)}
${tag("xNome", e.xNome)}
${tag("xFant", e.xFant)}
${buildEnderEmit(e)}
${tag("IE", e.IE)}
${tag("IM", e.IM)}
${tag("CNAE", e.CNAE)}
${tag("CRT", e.CRT)}
</emit>`;
}

function buildEnderDest(d) {
  return `<enderDest>
${tag("xLgr", d.xLgr)}
${tag("nro", d.nro)}
${tag("xBairro", d.xBairro)}
${tag("cMun", d.cMun)}
${tag("xMun", d.xMun)}
${tag("UF", d.UF)}
${tag("CEP", d.CEP)}
${tag("cPais", d.cPais)}
${tag("xPais", d.xPais)}
${tag("fone", d.fone)}
</enderDest>`;
}

function buildDest(d) {
  return `<dest>
${tag("CNPJ", d.CNPJ)}
${tag("xNome", d.xNome)}
${buildEnderDest(d)}
${tag("indIEDest", d.indIEDest)}
</dest>`;
}

function buildDet(item) {
  return `<det nItem="${item.nItem}">
<prod>
${tag("cProd", item.cProd)}
${tag("cEAN", item.cEAN)}
${tag("xProd", item.xProd)}
${tag("NCM", item.NCM)}
${tag("CFOP", item.CFOP)}
${tag("uCom", item.uCom)}
${tag("qCom", item.qCom)}
${tag("vUnCom", item.vUnTrib)}
${tag("vProd", item.vProd)}
${tag("cEANTrib", item.cEANTrib)}
${tag("uTrib", item.uTrib)}
${tag("qTrib", item.qTrib)}
${tag("vUnTrib", item.vUnTrib)}
${tag("indTot", item.indTot)}
</prod>
<imposto>
<ICMS>
<ICMSSN102>
${tag("orig", item.orig)}
${tag("CSOSN", item.CSOSN)}
</ICMSSN102>
</ICMS>
<IPI>
${tag("cEnq", item.cEnq)}
<IPINT>
${tag("CST", item.CST_IPI)}
</IPINT>
</IPI>
<PIS>
<PISOutr>
${tag("CST", item.CST_PIS)}
${tag("vBC", "0.00")}
${tag("pPIS", "0.00")}
${tag("vPIS", "0.00")}
</PISOutr>
</PIS>
<COFINS>
<COFINSOutr>
${tag("CST", item.CST_COFINS)}
${tag("vBC", "0.00")}
${tag("pCOFINS", "0.00")}
${tag("vCOFINS", "0.00")}
</COFINSOutr>
</COFINS>
</imposto>
</det>`;
}

function buildTotal(t) {
  return `<total>
<ICMSTot>
${tag("vBC", t.vBC)}
${tag("vICMS", t.vICMS)}
${tag("vICMSDeson", t.vICMSDeson)}
${tag("vFCP", t.vFCP)}
${tag("vBCST", t.vBCST)}
${tag("vST", t.vST)}
${tag("vFCPST", t.vFCPST)}
${tag("vFCPSTRet", t.vFCPSTRet)}
${tag("vProd", t.vProd)}
${tag("vFrete", t.vFrete)}
${tag("vSeg", t.vSeg)}
${tag("vDesc", t.vDesc)}
${tag("vII", t.vII)}
${tag("vIPI", t.vIPI)}
${tag("vIPIDevol", t.vIPIDevol)}
${tag("vPIS", t.vPIS)}
${tag("vCOFINS", t.vCOFINS)}
${tag("vOutro", t.vOutro)}
${tag("vNF", t.vNF)}
${tag("vTotTrib", t.vTotTrib)}
</ICMSTot>
</total>`;
}

function buildTransp(t) {
  return `<transp>
${tag("modFrete", t.modFrete)}
</transp>`;
}

function buildPag(pagList) {
  const items = pagList
    .map(
      (p) => `<detPag>
${tag("indPag", p.indPag)}
${tag("tPag", p.tPag)}
${tag("vPag", p.vPag)}
</detPag>`
    )
    .join("\n");
  return `<pag>\n${items}\n</pag>`;
}

function buildInfAdic(a) {
  return `<infAdic>
${tag("infCpl", a.infCpl)}
</infAdic>`;
}

function buildProtNFe(chave, p) {
  return `<protNFe versao="4.00">
<infProt>
${tag("tpAmb", p.tpAmb)}
${tag("verAplic", p.verAplic)}
${tag("chNFe", chave)}
${tag("dhRecbto", p.dhRecbto)}
${tag("nProt", p.nProt)}
${tag("digVal", p.digVal)}
${tag("cStat", p.cStat)}
${tag("xMotivo", p.xMotivo)}
</infProt>
</protNFe>`;
}

function buildXML(n) {
  const det = n.det.map(buildDet).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
<NFe xmlns="http://www.portalfiscal.inf.br/nfe">
<infNFe Id="NFe${n.chave}" versao="4.00">
${buildIde(n.ide)}
${buildEmit(n.emit)}
${buildDest(n.dest)}
${det}
${buildTotal(n.total)}
${buildTransp(n.transp)}
${buildPag(n.pag)}
${buildInfAdic(n.infAdic)}
</infNFe>
<!--
  ATENÇÃO: bloco <Signature> (assinatura digital XML-DSig) omitido.
  Não é reconstruível sem o certificado digital do emitente.
  Para o XML assinado oficial, use "Download XML e-CNPJ" no portal SEFAZ.
-->
</NFe>
${buildProtNFe(n.chave, n.protocolo)}
</nfeProc>`;
}

// ----------------------------------------------------------------------
// 4. Saída
// ----------------------------------------------------------------------
const xml = buildXML(nfe)
  .split("\n")
  .filter((l) => l.trim() !== "")
  .join("\n");

console.log(xml);
