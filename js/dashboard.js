import { client } from './supabaseClient.js';

// --- ELEMENTOS ---
const tabela = document.getElementById('tabelaDashboard');
const kpiTotal = document.getElementById('kpiTotal');
const kpiAndamento = document.getElementById('kpiAndamento');
const kpiPausadas = document.getElementById('kpiPausadas');
const kpiFinalizadas = document.getElementById('kpiFinalizadas');

// Filtros
const dtInicio = document.getElementById('dashDtInicio');
const dtFim = document.getElementById('dashDtFim');
const inpMatricula = document.getElementById('dashMatricula');
const inpOS = document.getElementById('dashOS');

// Modal
const modalHist = document.getElementById('modalHistorico');
const lblOSModal = document.getElementById('lblOSModal');
const tabelaHist = document.getElementById('tabelaHistorico');

// Variáveis Globais
let dadosBrutos = [];
let dadosResumidos = [];
let mapaFuncionarios = {}; // Agora guarda nome e valor_hora
let filtroKPIAtual = 'TODOS';

// --- INICIALIZAÇÃO ---
window.addEventListener('DOMContentLoaded', () => {
    limparFiltros();
});

window.limparFiltros = function() {
    const hoje = new Date().toISOString().split('T')[0];
    if(dtInicio) dtInicio.value = hoje;
    if(dtFim) dtFim.value = hoje;
    if(inpMatricula) inpMatricula.value = "";
    if(inpOS) inpOS.value = "";
    carregarDashboard();
}

// --- FILTRO DE KPI (VISUAL) ---
window.filtrarKPI = function(tipo) {
    filtroKPIAtual = tipo;
    resetarEstilosCards();
    
    const mapIds = { 'TODOS': 'cardTotal', 'ANDAMENTO': 'cardAndamento', 'PAUSADAS': 'cardPausadas', 'FINALIZADAS': 'cardFinalizadas' };
    const cardId = mapIds[tipo];
    
    const el = document.getElementById(cardId);
    if(el) {
        el.classList.add('ring-2', 'ring-offset-2', 'bg-gray-50');
    }
    
    renderizarTabelaPrincipal();
}

function resetarEstilosCards() {
    ['cardTotal', 'cardAndamento', 'cardPausadas', 'cardFinalizadas'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('ring-2', 'ring-offset-2', 'bg-gray-50');
    });
}

// --- CARREGAMENTO DE DADOS ---
window.carregarDashboard = async function() {
    if(tabela) tabela.innerHTML = '<tr><td colspan="7" class="p-8 text-center text-gray-500 animate-pulse">📡 Calculando custos...</td></tr>';
    
    try {
        const inicio = dtInicio ? dtInicio.value : new Date().toISOString().split('T')[0];
        const fim = dtFim ? dtFim.value : new Date().toISOString().split('T')[0];
        const matricula = inpMatricula ? inpMatricula.value : "";
        const os = inpOS ? inpOS.value : "";

        // 1. Busca Funcionários (Nome e VALOR HORA) 💰
        const { data: funcs } = await client.from('Funcionarios').select('matricula, nome, valor_hora');
        mapaFuncionarios = {};
        if(funcs) {
            funcs.forEach(f => {
                mapaFuncionarios[f.matricula] = {
                    nome: f.nome,
                    valor: Number(f.valor_hora) || 0 // Se for nulo, assume 0
                };
            });
        }

        // 2. Busca Histórico Completo
        let query = client.from('SistemaOS')
            .select('*')
            .gte('created_at', inicio + ' 00:00:00')
            .lte('created_at', fim + ' 23:59:59')
            .order('created_at', { ascending: false }); // Do mais novo pro mais velho

        if (matricula) query = query.eq('matricula', matricula);
        if (os) query = query.ilike('os', `%${os}%`);

        const { data, error } = await query; 
        if (error) throw error;

        dadosBrutos = data || [];

        // 3. Processa e Calcula
        processarDados(); // Resume para mostrar na tabela
        calcularKPIs();   // Conta os cards
        filtrarKPI('TODOS'); // Renderiza

    } catch (erro) {
        console.error("ERRO:", erro);
        if(tabela) tabela.innerHTML = '<tr><td colspan="7" class="p-8 text-center text-red-500 font-bold">❌ Erro ao processar dados.</td></tr>';
    }
}

// Resume para mostrar apenas o STATUS ATUAL de cada pessoa
function processarDados() {
    const mapaUnico = new Map();
    dadosBrutos.forEach(item => {
        const chave = `${item.os}-${item.matricula}`; 
        if (!mapaUnico.has(chave)) {
            mapaUnico.set(chave, item); // Pega só o mais recente
        }
    });
    dadosResumidos = Array.from(mapaUnico.values());
}

// 🧠 CALCULADORA DE TEMPO E DINHEIRO 🧠
function calcularCustoMO(matricula, os) {
    // 1. Pega todo o histórico dessa pessoa nessa OS
    // Ordenamos CRESCENTE (antigo -> novo) para calcular a linha do tempo
    const historico = dadosBrutos
        .filter(i => i.matricula == matricula && i.os == os)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

    let tempoTrabalhadoMs = 0;
    let entrada = null;

    historico.forEach(registro => {
        const st = Number(registro.status_cod);
        const dataReg = new Date(registro.created_at);

        // Se for Início (1) ou Retorno (4), marcamos a hora de entrada
        if (st === 1 || st === 4) {
            entrada = dataReg;
        }
        // Se for Pausa (2,3,6) ou Fim (5,7) E tivermos uma entrada aberta
        else if ((st === 2 || st === 3 || st === 5 || st === 6 || st === 7) && entrada) {
            const diferenca = dataReg - entrada; // Diferença em milissegundos
            tempoTrabalhadoMs += diferenca;
            entrada = null; // Fecha o ciclo
        }
    });

    // Se a pessoa estiver TRABALHANDO AGORA (tem entrada sem saída),
    // podemos somar até o momento atual OU ignorar o tempo aberto.
    // Por segurança financeira, somamos apenas ciclos FECHADOS.

    // Converte ms para Horas (ms / 1000 / 60 / 60)
    const horasTrabalhadas = tempoTrabalhadoMs / (1000 * 60 * 60);
    
    // Pega o valor hora do funcionário
    const valorHora = mapaFuncionarios[matricula]?.valor || 0;

    return horasTrabalhadas * valorHora;
}

function calcularKPIs() {
    if (!dadosBrutos.length) {
        atualizarKPIs(0,0,0,0);
        return;
    }

    const osStatusMap = {}; 
    dadosResumidos.forEach(item => {
        if (!osStatusMap[item.os]) osStatusMap[item.os] = [];
        osStatusMap[item.os].push(Number(item.status_cod));
    });

    let countAndamento = 0;
    let countPausadas = 0;
    let countFinalizadas = 0;
    let totalOSUnicas = Object.keys(osStatusMap).length;

    for (const os in osStatusMap) {
        const statuses = osStatusMap[os];
        const alguemTrabalhando = statuses.some(s => s === 1 || s === 4);
        const alguemPausado = statuses.some(s => s === 2 || s === 3 || s === 6);
        const todosFinalizados = statuses.every(s => s === 5 || s === 7);

        if (alguemTrabalhando) countAndamento++;
        else if (alguemPausado) countPausadas++;
        else if (todosFinalizados) countFinalizadas++;
    }

    atualizarKPIs(totalOSUnicas, countAndamento, countPausadas, countFinalizadas);
}

function renderizarTabelaPrincipal() {
    if (!tabela) return;
    if (!dadosResumidos || dadosResumidos.length === 0) {
        tabela.innerHTML = '<tr><td colspan="7" class="p-8 text-center text-gray-400 bg-gray-50 rounded-lg">🔍 Nenhum registro encontrado.</td></tr>';
        return;
    }

    let htmlLinhas = '';
    let temDado = false;

    dadosResumidos.forEach(item => {
        const st = Number(item.status_cod);
        
        let mostrar = false;
        if (filtroKPIAtual === 'TODOS') mostrar = true;
        else if (filtroKPIAtual === 'ANDAMENTO' && (st === 1 || st === 4)) mostrar = true;
        else if (filtroKPIAtual === 'PAUSADAS' && (st === 2 || st === 3 || st === 6)) mostrar = true;
        else if (filtroKPIAtual === 'FINALIZADAS' && (st === 5 || st === 7)) mostrar = true;

        if (mostrar) {
            temDado = true;
            
            const dataObj = new Date(item.created_at);
            dataObj.setHours(dataObj.getHours() - 3);
            const hora = dataObj.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
            const dataFmt = dataObj.toLocaleDateString('pt-BR');
            
            const infoFunc = mapaFuncionarios[item.matricula] || { nome: "Desconhecido", valor: 0 };
            const nomeFunc = infoFunc.nome;

            // 💰 CÁLCULO DE CUSTO PARA ESSA LINHA
            const custoTotal = calcularCustoMO(item.matricula, item.os);
            const custoFormatado = custoTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

            let corBadge = "bg-gray-100 text-gray-800";
            let textoStatus = st;
            if(st === 1) { corBadge = "bg-blue-100 text-blue-800"; textoStatus = "INÍCIO"; }
            if(st === 2) { corBadge = "bg-yellow-100 text-yellow-800"; textoStatus = "PEÇAS"; }
            if(st === 3) { corBadge = "bg-orange-100 text-orange-800"; textoStatus = "INTERVALO"; }
            if(st === 4) { corBadge = "bg-blue-100 text-blue-800"; textoStatus = "RETORNO"; }
            if(st === 5) { corBadge = "bg-green-100 text-green-800"; textoStatus = "FINALIZADO"; }
            if(st === 6) { corBadge = "bg-yellow-100 text-yellow-800"; textoStatus = "PAUSA"; }
            if(st === 7) { corBadge = "bg-red-100 text-red-800"; textoStatus = "FIM EXP."; }

            htmlLinhas += `
                <tr class="hover:bg-gray-50 transition border-b border-gray-100 group">
                    <td class="px-6 py-4 font-mono text-xs text-gray-500">${dataFmt} ${hora}</td>
                    <td class="px-6 py-4 font-bold text-gray-700">${item.matricula}</td>
                    <td class="px-6 py-4 font-medium text-gray-900">${nomeFunc}</td>
                    <td class="px-6 py-4 font-mono text-blue-600 font-bold flex items-center gap-2">
                        ${item.os}
                        <button onclick="verHistorico('${item.os}')" class="opacity-0 group-hover:opacity-100 transition bg-blue-50 text-blue-600 hover:bg-blue-100 p-1 rounded border border-blue-200" title="Ver Histórico">📜</button>
                    </td>
                    <td class="px-6 py-4 text-gray-600">${item.tarefa}</td>
                    <td class="px-6 py-4 text-right font-mono font-bold text-gray-700">${custoFormatado}</td>
                    <td class="px-6 py-4 text-center">
                        <span class="${corBadge} px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider">${textoStatus}</span>
                    </td>
                </tr>
            `;
        }
    });

    if(!temDado) {
        tabela.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-gray-400">Nenhum registro com status "${filtroKPIAtual}".</td></tr>`;
    } else {
        tabela.innerHTML = htmlLinhas;
    }
}

function atualizarKPIs(t, a, p, f) {
    if(kpiTotal) kpiTotal.innerText = t;
    if(kpiAndamento) kpiAndamento.innerText = a;
    if(kpiPausadas) kpiPausadas.innerText = p;
    if(kpiFinalizadas) kpiFinalizadas.innerText = f;
}

window.verHistorico = function(osAlvo) {
    if(lblOSModal) lblOSModal.innerText = osAlvo;
    if(tabelaHist) tabelaHist.innerHTML = '';
    
    const historicoOS = dadosBrutos.filter(i => i.os === osAlvo);

    historicoOS.forEach(item => {
        const dataObj = new Date(item.created_at);
        dataObj.setHours(dataObj.getHours() - 3);
        const dh = `${dataObj.toLocaleDateString()} ${dataObj.toLocaleTimeString()}`;
        
        const info = mapaFuncionarios[item.matricula] || { nome: item.matricula };
        
        let txtStatus = item.status_cod;
        let cor = "text-gray-600";
        if(item.status_cod == 1) { txtStatus="INÍCIO"; cor="text-blue-600 font-bold"; }
        if(item.status_cod == 5) { txtStatus="FINALIZADO"; cor="text-green-600 font-bold"; }
        if(item.status_cod == 6) { txtStatus="PAUSA"; cor="text-yellow-600 font-bold"; }
        
        if(tabelaHist) {
            tabelaHist.innerHTML += `
                <tr class="border-b hover:bg-gray-50">
                    <td class="px-4 py-3 font-mono text-xs text-gray-500">${dh}</td>
                    <td class="px-4 py-3 font-bold text-gray-700">${info.nome}</td>
                    <td class="px-4 py-3 text-xs text-gray-600">${item.tarefa}</td>
                    <td class="px-4 py-3 text-center text-xs ${cor}">${txtStatus} (${item.status_cod})</td>
                </tr>
            `;
        }
    });

    if(modalHist) modalHist.classList.remove('hidden');
}

window.fecharHistorico = function() {
    if(modalHist) modalHist.classList.add('hidden');
}

// --- EXCEL COM CUSTO ---
window.exportarExcelDashboard = async function() {
    const btn = document.querySelector('button[onclick="exportarExcelDashboard()"]');
    const txtOriginal = btn.innerHTML;
    btn.innerHTML = `⏳ Gerando...`;
    btn.disabled = true;

    try {
        if (!dadosResumidos || dadosResumidos.length === 0) {
            alert("Nada para exportar.");
            return;
        }
        const tradutorStatus = { 1:"INÍCIO", 2:"PEÇAS", 3:"INTERVALO", 4:"RETORNO", 5:"FINALIZADO", 6:"PAUSA", 7:"FIM EXPEDIENTE" };
        
        const dadosFormatados = dadosResumidos.map(item => {
            const dataObj = new Date(item.created_at);
            dataObj.setHours(dataObj.getHours() - 3);
            
            const info = mapaFuncionarios[item.matricula] || { nome: "N/D" };
            const custo = calcularCustoMO(item.matricula, item.os);

            return {
                "Data": dataObj.toLocaleDateString(),
                "Hora": dataObj.toLocaleTimeString(),
                "Matrícula": item.matricula,
                "Colaborador": info.nome,
                "O.S.": item.os,
                "Tarefa": item.tarefa,
                "Custo M.O. (R$)": custo.toFixed(2), // 💰 Coluna nova no Excel
                "Status": tradutorStatus[item.status_cod] || item.status_cod
            };
        });
        
        const ws = XLSX.utils.json_to_sheet(dadosFormatados);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, `Custo MO`);
        XLSX.writeFile(wb, `Relatorio_Custos.xlsx`);
    } catch (erro) {
        console.error(erro);
        alert("Erro ao criar o Excel.");
    } finally {
        btn.innerHTML = txtOriginal;
        btn.disabled = false;
    }
}