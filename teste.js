const SUPABASE_URL = "https://ooudzxszovimsmfypckz.supabase.co";
const SUPABASE_KEY = "sb_publishable_8WyuhLagGwQZFaaWKqXqYA_UJ6toANR";


// Conexão
const client = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Elementos da Tela
const txtMatricula = document.getElementById('txtMatricula');
const txtOS        = document.getElementById('txtOS');
const cboTarefa    = document.getElementById('cboTarefa');
const painelDados  = document.getElementById('painelDados');

// Painéis
const divInicio      = document.getElementById('divInicio');
const divTrabalhando = document.getElementById('divTrabalhando');
const divPausado     = document.getElementById('divPausado');

// Elementos do Aviso (O que estava faltando!)
const cardAviso       = document.getElementById('cardAviso');
const msgAvisoTitulo  = document.getElementById('msgAvisoTitulo');
const msgAvisoDetalhe = document.getElementById('msgAvisoDetalhe');

// ==========================================
// 2. O CÉREBRO (Evento de Matrícula)
// ==========================================
txtMatricula.addEventListener('blur', async function() {
    
    const matriculaValor = txtMatricula.value;
    // Captura o local onde vamos escrever o nome (criamos no HTML agora a pouco)
    const lblNome = document.getElementById('lblNomeFuncionario'); 
    
    if (!matriculaValor) {
        lblNome.innerText = ""; // Limpa se apagar o numero
        return; 
    }x

    // Feedback visual que está pensando
    painelDados.classList.add('opacity-50');
    lblNome.innerText = "🔍 Buscando colaborador...";
    lblNome.className = "text-center text-gray-500 font-bold mt-2";

    // --- NOVIDADE: BUSCA NO CADASTRO DE FUNCIONÁRIOS ---
    const { data: funcData, error: funcError } = await client
        .from('Funcionarios') // <--- Vai na tabela nova
        .select('*')
        .eq('matricula', matriculaValor)
        .single(); // <--- O .single() é importante para trazer 1 só

    // Se deu erro ou não achou ninguém
    if (funcError || !funcData) {
        console.error("Erro Funcionario:", funcError);
        
        // Avisa na tela em Vermelho
        lblNome.innerText = "❌ Funcionário não encontrado!";
        lblNome.className = "text-center text-red-600 font-bold mt-2";
        
        painelDados.classList.remove('opacity-50');
        return; // <--- O CÓDIGO PARA AQUI. Não deixa prosseguir.
    }

    // SE ACHOU: Escreve o nome Azul e continua
    lblNome.innerText = `👤 ${funcData.nome} - ${funcData.funcao}`;
    lblNome.className = "text-center text-blue-600 font-bold mt-2";

    // --- CONTINUAÇÃO NORMAL (Busca Status na SistemaOS) ---
    const { data, error } = await client
        .from('SistemaOS') 
        .select('*')
        .eq('matricula', matriculaValor)
        .order('created_at', { ascending: false }) 
        .limit(1);

    painelDados.classList.remove('opacity-50');

    if (error) {
        console.error("ERRO SISTEMA:", error);
        return;
    }

    // Decisão de Status (Igual já estava)
    if (data.length === 0) {
        ativarModoLivre();
    } else {
        const ultimoRegistro = data[0];
        const status = Number(ultimoRegistro.status_cod);

        if (status === 1 || status === 4) {
            ativarModoTrabalhando(ultimoRegistro);
        } else if (status === 2 || status === 3 || status === 6) {
            ativarModoPausado(ultimoRegistro);
        } else if (status === 7) {
            ativarModoLivre();

            txtOS.value = ultimoRegistro.os;
            cboTarefa.value = ultimoRegistro.tarefa;

            mostrarAviso("Bom Dia, Boa Tarde, Boa Noite", `Recuperamos a O.S. ${ultimoRegistro.os} de ontem. Clique em INICIAR para continuar.`);
        }
      else {
            ativarModoLivre(); // Limpa tudo para nova O.S.
        }
    }
});
// ==========================================
// 3. FUNÇÕES DE TELA (Aqui estava o erro!)
// ==========================================

// Função que mostra o aviso amarelo
function mostrarAviso(titulo, texto) {
    if(cardAviso) {
        cardAviso.classList.remove('hidden');
        msgAvisoTitulo.innerText = titulo;
        msgAvisoDetalhe.innerText = texto;
    } else {
        console.error("Erro: Elemento cardAviso não encontrado no HTML");
    }
}

function ativarModoLivre() {
    if(cardAviso) cardAviso.classList.add('hidden');
    painelDados.disabled = false;
    txtOS.value = "";
    cboTarefa.value = "";
    
    divInicio.classList.remove('hidden');
    divTrabalhando.classList.add('hidden');
    divPausado.classList.add('hidden');
}

function ativarModoTrabalhando(registro) {
    mostrarAviso("O.S Aberta", `Você está trabalhando na O.S. ${registro.os}`); // Essa linha que dava erro
    
    painelDados.disabled = true;
    txtOS.value = registro.os;
    cboTarefa.value = registro.tarefa;

    divInicio.classList.add('hidden');
    divTrabalhando.classList.remove('hidden');
    divPausado.classList.add('hidden');
}

function ativarModoPausado(registro) {
    mostrarAviso("TAREFA PAUSADA", "Clique em RETORNAR para continuar.");
    
    painelDados.disabled = true;
    txtOS.value = registro.os;
    cboTarefa.value = registro.tarefa;

    divInicio.classList.add('hidden');
    divTrabalhando.classList.add('hidden');
    divPausado.classList.remove('hidden');
}



// ==========================================
// 4. LÓGICA DE ENVIO (COM MODAL BONITO)
// ==========================================

// Função 1: O "Porteiro" (Verifica e Abre o Modal)
function definirAcao(codigoStatus) {
    // Validação Básica Primeiro (Para não abrir modal se estiver vazio)
    const matricula = txtMatricula.value.trim();
    const os = txtOS.value.trim();
    const tarefa = cboTarefa.value;

    if (!matricula || !os || !tarefa) {
        mostrarAviso("⚠️ CAMPOS OBRIGATÓRIOS", "Preencha a Matrícula, O.S. e Tarefa.");
        if(!os) txtOS.classList.add('border-red-500');
        if(!tarefa) cboTarefa.classList.add('border-red-500');
        return; 
    }
    
    // Limpa bordas de erro
    txtOS.classList.remove('border-red-500');
    cboTarefa.classList.remove('border-red-500');

    // --- DECISÃO DO MODAL ---
    // Se for 5 (Finalizar) ou 7 (Fim Dia), abre o Modal Bonito
    if (codigoStatus === 5 || codigoStatus === 7) {
        
        // 1. Guarda o status na variável global para usar depois
        statusPendente = codigoStatus; 

        // 2. Configura o texto do Modal
        const titulo = document.getElementById('modalTitulo');
        const msg = document.getElementById('modalMensagem');
        
        if (codigoStatus === 5) {
            titulo.innerText = "Finalizar O.S.?";
            msg.innerText = `Você está encerrando a O.S. ${os}. O apontamento será fechado.`;
        } else {
            titulo.innerText = "Encerrar Expediente?";
            msg.innerText = "Isso vai parar todos os apontamentos e encerrar seu dia.";
        }

        // 3. Mostra o Modal
        document.getElementById('modalConfirmacao').classList.remove('hidden');
    
    } else {
        // Se for Início, Pausa, Intervalo... Salva direto!
        executarSalvamento(codigoStatus);
    }
}

// Função 2: Fecha o Modal (Botão Cancelar ou X)
function fecharModal() {
    document.getElementById('modalConfirmacao').classList.add('hidden');
    statusPendente = null; // Limpa a gaveta
}

// Função 3: O Botão "Confirmar" do Modal chama essa aqui
function confirmarEnvio() {
    if (statusPendente !== null) {
        executarSalvamento(statusPendente); // Salva de verdade
        fecharModal(); // Fecha a janela
    }
}

// Função 4: Onde a mágica do banco acontece (O código antigo veio pra cá)
async function executarSalvamento(codigoStatus) {
    // Recupera valores novamente
    const matricula = txtMatricula.value.trim();
    let osRaw = txtOS.value.trim();
    let os = osRaw ? osRaw.padStart(6, '0') : ""; 
    const tarefa = cboTarefa.value;

    // BLOQUEIO VISUAL
    const body = document.body;
    body.style.cursor = 'wait';
    painelDados.disabled = true; 
    mostrarAviso("⏳ SALVANDO...", "Enviando dados...");

    // ENVIO SUPABASE
    const { error } = await client
        .from('SistemaOS')
        .insert([{
            matricula: matricula,
            os: os,
            tarefa: tarefa,
            status_cod: codigoStatus,
            obs: "Web"
        }]);

    // RETORNO
    body.style.cursor = 'default'; 
    painelDados.disabled = false; 

    if (error) {
        console.error("Erro:", error);
        mostrarAviso("❌ ERRO", "Falha ao salvar. Tente novamente.");
    } else {
        mostrarAviso("✅ SUCESSO!", `Registro gravado.`);
        
        // Limpa tudo
        txtMatricula.value = "";
        document.getElementById('lblNomeFuncionario').innerText = "";
        ativarModoLivre();
        carregarLista();

        setTimeout(() => {
            if(cardAviso.innerText.includes("SUCESSO")) {
                cardAviso.classList.add('hidden');
            }
        }, 3000);
    }
}
// ==========================================
// 5. CARREGAR LISTA (Com Nome do Funcionário)
// ==========================================
async function carregarLista() {
    const tbody = document.getElementById('listaApontamentos');

    // 1. Busca o histórico (Apontamentos)
    const { data } = await client
        .from('SistemaOS')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5);

    if (data) {
        tbody.innerHTML = ""; // Limpa a tabela
        
        // Configurações de Status e Cores
        const nomesStatus = { 1: "Início", 2: "Peças", 3: "Intervalo", 4: "Retorno", 5: "Finalizado", 6: "Pausa", 7: "Fim Expediente" };
        const coresStatus = { 
            1: "bg-green-100 text-green-800", 2: "bg-yellow-100 text-yellow-800", 
            3: "bg-orange-100 text-orange-800", 4: "bg-blue-100 text-blue-800", 
            5: "bg-blue-900 text-white", 6: "bg-yellow-100 text-yellow-800", 7: "bg-red-100 text-red-800" 
        };

        // 2. Loop Inteligente (Permite buscar o nome um por um)
        for (const reg of data) {
            
            // --- BUSCA O NOME NA TABELA DE FUNCIONÁRIOS ---
            let nomeColaborador = "---"; // Padrão se não achar
            
            const { data: funcData } = await client
                .from('Funcionarios')
                .select('nome')
                .eq('matricula', reg.matricula)
                .single();

            if (funcData) {
                // Pega só o primeiro nome para não ocupar muito espaço
                nomeColaborador = funcData.nome.split(' ')[0]; 
            }

            // --- FORMATAÇÃO VISUAL ---
            const dataObj = new Date(reg.created_at);
            const dataFormatada = dataObj.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
            const horaFormatada = dataObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            
            const nomeBonito = nomesStatus[reg.status_cod] || reg.status_cod;
            const corBonita = coresStatus[reg.status_cod] || "bg-gray-100 text-gray-800";

            // Cria a linha HTML
            const linha = `
                <tr class="border-b hover:bg-gray-50 transition">
                    <td class="px-4 py-3">
                        <div class="font-bold text-gray-700 text-xs text-center">${dataFormatada}</div>
                        <div class="font-bold text-blue-600 text-lg text-center">${horaFormatada}</div>
                    </td>
                    
                    <td class="px-4 py-3 text-gray-600 font-bold text-center">${reg.matricula}</td>
                    
                    <td class="px-4 py-3 text-gray-800 font-medium truncate max-w-[150px] text-center">
                        ${nomeColaborador}
                    </td>
                    
                    <td class="px-4 py-3 font-mono text-sm text-gray-500 uppercase text-center">${reg.os}</td>
                    
                    <td class="px-4 py-3">
                        <span class="${corBonita} text-xs font-bold px-2 py-1 rounded border shadow-sm block text-center">
                            ${nomeBonito}
                        </span>
                    </td>
                </tr>
            `;
            tbody.innerHTML += linha;
        }
    }
}

// Inicia
carregarLista();