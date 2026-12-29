// Repetição com espera exponencial e jitter.
//
// Três decisões separadas:
// 1. O erro merece nova tentativa? (408, 429 e 5xx sim; outro 4xx não)
// 2. Quanto esperar? base dobrando a cada tentativa, com teto.
// 3. Como espalhar os clientes? jitter, para 100 clientes que falharam
//    juntos não voltarem juntos no mesmo segundo.

export function geradorComSemente(semente = 42) {
  // mulberry32: aleatório determinístico para teste e demonstração.
  let estado = semente >>> 0;
  return function aleatorio() {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mereceNovaTentativa(erro) {
  if (!erro) return false;
  if (erro.permanente === true) return false;
  const status = erro.status ?? erro.statusCode;
  if (typeof status === "number") {
    return status === 408 || status === 429 || status >= 500;
  }
  // Sem status, tratamos como falha de rede ou tempo esgotado: vale repetir.
  return true;
}

export function calcularEspera(tentativa, opcoes = {}) {
  const {
    baseMs = 200,
    tetoMs = 10000,
    jitter = "total",
    aleatorio = Math.random,
    retryAfterMs = null,
  } = opcoes;
  if (!Number.isInteger(tentativa) || tentativa < 1) {
    throw new Error("tentativa precisa ser um inteiro a partir de 1");
  }
  if (baseMs <= 0 || tetoMs <= 0) throw new Error("base e teto precisam ser positivos");
  const exponencial = Math.min(tetoMs, baseMs * 2 ** (tentativa - 1));
  let espera;
  if (jitter === "nenhum") espera = exponencial;
  else if (jitter === "igual") espera = exponencial / 2 + aleatorio() * (exponencial / 2);
  else if (jitter === "total") espera = aleatorio() * exponencial;
  else throw new Error(`jitter desconhecido: ${jitter}`);
  // O servidor pediu um prazo (Retry-After): nunca voltar antes dele.
  if (typeof retryAfterMs === "number" && retryAfterMs > espera) espera = retryAfterMs;
  return Math.round(espera);
}

export async function executarComRetry(operacao, opcoes = {}) {
  const {
    maxTentativas = 4,
    dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    aoFalhar = null,
    ...esperaOpcoes
  } = opcoes;
  if (!Number.isInteger(maxTentativas) || maxTentativas < 1) {
    throw new Error("maxTentativas precisa ser um inteiro a partir de 1");
  }
  const esperas = [];
  let ultimoErro = null;
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa += 1) {
    try {
      const resultado = await operacao(tentativa);
      return { resultado, tentativas: tentativa, esperas };
    } catch (erro) {
      ultimoErro = erro;
      const ultima = tentativa === maxTentativas;
      if (ultima || !mereceNovaTentativa(erro)) {
        erro.tentativas = tentativa;
        erro.esperas = esperas;
        throw erro;
      }
      const espera = calcularEspera(tentativa, {
        ...esperaOpcoes,
        retryAfterMs: erro.retryAfterMs ?? esperaOpcoes.retryAfterMs ?? null,
      });
      esperas.push(espera);
      if (aoFalhar) aoFalhar({ tentativa, erro, esperaMs: espera });
      await dormir(espera);
    }
  }
  throw ultimoErro;
}

// Simula muitos clientes que falharam no mesmo instante e vão repetir.
// Sem jitter, todos voltam no mesmo segundo. Com jitter total, a volta
// se espalha pela janela inteira e o pico por segundo cai.
export function simularRajada(opcoes = {}) {
  const { clientes = 100, baseMs = 1000, jitter = "total", semente = 42 } = opcoes;
  const aleatorio = geradorComSemente(semente);
  const porSegundo = new Map();
  for (let i = 0; i < clientes; i += 1) {
    const espera = calcularEspera(1, { baseMs, tetoMs: baseMs, jitter, aleatorio });
    const segundo = Math.floor(espera / 1000);
    porSegundo.set(segundo, (porSegundo.get(segundo) ?? 0) + 1);
  }
  const distribuicao = [...porSegundo.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([segundo, quantidade]) => ({ segundo, quantidade }));
  const pico = distribuicao.reduce((maior, item) => Math.max(maior, item.quantidade), 0);
  return { clientes, jitter, distribuicao, pico };
}
