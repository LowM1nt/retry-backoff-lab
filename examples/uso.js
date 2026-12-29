import { executarComRetry, geradorComSemente, simularRajada } from "../src/retry.js";

// Serviço fictício: fora do ar nas duas primeiras chamadas, volta na terceira.
let chamadas = 0;
const { resultado, tentativas, esperas } = await executarComRetry(
  async () => {
    chamadas += 1;
    if (chamadas < 3) {
      throw Object.assign(new Error("serviço indisponível"), { status: 503 });
    }
    return "preço atualizado";
  },
  {
    baseMs: 200,
    tetoMs: 5000,
    jitter: "total",
    aleatorio: geradorComSemente(42),
    dormir: async () => {}, // no exemplo não esperamos de verdade
    aoFalhar: ({ tentativa, esperaMs }) =>
      console.log(`tentativa ${tentativa} falhou, próxima em ${esperaMs} ms`),
  },
);
console.log(`resultado: ${resultado} em ${tentativas} tentativas, esperas: ${esperas.join(", ")} ms`);

// Cem clientes falhando juntos: sem jitter voltam juntos, com jitter se espalham.
const sem = simularRajada({ clientes: 100, baseMs: 4000, jitter: "nenhum" });
const com = simularRajada({ clientes: 100, baseMs: 4000, jitter: "total", semente: 42 });
console.log(`pico de voltas por segundo sem jitter: ${sem.pico} clientes`);
console.log(`pico de voltas por segundo com jitter total: ${com.pico} clientes`);
