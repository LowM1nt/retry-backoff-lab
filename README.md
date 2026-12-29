# Laboratório de repetição com espera e jitter

Projeto pessoal de estudo sobre repetição de chamadas que falham: quando vale tentar de novo, quanto esperar entre as tentativas e como evitar que cem clientes voltem todos no mesmo segundo.

**Demonstração:** https://lowm1nt.github.io/retry-backoff-lab/

## O que ele faz

- Separa erro que merece nova tentativa (408, 429, erro 5xx e falha de rede) de erro permanente (outro 4xx), que não muda tentando de novo.
- Espera exponencial com teto: a base dobra a cada tentativa (200, 400, 800, 1600 milissegundos) até o limite configurado.
- Jitter em três modos: nenhum, igual (metade fixa e metade sorteada) e total (sorteio dentro da janela inteira).
- Respeita o prazo pedido pelo servidor no cabeçalho Retry-After: nunca volta antes dele, e prazo menor não encurta a espera calculada.
- Executa a operação com limite de tentativas, registrando as esperas e lançando o último erro com o histórico quando as tentativas acabam.
- Simula uma rajada de 100 clientes que falharam juntos e mede o pico de voltas por segundo com e sem jitter.
- Relógio de espera e gerador aleatório injetáveis, então os testes rodam sem esperar de verdade e com resultado determinístico.

## Como rodar

Requer Node.js 20 ou mais recente. Não há dependências para instalar.

```bash
npm test          # testes da lógica
npm run exemplo   # serviço que volta na terceira tentativa e a rajada de 100 clientes
```

A página em `web/` é a demonstração publicada no GitHub Pages. Para abrir localmente, sirva a pasta `web/` com qualquer servidor de arquivos estáticos.

## Estrutura

- `src/retry.js`: lógica pura (decisão de repetir, cálculo da espera, execução com limite e simulação de rajada).
- `tests/retry.test.js`: testes com o runner nativo do Node.
- `examples/uso.js`: exemplo executável.
- `web/`: demonstração no navegador, no padrão visual Releasy com destaque azul acinzentado.

## O que eu aprendi

Repetir sem espera transforma uma falha passageira em sobrecarga: o serviço que já estava fora recebe ainda mais chamadas. A espera exponencial resolve metade do problema, mas sem jitter todos os clientes que falharam juntos continuam voltando juntos, só que mais tarde. O sorteio dentro da janela é o que quebra essa sincronia. Também ficou claro que repetição precisa de limite e de critério: erro de validação repetido cinco vezes continua sendo erro de validação, só demora mais para aparecer.
