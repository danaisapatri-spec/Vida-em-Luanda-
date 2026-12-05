// ============================================================================
// 1. CONFIGURAÇÃO PRINCIPAL DO JOGO (NOME E MOEDA NO TOPO)
// ============================================================================
const NOME_DO_JOGO = "Vida em Luanda";
const NOME_MOEDA = "Bandacoin";
const CHAVE_SECRETA = "segredo_oficial_vida_em_luanda_2026";
const PORTA = 3000;

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());

// ============================================================================
// 2. BASE DE DADOS EM MEMÓRIA & ESTRUTURA DO JOGADOR
// ============================================================================
let jogadores = [];
let jogadoresOnline = {};
let feedBandaGram = [
  { autor: "Weza_Luanda", bairro: "Ilha de Luanda", texto: "Fim de tarde na Ilha a faturar com a minha empresa!", likes: 24 }
];
let chatBandaZap = [
  { autor: "Mauro_Kilamba", texto: "Alguém a vender casa no Kilamba? Tenho 40.000 Bandacoins!" }
];

function formatarMoeda(valor) {
  return `${Number(valor).toLocaleString('pt-AO')} ${valor === 1 ? NOME_MOEDA : NOME_MOEDA + 's'}`;
}

// ============================================================================
// 3. AUTENTICAÇÃO E MIDDLEWARE DE SEGURANÇA (ANTI-BATOTA)
// ============================================================================
function verificarSeguranca(req, res, next) {
  const auth = req.headers['authorization'];
  const token = auth && auth.split(' ')[1];
  if (!token) return res.status(403).json({ erro: "Acesso negado. Faz login primeiro." });

  jwt.verify(token, CHAVE_SECRETA, (err, decoded) => {
    if (err) return res.status(401).json({ erro: "Sessão expirada ou inválida." });
    req.jogadorId = decoded.id;
    next();
  });
}

app.post('/registar', async (req, res) => {
  const { nome, email, senha } = req.body;
  if (!nome || !email || !senha) return res.status(400).json({ erro: "Preenche todos os campos." });
  if (jogadores.some(u => u.email === email)) return res.status(400).json({ erro: "Este email já existe." });

  const senhaEncriptada = await bcrypt.hash(senha, 10);
  const novoJogador = {
    id: `user_${Date.now()}`,
    nome,
    email,
    senha: senhaEncriptada,
    carteira: 5000,
    banco: 10000,
    extrato: [`Conta aberta no ${NOME_DO_JOGO} com 10.000 ${NOME_MOEDA}s.`],
    bairroAtual: "Talatona",
    posX: 180,
    posY: 260,
    status: { fome: 90, energia: 85, higiene: 95, felicidade: 100 },
    visual: {
      pele: "#8d5524",
      cabelo: "curto",
      corCabelo: "#111111",
      corRoupa1: "#e55039",
      corRoupa2: "#1e3799",
      corCalcado: "#ffffff"
    },
    estadoCivil: "Solteiro(a)",
    parceiroId: null,
    parceiroNome: null,
    seguindo: [],
    seguidores: [],
    amigos: [],
    pedidosPendentes: [],
    empresas: [],
    filhos: [
      {
        id: `filho_${Date.now()}`,
        nome: `${nome} Jr.`,
        dataNascimento: Date.now() - (30 * 24 * 60 * 60 * 1000),
        mesesSimulados: 1,
        status: { fome: 85, higiene: 90, energia: 80, felicidade: 95 },
        visual: {
          pele: "#8d5524",
          olhos: "#1e1e1e",
          cabelo: "curto",
          corCabelo: "#1a1a1a",
          acessorio: "nenhum",
          modeloRoupa: "macacao",
          corRoupa1: "#ff9f1a",
          corRoupa2: "#ffffff"
        }
      }
    ]
  };

  jogadores.push(novoJogador);
  const token = jwt.sign({ id: novoJogador.id, nome: novoJogador.nome }, CHAVE_SECRETA, { expiresIn: '24h' });
  res.json({ mensagem: `Bem-vindo ao ${NOME_DO_JOGO}!`, token, jogador: novoJogador });
});

app.post('/login', async (req, res) => {
  const { email, senha } = req.body;
  const jogador = jogadores.find(u => u.email === email);
  if (!jogador || !(await bcrypt.compare(senha, jogador.senha))) {
    return res.status(401).json({ erro: "Email ou palavra-passe incorretos." });
  }
  const token = jwt.sign({ id: jogador.id, nome: jogador.nome }, CHAVE_SECRETA, { expiresIn: '24h' });
  res.json({ mensagem: `Bem-vindo de volta ao ${NOME_DO_JOGO}!`, token, jogador });
});

// ============================================================================
// 4. ECONOMIA: TRABALHO, BANCO (BANDAPAY), TRANSFERÊNCIAS E EMPRESAS
// ============================================================================
app.post('/economia/trabalhar', verificarSeguranca, (req, res) => {
  const jogador = jogadores.find(u => u.id === req.jogadorId);
  if (jogador.status.energia < 15) return res.status(400).json({ erro: "Energia insuficiente! Descansa primeiro." });

  jogador.status.energia -= 15;
  jogador.carteira += 1500;
  res.json({
    mensagem: `Trabalhaste e ganhaste ${formatarMoeda(1500)}!`,
    carteira: jogador.carteira,
    energia: jogador.status.energia
  });
});

app.post('/banco/movimentar', verificarSeguranca, (req, res) => {
  const { tipo, valor } = req.body;
  const quantia = Math.floor(Number(valor));
  if (!quantia || quantia <= 0) return res.status(400).json({ erro: "Valor inválido." });

  const jogador = jogadores.find(u => u.id === req.jogadorId);
  if (tipo === "depositar") {
    if (jogador.carteira < quantia) return res.status(400).json({ erro: "Saldo insuficiente na carteira." });
    jogador.carteira -= quantia;
    jogador.banco += quantia;
  } else {
    if (jogador.banco < quantia) return res.status(400).json({ erro: "Saldo insuficiente no banco." });
    jogador.banco -= quantia;
    jogador.carteira += quantia;
  }
  res.json({ mensagem: "Operação concluída!", carteira: jogador.carteira, banco: jogador.banco });
});

app.post('/banco/transferir', verificarSeguranca, (req, res) => {
  const { nomeDestinatario, valor } = req.body;
  const quantia = Math.floor(Number(valor));
  const remetente = jogadores.find(u => u.id === req.jogadorId);
  const destino = jogadores.find(u => u.nome.toLowerCase() === String(nomeDestinatario).toLowerCase());

  if (!destino) return res.status(404).json({ erro: "Morador não encontrado." });
  if (remetente.id === destino.id) return res.status(400).json({ erro: "Não podes transferir para ti mesmo." });
  if (remetente.banco < quantia || quantia <= 0) return res.status(400).json({ erro: "Saldo bancário insuficiente." });

  const taxa = Math.floor(quantia * 0.02);
  const liquido = quantia - taxa;
  remetente.banco -= quantia;
  destino.banco += liquido;

  res.json({
    mensagem: `Enviaste ${formatarMoeda(liquido)} para ${destino.nome} (Taxa 2%: ${taxa}).`,
    banco: remetente.banco
  });
});

app.post('/empresa/abrir', verificarSeguranca, (req, res) => {
  const { nomeEmpresa, tipo } = req.body;
  const jogador = jogadores.find(u => u.id === req.jogadorId);
  if (jogador.banco < 8000) return res.status(400).json({ erro: `Precisas de ${formatarMoeda(8000)} no banco.` });

  jogador.banco -= 8000;
  const empresa = {
    id: `emp_${Date.now()}`,
    nome: nomeEmpresa || "Negócio da Banda",
    tipo: tipo || "Comércio",
    nivel: 1,
    ultimaRecolha: Date.now()
  };
  jogador.empresas.push(empresa);
  res.json({ mensagem: `Empresa '${empresa.nome}' aberta!`, banco: jogador.banco, empresas: jogador.empresas });
});

app.post('/empresa/sacar', verificarSeguranca, (req, res) => {
  const { idEmpresa } = req.body;
  const jogador = jogadores.find(u => u.id === req.jogadorId);
  const empresa = jogador.empresas.find(e => e.id === idEmpresa);
  if (!empresa) return res.status(404).json({ erro: "Empresa não encontrada." });

  const lucroBruto = 1000 * empresa.nivel;
  const imposto = Math.floor(lucroBruto * 0.10);
  const lucroLiquido = lucroBruto - imposto;

  empresa.ultimaRecolha = Date.now();
  jogador.banco += lucroLiquido;

  res.json({
    mensagem: `Recolheste ${formatarMoeda(lucroLiquido)} da empresa (Imposto 10%: ${imposto}).`,
    banco: jogador.banco
  });
});

// ============================================================================
// 5. SISTEMA SOCIAL (SEGUIR, AMIZADE, NAMORO, CASAMENTO E ROMPER)
// ============================================================================
app.post('/social/acao', verificarSeguranca, (req, res) => {
  const { nomeAlvo, acao } = req.body;
  const eu = jogadores.find(u => u.id === req.jogadorId);
  const alvo = jogadores.find(u => u.nome.toLowerCase() === String(nomeAlvo).toLowerCase());

  if (!alvo || alvo.id === eu.id) return res.status(404).json({ erro: "Morador inválido ou não encontrado." });

  if (acao === "seguir") {
    if (eu.seguindo.includes(alvo.id)) {
      eu.seguindo = eu.seguindo.filter(id => id !== alvo.id);
      return res.json({ mensagem: `Deixaste de seguir ${alvo.nome}.` });
    }
    eu.seguindo.push(alvo.id);
    return res.json({ mensagem: `Agora estás a seguir ${alvo.nome}!` });
  }

  if (acao === "amizade") {
    if (!eu.amigos.includes(alvo.id)) eu.amigos.push(alvo.id);
    if (!alvo.amigos.includes(eu.id)) alvo.amigos.push(eu.id);
    return res.json({ mensagem: `Tu e ${alvo.nome} agora são amigos na Banda!` });
  }

  if (acao === "tirar_amizade") {
    eu.amigos = eu.amigos.filter(id => id !== alvo.id);
    alvo.amigos = alvo.amigos.filter(id => id !== eu.id);
    return res.json({ mensagem: `Amizade com ${alvo.nome} removida.` });
  }

  if (acao === "namorar") {
    eu.estadoCivil = "A namorar";
    eu.parceiroId = alvo.id;
    eu.parceiroNome = alvo.nome;
    alvo.estadoCivil = "A namorar";
    alvo.parceiroId = eu.id;
    alvo.parceiroNome = eu.nome;
    return res.json({ mensagem: `Começaste a namorar com ${alvo.nome}!` });
  }

  if (acao === "casar") {
    if (eu.carteira < 5000) return res.status(400).json({ erro: `Precisas de ${formatarMoeda(5000)} na carteira para casar.` });
    eu.carteira -= 5000;
    eu.estadoCivil = "Casado(a)";
    alvo.estadoCivil = "Casado(a)";
