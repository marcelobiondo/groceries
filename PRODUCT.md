# Groceries — MVP
**Proposta:** a lista de compras que funciona sem complicação. Criar listas, adicionar itens e quantidades, marcar o que está no carrinho e concluir.
- Uma lista possui participantes e compras. A compra ativa é única, compartilhada e atualiza item por item.
- Recorrência sob demanda: ao finalizar, a lista guarda o registro; o próximo ciclo começa com itens comprados selecionados pelo usuário. O novo ciclo continua sob demanda; lembretes de revisão são opt-in.
- Compartilhamento por e-mail verificado: dono concede/revoga acesso e compartilha o link. Não envia e-mail automaticamente. O convidado precisa ser autorizado pela política Access.
- Histórico de compras concluídas é somente leitura; itens não comprados permanecem visíveis no histórico.
- Dono pode editar/excluir a lista e gerenciar membros; participantes podem editar itens, marcar e finalizar.
- Quantidades fracionárias, unidades usuais, progresso, temas claro/escuro, PWA.
- Sincronização por polling a cada 5s em primeiro plano. Não é modo offline de compras. Uma lista pode ser usada por mais de dois usuários.
- Avisos push opt-in para adições em listas compartilhadas: agrupar por autor e lista após 2 minutos de pausa (máximo 5 minutos), exibir nomes até 3 itens, resumir 4 ou mais pela quantidade e abrir a lista ao tocar.
