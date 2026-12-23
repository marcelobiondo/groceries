# Groceries — Design system
Base: @carbon/react, temas Gray 100 (padrão) e Gray 10. Padrões, tokens CSS e forma dos componentes reaproveitados do Workout; identidade própria verde e marca de carrinho. Sem duplicação dos tokens Carbon.
- Mobile-first: navegação inferior, ações principais de pelo menos 44px, safe areas; desktop com topbar, cards em três colunas e detalhe em duas.
- Prioridade: adicionar item e marcar carrinho. Itens comprados ficam em seção separada com texto riscado e informação de quantidade, não apenas cor.
- Ações destrutivas da lista exigem confirmação; compras finalizadas são somente leitura. Erros visíveis e controles de mutação bloqueados durante persistência.
- Padrões em src/design-system/patterns.tsx; catálogo em Storybook. Tokens e forma em styles.
- Modais: centralizar na área visível (VisualViewport + safe areas), preservar título e fechamento, rolar apenas o conteúdo e manter 16px nos campos para evitar zoom automático no iOS.
- Abertura: marca antes do carregamento do React, sequência com animação de ícone e palavra, duração mínima de 1,4s baseada no Workout, transição para o conteúdo e preferência de movimento reduzido respeitada.
- Ordenação manual: alça de arraste Carbon Draggable (44px) nos itens a comprar, com toque, mouse ou setas do teclado. O item acompanha o dedo, os demais abrem espaço e a ordem é persistida após soltar. Itens no carrinho ficam separados e conservam a posição ao desmarcar.
- O resumo precede os itens e o histórico. A ação de finalizar tem um único elemento: fica no card enquanto visível e passa para o rodapé depois da rolagem, mantendo espaço reservado para evitar saltos. Nova compra permanece no resumo.
- Recorrência: revisão por intervalo (7, 14, 21 dias ou mês de calendário), a partir da última compra concluída, no fuso de São Paulo. Lembrete na home a partir de três dias antes, inclusive vencidos; não aparece enquanto uma compra estiver ativa. Compras sem conclusão ainda não têm data de revisão.
- Total da compra opcional, em BRL; armazenado como centavos inteiros sem alterar compras anteriores. O valor aparece no resumo e nos registros do histórico e é compartilhado com os participantes.

- Notificações: nas preferências, use o Toggle Carbon com estados desligado/ligado, indisponível, permissão bloqueada, carregamento e erro. O botão de teste aparece quando o dispositivo está inscrito. A permissão é solicitada só ao ativar, nunca ao abrir o app.
