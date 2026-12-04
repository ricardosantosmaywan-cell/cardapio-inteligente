# Documentação do cliente

Para entregar a um cliente novo e para guiar a criação da loja. A mesma lista aparece no `/admin`, no botão **"Dados a pedir ao cliente"** (em "Nova loja", em "Loja criada" e na ficha), já ajustada ao plano e ao país. A origem do botão é `src/lib/dados-cliente.ts`: ao mudar um, mudar o outro.

## Lista para enviar ao cliente (Portugal, todos os planos)

Copiar o bloco e colar no WhatsApp.

```text
*Dados para criar o seu cardápio digital*

*1. A loja*
☐ Nome da loja (como o cliente vai ver)
☐ Morada
☐ Número de WhatsApp que vai receber os pedidos
☐ E-mail do responsável (para aceder ao painel)
☐ Nome e telefone do responsável

*2. Imagem*
☐ Logótipo
☐ Foto de capa (fachada, sala ou um prato)
☐ Cor principal da marca

*3. Horário*
☐ Horário de cada dia da semana, com pausas e dia de folga

*4. Entrega e recolha*
☐ Faz entrega ao domicílio? Faz recolha no local?
☐ Tempo estimado de entrega e de recolha (mínimo e máximo)
☐ Taxa de entrega (ou se é grátis)
☐ Pedido mínimo
☐ Zona onde entrega

*5. Menu*
☐ Categorias (ex.: Lanches, Porções, Bebidas)
☐ Para cada produto: nome, descrição e preço
☐ Foto de cada produto
☐ Opções e extras, com preço (ex.: tamanho, ponto da carne, molhos)
☐ Quantas opções o cliente pode ou tem de escolher
☐ Alergénios de cada produto
☐ Produtos em destaque ou em promoção

*6. Dados legais (privacidade e termos)*
☐ Nome legal (pessoa ou empresa)
☐ NIF
☐ E-mail para assuntos de privacidade

*7. Pedido à mesa*
☐ Número de mesas
☐ Quantos funcionários vão atender
☐ Usa ecrã na cozinha?

Pode enviar o menu como o tiver (PDF, foto ou documento). As fotos devem ser enviadas como ficheiro, para não perderem qualidade. Não envie palavras-passe.
```

## Passos da venda (uso interno, não enviar)

1. Mostrar a demo no telemóvel do cliente.
2. Criar a loja no `/admin` real, com o e-mail do dono. A senha temporária só aparece uma vez.
3. Preencher o perfil e os primeiros produtos no painel do dono, de preferência em conjunto.
4. Fazer um pedido de teste e confirmar que chega ao WhatsApp certo.
5. Ensinar: mudar preços, esconder um produto esgotado, oferta do dia, "Fechar agora". Entregar link, QR e cartaz.
6. Acompanhar ao fim de 2 ou 3 dias e combinar o pagamento antes de acabarem os 30 dias grátis.

Pedir ao cliente que confirme por escrito os preços e os alergénios antes de divulgar o link.

## Preço da implementação (sugestão, ainda por decidir)

| Opção | O que inclui | Preço |
|---|---|---|
| Faz ele próprio | acesso e explicação de 30 minutos | grátis |
| Implementação | ficha completa, até 40 produtos, QR, cartaz e 1 hora de formação | 79 € uma vez |
| Menu grande | o mesmo, com mais de 40 produtos | 129 € uma vez |

Fotografar pratos e criar logótipo cobram-se à parte. O pagamento é por fora do sistema.
