# Groceries — Design system
Base: @carbon/react, temas Gray 100 (padrão) e Gray 10. Padrões, tokens CSS e forma dos componentes reaproveitados do Workout; identidade própria verde e marca de carrinho. Sem duplicação dos tokens Carbon.
- Mobile-first: navegação inferior, ações principais de pelo menos 44px, safe areas; desktop com topbar, cards em três colunas e detalhe em duas.
- Prioridade: adicionar item e marcar carrinho. Itens comprados ficam em seção separada com texto riscado e informação de quantidade, não apenas cor.
- Ações destrutivas da lista exigem confirmação; compras finalizadas são somente leitura. Erros visíveis e controles de mutação bloqueados durante persistência.
- Padrões em src/design-system/patterns.tsx; catálogo em Storybook. Tokens e forma em styles.
- Modais: centralizar na área visível (VisualViewport + safe areas), preservar título e fechamento, rolar apenas o conteúdo e manter 16px nos campos para evitar zoom automático no iOS.
- Abertura: marca antes do carregamento do React, sequência com animação de ícone e palavra, duração mínima de 1,4s baseada no Workout, transição para o conteúdo e preferência de movimento reduzido respeitada.
- Ordenação manual: alça de arraste Carbon Draggable (44px) nos itens a comprar, com toque, mouse ou setas do teclado. O item acompanha o dedo, os demais abrem espaço e a ordem é persistida após soltar. Itens no carrinho ficam separados e conservam a posição ao desmarcar.
