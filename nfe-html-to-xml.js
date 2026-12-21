/**
 * nfe-html-to-xml.js
 * Extrai os dados do painel "Imprimir NFe Completa" (#imprNFeComplRest)
 * da SEFAZ-MT e gera o XML no padrão NFe 4.00.
 */

/**
 * Função executada dentro do contexto do navegador (page.evaluate).
 * Não pode depender de variáveis externas.
 */
function extrairDadosNfeNoBrowser() {
  const root = document.querySelector('#imprNFeComplRest');
  if (!root) throw new Error('Painel #imprNFeComplRest não encontrado');

  const norm = (s) => (s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

  const parseNum = (s) => {
    const t = norm(s);
    if (!t) return '';
    if (/^[\d.]+,\d+$/.test(t)) {
      return t.replace(/\./g, '').replace(',', '.');
    }
    return t;
  };

  const extrairCodigo = (s) => {
    const t = norm(s);
    const m = t.match(/^(\d+)\s*-/);
    return m ? m[1] : t;
  };

  const parseDataHora = (s) => {
    const t = norm(s);
    if (!t) return '';
    const m = t.match(/(\d{2})\/(\d{2})\/(\d{4})\s*(?:às)?\s*(\d{2}:\d{2}:\d{2})([+-]\d{2}:\d{2})?/i);
    if (!m) return t;
    return `${m[3]}-${m[2]}-${m[1]}T${m[4]}${m[5] || '-04:00'}`;
  };

  const parseMunicipio = (s) => {
    const t = norm(s);
    const idx = t.indexOf('-');
    if (idx === -1) return { cMun: t, xMun: '' };
    return {
      cMun: t.slice(0, idx).trim(),
      xMun: t.slice(idx + 1).trim(),
    };
  };

  const parsePais = (s) => {
    const t = norm(s);
    const idx = t.indexOf('-');
    if (idx === -1) return { cPais: t, xPais: '' };
    return {
      cPais: t.slice(0, idx).trim(),
      xPais: t.slice(idx + 1).trim(),
    };
  };

  const parseEndereco = (raw) => {
    const txt = raw || '';
    const commaIdx = txt.indexOf(',');
    if (commaIdx === -1) {
      return { xLgr: norm(txt), nro: 'S/N', xCpl: '' };
    }
    const xLgr = norm(txt.slice(0, commaIdx));
    const resto = txt
      .slice(commaIdx + 1)
      .split(/[\u00a0\r\n]+/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const nro = resto[0] || 'S/N';
    const xCpl = resto.slice(1).join(' ');
    return { xLgr, nro, xCpl };
  };

  // Lê pares label -> span dentro de um container (excluindo fieldsets internos se shallow=true)
  const lerCampos = (container, rawLabels = []) => {
    const map = {};
    if (!container) return map;
    const labels = container.querySelectorAll('td > label');
    for (const lbl of labels) {
      const td = lbl.parentElement;
      const span = td.querySelector(':scope > span');
      if (!span) continue;
      const k = norm(lbl.textContent);
      const val = rawLabels.includes(k) ? span.textContent : norm(span.textContent);
      if (!(k in map)) map[k] = val;
    }
    return map;
  };

  // 1. Chave de Acesso
  let chave = '';
  const infoTds = root.querySelectorAll('#print-nfe-info td');
  for (let i = 0; i < infoTds.length - 1; i++) {
    if (/Chave\s*de\s*Acesso/i.test(infoTds[i].textContent)) {
      chave = infoTds[i + 1].textContent.replace(/\D/g, '');
      break;
    }
  }

  // 2. #NFe
  const nfeSec = root.querySelector('#NFe');
  const nfeFields = lerCampos(nfeSec);

  // Ambiente e Protocolo de Autorização
  let tpAmb = '1';
  let nProt = '';
  let dhRecbto = '';
  if (nfeSec) {
    const legends = nfeSec.querySelectorAll('fieldset > legend');
    for (const lg of legends) {
      if (/Ambiente de autorização/i.test(lg.textContent)) {
        tpAmb = /homologa/i.test(lg.textContent) ? '2' : '1';
      }
    }
    const rows = nfeSec.querySelectorAll('tr');
    for (const tr of rows) {
      const tds = tr.querySelectorAll('td');
      if (tds.length >= 3 && /Autoriza[çc][ãa]o de Uso/i.test(tds[0].textContent)) {
        const inp = tds[1].querySelector('input');
        nProt = inp ? inp.value.trim() : norm(tds[1].textContent);
        dhRecbto = parseDataHora(tds[2].textContent);
        break;
      }
    }
  }

  // 3. #Emitente
  const emitSec = root.querySelector('#Emitente');
  const emitFields = lerCampos(emitSec, ['Endereço']);
  const emitEnd = parseEndereco(emitFields['Endereço']);
  const emitMun = parseMunicipio(emitFields['Município']);
  const emitPais = parsePais(emitFields['País']);
  const emitDoc = (emitFields['CNPJ'] || emitFields['CPF'] || '').replace(/\D/g, '');

  // 4. #DestRem
  const destSec = root.querySelector('#DestRem');
  const destFields = lerCampos(destSec, ['Endereço']);
  const destEnd = parseEndereco(destFields['Endereço']);
  const destMun = parseMunicipio(destFields['Município']);
  const destPais = parsePais(destFields['País']);
  const destDoc = (destFields['CNPJ'] || destFields['CPF'] || '').replace(/\D/g, '');

  // 5. #Inf (tpImp + infCpl)
  const infSec = root.querySelector('#Inf');
  const infFields = lerCampos(infSec);

  // 6. #Prod (itens)
  const det = [];
  const prodToggles = root.querySelectorAll('#Prod table.toggle.box');
  prodToggles.forEach((toggleTbl, idx) => {
    const resumoSpans = toggleTbl.querySelectorAll('td > span');
    const nItem = norm(resumoSpans[0]?.textContent) || String(idx + 1);
    const xProd = norm(resumoSpans[1]?.textContent);
    const qComResumo = parseNum(resumoSpans[2]?.textContent);
    const uComResumo = norm(resumoSpans[3]?.textContent);
    const vProdResumo = parseNum(resumoSpans[4]?.textContent);

    const detailTbl = toggleTbl.nextElementSibling;
    const itemFields = {};
    let icmsFields = {};
    let ipiFields = {};
    let pisFields = {};
    let cofinsFields = {};

    if (detailTbl && detailTbl.classList.contains('toggable')) {
      // Campos gerais do produto (fora dos fieldsets de impostos)
      const allLabels = detailTbl.querySelectorAll('td > label');
      for (const lbl of allLabels) {
        if (lbl.closest('fieldset.fieldset-internal')) continue;
        const span = lbl.parentElement.querySelector(':scope > span');
        if (!span) continue;
        const k = norm(lbl.textContent);
        if (!(k in itemFields)) itemFields[k] = norm(span.textContent);
      }

      const fieldsets = detailTbl.querySelectorAll('fieldset.fieldset-internal');
      for (const fs of fieldsets) {
        const lg = norm(fs.querySelector('legend')?.textContent);
        if (/ICMS/i.test(lg)) icmsFields = lerCampos(fs);
        else if (/Produtos Industrializados|IPI/i.test(lg)) ipiFields = lerCampos(fs);
        else if (/^PIS$/i.test(lg)) pisFields = lerCampos(fs);
        else if (/^COFINS$/i.test(lg)) cofinsFields = lerCampos(fs);
      }
    }

    det.push({
      nItem,
      prod: {
        cProd: itemFields['Código do Produto'] || '',
        cEAN: itemFields['Código EAN Comercial'] || 'SEM GTIN',
        xProd,
        NCM: itemFields['Código NCM'] || '',
        CEST: itemFields['Código CEST'] || '',
        CFOP: itemFields['CFOP'] || '',
        uCom: itemFields['Unidade Comercial'] || uComResumo,
        qCom: parseNum(itemFields['Quantidade Comercial']) || qComResumo,
        vUnCom: parseNum(itemFields['Valor unitário de comercialização']),
        vProd: vProdResumo,
        cEANTrib: itemFields['Código EAN Tributável'] || 'SEM GTIN',
        uTrib: itemFields['Unidade Tributável'] || uComResumo,
        qTrib: parseNum(itemFields['Quantidade Tributável']) || qComResumo,
        vUnTrib: parseNum(itemFields['Valor unitário de tributação']),
        vFrete: parseNum(itemFields['Valor Total do Frete']),
        vSeg: parseNum(itemFields['Valor do Seguro']),
        vDesc: parseNum(itemFields['Valor do Desconto']),
        vOutro: parseNum(itemFields['Outras Despesas Acessórias']),
        indTot: extrairCodigo(itemFields['Indicador de Composição do Valor Total da NF-e'] || '1'),
        xPed: itemFields['Número do pedido de compra'] || '',
        nItemPed: itemFields['Item do pedido de compra'] || '',
        nFCI: itemFields['Número da FCI'] || '',
      },
      imposto: {
        vTotTrib: parseNum(itemFields['Valor Aproximado dos Tributos']),
        icms: {
          orig: extrairCodigo(icmsFields['Origem da Mercadoria'] || '0'),
          CSOSN: extrairCodigo(icmsFields['Código de Situação da Operação - Simples Nacional'] || ''),
          CST: extrairCodigo(icmsFields['Tributação do ICMS'] || icmsFields['CST'] || ''),
          vBC: parseNum(icmsFields['Base de Cálculo'] || icmsFields['Base de Cálculo do ICMS Normal'] || ''),
          pICMS: parseNum(icmsFields['Alíquota'] || icmsFields['Alíquota do ICMS Normal'] || ''),
          vICMS: parseNum(icmsFields['Valor do ICMS'] || icmsFields['Valor do ICMS Normal'] || ''),
        },
        ipi: {
          cEnq: ipiFields['Código de Enquadramento'] || '',
          CST: extrairCodigo(ipiFields['CST'] || ''),
          vBC: parseNum(ipiFields['Base de Cálculo'] || ''),
          pIPI: parseNum(ipiFields['Alíquota'] || ''),
          vIPI: parseNum(ipiFields['Valor IPI'] || ''),
        },
        pis: {
          CST: extrairCodigo(pisFields['CST'] || ''),
          vBC: parseNum(pisFields['Base de Cálculo'] || ''),
          pPIS: parseNum(pisFields['Alíquota'] || ''),
          qBCProd: parseNum(pisFields['Quantidade Vendida'] || ''),
          vAliqProd: parseNum(pisFields['Alíquota (R$)'] || ''),
          vPIS: parseNum(pisFields['Valor do PIS'] || ''),
        },
        cofins: {
          CST: extrairCodigo(cofinsFields['CST'] || ''),
          vBC: parseNum(cofinsFields['Base de Cálculo'] || ''),
          pCOFINS: parseNum(cofinsFields['Alíquota'] || ''),
          qBCProd: parseNum(cofinsFields['Quantidade Vendida'] || ''),
          vAliqProd: parseNum(cofinsFields['Alíquota (R$)'] || ''),
          vCOFINS: parseNum(cofinsFields['Valor'] || cofinsFields['Valor da COFINS'] || ''),
        },
      },
    });
  });

  // 7. #Totais
  const totSec = root.querySelector('#Totais');
  const totFields = lerCampos(totSec);

  // 8. #Transporte
  const transpSec = root.querySelector('#Transporte');
  const transpFields = lerCampos(transpSec);

  // 9. #Cobranca (pagamentos)
  const pag = [];
  const cobToggles = root.querySelectorAll('#Cobranca table.toggle.box');
  cobToggles.forEach((toggleTbl) => {
    const spans = toggleTbl.querySelectorAll('td > span');
    const indPag = extrairCodigo(spans[0]?.textContent || '0');
    const tPagRaw = extrairCodigo(spans[1]?.textContent || '01');
    const tPag = /^\d+$/.test(tPagRaw) ? tPagRaw.padStart(2, '0') : tPagRaw;

    let vPag = '';
    let vTroco = '';
    const detailTbl = toggleTbl.nextElementSibling;
    if (detailTbl && detailTbl.classList.contains('toggable')) {
      const innerRows = [...detailTbl.querySelectorAll('table.box > tbody > tr')];
      for (let i = 0; i < innerRows.length - 1; i += 2) {
        const hdrs = [...innerRows[i].querySelectorAll('td > label')].map((l) => norm(l.textContent));
        const vals = [...innerRows[i + 1].querySelectorAll('td > span')].map((s) => norm(s.textContent));
        hdrs.forEach((h, j) => {
          if (/Valor do Pagamento/i.test(h) && !vPag && vals[j]) vPag = parseNum(vals[j]);
          if (/Troco/i.test(h) && !vTroco && vals[j]) vTroco = parseNum(vals[j]);
        });
      }
    }
    pag.push({ indPag, tPag, vPag: vPag || parseNum(totFields['Valor Total da NFe']), vTroco });
  });

  const cUF = chave.slice(0, 2);
  const cNF = chave.slice(35, 43);
  const cDV = chave.slice(43, 44);
  const indIEDestRaw = extrairCodigo(destFields['Indicador IE'] || '');
  const indIEDest = /^\d+$/.test(indIEDestRaw) ? String(parseInt(indIEDestRaw, 10)) : indIEDestRaw;

  return {
    chave,
    ide: {
      cUF,
      cNF,
      natOp: nfeFields['Natureza da Operação'] || '',
      mod: nfeFields['Modelo'] || '',
      serie: nfeFields['Série'] || '',
      nNF: nfeFields['Número'] || '',
      dhEmi: parseDataHora(nfeFields['Data de Emissão']),
      dhSaiEnt: parseDataHora(nfeFields['Data Saída/Entrada']),
      tpNF: extrairCodigo(nfeFields['Tipo da Operação']),
      idDest: extrairCodigo(nfeFields['Destino da operação']),
      cMunFG: emitFields['Município da Ocorrência do Fato Gerador do ICMS'] || emitMun.cMun,
      tpImp: extrairCodigo(infFields['Formato de Impressão DANFE'] || '1'),
      tpEmis: extrairCodigo(nfeFields['Tipo de Emissão'] || '1'),
      cDV,
      tpAmb,
      finNFe: extrairCodigo(nfeFields['Finalidade'] || '1'),
      indFinal: extrairCodigo(nfeFields['Consumidor final'] || '0'),
      indPres: extrairCodigo(nfeFields['Presença do Comprador'] || '0'),
      indIntermed: extrairCodigo(nfeFields['Indicador de Intermediador/Marketplace'] || ''),
      procEmi: extrairCodigo(nfeFields['Processo'] || '3'),
      verProc: nfeFields['Versão do Processo'] || '',
    },
    emit: {
      doc: emitDoc,
      xNome: emitFields['Nome / Razão Social'] || '',
      xFant: emitFields['Nome Fantasia'] || '',
      xLgr: emitEnd.xLgr,
      nro: emitEnd.nro,
      xCpl: emitEnd.xCpl,
      xBairro: emitFields['Bairro / Distrito'] || '',
      cMun: emitMun.cMun,
      xMun: emitMun.xMun,
      UF: emitFields['UF'] || '',
      CEP: (emitFields['CEP'] || '').replace(/\D/g, ''),
      cPais: emitPais.cPais,
      xPais: emitPais.xPais,
      fone: (emitFields['Telefone'] || '').replace(/\D/g, ''),
      IE: emitFields['Inscrição Estadual'] || '',
      IEST: emitFields['Inscrição Estadual do Substituto Tributário'] || '',
      IM: emitFields['Inscrição Municipal'] || '',
      CNAE: emitFields['CNAE Fiscal'] || '',
      CRT: extrairCodigo(emitFields['Código de Regime Tributário'] || ''),
    },
    dest: {
      doc: destDoc,
      xNome: destFields['Nome / Razão Social'] || '',
      xLgr: destEnd.xLgr,
      nro: destEnd.nro,
      xCpl: destEnd.xCpl,
      xBairro: destFields['Bairro / Distrito'] || '',
      cMun: destMun.cMun,
      xMun: destMun.xMun,
      UF: destFields['UF'] || '',
      CEP: (destFields['CEP'] || '').replace(/\D/g, ''),
      cPais: destPais.cPais,
      xPais: destPais.xPais,
      fone: (destFields['Telefone'] || '').replace(/\D/g, ''),
      indIEDest,
      IE: destFields['Inscrição Estadual'] || '',
      ISUF: destFields['Inscrição SUFRAMA'] || '',
      IM: destFields['IM'] || '',
      email: destFields['E-mail'] || '',
    },
    det,
    total: {
      vBC: parseNum(totFields['Base de Cálculo ICMS']) || '0.00',
      vICMS: parseNum(totFields['Valor do ICMS']) || '0.00',
      vICMSDeson: parseNum(totFields['Valor do ICMS Desonerado']) || '0.00',
      vFCPUFDest: parseNum(totFields['Valor Total ICMS FCP']) || '0.00',
      vICMSUFDest: parseNum(totFields['Valor Total ICMS Interestadual UF Destino']) || '0.00',
      vICMSUFRemet: parseNum(totFields['Valor Total ICMS Interestadual UF Rem.']) || '0.00',
      vFCP: parseNum(totFields['Valor Total do FCP']) || '0.00',
      vBCST: parseNum(totFields['Base de Cálculo ICMS ST']) || '0.00',
      vST: parseNum(totFields['Valor ICMS Substituição']) || '0.00',
      vFCPST: parseNum(totFields['Valor Total do FCP retido por ST']) || '0.00',
      vFCPSTRet: parseNum(totFields['Valor Total do FCP retido anteriormente por ST']) || '0.00',
      qBCMono: parseNum(totFields['Valor total da quantidade tributada do ICMS monofásico próprio']) || '0.00',
      vICMSMono: parseNum(totFields['Valor total do ICMS monofásico próprio']) || '0.00',
      qBCMonoReten: parseNum(totFields['Valor total da quantidade tributada do ICMS monofásico sujeito a retenção']) || '0.00',
      vICMSMonoReten: parseNum(totFields['Valor total do ICMS monofásico sujeito a retenção']) || '0.00',
      qBCMonoRet: parseNum(totFields['Valor total da quantidade tributada do ICMS monofásico retido anteriormente']) || '0.00',
      vICMSMonoRet: parseNum(totFields['Valor total do ICMS monofásico retido anteriormente']) || '0.00',
      vProd: parseNum(totFields['Valor Total dos Produtos']) || '0.00',
      vFrete: parseNum(totFields['Valor do Frete']) || '0.00',
      vSeg: parseNum(totFields['Valor do Seguro']) || '0.00',
      vDesc: parseNum(totFields['Valor Total dos Descontos']) || '0.00',
      vII: parseNum(totFields['Valor Total do II']) || '0.00',
      vIPI: parseNum(totFields['Valor Total do IPI']) || '0.00',
      vIPIDevol: parseNum(totFields['Valor Total do IPI Devolvido']) || '0.00',
      vPIS: parseNum(totFields['Valor do PIS']) || '0.00',
      vCOFINS: parseNum(totFields['Valor da COFINS']) || '0.00',
      vOutro: parseNum(totFields['Outras Despesas Acessórias']) || '0.00',
      vNF: parseNum(totFields['Valor Total da NFe']) || '0.00',
      vTotTrib: parseNum(totFields['Valor Aproximado dos Tributos']) || '0.00',
    },
    transp: {
      modFrete: extrairCodigo(transpFields['Modalidade do Frete'] || '9'),
    },
    pag,
    infAdic: {
      infCpl: infFields['Descrição'] || '',
    },
    protocolo: {
      tpAmb,
      verAplic: '1',
      nProt,
      digVal: nfeFields['Digest Value da NF-e'] || '',
      dhRecbto,
      cStat: '100',
      xMotivo: 'Autorizado o uso da NF-e',
    },
  };
}

// ======================================================================
// Geração do XML NFe 4.00
// ======================================================================

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function tag(name, value) {
  return value !== undefined && value !== null && value !== ''
    ? `<${name}>${esc(value)}</${name}>`
    : '';
}

function docTag(doc) {
  if (!doc) return '';
  return doc.length <= 11 ? tag('CPF', doc) : tag('CNPJ', doc);
}

function buildIcmsXml(icms) {
  if (icms.CSOSN) {
    const csosn = icms.CSOSN;
    if (['102', '103', '300', '400'].includes(csosn)) {
      return `<ICMSSN102>${tag('orig', icms.orig)}${tag('CSOSN', csosn)}</ICMSSN102>`;
    }
    if (csosn === '101') {
      return `<ICMSSN101>${tag('orig', icms.orig)}${tag('CSOSN', csosn)}</ICMSSN101>`;
    }
    if (csosn === '500') {
      return `<ICMSSN500>${tag('orig', icms.orig)}${tag('CSOSN', csosn)}</ICMSSN500>`;
    }
    const grp = ['202', '203'].includes(csosn) ? 'ICMSSN202' : `ICMSSN${csosn}`;
    return `<${grp}>${tag('orig', icms.orig)}${tag('CSOSN', csosn)}</${grp}>`;
  }
  const cst = icms.CST || '00';
  if (['40', '41', '50'].includes(cst)) {
    return `<ICMS40>${tag('orig', icms.orig)}${tag('CST', cst)}</ICMS40>`;
  }
  return `<ICMS${cst}>${tag('orig', icms.orig)}${tag('CST', cst)}${tag('vBC', icms.vBC)}${tag('pICMS', icms.pICMS)}${tag('vICMS', icms.vICMS)}</ICMS${cst}>`;
}

function buildIpiXml(ipi) {
  if (!ipi.CST && !ipi.cEnq) return '';
  const nt = ['01', '02', '03', '04', '05', '51', '52', '53', '54', '55'].includes(ipi.CST);
  const inner = nt
    ? `<IPINT>${tag('CST', ipi.CST)}</IPINT>`
    : `<IPITrib>${tag('CST', ipi.CST)}${tag('vBC', ipi.vBC)}${tag('pIPI', ipi.pIPI)}${tag('vIPI', ipi.vIPI)}</IPITrib>`;
  return `<IPI>${tag('cEnq', ipi.cEnq)}${inner}</IPI>`;
}

function buildPisXml(pis) {
  if (!pis.CST) return '';
  if (['01', '02'].includes(pis.CST)) {
    return `<PIS><PISAliq>${tag('CST', pis.CST)}${tag('vBC', pis.vBC || '0.00')}${tag('pPIS', pis.pPIS || '0.00')}${tag('vPIS', pis.vPIS || '0.00')}</PISAliq></PIS>`;
  }
  if (['04', '05', '06', '07', '08', '09'].includes(pis.CST)) {
    return `<PIS><PISNT>${tag('CST', pis.CST)}</PISNT></PIS>`;
  }
  const campos = pis.qBCProd
    ? `${tag('qBCProd', pis.qBCProd)}${tag('vAliqProd', pis.vAliqProd || '0.0000')}${tag('vPIS', pis.vPIS || '0.00')}`
    : `${tag('vBC', pis.vBC || '0.00')}${tag('pPIS', pis.pPIS || '0.00')}${tag('vPIS', pis.vPIS || '0.00')}`;
  return `<PIS><PISOutr>${tag('CST', pis.CST)}${campos}</PISOutr></PIS>`;
}

function buildCofinsXml(cofins) {
  if (!cofins.CST) return '';
  if (['01', '02'].includes(cofins.CST)) {
    return `<COFINS><COFINSAliq>${tag('CST', cofins.CST)}${tag('vBC', cofins.vBC || '0.00')}${tag('pCOFINS', cofins.pCOFINS || '0.00')}${tag('vCOFINS', cofins.vCOFINS || '0.00')}</COFINSAliq></COFINS>`;
  }
  if (['04', '05', '06', '07', '08', '09'].includes(cofins.CST)) {
    return `<COFINS><COFINSNT>${tag('CST', cofins.CST)}</COFINSNT></COFINS>`;
  }
  const campos = cofins.qBCProd
    ? `${tag('qBCProd', cofins.qBCProd)}${tag('vAliqProd', cofins.vAliqProd || '0.0000')}${tag('vCOFINS', cofins.vCOFINS || '0.00')}`
    : `${tag('vBC', cofins.vBC || '0.00')}${tag('pCOFINS', cofins.pCOFINS || '0.00')}${tag('vCOFINS', cofins.vCOFINS || '0.00')}`;
  return `<COFINS><COFINSOutr>${tag('CST', cofins.CST)}${campos}</COFINSOutr></COFINS>`;
}

function gerarXmlNfe(n) {
  const ide = n.ide;
  const e = n.emit;
  const d = n.dest;
  const t = n.total;
  const p = n.protocolo;

  const detXml = n.det.map((item) => {
    const pr = item.prod;
    const imp = item.imposto;
    return `<det nItem="${esc(item.nItem)}"><prod>${tag('cProd', pr.cProd)}${tag('cEAN', pr.cEAN)}${tag('xProd', pr.xProd)}${tag('NCM', pr.NCM)}${tag('CEST', pr.CEST)}${tag('CFOP', pr.CFOP)}${tag('uCom', pr.uCom)}${tag('qCom', pr.qCom)}${tag('vUnCom', pr.vUnCom)}${tag('vProd', pr.vProd)}${tag('cEANTrib', pr.cEANTrib)}${tag('uTrib', pr.uTrib)}${tag('qTrib', pr.qTrib)}${tag('vUnTrib', pr.vUnTrib)}${tag('vFrete', pr.vFrete)}${tag('vSeg', pr.vSeg)}${tag('vDesc', pr.vDesc)}${tag('vOutro', pr.vOutro)}${tag('indTot', pr.indTot)}${tag('xPed', pr.xPed)}${tag('nItemPed', pr.nItemPed)}${tag('nFCI', pr.nFCI)}</prod><imposto>${tag('vTotTrib', imp.vTotTrib)}<ICMS>${buildIcmsXml(imp.icms)}</ICMS>${buildIpiXml(imp.ipi)}${buildPisXml(imp.pis)}${buildCofinsXml(imp.cofins)}</imposto></det>`;
  }).join('');

  const pagXml = n.pag.map((pg) =>
    `<detPag>${tag('indPag', pg.indPag)}${tag('tPag', pg.tPag)}${tag('vPag', pg.vPag)}</detPag>${tag('vTroco', pg.vTroco)}`
  ).join('');

  const infAdicXml = n.infAdic?.infCpl ? `<infAdic>${tag('infCpl', n.infAdic.infCpl)}</infAdic>` : '';

  const protXml = p?.nProt
    ? `<protNFe versao="4.00"><infProt>${tag('tpAmb', p.tpAmb)}${tag('verAplic', p.verAplic)}${tag('chNFe', n.chave)}${tag('dhRecbto', p.dhRecbto)}${tag('nProt', p.nProt)}${tag('digVal', p.digVal)}${tag('cStat', p.cStat)}${tag('xMotivo', p.xMotivo)}</infProt></protNFe>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>` +
    `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">` +
    `<NFe xmlns="http://www.portalfiscal.inf.br/nfe">` +
    `<infNFe Id="NFe${esc(n.chave)}" versao="4.00">` +
    `<ide>${tag('cUF', ide.cUF)}${tag('cNF', ide.cNF)}${tag('natOp', ide.natOp)}${tag('mod', ide.mod)}${tag('serie', ide.serie)}${tag('nNF', ide.nNF)}${tag('dhEmi', ide.dhEmi)}${tag('dhSaiEnt', ide.dhSaiEnt)}${tag('tpNF', ide.tpNF)}${tag('idDest', ide.idDest)}${tag('cMunFG', ide.cMunFG)}${tag('tpImp', ide.tpImp)}${tag('tpEmis', ide.tpEmis)}${tag('cDV', ide.cDV)}${tag('tpAmb', ide.tpAmb)}${tag('finNFe', ide.finNFe)}${tag('indFinal', ide.indFinal)}${tag('indPres', ide.indPres)}${tag('indIntermed', ide.indIntermed)}${tag('procEmi', ide.procEmi)}${tag('verProc', ide.verProc)}</ide>` +
    `<emit>${docTag(e.doc)}${tag('xNome', e.xNome)}${tag('xFant', e.xFant)}<enderEmit>${tag('xLgr', e.xLgr)}${tag('nro', e.nro)}${tag('xCpl', e.xCpl)}${tag('xBairro', e.xBairro)}${tag('cMun', e.cMun)}${tag('xMun', e.xMun)}${tag('UF', e.UF)}${tag('CEP', e.CEP)}${tag('cPais', e.cPais)}${tag('xPais', e.xPais)}${tag('fone', e.fone)}</enderEmit>${tag('IE', e.IE)}${tag('IEST', e.IEST)}${tag('IM', e.IM)}${tag('CNAE', e.CNAE)}${tag('CRT', e.CRT)}</emit>` +
    `<dest>${docTag(d.doc)}${tag('xNome', d.xNome)}<enderDest>${tag('xLgr', d.xLgr)}${tag('nro', d.nro)}${tag('xCpl', d.xCpl)}${tag('xBairro', d.xBairro)}${tag('cMun', d.cMun)}${tag('xMun', d.xMun)}${tag('UF', d.UF)}${tag('CEP', d.CEP)}${tag('cPais', d.cPais)}${tag('xPais', d.xPais)}${tag('fone', d.fone)}</enderDest>${tag('indIEDest', d.indIEDest)}${tag('IE', d.IE)}${tag('ISUF', d.ISUF)}${tag('IM', d.IM)}${tag('email', d.email)}</dest>` +
    detXml +
    `<total><ICMSTot>${tag('vBC', t.vBC)}${tag('vICMS', t.vICMS)}${tag('vICMSDeson', t.vICMSDeson)}${tag('vFCPUFDest', t.vFCPUFDest)}${tag('vICMSUFDest', t.vICMSUFDest)}${tag('vICMSUFRemet', t.vICMSUFRemet)}${tag('vFCP', t.vFCP)}${tag('vBCST', t.vBCST)}${tag('vST', t.vST)}${tag('vFCPST', t.vFCPST)}${tag('vFCPSTRet', t.vFCPSTRet)}${tag('qBCMono', t.qBCMono)}${tag('vICMSMono', t.vICMSMono)}${tag('qBCMonoReten', t.qBCMonoReten)}${tag('vICMSMonoReten', t.vICMSMonoReten)}${tag('qBCMonoRet', t.qBCMonoRet)}${tag('vICMSMonoRet', t.vICMSMonoRet)}${tag('vProd', t.vProd)}${tag('vFrete', t.vFrete)}${tag('vSeg', t.vSeg)}${tag('vDesc', t.vDesc)}${tag('vII', t.vII)}${tag('vIPI', t.vIPI)}${tag('vIPIDevol', t.vIPIDevol)}${tag('vPIS', t.vPIS)}${tag('vCOFINS', t.vCOFINS)}${tag('vOutro', t.vOutro)}${tag('vNF', t.vNF)}${tag('vTotTrib', t.vTotTrib)}</ICMSTot></total>` +
    `<transp>${tag('modFrete', n.transp.modFrete)}</transp>` +
    `<pag>${pagXml}</pag>` +
    infAdicXml +
    `</infNFe>` +
    `</NFe>` +
    protXml +
    `</nfeProc>`;
}

module.exports = { extrairDadosNfeNoBrowser, gerarXmlNfe };
