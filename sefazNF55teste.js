// automacoes/sefazNF55.js
// Usando Playwright (^1.55.0, compatível com Node 18 do Electron 28) + perfil persistente do Chrome real
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
let executarLoginSefazPorCredenciais = null;
try {
    ({ executarLoginSefazPorCredenciais } = require('./sefazLoginHelper'));
} catch (_) {}

/**
 * Classe DownloadManagerSefaz - Gerenciador específico para downloads da SEFAZ
 * Utiliza as mesmas configurações do DownloadManager principal
 * VERSÃO CORRIGIDA COM USERDATA
 */
class DownloadManagerSefaz {
    constructor() {
        // ALTERADO: Usar pasta userData do Electron
        let userDataPath;
        try {
            const { app } = require('electron');
            userDataPath = app && app.getPath ? app.getPath('userData') : __dirname;
        } catch (e) {
            userDataPath = __dirname;
        }

        this.pastaBase = './downloads';
        this.configuracoesPadrao = {
            "padraoNomeacao": "empresa-ano-mes",
            "pastaDestino": "./downloads",
            "notificarDownloads": true,
            "notificarErros": true,
            "extrairZip": true,
            "manterZip": false
        };

        // NOVO: Caminho para config dentro de userData
        this.configPath = require('path').join(userDataPath, 'config', 'download-config.json');
    }

    /**
     * Gera o caminho da pasta seguindo o padrão configurado
     * MESMA LÓGICA do DownloadManager principal
     */
    gerarCaminhoPasta(nomeEmpresa, ano, mes, padraoNomeacao, inscricaoEstadual = null) {
        // Validações
        if (!nomeEmpresa || typeof nomeEmpresa !== 'string' || nomeEmpresa.trim() === '') {
            console.warn('Nome da empresa inválido, usando padrão');
            nomeEmpresa = 'EMPRESA_DESCONHECIDA';
        }
        if (!ano || isNaN(ano)) {
            ano = new Date().getFullYear();
            console.warn(`Ano inválido, usando ${ano}`);
        }
        if (!mes || isNaN(mes)) {
            mes = new Date().getMonth() + 1;
            console.warn(`Mês inválido, usando ${mes}`);
        }
        if (!padraoNomeacao || typeof padraoNomeacao !== 'string') {
            padraoNomeacao = 'empresa-ano-mes';
            console.warn('Padrão de nomenclatura inválido, usando padrão');
        }

        // Limpar nome da empresa - PERMITINDO TODOS OS CARACTERES
        const empresaLimpo = nomeEmpresa
            .toString()
            .trim()
            .toUpperCase();

        const anoFormatado = parseInt(ano).toString();
        const mesFormatado = parseInt(mes).toString().padStart(2, '0');

        console.log(`[SEFAZ] Gerando caminho: empresa="${empresaLimpo}", ano=${anoFormatado}, mês=${mesFormatado}, padrão="${padraoNomeacao}"`);

        let caminho = '';

        // MESMA LÓGICA do DownloadManager principal
        switch (padraoNomeacao) {
            case 'empresa-ano-mes':
                caminho = path.join(empresaLimpo, anoFormatado, mesFormatado);
                break;
            case 'ano-empresa-mes':
                caminho = path.join(anoFormatado, empresaLimpo, mesFormatado);
                break;
            case 'ano-mes-empresa':
                caminho = path.join(anoFormatado, mesFormatado, empresaLimpo);
                break;
            case 'mes-ano-empresa':
                caminho = path.join(mesFormatado, anoFormatado, empresaLimpo);
                break;
            case 'empresa-ano-mesano':
                caminho = path.join(empresaLimpo, anoFormatado, `${mesFormatado}-${anoFormatado}`);
                break;
            case 'empresa-ano_mes':
                caminho = path.join(empresaLimpo, `${anoFormatado}-${mesFormatado}`);
                break;
            case 'ano_mes-empresa':
                caminho = path.join(`${anoFormatado}-${mesFormatado}`, empresaLimpo);
                break;
            case 'produtor-rural-ie':
                // Padrão específico para Produtor Rural: NOME_PRODUTOR / MM-AAAA / IE
                if (!inscricaoEstadual || inscricaoEstadual.trim() === '') {
                    console.warn(' IE não fornecida para padrão produtor-rural-ie, usando "SEM_IE"');
                    inscricaoEstadual = 'SEM_IE';
                }
                const ieLimpa = inscricaoEstadual.toString().trim();
                caminho = path.join(empresaLimpo, `${mesFormatado}-${anoFormatado}`, ieLimpa);
                console.log(` [PRODUTOR RURAL] Estrutura criada: ${empresaLimpo}/${mesFormatado}-${anoFormatado}/${ieLimpa}`);
                break;
            default:
                console.warn(`Padrão "${padraoNomeacao}" não reconhecido, usando padrão empresa-ano-mes`);
                caminho = path.join(empresaLimpo, anoFormatado, mesFormatado);
                break;
        }

        console.log(`[SEFAZ] Caminho gerado: ${caminho}`);
        return caminho;
    }

    /**
     * Obtém configurações do arquivo JSON local
     */
    async obterConfiguracoes() {
        try {
            // ALTERADO: Usar this.configPath
            if (fs.existsSync(this.configPath)) {
                const configData = fs.readFileSync(this.configPath, 'utf8');
                const configLocal = JSON.parse(configData);
                console.log(`[SEFAZ] Configurações carregadas do arquivo local`);
                return { ...this.configuracoesPadrao, ...configLocal };
            }
        } catch (error) {
            console.warn('[SEFAZ] Erro ao ler configurações locais:', error.message);
        }
        console.log('[SEFAZ] Usando configurações padrão');
        return this.configuracoesPadrao;
    }

    /**
     * Cria pasta se não existir
     */
    async criarPasta(caminhoCompleto) {
        try {
            if (fs.existsSync(caminhoCompleto)) {
                console.log(`[SEFAZ] Pasta já existe: ${caminhoCompleto}`);
                return true;
            }
            fs.mkdirSync(caminhoCompleto, { recursive: true });
            console.log(`[SEFAZ] Pasta criada com sucesso: ${caminhoCompleto}`);
            return true;
        } catch (createError) {
            console.error(`[SEFAZ] Erro ao criar pasta ${caminhoCompleto}:`, createError.message);
            return false;
        }
    }


    async processarDownloadExcel(nomeEmpresa, ano, mes, download, tipoConsulta, documentoEmpresa = null) {
        try {
            console.log(`[SEFAZ] Processando download Excel ${tipoConsulta}: ${nomeEmpresa} - ${mes}/${ano}`);

            // Obter configurações
            const config = await this.obterConfiguracoes();
            const pastaBase = config.pastaDestino || this.pastaBase;

            // 🆕 USAR A IE PASSADA COMO PARÂMETRO (vem do server.js)
            let inscricaoEstadual = documentoEmpresa || 'SEM_IE';

            console.log(`[SEFAZ] IE recebida: ${inscricaoEstadual}`);
            console.log(`[SEFAZ] Padrão de nomenclatura: ${config.padraoNomeacao}`);

            // Gerar caminho da pasta
            const caminhoRelativo = this.gerarCaminhoPasta(
                nomeEmpresa,
                ano,
                mes,
                config.padraoNomeacao,
                inscricaoEstadual  // 🆕 Passa a IE para gerarCaminhoPasta
            );
            const caminhoCompleto = path.join(pastaBase, caminhoRelativo);

            console.log(`[SEFAZ] Pasta de destino calculada: ${caminhoCompleto}`);

            // Criar pasta
            const pastaCriada = await this.criarPasta(caminhoCompleto);
            if (!pastaCriada) {
                throw new Error('Nao foi possível criar a pasta de destino');
            }

            // Nome do arquivo
            const nomeArquivo = tipoConsulta === 'SAIDAS' ? 'Saidas.xls' : 'Entradas.xls';
            const caminhoFinal = path.join(caminhoCompleto, nomeArquivo);

            // Salvar arquivo
            await download.saveAs(caminhoFinal);
            console.log(`[SEFAZ] Arquivo salvo em: ${caminhoFinal}`);

            return {
                sucesso: true,
                caminhoFinal: caminhoFinal,
                empresa: nomeEmpresa,
                periodo: `${mes.toString().padStart(2, '0')}/${ano}`,
                tipoArquivo: 'EXCEL',
                tipo: tipoConsulta,
                nomeArquivo: nomeArquivo,
                ie: inscricaoEstadual
            };

        } catch (error) {
            console.error(`[SEFAZ] Erro ao processar download Excel ${tipoConsulta}:`, error.message);
            return {
                sucesso: false,
                erro: error.message,
                empresa: nomeEmpresa || 'DESCONHECIDA',
                tipo: tipoConsulta
            };
        }
    }
}
// Adicionar no início do arquivo, após os requires

/**
 * Buscar Inscrição Estadual do banco de dados
 */
async function buscarInscricaoEstadualDB(cnpjCpf) {
    try {
        const cnpjLimpo = cnpjCpf.replace(/\D/g, '');

        // URL da API PHP
        const apiUrl = 'http://localhost/gbsoft/api/empresas_api.php';

        const response = await fetch(`${apiUrl}/buscar-ie/${cnpjLimpo}`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        const result = await response.json();

        if (result.success && result.data && result.data.inscricao_estadual) {
            const ie = result.data.inscricao_estadual.trim();

            // Verificar se IE é válida
            if (ie && ie.toUpperCase() !== 'ISENTO' && ie !== '') {
                console.log(`IE encontrada no banco: ${ie}`);
                return ie;
            }
        }

        console.log('IE nao encontrada ou invalida, usando SEM_IE');
        return 'SEM_IE';
    } catch (error) {
        console.error('Erro ao buscar IE do banco:', error.message);
        return 'SEM_IE';
    }
}

/**
 * 🆕 Pasta do perfil persistente do Chrome (Patchright)
 * Mantém cookies/sessão entre execuções. Não pode ser usada por 2 instâncias ao mesmo tempo.
 */
function obterPastaPerfilSefaz() {
    try {
        const { app } = require('electron');
        if (app && app.getPath) {
            return path.join(app.getPath('userData'), 'perfil-sefaz');
        }
    } catch (e) { }
    return path.join(__dirname, 'perfil-sefaz');
}

/**
 * Executa a automação de consulta de NF-e (modelo 55) no site da SEFAZ-MT.
 * A função recebe um único valor de consulta e identifica automaticamente 
 * se é um CNPJ, CPF ou Inscrição Estadual.
 *
 * @param {string} valorConsulta - O valor a ser consultado (CNPJ, CPF ou IE).
 * @param {string} nomeEmpresa - O nome da empresa para referência.
 * @param {object} credenciais - O objeto contendo as credenciais da SEFAZ (crc, senha).
 * @returns {Promise<object>} Um objeto com o resultado da automação.
 */
async function executarAutomacaoSefazNF55(valorConsulta, nomeEmpresa, credenciais, configUsuario = null, inscricaoEstadual = null) {
    let pageInstance;
    let context;
    let browser;
    let contextProprio = false; // 🆕 true quando o contexto persistente é criado aqui

    const empresaFinal = nomeEmpresa || valorConsulta;

    // ===== CRIAR INSTÂNCIA DO DOWNLOAD MANAGER SEFAZ =====
    const downloadManagerSefaz = new DownloadManagerSefaz();
    if (configUsuario) {
        downloadManagerSefaz.configuracoesPadrao = { ...downloadManagerSefaz.configuracoesPadrao, ...configUsuario };
        // Impede que obterConfiguracoes() sobrescreva com arquivos vazios/incompletos
        downloadManagerSefaz.configPath = 'override';
        downloadManagerSefaz.obterConfiguracoes = async function () { return this.configuracoesPadrao; };
    }

    try {
        // ===== VALIDAÇÕES DE ENTRADA =====
        if (!valorConsulta || valorConsulta.trim() === '') {
            throw new Error("O 'valorConsulta' é obrigatório.");
        }

        // ===== VALIDAÇÕES DE CREDENCIAIS SEFAZ (CRC e SENHA) =====
        if (!credenciais || !credenciais.sefaz || !credenciais.sefaz.crc || !credenciais.sefaz.senha) {
            return {
                success: false,
                message: `${empresaFinal} - Credenciais da SEFAZ (CRC e senha) não configuradas`,
                status: 'ERRO_CREDENCIAIS'
            };
        }

        const { crc, senha } = credenciais.sefaz;
        console.log(`Iniciando automação SEFAZ_NF55 para: ${empresaFinal} (Login com CRC: ${crc})`);

        // ===== INICIALIZAÇÃO DO BROWSER (IGUAL AO TESTE QUE PASSA NA SEFAZ) =====
        context = await chromium.launchPersistentContext('C:\\perfil-sefaz', {
            channel: 'chrome',
            headless: false,
            ignoreDefaultArgs: ['--enable-automation'],
            args: ['--disable-blink-features=AutomationControlled'],
            locale: 'pt-BR',
            timezoneId: 'America/Cuiaba',
            acceptDownloads: true
        });
        contextProprio = true;

        // Contexto persistente já abre uma aba em branco: reaproveita
        pageInstance = context.pages()[0] || await context.newPage();
        await pageInstance.bringToFront();
        pageInstance.setDefaultTimeout(30000);

        console.log('🌐 Acessando SEFAZ MT...');

        // ===== ACESSO INICIAL E PREENCHIMENTO (SEM CAMUFLAGEM ARTIFICIAL) =====
        await pageInstance.goto('https://www.sefaz.mt.gov.br/acesso/pages/login/login.xhtml');
        await pageInstance.waitForSelector('#formLogin\\:inputLogin', { state: 'visible', timeout: 15000 });
        await pageInstance.waitForSelector('#formLogin\\:inputSenha', { state: 'visible', timeout: 15000 });
        await pageInstance.evaluate(({ usuario, segredo }) => {
            document.getElementById('formLogin:inputLogin').value = usuario;
            document.getElementById('formLogin:inputSenha').value = segredo;
        }, { usuario: crc, segredo: senha });

        if (!executarLoginSefazPorCredenciais) {
            console.log('✅ Página carregada e credenciais preenchidas. Aguardando 30s para conferência...');
            await pageInstance.waitForTimeout(30000);
            return {
                success: true,
                message: `${empresaFinal} - Acesso e preenchimento inicial concluídos sem bloqueio`
            };
        }

        // ===== FLUXO DE LOGIN SEFAZ POR CREDENCIAIS (CRC + SENHA) =====
        try {
            await executarLoginSefazPorCredenciais(pageInstance, { crc, senha });
        } catch (loginError) {
            console.error('❌ Falha na autenticação SEFAZ:', loginError.message);
            return {
                success: false,
                message: `${empresaFinal} - ${loginError.message}`,
                status: 'LOGIN_SEFAZ_FAILED',
                details: {
                    valorConsulta,
                    empresa: empresaFinal,
                    error: loginError.message,
                    errorType: 'LOGIN_ERROR'
                }
            };
        }

        // Aguardar estabilização completa da página
        await pageInstance.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {
            console.log('⚠️ NetworkIdle timeout, continuando...');
        });
        await pageInstance.waitForTimeout(3000);

        console.log('🔄 Navegando para página de consulta NFe...');

        // Usar waitForNavigation em conjunto com goto para garantir carregamento
        await Promise.all([
            pageInstance.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { }),
            pageInstance.goto('https://www.sefaz.mt.gov.br/nfe/pages/consultaemitidasrecebidas/consultaemitidasrecebidas.xhtml', {
                waitUntil: 'domcontentloaded',
                timeout: 30000
            })
        ]);

        // Aguardar estabilização da nova página
        await pageInstance.waitForTimeout(2000);

        console.log('✅ Página de consulta NFe carregada');

        // ===== CONTINUA COM O RESTO DA AUTOMAÇÃO... =====

        // ===== EXTRAÇÃO DINÂMICA DO ID BASE =====
        console.log('Extraindo ID base dinâmico...');

        // Só mexe no DOM: contexto isolado (padrão do Patchright) funciona
        const dynamicIdBase = await pageInstance.evaluate(() => {
            const elements = document.querySelectorAll('[id*="j_idt"][id*=":"]');
            for (const element of elements) {
                const match = element.id.match(/^(j_idt\d+):/);
                if (match) return match[1];
            }
            return null;
        });

        if (!dynamicIdBase) {
            throw new Error('Não foi possível extrair o ID base dinâmico da página');
        }
        console.log(`✅ ID base extraído: ${dynamicIdBase}`);

        const fieldIds = {
            tipoDocLabel: `${dynamicIdBase}:tipoDoct_label`,
            numDocInput: `${dynamicIdBase}:numrDoct`,
            dataInicialInput: `${dynamicIdBase}:dataInicial_input`,
            dataFinalInput: `${dynamicIdBase}:dataFinal_input`,
            btnConsEmitReceb: `${dynamicIdBase}:btnConsEmitReceb`
        };

        console.log('IDs construídos:', fieldIds);

        // ===== 🆕 FUNÇÃO MELHORADA PARA PREENCHER DATAS COM VALIDAÇÃO =====
        async function preencherDatasComValidacao(dataInicial, dataFinal, maxTentativas = 3) {
            console.log(`📅 Iniciando preenchimento das datas: ${dataInicial} até ${dataFinal}`);

            for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
                try {
                    console.log(`🔄 Tentativa ${tentativa} de ${maxTentativas} para preencher datas`);

                    // Limpar campos antes de preencher
                    await pageInstance.fill(`#${fieldIds.dataInicialInput.replace(':', '\\:')}`, '');
                    await pageInstance.fill(`#${fieldIds.dataFinalInput.replace(':', '\\:')}`, '');
                    await pageInstance.waitForTimeout(500);

                    // Preencher data inicial
                    console.log(`📅 Preenchendo data inicial: ${dataInicial}`);
                    await pageInstance.fill(`#${fieldIds.dataInicialInput.replace(':', '\\:')}`, dataInicial);
                    await pageInstance.waitForTimeout(800);

                    // Preencher data final
                    console.log(`📅 Preenchendo data final: ${dataFinal}`);
                    await pageInstance.fill(`#${fieldIds.dataFinalInput.replace(':', '\\:')}`, dataFinal);
                    await pageInstance.waitForTimeout(800);

                    // Validar se ambas as datas foram preenchidas corretamente
                    const dataInicialPreenchida = await pageInstance.inputValue(`#${fieldIds.dataInicialInput.replace(':', '\\:')}`);
                    const dataFinalPreenchida = await pageInstance.inputValue(`#${fieldIds.dataFinalInput.replace(':', '\\:')}`);

                    console.log(`🔍 Validando datas - Inicial: "${dataInicialPreenchida}", Final: "${dataFinalPreenchida}"`);

                    if (dataInicialPreenchida === dataInicial && dataFinalPreenchida === dataFinal) {
                        console.log('✅ Datas preenchidas e validadas com sucesso!');
                        return true;
                    } else {
                        console.warn(`⚠️ Datas não correspondem ao esperado na tentativa ${tentativa}`);
                        if (tentativa < maxTentativas) {
                            console.log('🔄 Tentando novamente...');
                            await pageInstance.waitForTimeout(1000);
                        }
                    }

                } catch (error) {
                    console.error(`❌ Erro na tentativa ${tentativa} de preencher datas:`, error.message);
                    if (tentativa < maxTentativas) {
                        console.log('🔄 Tentando novamente após erro...');
                        await pageInstance.waitForTimeout(1500);
                    }
                }
            }

            throw new Error(`Falha ao preencher datas após ${maxTentativas} tentativas`);
        }

        // Função auxiliar para configurar consulta
        async function configurarConsulta() {
            console.log(`⚙️ Configurando parâmetros de consulta para o valor: ${valorConsulta}`);
            let idSufixo, tipoDocumentoNome;
            const valorLimpo = valorConsulta.replace(/[^\d]/g, '');

            if (valorLimpo.length === 14) {
                tipoDocumentoNome = 'CNPJ';
                idSufixo = '_1';
            } else if (valorLimpo.length === 11) {
                tipoDocumentoNome = 'CPF';
                idSufixo = '_2';
            } else {
                tipoDocumentoNome = 'Inscrição Estadual';
                idSufixo = '_0';
            }
            console.log(`Valor identificado como: ${tipoDocumentoNome}`);

            const idOpcaoAlvo = `${dynamicIdBase}:tipoDoct${idSufixo}`;

            await pageInstance.click(`#${fieldIds.tipoDocLabel.replace(':', '\\:')}`);
            await pageInstance.waitForTimeout(500);
            await pageInstance.click(`#${idOpcaoAlvo.replace(':', '\\:')}`);
            await pageInstance.waitForTimeout(1500);
            await pageInstance.fill(`#${fieldIds.numDocInput.replace(':', '\\:')}`, valorConsulta);

            // Configurar datas (último mês)
            const hoje = new Date();
            const mesPassado = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
            const ultimoDiaMesPassado = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
            const dataInicial = mesPassado.toLocaleDateString('pt-BR');
            const dataFinal = ultimoDiaMesPassado.toLocaleDateString('pt-BR');

            // ===== 🆕 USAR FUNÇÃO MELHORADA DE PREENCHIMENTO DE DATAS =====
            await preencherDatasComValidacao(dataInicial, dataFinal);
        }

        // Validar campos
        for (const [fieldName, fieldId] of Object.entries(fieldIds)) {
            try {
                await pageInstance.waitForSelector(`#${fieldId.replace(':', '\\:')}`, {
                    state: 'visible',
                    timeout: 10000
                });
                console.log(`✅ Campo ${fieldName} encontrado: ${fieldId}`);
            } catch (error) {
                console.log(`❌ Campo ${fieldName} não encontrado: ${fieldId}`);
            }
        }

        console.log('Campos validados! Pronto para configurar parâmetros de consulta');

        // ===== 🆕 FUNÇÃO MELHORADA PARA EXECUTAR CONSULTA COM RETRY =====
        async function executarConsultaComRetry(tipoConsulta = 'SAIDAS', nomeDaEmpresa, maxTentativas = 2, pularConfigDatas = false, ieParam = null) {
            console.log(`🚀 INICIANDO CONSULTA ${tipoConsulta}...`);


            for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
                try {

                    console.log(`🔄 Tentativa ${tentativa} de ${maxTentativas} para consulta ${tipoConsulta}`);

                    // Aguardar um pouco antes de clicar
                    await pageInstance.waitForTimeout(1000);

                    // Clicar no botão de consulta
                    await pageInstance.click(`#${dynamicIdBase}\\:btnConsEmitReceb`);
                    console.log(`🔍 Verificando resultado da consulta ${tipoConsulta}...`);

                    const resultado = await Promise.race([
                        pageInstance.waitForSelector('.ui-paginator-page.ui-state-default.ui-state-active', {
                            state: 'visible',
                            timeout: 60000
                        }).then(() => 'COM_MOVIMENTO'),

                        pageInstance.waitForSelector('.ui-datatable-empty-message', {
                            state: 'visible',
                            timeout: 60000
                        }).then(() => 'SEM_MOVIMENTO'),

                        new Promise((_, reject) =>
                            setTimeout(() => reject(new Error('TIMEOUT_CONSULTA')), 65000)
                        )
                    ]);

                    if (resultado === 'COM_MOVIMENTO') {
                        console.log(`✅ CONSULTA ${tipoConsulta} COM MOVIMENTO DETECTADO!`);
                        const linhas = await pageInstance.locator('table.ui-datatable tbody tr').count();

                        try {
                            const [download] = await Promise.all([
                                pageInstance.waitForEvent('download', { timeout: 30000 }),
                                pageInstance.click('a[href="#"]')
                            ]);
                            console.log(`💾 Download detectado para ${tipoConsulta}:`, download.suggestedFilename());

                            const dataReferencia = new Date();
                            dataReferencia.setMonth(dataReferencia.getMonth() - 1);
                            const ano = dataReferencia.getFullYear();
                            const mes = dataReferencia.getMonth() + 1;

                            // 🆕 PASSAR ieParam PARA O DOWNLOAD MANAGER
                            const resultadoDownload = await downloadManagerSefaz.processarDownloadExcel(
                                nomeDaEmpresa,
                                ano,
                                mes,
                                download,
                                tipoConsulta,
                                ieParam  // 🆕 Passar a IE recebida como parâmetro
                            );

                            if (resultadoDownload.sucesso) {
                                console.log(`✅ Arquivo ${tipoConsulta} salvo com sucesso!`);
                                console.log(`📋 IE utilizada: ${resultadoDownload.ie}`);
                            } else {
                                console.log(`⚠️ Falha ao salvar arquivo ${tipoConsulta}:`, resultadoDownload.erro);
                            }

                        } catch (exportError) {
                            console.log(`⚠️ Falha no download Excel para ${tipoConsulta}:`, exportError.message);
                        }

                        // Gera PDF de conferência (LISTA SAIDAS.pdf / LISTA ENTRADAS.pdf) quando "Gerar PDF Notas" estiver ativo
                        try {
                            const cfgPdf = await downloadManagerSefaz.obterConfiguracoes();
                            if (cfgPdf && cfgPdf.gerarPdfNotas === true) {
                                const nomePdf = tipoConsulta === 'SAIDAS' ? 'LISTA SAIDAS.pdf' : 'LISTA ENTRADAS.pdf';
                                console.log(`[SEFAZ_NF55] 📄 Gerando PDF de conferência ${tipoConsulta} (${nomePdf})...`);
                                await prepararTabelaParaPdf(pageInstance);
                                await gerarPdfListaNotas(pageInstance, downloadManagerSefaz, nomeDaEmpresa, tipoConsulta, ieParam, nomePdf);
                            }
                        } catch (pdfErr) {
                            console.log(`⚠️ Falha ao gerar PDF de conferência ${tipoConsulta}:`, pdfErr.message);
                        }

                        return {
                            success: true,
                            status: 'CONSULTA_COM_DADOS',
                            details: { temMovimento: true, quantidade: linhas, tipo: tipoConsulta }
                        };
                    }

                    if (resultado === 'SEM_MOVIMENTO') {
                        console.log(`❌ CONSULTA ${tipoConsulta} SEM MOVIMENTO DETECTADO`);
                        await salvarEvidenciaSemMovimento(pageInstance, downloadManagerSefaz, nomeDaEmpresa, tipoConsulta, valorConsulta, ieParam);
                        return {
                            success: true,
                            status: 'CONSULTA_SEM_DADOS',
                            details: { temMovimento: false, tipo: tipoConsulta }
                        };
                    }

                } catch (consultaError) {
                    console.error(`❌ Erro na tentativa ${tentativa} de consulta ${tipoConsulta}:`, consultaError.message);

                    if (tentativa < maxTentativas) {
                        console.log(`🔄 Reconfigurando e tentando consulta ${tipoConsulta} novamente...`);
                        await pageInstance.waitForTimeout(2000);

                        if (!pularConfigDatas) {
                            const hoje = new Date();
                            const mesPassado = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
                            const ultimoDiaMesPassado = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
                            const dataInicial = mesPassado.toLocaleDateString('pt-BR');
                            const dataFinal = ultimoDiaMesPassado.toLocaleDateString('pt-BR');

                            await preencherDatasComValidacao(dataInicial, dataFinal);
                        }
                    } else {
                        throw consultaError;
                    }
                }
            }

            throw new Error(`Falha na consulta ${tipoConsulta} após ${maxTentativas} tentativas`);
        }

        // CONSULTA DE SAÍDAS
        console.log('INICIANDO CONSULTA DE SAÍDAS...');
        await configurarConsulta();
        const resultadoSaidas = await executarConsultaComRetry(
            'SAIDAS',
            empresaFinal,
            2,
            false,
            inscricaoEstadual  // 🆕 Passar a IE recebida como parâmetro
        );
        console.log('Consulta de SAÍDAS finalizada:', resultadoSaidas.status);


        // CONSULTA DE ENTRADAS
        console.log('INICIANDO CONSULTA DE ENTRADAS...');

        // Clicar no radiobutton para mudar para ENTRADAS
        try {
            // Abrir a aba do acordeão
            await pageInstance.evaluate(() => {
                const aba = document.getElementsByClassName("ui-accordion-header ui-helper-reset ui-state-default ui-corner-all")[0];
                if (aba) aba.click();
            });
            await pageInstance.waitForTimeout(1000);

            // Selecionar o radiobutton de ENTRADAS
            await pageInstance.evaluate(() => {
                const radioEntradas = document.getElementsByClassName("ui-radiobutton-icon ui-icon ui-c ui-icon-blank")[0];
                if (radioEntradas) radioEntradas.click();
            });
            await pageInstance.waitForTimeout(500);

            console.log('[ENTRADAS] MUDANÇA CONCLUÍDA!!');
            await pageInstance.waitForSelector(`#${dynamicIdBase}\\:btnConsEmitReceb`, {
                state: 'visible',
                timeout: 5000
            });
            await pageInstance.waitForTimeout(1000); // Espera adicional para estabilizar

            // ===== REMOVIDO: Não precisa mais preencher datas para ENTRADAS =====
            // As datas já foram preenchidas na consulta de SAÍDAS e permanecem no formulário

            console.log('📋 Datas mantidas da consulta anterior, executando consulta ENTRADAS diretamente...');

            // ===== ALTERAÇÃO 3: Passar parâmetro pularConfigDatas=true =====
            const resultadoEntradas = await executarConsultaComRetry(
                'ENTRADAS',
                empresaFinal,
                2,
                true,
                inscricaoEstadual  // 🆕 Passar a IE recebida como parâmetro
            );

            console.log('Consulta de ENTRADAS finalizada:', resultadoEntradas.status);
            // RESULTADO FINAL
            console.log('✅ AUTOMAÇÃO SEFAZ_NF55 FINALIZADA COM SUCESSO!');
            return {
                success: true,
                message: `${empresaFinal} - Consultas SEFAZ realizadas com sucesso`,
                status: 'AUTOMACAO_COMPLETA',
                details: {
                    valorConsulta,
                    empresa: empresaFinal,
                    consultas: {
                        saidas: resultadoSaidas,
                        entradas: resultadoEntradas
                    },
                    resumo: {
                        saidasComMovimento: resultadoSaidas.details.temMovimento,
                        entradasComMovimento: resultadoEntradas.details.temMovimento,
                        totalSaidas: resultadoSaidas.details.quantidade || 0,
                        totalEntradas: resultadoEntradas.details.quantidade || 0
                    }
                }
            };

        } catch (entradasError) {
            console.log('⚠️ Erro na consulta de ENTRADAS:', entradasError.message);

            // Retornar apenas o resultado das SAÍDAS se ENTRADAS falharem
            return {
                success: true,
                message: `${empresaFinal} - Consulta SAÍDAS realizada, ENTRADAS falharam`,
                status: 'SAIDAS_OK_ENTRADAS_FALHA',
                details: {
                    valorConsulta,
                    empresa: empresaFinal,
                    consultas: {
                        saidas: resultadoSaidas,
                        entradas: {
                            success: false,
                            error: entradasError.message
                        }
                    }
                }
            };
        }

    } catch (error) {
        console.error('❌ Erro na automação SEFAZ_NF55:', error.message);

        return {
            success: false,
            message: `${empresaFinal} - Falha na consulta da SEFAZ: ${error.message}`,
            status: 'SEFAZ_NF55_FALHA',
            details: {
                valorConsulta,
                empresa: empresaFinal,
                error: error.message,
                errorType: error.name || 'UNKNOWN_ERROR',
                step: 'automation_process'
            }
        };
    } finally {
        try {
            // Com contexto persistente, browser é null e context.close() fecha tudo
            if (context) await context.close().catch(() => { });
            if (browser) await browser.close().catch(() => { });
        } catch (closeErr) {
            console.warn('⚠️ Aviso ao fechar navegador:', closeErr.message);
        }
        console.log('✅ Automação finalizada - Consultas de SAÍDAS e ENTRADAS executadas');
    }
}
/**
 * NOVA FUNÇÃO - Executar automação em lote
 */

// ===== 🆕 FUNÇÃO PARA OBTER TEMP COM USERDATA =====
function obterPastaTempSefaz() {
    try {
        const { app } = require('electron');
        const path = require('path');
        if (app && app.getPath) {
            return path.join(app.getPath('userData'), 'temp');
        }
    } catch (e) { }
    return './temp';
}


/**
 * Amplia o limite de linhas do DataTable e seleciona apenas as colunas de conferência para o PDF
 *
 * ATENÇÃO (Patchright): page.evaluate roda por padrão em contexto ISOLADO, que não enxerga
 * variáveis globais da página (ex.: PrimeFaces). Por isso os dois evaluate abaixo usam
 * o 3º argumento `false` (contexto principal).
 */
async function prepararTabelaParaPdf(page) {
    // 1. Amplia paginação (precisa do contexto principal da página)
    await page.evaluate(() => {
        const dt = Object.values(PrimeFaces.widgets).find(
            w => w.paginator && typeof w.paginator.setRowsPerPage === 'function'
        );
        if (dt) dt.paginator.setRowsPerPage(9999);
    }, undefined, false);

    // Espera o AJAX do PrimeFaces concluir (também no contexto principal)
    await page.evaluate(async () => {
        const inicio = Date.now();
        while (Date.now() - inicio < 10000) {
            try {
                if (
                    typeof PrimeFaces === 'undefined' ||
                    !PrimeFaces.ajax ||
                    !PrimeFaces.ajax.Queue ||
                    PrimeFaces.ajax.Queue.isEmpty()
                ) return;
            } catch { return; }
            await new Promise(r => setTimeout(r, 200));
        }
    }, undefined, false).catch(() => { });

    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
    await page.waitForTimeout(400);

    const colunasAlvo = new Set(['Data de Emissão', 'Série', 'Número da Nota', 'UF', 'Situação']);

    for (let tentativa = 1; tentativa <= 3; tentativa++) {
        // 2. Abre o painel de colunas clicando no botão "Colunas" caso ainda não esteja visível
        const painelVisivel = await page.locator('.ui-columntoggler:visible').count();
        if (painelVisivel === 0) {
            const btnColunas = page.locator('button:has-text("Colunas"):visible').first();
            if (await btnColunas.count() > 0) {
                await btnColunas.click();
            } else {
                await page.evaluate(() => {
                    const btn = document.getElementsByClassName('ui-button ui-widget ui-state-default ui-corner-all ui-button-text-icon-left')[0];
                    if (btn) btn.click();
                });
            }
            await page.locator('.ui-columntoggler:visible .ui-columntoggler-item').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => { });
        }

        // 3. Percorre os itens do painel visível usando clique real do Playwright
        const itens = page.locator('.ui-columntoggler:visible .ui-columntoggler-item');
        const total = await itens.count();

        for (let i = 0; i < total; i++) {
            const item = itens.nth(i);
            const info = await item.evaluate((el) => {
                const nome = (el.querySelector('label')?.textContent || '').replace(/\s+/g, ' ').trim();
                const input = el.querySelector('input[type="checkbox"]');
                const box = el.querySelector('.ui-chkbox-box');
                const icon = el.querySelector('.ui-chkbox-icon');
                const marcado = Boolean(
                    box?.classList.contains('ui-state-active') ||
                    icon?.classList.contains('ui-icon-check') ||
                    input?.checked ||
                    input?.getAttribute('aria-checked') === 'true'
                );
                return { nome, marcado };
            });

            const deveManter = colunasAlvo.has(info.nome);
            if ((deveManter && !info.marcado) || (!deveManter && info.marcado)) {
                const box = item.locator('.ui-chkbox-box').first();
                if (await box.count() > 0) {
                    await box.click({ force: true });
                } else {
                    await item.click({ force: true });
                }
            }
        }

        await page.waitForTimeout(250);

        // 4. Verifica se apenas as 5 colunas desejadas ficaram visíveis no cabeçalho
        const ok = await page.evaluate((manterArr) => {
            const manter = new Set(manterArr);
            const ths = Array.from(document.querySelectorAll('.ui-datatable thead th'));
            if (ths.length === 0) return false;
            const visiveis = ths
                .filter(th => !th.classList.contains('ui-helper-hidden') && getComputedStyle(th).display !== 'none')
                .map(th => (th.textContent || '').replace(/\s+/g, ' ').trim());
            return visiveis.length === manter.size && visiveis.every(v => manter.has(v));
        }, Array.from(colunasAlvo));

        if (ok) break;
        await page.waitForTimeout(250);
    }

    // 5. Fecha o painel de colunas pelo botão [x] ou clicando fora
    const btnFechar = page.locator('.ui-columntoggler:visible .ui-columntoggler-close').first();
    if (await btnFechar.count() > 0) {
        await btnFechar.click({ force: true }).catch(() => { });
    }
    if (await page.locator('.ui-columntoggler:visible').count() > 0) {
        await page.mouse.click(5, 5);
    }
    await page.locator('.ui-columntoggler:visible').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => { });
    await page.waitForTimeout(300);
}

/**
 * Gera o PDF de conferência da listagem (LISTA SAIDAS.pdf / LISTA ENTRADAS.pdf) via CDP
 */
async function gerarPdfListaNotas(page, manager, nomeEmpresa, tipo, ie, nomeArquivo) {
    try {
        const config = await manager.obterConfiguracoes();
        const dataReferencia = new Date();
        dataReferencia.setMonth(dataReferencia.getMonth() - 1);
        const ano = dataReferencia.getFullYear();
        const mes = dataReferencia.getMonth() + 1;

        const caminhoRelativo = manager.gerarCaminhoPasta(nomeEmpresa, ano, mes, config.padraoNomeacao, ie);
        const pastaBase = config.pastaDestino || manager.pastaBase;
        const caminhoCompleto = path.join(pastaBase, caminhoRelativo);

        if (!fs.existsSync(caminhoCompleto)) {
            fs.mkdirSync(caminhoCompleto, { recursive: true });
        }

        const caminhoFinal = path.join(caminhoCompleto, nomeArquivo);

        const client = await page.context().newCDPSession(page);
        const { data } = await client.send('Page.printToPDF', {
            printBackground: true,
            marginTop: 0,
            marginBottom: 0,
            marginLeft: 0,
            marginRight: 0,
        });
        fs.writeFileSync(caminhoFinal, Buffer.from(data, 'base64'));
        console.log(`[SEFAZ_NF55] ✅ PDF de conferência salvo em: ${caminhoFinal}`);
    } catch (e) {
        console.error(`[SEFAZ_NF55] Erro ao gerar PDF de conferência ${tipo}:`, e.message);
    }
}

/**
 * Gera evidência em PDF (ou PNG como fallback) para consultas sem movimento
 */
async function salvarEvidenciaSemMovimento(page, manager, nomeEmpresa, tipo, valorConsulta, ie) {
    try {
        console.log(`[SEFAZ_NF55] 📄 Gerando evidência de SEM MOVIMENTO para ${tipo}...`);

        const mensagem = `Nenhuma NF-e foi encontrada Para ${nomeEmpresa} ${valorConsulta} - TIPO CONSULTA: ${tipo}`;

        await page.evaluate((msg) => {
            const el = document.querySelector('tr.ui-datatable-empty-message td');
            if (el) el.innerText = msg;
        }, mensagem);

        await page.waitForTimeout(500);

        const config = await manager.obterConfiguracoes();
        const dataReferencia = new Date();
        dataReferencia.setMonth(dataReferencia.getMonth() - 1);
        const ano = dataReferencia.getFullYear();
        const mes = dataReferencia.getMonth() + 1;

        const caminhoRelativo = manager.gerarCaminhoPasta(nomeEmpresa, ano, mes, config.padraoNomeacao, ie);
        const pastaBase = config.pastaDestino || manager.pastaBase;
        const caminhoCompleto = path.join(pastaBase, caminhoRelativo);

        if (!fs.existsSync(caminhoCompleto)) {
            fs.mkdirSync(caminhoCompleto, { recursive: true });
        }

        const nomeArquivo = `${tipo} - Sem mov.pdf`;
        const caminhoFinal = path.join(caminhoCompleto, nomeArquivo);

        try {
            const client = await page.context().newCDPSession(page);
            const { data } = await client.send('Page.printToPDF', {
                printBackground: true,
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
            });
            fs.writeFileSync(caminhoFinal, Buffer.from(data, 'base64'));
            console.log(`[SEFAZ_NF55] ✅ Evidência salva em: ${caminhoFinal}`);
        } catch (pdfError) {
            console.error('[SEFAZ_NF55] Erro ao gerar PDF via CDP:', pdfError.message);
            const caminhoScreenshot = caminhoFinal.replace('.pdf', '.png');
            await page.screenshot({ path: caminhoScreenshot, fullPage: true });
            console.log(`[SEFAZ_NF55] Salvo como PNG (fallback): ${caminhoScreenshot}`);
        }
    } catch (e) {
        console.error(`[SEFAZ_NF55] Erro ao salvar evidência ${tipo}:`, e.message);
    }
}

module.exports = {
    executarAutomacaoSefazNF55,
    DownloadManagerSefaz,
    obterPastaTempSefaz,
    obterPastaPerfilSefaz
};

if (require.main === module) {
    executarAutomacaoSefazNF55('00000000000100', 'TESTE SEFAZ', {
        sefaz: {
            crc: 'MT004172OO6',
            senha: 'FENIX0427'
        }
    }).then((res) => {
        console.log('Resultado:', res);
    }).catch((err) => {
        console.error('Erro:', err);
        process.exit(1);
    });
}