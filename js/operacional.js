import { client } from './supabaseClient.js';

// Elementos
const txtMatricula = document.getElementById('txtMatricula');
const txtOS = document.getElementById('txtOS');
const cboTarefa = document.getElementById('cboTarefa');
const painelDados = document.getElementById('painelDados');
const cardAviso = document.getElementById('cardAviso');
const listaApontamentos = document.getElementById('listaApontamentos');

let statusPendente = null;

// --- FUNÇÕES AUXILIARES ---
function mostrarAviso(titulo, detalhe) {
    document.getElementById('msgAvisoTitulo').innerText = titulo;
    document.getElementById('msgAvisoDetalhe').innerText = detalhe;
    cardAviso.classList.remove('hidden');
}

// 🆕 FUNÇÃO DE LIMPEZA (Manual ou Automática)
window.limparTela = function() {
    // 1. Limpa os campos visuais
    txtMatricula.value = "";
    txtOS.value = "";
    cboTarefa.value = "";
    document.getElementById('lblNomeFuncionario').innerText = "";
    
    // 2. Destrava a tela (chama o modo livre)
    ativarModoLivre();
    
    // 3. Limpa avisos e foca na matrícula
    listaApontamentos.innerHTML = "";
    cardAviso.classList.add('hidden');
    txtMatricula.focus();
}

// MODO 1: TRABALHANDO
function ativarModoTrabalhando(dados) {
    document.getElementById('divInicio').classList.add('hidden');
    document.getElementById('divTrabalhando').classList.remove('hidden');
    document.getElementById('divPausado').classList.add('hidden');
    
    txtMatricula.readOnly = true;
    painelDados.disabled = true;

    txtOS.value = dados.os;
    cboTarefa.value = dados.tarefa;
    mostrarAviso("O.S em Andamento", `O.S. ${dados.os} iniciada.`);
}

// MODO 2: PAUSADO
function ativarModoPausado(dados) {
    document.getElementById('divInicio').classList.add('hidden');
    document.getElementById('divTrabalhando').classList.add('hidden');
    document.getElementById('divPausado').classList.remove('hidden');
    
    txtMatricula.readOnly = true;
    painelDados.disabled = true;
    txtOS.value = dados.os;
    cboTarefa.value = dados.tarefa;
    mostrarAviso("O.S Pausada", `Aguardando retorno.`);
}

// MODO 3: LIVRE
function ativarModoLivre() {
    document.getElementById('divInicio').classList.remove('hidden');
    document.getElementById('divTrabalhando').classList.add('hidden');
    document.getElementById('divPausado').classList.add('hidden');
    
    txtMatricula.readOnly = false;
    painelDados.disabled = false;
    cardAviso.classList.add('hidden');
}

// --- CÉREBRO: DIGITOU MATRÍCULA ---
txtMatricula.addEventListener('blur', async function() {
    const matriculaValor = txtMatricula.value;
    const lblNome = document.getElementById('lblNomeFuncionario'); 
    
    if (!matriculaValor) return;

    lblNome.innerText = "🔍 Buscando...";
    
    // 1. Busca Funcionário
    const { data: func } = await client.from('Funcionarios').select('*').eq('matricula', matriculaValor).single();
    
    if (!func) {
        lblNome.innerText = "❌ Colaborador Não encontrado";
        lblNome.className = "text-center text-red-500 font-bold text-sm mt-2";
        return; 
    }

    lblNome.innerText = `👤 ${func.nome} - ${func.funcao}`;
    lblNome.className = "text-center text-maas-blue font-bold text-sm mt-2";

    // 2. Busca Último Status
    const { data: historico } = await client.from('SistemaOS').select('*').eq('matricula', matriculaValor).order('created_at', { ascending: false }).limit(1);

    if (historico && historico.length > 0) {
        const last = historico[0];
        const st = Number(last.status_cod);

        if (st === 1 || st === 4) {
            ativarModoTrabalhando(last);
        } else if (st === 2 || st === 3) {
            ativarModoPausado(last);
        } else {
            ativarModoLivre();
            // Retomada Inteligente
            if (st === 6 || st === 7) {
                txtOS.value = last.os;
                cboTarefa.value = last.tarefa;
                const textoStatus = st === 6 ? "PAUSA" : "FIM DE EXPEDIENTE";
                mostrarAviso("PRONTO PARA RETOMAR", `Último registro: ${textoStatus}. Clique em INICIAR.`);
            } else {
                txtOS.value = "";
                cboTarefa.value = "";
            }
        }
    } else {
        txtOS.value = "";
        cboTarefa.value = "";
        ativarModoLivre();
    }
    carregarLista();
});

// --- LISTAGEM DE HISTÓRICO ---
async function carregarLista() {
    const matricula = txtMatricula.value;
    const osFiltro = txtOS.value.trim();

    if(!matricula) return;

    let query = client.from('SistemaOS')
        .select('*')
        .eq('matricula', matricula)
        .order('created_at', {ascending:false})
        .limit(5);

    if (osFiltro) {
        query = query.ilike('os', `%${osFiltro}%`);
    }

    const { data } = await query;
    
    listaApontamentos.innerHTML = "";
    
    if(data && data.length > 0) {
        data.forEach(item => {
            // --- CORREÇÃO DE HORÁRIO AQUI ---
            const dataObj = new Date(item.created_at);
            dataObj.setHours(dataObj.getHours() - 3); // Tira 3 horas do servidor
            // --------------------------------

            const hora = dataObj.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
            
            let cor = "bg-gray-100 text-gray-800";
            let texto = item.status_cod;
            
            if(item.status_cod == 1) { cor = "bg-blue-100 text-blue-800"; texto = "INÍCIO"; }
            if(item.status_cod == 2) { cor = "bg-yellow-100 text-yellow-800"; texto = "PEÇAS"; }
            if(item.status_cod == 3) { cor = "bg-orange-100 text-orange-800"; texto = "INTERVALO"; }
            if(item.status_cod == 4) { cor = "bg-blue-100 text-blue-800"; texto = "RETORNO"; }
            if(item.status_cod == 5) { cor = "bg-green-100 text-green-800"; texto = "FIM"; }
            if(item.status_cod == 6) { cor = "bg-yellow-100 text-yellow-800"; texto = "PAUSA"; }
            if(item.status_cod == 7) { cor = "bg-red-100 text-red-800"; texto = "SAÍDA"; }

            listaApontamentos.innerHTML += `
                <tr class="hover:bg-gray-50 transition border-b border-gray-100">
                    <td class="px-4 py-3 font-mono text-gray-800 font-medium">${hora}</td>
                    <td class="px-4 py-3 font-bold text-gray-900">${item.os}</td>
                    <td class="px-4 py-3 text-right"><span class="${cor} px-2 py-1 rounded-full text-[10px] font-bold border border-black/5">${texto}</span></td>
                </tr>`;
        });
    } else {
        if (osFiltro) {
            listaApontamentos.innerHTML = `<tr><td colspan="3" class="p-4 text-center text-xs text-gray-400">Nenhum registro para O.S. ${osFiltro}</td></tr>`;
        }
    }
}
// --- BOTÕES DE AÇÃO ---
window.definirAcao = function(codigoStatus) {
    const matricula = txtMatricula.value;
    const os = txtOS.value.trim().padStart(6, '0');
    const tarefa = cboTarefa.value;

    if (!matricula || !os || !tarefa) { alert("Preencha tudo!"); return; }

    if (codigoStatus === 5 || codigoStatus === 7) {
        statusPendente = codigoStatus;
        document.getElementById('modalConfirmacao').classList.remove('hidden');
    } else {
        executarSalvamento(codigoStatus);
    }
}

window.fecharModal = function() {
    document.getElementById('modalConfirmacao').classList.add('hidden');
    statusPendente = null;
}

window.confirmarEnvio = function() {
    if (statusPendente) {
        executarSalvamento(statusPendente);
        fecharModal();
    }
}

async function executarSalvamento(codigoStatus) {
    const matricula = txtMatricula.value;
    const os = txtOS.value.trim().padStart(6, '0');
    const tarefa = cboTarefa.value;

    //o to.ISOString() mandas o formato padrão mundial que o Supase entende
    const dataHoraClick = new Date().toISOString();

    // Muda o cursor para "carregando"
    document.body.style.cursor = 'wait';
    
    const { error } = await client.from('SistemaOS').insert([{ 
        matricula, 
        os, 
        tarefa, 
        status_cod: codigoStatus, 
        obs: "Web",
        created_at: dataHoraClick 
    }]);
    
    document.body.style.cursor = 'default';

    if (!error) {
        // 1. Mostra aviso visual (sem travar a tela com pop-up)
        mostrarAviso("✅ SALVO COM SUCESSO!", "Reiniciando tela em instantes...");
        
        // 2. Trava os botões para ele não clicar de novo sem querer
        document.getElementById('divTrabalhando').classList.add('pointer-events-none', 'opacity-50');
        document.getElementById('divPausado').classList.add('pointer-events-none', 'opacity-50');
        document.getElementById('divInicio').classList.add('pointer-events-none', 'opacity-50');

        // 3. Espera 1.5 segundos (1500ms) e limpa tudo sozinho
        setTimeout(() => {
            // Destrava a tela
            document.getElementById('divTrabalhando').classList.remove('pointer-events-none', 'opacity-50');
            document.getElementById('divPausado').classList.remove('pointer-events-none', 'opacity-50');
            document.getElementById('divInicio').classList.remove('pointer-events-none', 'opacity-50');
            
            // Limpa
            window.limparTela();
        }, 1500);

    } else {
        // Erro a gente mantém o alert para ele saber que falhou
        alert("❌ Erro ao salvar. Verifique a internet.");
    }
}