# Pasta da empresa

Tudo o que muda de uma empresa para outra fica aqui. Não precisa mexer em código.
Depois de alterar, reinicie a API e o painel.

## empresa.json

```json
{
  "nome": "Clínica Vida Plena",
  "nomeCurto": "Vida Plena",
  "descricao": "Pacientes, mensalidades e cobranças da Vida Plena.",
  "emailExemplo": "voce@vidaplena.com.br",
  "cores": { "principal": "#2FA36B", "escura": "#0F2A3D", "destaque": "#F08A24" },
  "origens": ["INDICAÇÃO", "INSTAGRAM", "GOOGLE", "OUTROS"],
  "motivosCancelamento": ["Mudou de cidade", "Sem condições financeiras", "Outro"]
}
```

| Campo | Onde aparece |
|---|---|
| `nome` | título da aba do navegador, texto alternativo da logo |
| `nomeCurto` | menu e login (quando não há logo), favicon gerado (inicial) |
| `descricao` | frase na tela de login |
| `emailExemplo` | exemplo no campo de e-mail do login |
| `cores.principal` | botões, links, destaques, gráfico principal |
| `cores.escura` | menu lateral, tela de login e cor dos textos. Precisa ser **bem escura** |
| `cores.destaque` | detalhes e segunda cor dos gráficos |
| `origens` | lista "Origem do cliente" no cadastro, no filtro e no Excel |
| `motivosCancelamento` | lista ao cancelar o plano de um cliente. Mantenha o item **"Outro"** (ele pede detalhes) |

Cuidados:
- cores sempre no formato `#RRGGBB`;
- o sistema escurece ou clareia os tons automaticamente para manter a leitura, então a cor do botão pode sair um pouco mais escura que a da marca;
- **não renomeie nem apague** origens ou motivos já usados: os clientes antigos guardam o texto exato. Para parar de usar um item, deixe-o no fim da lista ou combine antes como tratar os registros antigos.

## logo.svg / logo.png (opcional)

- Aparece no menu lateral e no login, **sobre o fundo escuro**: use a versão clara da logo, com fundo transparente;
- formato horizontal, até 32 px de altura e 192 px de largura na tela (SVG fica nítido em qualquer tamanho);
- sem logo, aparece um quadrado com a inicial + o `nomeCurto`.

## favicon.png / favicon.svg (opcional)

Ícone da aba do navegador (quadrado, 64×64 ou maior). Sem ele, o sistema usa a logo ou gera um com a inicial e as cores da marca.
