// Mesma lógica de src/retry.js, adaptada para a demonstração no navegador.

function geradorComSemente(semente) {
  let estado = semente >>> 0;
  return function aleatorio() {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function calcularEspera(tentativa, baseMs, tetoMs, jitter, aleatorio) {
  const exponencial = Math.min(tetoMs, baseMs * 2 ** (tentativa - 1));
  if (jitter === "nenhum") return exponencial;
  if (jitter === "igual") return Math.round(exponencial / 2 + aleatorio() * (exponencial / 2));
  return Math.round(aleatorio() * exponencial);
}

const log = document.getElementById("log");
const barras = document.getElementById("barras");
const resumo = document.getElementById("resumo");

function linha(classe, texto) {
  const div = document.createElement("div");
  div.className = `linha-log ${classe}`;
  const ponto = document.createElement("span");
  ponto.className = "ponto";
  div.append(ponto, document.createTextNode(texto));
  log.append(div);
}

function limpar() {
  log.replaceChildren();
  barras.replaceChildren();
  resumo.textContent = "";
}

document.getElementById("simular").addEventListener("click", () => {
  limpar();
  const baseMs = Math.max(50, Number(document.getElementById("base").value) || 200);
  const tetoMs = Math.max(200, Number(document.getElementById("teto").value) || 5000);
  const jitter = document.getElementById("jitter").value;
  const volta = Number(document.getElementById("volta").value);
  const aleatorio = geradorComSemente(42);
  const maxTentativas = 5;
  let esperaTotal = 0;
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa += 1) {
    if (volta !== 0 && tentativa === volta) {
      linha("ok", `Tentativa ${tentativa}: serviço respondeu. Total esperado: ${esperaTotal} ms.`);
      resumo.innerHTML = `Sucesso na tentativa <strong>${tentativa}</strong>, depois de <strong>${esperaTotal} ms</strong> de espera somada.`;
      return;
    }
    if (tentativa === maxTentativas) {
      linha("bloqueada", `Tentativa ${tentativa}: falhou de novo e as tentativas acabaram. O erro sobe para quem chamou.`);
      resumo.innerHTML = `Tentativas esgotadas depois de <strong>${esperaTotal} ms</strong> de espera. Repetição tem limite, senão vira espera infinita.`;
      return;
    }
    const espera = calcularEspera(tentativa, baseMs, tetoMs, jitter, aleatorio);
    esperaTotal += espera;
    linha("bloqueada", `Tentativa ${tentativa}: erro 503, serviço indisponível. Próxima tentativa em ${espera} ms.`);
  }
});

document.getElementById("rajada").addEventListener("click", () => {
  limpar();
  const jitter = document.getElementById("jitter").value;
  const clientes = 100;
  const janelaMs = 4000;
  const aleatorio = geradorComSemente(42);
  const porSegundo = new Map();
  for (let i = 0; i < clientes; i += 1) {
    const espera = calcularEspera(1, janelaMs, janelaMs, jitter, aleatorio);
    const segundo = Math.floor(espera / 1000);
    porSegundo.set(segundo, (porSegundo.get(segundo) ?? 0) + 1);
  }
  const distribuicao = [...porSegundo.entries()].sort((a, b) => a[0] - b[0]);
  const pico = Math.max(...distribuicao.map(([, quantidade]) => quantidade));
  for (const [segundo, quantidade] of distribuicao) {
    const linhaBarra = document.createElement("div");
    linhaBarra.className = "barra-linha";
    const rotulo = document.createElement("span");
    rotulo.textContent = `Voltam no segundo ${segundo}`;
    const barra = document.createElement("div");
    barra.className = "barra";
    const preenchimento = document.createElement("div");
    preenchimento.style.width = `${quantidade}%`;
    barra.append(preenchimento);
    const valor = document.createElement("span");
    valor.textContent = `${quantidade} clientes`;
    linhaBarra.append(rotulo, barra, valor);
    barras.append(linhaBarra);
  }
  resumo.innerHTML = jitter === "nenhum"
    ? `Sem jitter, os <strong>100 clientes</strong> voltam no mesmo segundo. É a segunda queda, causada pela própria repetição.`
    : `Com jitter, o pico cai para <strong>${pico} clientes</strong> no segundo mais cheio, em vez de 100 de uma vez.`;
});
