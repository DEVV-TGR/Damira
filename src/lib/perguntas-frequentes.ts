/**
 * As perguntas frequentes da página `/perguntas-frequentes`.
 *
 * ## De onde vem o texto
 *
 * É o da casa: a Andreia enviou-o revisto a 08/12/2026 («FAQs - Loja
 * Online.pdf», no comentário da página «Feedback Andreia #3» do Notion). Só se
 * corrigiu a forma: as quebras de linha do PDF, «das 07:00-21:00» para «das
 * 07:00 às 21:00» e a numeração dos títulos, que o índice da página já dá. Uma
 * mudança de conteúdo pede-se à casa, como nos textos legais.
 *
 * ## Porque uma página e não um chat
 *
 * A casa chegou a pedir as perguntas em formato de chat e desistiu a 03/12: um
 * chat não se indexa, e a página existe para o Google e para os assistentes que
 * respondem por ele (SEO e GEO). Por isso o texto todo está no HTML da página
 * desde o servidor, fechado ou aberto, e sai também em `FAQPage` (schema.org).
 *
 * ## Factos que vivem noutro sítio também
 *
 * ⚠️ O horário (07:00-21:00) é o do rodapé (`HORARIO_RODAPE`, em
 * `Rodape.tsx`), os 24 h do cancelamento são os das condições
 * (`src/lib/legal/condicoes.ts`, ponto 4) e os kits de 20, 40 e 70 pessoas
 * são os do catálogo. Quem mudar um deles muda o outro no mesmo PR, senão o
 * site diz duas coisas.
 *
 * Os 1,10 € por km da entrega são a primeira vez que o custo aparece no site
 * (até aqui, `pedidos.md` dizia que não ia): quem decide a taxa continua a ser
 * a gerente, em cada orçamento.
 */

export type Pergunta = {
  /** A âncora da pergunta: `/perguntas-frequentes#cancelar` abre-a. */
  id: string;
  pergunta: string;
  /** Um parágrafo por elemento. Os emails e o telefone ganham ligação sozinhos. */
  resposta: string[];
};

export type GrupoDePerguntas = {
  /** A âncora do grupo, para o índice. */
  id: string;
  titulo: string;
  /** O nome no botão do índice, quando o título não cabe em meia coluna a 320 px. */
  curto?: string;
  perguntas: Pergunta[];
};

/** Quando a casa reviu o texto: `AAAA-MM-DD`. */
export const REVISTAS_EM = "2026-12-08";

export const PERGUNTAS_FREQUENTES: GrupoDePerguntas[] = [
  {
    id: "encomendas-online",
    titulo: "Encomendas online",
    perguntas: [
      {
        id: "como-encomendar",
        pergunta: "Como posso fazer uma encomenda online na Damira?",
        resposta: [
          "Basta escolher os produtos, indicar a data e hora pretendidas para levantamento e submeter o pedido.",
        ],
      },
      {
        id: "antecedencia",
        pergunta: "Com quanto tempo de antecedência devo encomendar?",
        resposta: [
          "A antecedência necessária depende dos produtos escolhidos, sendo as datas disponíveis apresentadas na descrição do produto.",
        ],
      },
      {
        id: "confirmacao",
        pergunta: "Como sei se a minha encomenda está confirmada?",
        resposta: [
          "A maioria das encomendas é confirmada de imediato por email. Se o pedido incluir um produto personalizado sujeito a orçamento, ou outro produto sob orçamento, a nossa equipa irá analisá-lo e enviar uma resposta no prazo de 24 horas.",
        ],
      },
      {
        id: "proprio-dia",
        pergunta: "Posso encomendar produtos para o próprio dia?",
        resposta: [
          "Sim, dependendo dos produtos escolhidos e da disponibilidade apresentada na loja online. Caso seja necessária uma resposta imediata, basta ligar para o número +351 229 730 939.",
        ],
      },
    ],
  },
  {
    id: "bolos",
    curto: "Bolos",
    titulo: "Bolos de aniversário e personalizados",
    perguntas: [
      {
        id: "bolo-personalizado",
        pergunta: "Posso encomendar um bolo totalmente personalizado?",
        resposta: [
          "Sim! Na Damira fazemos bolos personalizados por encomenda, adaptados ao tema, estilo e dimensão de cada celebração.",
        ],
      },
      {
        id: "escolher-massa-recheio",
        pergunta: "Posso escolher a massa, o recheio e a decoração do meu bolo?",
        resposta: [
          "Sim, é possível personalizar o bolo de aniversário através das diferentes combinações de massas, recheios, coberturas e elementos decorativos disponíveis.",
        ],
      },
      {
        id: "preco-bolo-personalizado",
        pergunta: "Como posso saber o preço de um bolo personalizado?",
        resposta: [
          "Os bolos totalmente personalizados são sujeitos a orçamento, elaborado de acordo com o tamanho, a decoração e os detalhes do pedido. Recomendamos que o contacto seja feito com 7 dias de antecedência.",
        ],
      },
      {
        id: "fotografia-referencia",
        pergunta: "Posso enviar uma fotografia de referência para o meu bolo?",
        resposta: [
          "Sim, é possível adicionar uma fotografia de referência ao pedido de bolo por medida, para nos ajudar a perceber como é que será a decoração final.",
        ],
      },
    ],
  },
  {
    id: "produtos-alergenios",
    titulo: "Produtos e alergénios",
    perguntas: [
      {
        id: "que-produtos",
        pergunta: "Que produtos posso encomendar online?",
        resposta: [
          "Na loja online da Damira há bolos de aniversário, pastelaria, doces, salgados, kits de festa e produtos sazonais, entre muitas outras opções.",
        ],
      },
      {
        id: "vegan",
        pergunta: "A Damira tem produtos vegan?",
        resposta: [
          "Sim, a Confeitaria Damira disponibiliza opções 100% vegan, listadas no nosso website.",
        ],
      },
      {
        id: "alergenios",
        pergunta: "Onde posso consultar os alergénios dos produtos?",
        resposta: [
          "A informação sobre os alergénios está disponível na ficha de cada produto. Caso haja alguma alergia ou intolerância alimentar, basta indicar nas observações da encomenda.",
        ],
      },
      {
        id: "preco-ao-quilo",
        pergunta: "Como é calculado o preço dos bolos vendidos ao quilo?",
        resposta: [
          "O valor apresentado online para os produtos vendidos ao quilo é indicativo, sendo o preço final calculado em loja após a pesagem do produto.",
        ],
      },
    ],
  },
  {
    id: "festas",
    titulo: "Festas e eventos",
    perguntas: [
      {
        id: "kits-de-festa",
        pergunta: "A Damira tem kits de festa com doces e salgados?",
        resposta: [
          "Sim! Os kits de festa da Damira reúnem uma seleção de doces e salgados, pensados para aniversários, celebrações familiares e outros eventos.",
        ],
      },
      {
        id: "kits-pessoas",
        pergunta: "Para quantas pessoas estão disponíveis os kits de festa?",
        resposta: [
          "Temos kits de festa para 20, 40 e 70 pessoas, com diferentes opções de doces e salgados.",
        ],
      },
      {
        id: "kit-personalizado",
        pergunta: "Posso personalizar um kit de festa?",
        resposta: [
          "Sim, é possível solicitar um kit de catering personalizado, adaptado ao número de convidados e às necessidades da celebração.",
        ],
      },
    ],
  },
  {
    id: "levantamento-entregas",
    titulo: "Levantamento e entregas",
    perguntas: [
      {
        id: "horario-contactos",
        pergunta: "Qual é o horário e contactos da Damira?",
        resposta: [
          "Segunda-feira a domingo, das 07:00 às 21:00.",
          "Para questões relacionadas com encomendas: encomendas@damira.pt.",
          "Para falar diretamente connosco: +351 229 730 939.",
        ],
      },
      {
        id: "onde-levantar",
        pergunta: "Onde posso levantar a minha encomenda?",
        resposta: [
          "É possível levantar a encomenda na Confeitaria Damira, Rua Dom António Castro Meireles, 155, em Ermesinde.",
        ],
      },
      {
        id: "entregas",
        pergunta: "A Damira faz entregas ao domicílio?",
        resposta: [
          "Sim, disponibilizamos um serviço de entregas ao domicílio, mediante a disponibilidade da equipa, sendo que o valor de entrega é calculado de acordo com a distância do nosso estabelecimento até à morada do domicílio (1,10€ por km).",
        ],
      },
      {
        id: "custo-entrega",
        pergunta: "Qual é o custo da entrega?",
        resposta: [
          "O valor da entrega é calculado mediante orçamento e comunicado por email antes da confirmação da encomenda.",
        ],
      },
      {
        id: "prioridade",
        pergunta: "Tenho prioridade no atendimento se encomendar online?",
        resposta: [
          "Para garantirmos um atendimento organizado e justo para todos, o levantamento das encomendas segue a ordem de chegada à loja.",
        ],
      },
    ],
  },
  {
    id: "pagamentos-cancelamentos",
    curto: "Pagamentos e cancelamentos",
    titulo: "Pagamentos, alterações e cancelamentos",
    perguntas: [
      {
        id: "pagar-online",
        pergunta: "Tenho de pagar a encomenda online?",
        resposta: [
          "Não, as encomendas para levantamento são pagas diretamente em loja. Nas entregas ao domicílio, o pagamento é efetuado por transferência bancária após a aceitação do orçamento.",
        ],
      },
      {
        id: "alterar",
        pergunta: "Posso alterar uma encomenda já confirmada?",
        resposta: [
          "Sim, mediante contacto direto com a Damira e dependendo da disponibilidade e do estado de preparação da encomenda.",
        ],
      },
      {
        id: "cancelar",
        pergunta: "Posso cancelar a minha encomenda?",
        resposta: [
          "Podes cancelar gratuitamente até 24 horas antes da hora acordada para levantamento ou entrega. Após esse prazo, é necessário contactar diretamente a nossa equipa (+351 229 730 939).",
        ],
      },
      {
        id: "nao-levantar",
        pergunta: "O que acontece se não levantar a minha encomenda?",
        resposta: [
          "A encomenda ficará disponível até ao encerramento da loja nesse dia às 21h, desde que seja possível garantir as condições adequadas de conservação dos produtos.",
        ],
      },
    ],
  },
  {
    id: "revenda",
    curto: "Revenda e parcerias",
    titulo: "Revenda e parcerias comerciais",
    perguntas: [
      {
        id: "fornecer-para-revenda",
        pergunta: "Fornecem produtos de pastelaria para revenda?",
        resposta: [
          "Sim, a Confeitaria Damira fornece produtos de pastelaria para revenda. Para conheceres as nossas condições comerciais, entra em contacto connosco através de geral@damira.pt.",
        ],
      },
    ],
  },
];

/**
 * O bloco `FAQPage` do schema.org, com as respostas em texto corrido.
 *
 * É o que um motor de pesquisa ou um assistente lê para citar a resposta certa
 * sem ter de adivinhar onde acaba a pergunta e começa a resposta.
 */
export function dadosEstruturadosDasPerguntas(url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    url,
    inLanguage: "pt-PT",
    mainEntity: PERGUNTAS_FREQUENTES.flatMap((grupo) =>
      grupo.perguntas.map((p) => ({
        "@type": "Question",
        name: p.pergunta,
        acceptedAnswer: { "@type": "Answer", text: p.resposta.join(" ") },
      })),
    ),
  };
}

/** Um pedaço de resposta: texto simples, ou um email ou telefone com ligação. */
export type Pedaco =
  | { tipo: "texto"; texto: string }
  | { tipo: "email" | "telefone"; texto: string; href: string };

/* O ponto final que fecha a frase não é do email: «encomendas@damira.pt.». */
const CONTACTOS = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(\+351(?: \d{3}){3})/g;

/**
 * Parte uma resposta em pedaços, com os emails e o telefone à parte.
 *
 * Existe para o texto da casa ficar escrito como ela o escreveu, sem marcação
 * nenhuma, e ainda assim um telefone na resposta ser um toque para ligar.
 */
export function pedacosDaResposta(texto: string): Pedaco[] {
  const pedacos: Pedaco[] = [];
  let desde = 0;
  for (const m of texto.matchAll(CONTACTOS)) {
    if (m.index > desde) pedacos.push({ tipo: "texto", texto: texto.slice(desde, m.index) });
    if (m[1]) pedacos.push({ tipo: "email", texto: m[1], href: `mailto:${m[1]}` });
    else pedacos.push({ tipo: "telefone", texto: m[2], href: `tel:${m[2].replace(/\s/g, "")}` });
    desde = m.index + m[0].length;
  }
  if (desde < texto.length) pedacos.push({ tipo: "texto", texto: texto.slice(desde) });
  return pedacos;
}
