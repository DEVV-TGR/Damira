import { z } from "zod";
import type {
  ConfiguracaoHorarios,
  HorarioSemanal,
  TempoProducao,
  VagaOcupada,
} from "@/lib/horarios";
import type { Geocodificar } from "@/lib/zona-entrega";

/**
 * # O contrato da fronteira `src/lib/dados/`
 *
 * O que o frontend recebe e o que manda, escrito uma vez. A implementação de
 * hoje lê os JSON (`json.ts`); a da base de dados implementa a mesma
 * `FonteDeDados` e nada daqui muda. Ver `docs/loja/divisao.md`.
 *
 * ⚠️ **Este ficheiro não importa valores de `@/data/*`**, só tipos. É importado
 * por componentes de cliente (para tipar props e validar o cesto no browser), e
 * um `import { CARTAS } from "@/data/ementa"` metia o JSON inteiro da ementa no
 * bundle. Por isso a carta e a categoria são texto aqui: a gerente vai poder
 * criar categorias, e o enum deixava de bater certo nesse dia de qualquer forma.
 * Um teste lê a fonte e recusa esses imports.
 *
 * Os campos do pedido são os do `pedidos.md`. **Ninguém acrescenta um estado ou
 * um campo aqui sem o mudar lá primeiro.**
 */

// ——— Dinheiro ———

/* Cêntimos, inteiros. Nunca um decimal num valor a cobrar (regra 2 do
   AGENTS.md): 0,1 + 0,2 em euros não dá 0,3, e um cêntimo de diferença entre o
   site e o Stripe é um pedido que não fecha. */
const Cent = z.number().int().nonnegative();

/* O inglês pode faltar: a ementa tem os nomes traduzidos, as encomendas nem
   sempre, e um produto novo criado pela gerente não os vai ter. */
const Texto = z.object({ pt: z.string().min(1), en: z.string().min(1).nullable() });

// ——— Produto ———

/** `iso.date` recusa também dias impossíveis, como 30 de fevereiro. */
export const EsquemaDiasSemEncomenda = z.array(
  /* O `minimo` é opcional e na unidade do produto: sem ele, nesses dias não se
     encomenda; com ele, só a partir dessa quantidade. */
  z.object({ de: z.iso.date(), ate: z.iso.date(), minimo: z.number().positive().max(1000).optional() }).strict().refine(
    ({ de, ate }) => de <= ate, { message: "O fim tem de ser igual ou posterior ao início.", path: ["ate"] },
  ),
).max(50).refine(
  dias => new Set(dias.map(({ de, ate }) => `${de}/${ate}`)).size === dias.length,
  { message: "Há intervalos repetidos." },
);

const EsquemaTempoProducao = z.object({
  unidade: z.enum(["horas", "dias"]),
  valor: z.number().nonnegative(),
}) satisfies z.ZodType<TempoProducao>;

/**
 * O que um produto leva: os salgados e os doces de um escalão, os itens de um
 * kit de bolo ou de uma box. Vive na **variante** e não no produto porque nos
 * kits de festa muda com ela — 20 pessoas não levam o mesmo que 70.
 *
 * A quantidade pode faltar: nas boxes vem colada ao nome («2 Croissants»).
 */
export const EsquemaGrupoComposicao = z.object({
  grupo: z.enum(["salgados", "doces", "itens"]),
  linhas: z.array(z.object({ nome: Texto, quantidade: Texto.nullable() })).min(1),
});

/**
 * O que um grupo de um composto leva (#88): **produtos simples**, cada um com a
 * quantidade que a gerente quiser, ou sem quantidade («Salgados variados»). Só
 * simples: não há kits dentro de kits, e quem o confere é a fonte, que conhece
 * o catálogo (`conferirLeva`, em `regras.ts`).
 */
export const EsquemaLeva = z.object({
  produtoId: z.string().regex(/^[a-z0-9-]+$/),
  quantidade: z.number().positive().nullable(),
});

export const EsquemaVariante = z.object({
  /** `"unica"` num produto sem variantes; `"20"` no escalão de 20 pessoas. */
  id: z.string().min(1),
  /**
   * `null` na variante única, que não se escreve. No simples é o **tamanho**
   * («470 g»); no composto, o **grupo** («20 pessoas», «Kit bolo-rei»). O nome é
   * da gerente, e o sistema não lhe dá sentido (`painel-gerente.md`).
   */
  rotulo: Texto.nullable(),
  /** Só nos kits de festa, onde a variante **é** o número de pessoas. */
  pessoas: z.number().int().positive().nullable(),
  /** ⚠️ `null` é **sob orçamento**, nunca zero. O bolo por medida é assim. */
  precoCent: Cent.nullable(),
  /**
   * O que leva, **em texto** — os kits de antes da #88. Vazio num artigo da
   * carta, e num grupo que já passou a produtos (`leva`).
   */
  composicao: z.array(EsquemaGrupoComposicao),
  /** O que leva, em produtos simples (#88). Só num composto. */
  leva: z.array(EsquemaLeva).default([]),
  /** Desligada sem se apagar: sai do site e do checkout, e volta como estava. */
  ativa: z.boolean().default(true),
});

/* Os ids das peças da #88: vão no cesto, e voltam do browser. */
const IdPeca = z.string().regex(/^[a-z0-9-]+$/).max(80);

/**
 * Uma **variância** (#88): trocar uma coisa por outra — «Salsicha: alemã /
 * americana». O cliente escolhe **uma**, e cada escolha soma 0 € ou `+X €`.
 *
 * ⚠️ **Partilha-se** entre produtos (o «ligar»): o `id` é o da variância, não do
 * produto, e mudar uma escolha num produto muda-a em todos os que a têm
 * (`base-de-dados.md` › A personalização).
 */
export const EsquemaVariancia = z.object({
  id: IdPeca,
  nome: Texto,
  escolhas: z
    .array(
      z.object({
        id: IdPeca,
        nome: Texto,
        acrescimoCent: Cent,
        ativa: z.boolean(),
        /**
         * A fotografia desta escolha (o bolo de morango, o de chocolate): ao
         * escolhê-la, a página mostra-a. Uma das `fotos` do produto, escolhida
         * pela gerente; `null` deixa a galeria como está. Vai no `jsonb` da
         * variância, sem migração.
         */
        foto: z.string().max(500).nullable().default(null),
      }),
    )
    .min(1),
});

/** Uma **opção** (#88): tirar — «sem fiambre». Sem preço: tirar não desconta. De cada produto. */
export const EsquemaOpcao = z.object({ id: IdPeca, nome: Texto, ativa: z.boolean() });

/**
 * Um **extra** (#88): pôr a mais — «+ fatia de queijo». Preço por unidade (0 €
 * também vale) e o máximo por unidade do produto. Partilha-se, como a variância.
 */
export const EsquemaExtra = z.object({
  id: IdPeca,
  nome: Texto,
  precoCent: Cent,
  maximo: z.number().int().min(1).max(99),
  ativo: z.boolean(),
});

/**
 * Os dois tipos de produto (#124, #88). Aqui e não no esquema da base de dados:
 * este ficheiro vai para o browser, e o esquema traz o Drizzle com ele. O
 * esquema importa-os daqui.
 */
export const TIPOS_PRODUTO = ["simples", "composto"] as const;
export type TipoProduto = (typeof TIPOS_PRODUTO)[number];

export const EsquemaCoberturaDoBolo = z.enum(["pasta-de-acucar", "butter-cream", "outra"]).nullable();
export type CoberturaDoBolo = z.infer<typeof EsquemaCoberturaDoBolo>;

export const EsquemaProduto = z.object({
  /** Vai para o URL. Único em todo o catálogo, ementa e encomendas juntas. */
  id: z.string().regex(/^[a-z0-9-]+$/),
  origem: z.enum(["ementa", "encomendas"]),
  familia: z.enum(["ementa", "festa", "bolo", "box", "medida"]),
  /** Sem restrição mantém o configurador dos produtos e cestos antigos. */
  boloPersonalizavel: z.boolean().default(true),
  boloCobertura: EsquemaCoberturaDoBolo.default(null),
  nome: Texto,
  descricao: Texto.nullable(),
  /**
   * **Onde o produto aparece na loja** (26/11): a categoria da gerente, dentro
   * de uma família (`Familia`). As fontes enchem-no sempre que leem. Ao gravar,
   * se não vier, sai da `familia`, da `carta` e da `categoria`, como desde a
   * #124 (`categoriaDoProduto`, em `src/db/categorias.ts`) — é o que mantém os
   * produtos de antes do painel novo onde estavam. Uma categoria por produto,
   * decidido a 26/11: pôr um produto no Natal é mudá-lo de categoria.
   */
  categoriaId: z.string().regex(/^[a-z0-9-]+$/).optional(),
  /**
   * A secção dentro da categoria (27/11), ou `null` — o produto aparece logo
   * debaixo da categoria. Tem de ser uma secção da `categoriaId`: a base de
   * dados recusa outra (`produtos_seccao_da_categoria`).
   */
  seccaoId: z.string().regex(/^[a-z0-9-]+$/).nullable().optional(),
  carta: z.string().nullable(),
  categoria: z.string().nullable(),
  /** Os títulos dentro de uma categoria da ementa (`SeccaoEmenta`). */
  subcategoria: z.string().nullable(),
  /** Em `kg`, o preço é ao quilo; `encomendaEm` decide a quantidade pedida. */
  unidade: z.enum(["un", "kg"]),
  /** Como se conta um produto ao kg, por defeito em kg; nunca altera o preço do kg. */
  encomendaEm: z.enum(["kg", "un"]).optional(),
  /** Sempre pelo menos uma: um produto sem variantes tem a `"unica"`. */
  variantes: z.array(EsquemaVariante).min(1),
  /**
   * `simples` — um produto só, com tamanhos opcionais e personalização — ou
   * `composto` — feito de simples, com grupos (`painel-gerente.md` › Simples e
   * compostos). Marca-o a gerente.
   */
  tipo: z.enum(TIPOS_PRODUTO),
  /* A personalização (#88). Só num simples: um composto mostra as variâncias
     dos simples lá dentro, e nunca as opções e os extras deles. */
  variancias: z.array(EsquemaVariancia).default([]),
  opcoes: z.array(EsquemaOpcao).default([]),
  extras: z.array(EsquemaExtra).default([]),
  /** `null` é **por preencher** — a casa ainda não o deu. Não se inventa. */
  tempoProducao: EsquemaTempoProducao.nullable(),
  tempoProducaoDeExemplo: z.literal(true).optional(),
  /**
   * A família do produto tem o olhinho fechado (ponto 45): **não se grava no
   * produto**, lê-se da família. Para a loja é como se estivesse arquivado — não
   * aparece, não tem página, e o cesto recusa-o —; o painel mostra-o esbatido.
   */
  familiaOculta: z.literal(true).optional(),
  diasSemEncomenda: EsquemaDiasSemEncomenda.default([]),
  quantidadeMinima: z.number().positive(),
  /** De quanto em quanto sobe, a partir do mínimo. À dúzia, de 6 em 6. */
  multiplo: z.number().positive(),
  aVendaOnline: z.boolean(),
  apareceNaEmenta: z.boolean(),
  /**
   * Três estados, e os três contam: `null` é **por responder**, `[]` é «sem
   * alergénios» marcado de propósito, e uma lista é a lista. Confundir os dois
   * primeiros é dizer a um alérgico que não há nada quando ninguém verificou.
   */
  alergenios: z.array(z.string()).nullable(),
  alergeniosRevistos: z.boolean().optional(),
  vegan: z.boolean(),
  /** Marcado pela gerente, como o vegan (`painel-gerente.md`). Nunca deduzido. */
  semGluten: z.boolean(),
  /**
   * «Necessita de confirmação da loja» (decidido a 11/11, `painel-gerente.md`):
   * um pedido com este produto fica à espera de a casa o confirmar. Marcado pela
   * gerente, produto a produto. O valor de partida é o do `pedeConfirmacaoInicial`
   * (`regras.ts`) — ligado só nos sob orçamento —, e daí para a frente é dela.
   * ⚠️ Ainda **nenhum pedido muda de estado** por causa dele.
   */
  pedeConfirmacao: z.boolean(),
  fotos: z.array(z.string()),
  /** O sinal pedido no checkout, em percentagem. `null` = paga-se tudo. */
  sinalPercent: z.number().int().min(1).max(100).nullable(),
  limite: z
    .object({
      quantidade: z.number().int().positive(),
      /** `porDia` é capacidade da cozinha; `total` é stock que não volta. */
      modo: z.enum(["porDia", "total"]),
    })
    .nullable(),
  /**
   * «Arquivar» (`painel-gerente.md`): sai do site e do checkout, e fica no
   * painel. Só um arquivado se pode eliminar (`eliminarProduto`).
   */
  arquivado: z.boolean(),
  /**
   * O «tirar de venda» do balcão (`painel-balcao.md` › Esgotados). À parte do
   * `aVendaOnline`, que é da gerente: senão o balcão, ao «voltar a pôr», ligava
   * um produto que a gerente tinha deixado desligado de propósito.
   */
  foraDeVenda: z.boolean(),
  /**
   * O «esgotado hoje» do balcão, como **dia de Lisboa** (`"2026-10-04"`), e não
   * como sim/não. Só vale enquanto esse dia for hoje: amanhã o produto volta
   * sozinho, sem uma tarefa agendada a acordar a base de dados para o repor
   * (regra 6 do AGENTS.md). Tira as vagas de hoje, não o produto (`horarios.ts`).
   */
  esgotadoNoDia: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});

export type GrupoComposicao = z.infer<typeof EsquemaGrupoComposicao>;
export type Leva = z.infer<typeof EsquemaLeva>;
export type Variancia = z.infer<typeof EsquemaVariancia>;
export type Opcao = z.infer<typeof EsquemaOpcao>;
export type Extra = z.infer<typeof EsquemaExtra>;
export type Variante = z.infer<typeof EsquemaVariante>;
export type Produto = z.infer<typeof EsquemaProduto>;

export type FiltroProdutos = {
  origem?: Produto["origem"];
  familia?: Produto["familia"];
  aVendaOnline?: boolean;
  apareceNaEmenta?: boolean;
  /** Por defeito `false`: só o painel quer ver os arquivados. */
  incluirArquivados?: boolean;
};

// ——— Os bolos personalizados (`bolos-personalizados.md`) ———

/** Os ids das opções vão no cesto e no pedido: curtos, e nunca mudam. */
const IdOpcao = z.string().regex(/^[a-z0-9-]{1,80}$/);

/**
 * Uma opção do configurador: uma massa, um recheio, uma cobertura… ⚠️ O nome é
 * só em português: é a casa que o escreve no painel, e não há quem o traduza.
 * Desligada, sai do site mas fica nos pedidos antigos (como um produto arquivado).
 */
const EsquemaOpcaoBolo = z.object({
  id: IdOpcao,
  nome: z.string().trim().min(1).max(80),
  ativa: z.boolean(),
});

/**
 * Uma opção que depende da cobertura: **a lista positiva** (`bolos-personalizados.md`
 * › Combinações) — as coberturas com que a casa a faz. Uma cobertura nova não
 * fica permitida por esquecimento: entra desmarcada em todas.
 */
const EsquemaOpcaoComCoberturas = EsquemaOpcaoBolo.extend({ coberturas: z.array(IdOpcao).max(50) });

export const EsquemaOpcoesBolo = z
  .object({
    /**
     * Opcionais. ⚠️ `precoCent` é só o «a partir de» que o cliente vê: a linha do
     * bolo entra no pedido **sem preço**, e o preço final é sempre da gerente.
     */
    tamanhos: z.array(EsquemaOpcaoBolo.extend({ precoCent: Cent.nullable() })).max(30),
    massas: z.array(EsquemaOpcaoComCoberturas).max(200),
    coberturas: z.array(EsquemaOpcaoBolo).min(1).max(50),
    recheios: z.array(EsquemaOpcaoComCoberturas).max(200),
    aVolta: z.array(EsquemaOpcaoComCoberturas).max(200),
    toppings: z
      .array(
        EsquemaOpcaoComCoberturas.extend({
          /**
           * O preço indicativo deste topping quando vai **a mais** (os toppings
           * extra). Só soma ao «a partir de»: a linha do bolo entra sem preço.
           * `null` é «sem preço indicado», nunca zero.
           */
          precoExtraCent: Cent.nullable().default(null),
          /**
           * Se pode ir **a mais**. O «Sem topping» é uma opção do topping e não
           * um topping que se junte: é a gerente que diz quais vão.
           */
          comoExtra: z.boolean().default(true),
        }),
      )
      .max(200),
    /**
     * Os toppings extra (decidido a 26/11): além do topping, o cliente junta até
     * `maximo` toppings a mais. 0 desliga — e é o de partida, porque o PDF da casa
     * não os oferece.
     */
    toppingsExtra: z.object({ maximo: z.number().int().min(0).max(5) }).default({ maximo: 0 }),
    fotos: z.object({
      /** Até quantas fotos de referência. 0 desliga o campo. */
      referenciaMaximo: z.number().int().min(0).max(3),
      /**
       * O topping que abre a foto para imprimir («Foto em folha de hóstia»).
       * `null`: não se imprime foto em bolo nenhum.
       */
      toppingQueImprime: IdOpcao.nullable(),
    }),
  })
  .superRefine((opcoes, ctx) => {
    /* Ids únicos dentro de cada lista: o pedido guarda o id, e dois iguais eram
       duas opções que o servidor não sabe distinguir. */
    for (const lista of ["tamanhos", "massas", "coberturas", "recheios", "aVolta", "toppings"] as const) {
      const ids = opcoes[lista].map((o) => o.id);
      if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: [lista], message: "ids-repetidos" });
    }
    const coberturas = new Set(opcoes.coberturas.map((c) => c.id));
    for (const lista of ["massas", "recheios", "aVolta", "toppings"] as const) {
      opcoes[lista].forEach((opcao, i) => {
        if (opcao.coberturas.some((c) => !coberturas.has(c))) {
          ctx.addIssue({ code: "custom", path: [lista, i, "coberturas"], message: "cobertura-desconhecida" });
        }
      });
    }
    const imprime = opcoes.fotos.toppingQueImprime;
    if (imprime !== null && !opcoes.toppings.some((t) => t.id === imprime)) {
      ctx.addIssue({ code: "custom", path: ["fotos", "toppingQueImprime"], message: "topping-desconhecido" });
    }
  });

export type OpcoesBolo = z.infer<typeof EsquemaOpcoesBolo>;
export type OpcaoBolo = OpcoesBolo["coberturas"][number];
export type OpcaoComCoberturas = OpcoesBolo["massas"][number];

/**
 * Uma foto do bolo, como o envio a devolve: o caminho no Blob (ou na pasta do
 * modo de teste). Só a forma: quem a escreve é o servidor (`/api/bolos/fotos`).
 */
export const FORMATO_FOTO_BOLO = /^bolos\/[a-f0-9-]{36}\.(webp|jpg)$/;

/**
 * O que o cliente montou. ⚠️ **Ids, nunca nomes nem preços** (regra 1): o
 * servidor confere tudo contra as opções da casa (`validarBolo`).
 */
export const MINIMO_PESSOAS_BOLO = 4;

export const EsquemaEscolhaBolo = z
  .object({
    tamanhoId: IdOpcao.nullable().optional(),
    // A ausência deixa ler cestos antigos; só se pode pedir com o número indicado.
    pessoas: z.number().int().min(MINIMO_PESSOAS_BOLO).optional(),
    massaId: IdOpcao.nullable(),
    coberturaId: IdOpcao.nullable(),
    recheioId: IdOpcao.nullable(),
    aVoltaId: IdOpcao.nullable(),
    toppingId: IdOpcao.nullable(),
    /** Os toppings a mais. Vazio nos cestos de antes de 26/11. */
    toppingsExtra: z.array(IdOpcao).max(5).default([]),
    fotosReferencia: z.array(z.string().regex(FORMATO_FOTO_BOLO)).max(3),
    fotoImprimir: z.string().regex(FORMATO_FOTO_BOLO).nullable(),
    /** A confirmação de que pode usar a foto (texto da advogada, #52). */
    autorizaFoto: z.boolean(),
  })
  .strict();

export type EscolhaBolo = z.infer<typeof EsquemaEscolhaBolo>;
/** O bolo como pode chegar: um cesto de antes de 26/11 não traz `toppingsExtra`. */
export type EntradaBolo = z.input<typeof EsquemaEscolhaBolo>;

// ——— O que o browser manda ———

/**
 * Uma linha do cesto, como chega do browser. ⚠️ **Ids e quantidades, nunca
 * preços** (regra 1 do AGENTS.md). É `strict` de propósito: um `preco` a mais
 * não é ignorado em silêncio, é recusado — quem o manda está a contar que ele
 * sirva para alguma coisa.
 */
export const EsquemaLinhaCesto = z
  .object({
    produtoId: z.string().min(1).max(100),
    varianteId: z.string().min(1).max(100),
    quantidade: z.number().positive().max(10_000),
    /**
     * ⚠️ **Só dos cestos de antes da #88**: o sabor pelo nome. O servidor
     * procura-o nas variâncias do produto (`cotarLinhas`); um cesto novo manda
     * as `variancias`, por id.
     */
    escolhas: z.array(z.string().max(100)).max(20).default([]),
    /**
     * Uma escolha por variância. Num composto, as dos simples lá dentro, com o
     * `produtoId` de cada um; `null` é o próprio produto.
     */
    variancias: z
      .array(
        z
          .object({
            produtoId: z.string().max(100).nullable().default(null),
            varianciaId: z.string().max(100),
            escolhaId: z.string().max(100),
          })
          .strict(),
      )
      .max(60)
      .default([]),
    /** Os ids das opções a tirar. */
    opcoes: z.array(z.string().max(100)).max(30).default([]),
    /** Os extras, com quantos de cada **por unidade** do produto. */
    extras: z
      .array(z.object({ id: z.string().max(100), quantidade: z.number().int().positive().max(99) }).strict())
      .max(30)
      .default([]),
    notas: z.string().trim().max(500).nullable().default(null),
    /** Só no bolo personalizado, e nele sempre (`bolo-invalido`). */
    bolo: EsquemaEscolhaBolo.optional(),
  })
  .strict();

export const EsquemaEdicaoPedido = z.object({
  versao: z.number().int().positive(),
  iniciativa: z.enum(["cliente", "loja"]),
  levantamentoEm: z.iso.datetime({ offset: true }),
  linhas: z.array(z.union([
    z.strictObject({ linhaId: z.number().int().nonnegative(), quantidade: z.number().nonnegative().max(10_000),
      unidades: z.number().int().positive().max(10_000).optional() }),
    z.strictObject({ nova: EsquemaLinhaCesto.extend({ unidades: z.number().int().positive().max(10_000).optional() }) }),
  ])).max(100),
});

export type LinhaCesto = z.input<typeof EsquemaLinhaCesto>;

/* Com `[0-9]` e não `\d`, por serem também os `CHECK` da base de dados
   (`src/db/esquema.ts`): no Postgres, o `\d` depende da língua da base de dados
   e pode aceitar dígitos que aqui se recusam. */
export const FORMATO_TELEFONE = /^\+[1-9][0-9]{6,14}$/;
export const FORMATO_NIF = /^[0-9]{9}$/;
/** O código postal português, `4445-397`: a morada de uma entrega (migração `0017`). */
export const FORMATO_CODIGO_POSTAL = /^[0-9]{4}-[0-9]{3}$/;

export const EsquemaCliente = z
  .object({
    nome: z.string().trim().min(1).max(120),
    /** Obrigatório: é para lá que vai a confirmação com a referência. */
    email: z.email().max(200),
    /**
     * **Obrigatório**: é por ele que o balcão liga a um cliente que não aparece
     * (`pedidos.md` › O cliente). Em **E.164** (`+351911222333`): a página
     * escolhe o país, valida o número para esse país (`libphonenumber-js`) e
     * manda-o já assim. Aqui confere-se só a forma, para o tipo não trazer a
     * biblioteca para o browser (há um teste que o vigia).
     */
    telefone: z.string().regex(FORMATO_TELEFONE, "telefone em E.164"),
    nif: z
      .string()
      .regex(FORMATO_NIF)
      .nullable()
      .default(null),
  })
  .strict();

/**
 * A morada de uma entrega, como o browser a manda (#186). Os limites são os do
 * formulário (`LIMITES_MORADA`, em `src/lib/entregas.ts`, que tem um teste a
 * conferir que batem). ⚠️ **Só a morada**: a distância e o veredicto da zona
 * calcula-os o servidor, e um campo para eles aqui era deixar o cliente declarar a
 * própria morada dentro do raio.
 */
export const EsquemaMoradaEntrega = z
  .object({
    rua: z.string().trim().min(1).max(160),
    /** Pode faltar: há moradas sem número («s/n»). */
    porta: z.string().trim().min(1).max(24).nullable().default(null),
    codigoPostal: z.string().trim().regex(FORMATO_CODIGO_POSTAL),
    localidade: z.string().trim().min(1).max(100),
  })
  .strict();

export const EsquemaEntradaPedido = z
  .object({
    linhas: z.array(EsquemaLinhaCesto).min(1).max(50),
    /** Em ISO, com fuso. Guarda-se em UTC e mostra-se em hora de Lisboa. */
    levantamentoEm: z.iso.datetime({ offset: true }),
    cliente: EsquemaCliente,
    observacoes: z.string().trim().max(1000).nullable().default(null),
    /**
     * Gerada no browser quando o cliente entra no checkout. «Tentar outra vez»
     * reusa-a, e a mesma chave devolve o mesmo pedido (`robustez.md`).
     */
    chaveIdempotencia: z.uuid(),
    /** O campo-armadilha. Vazio para pessoas; preenchido por robôs. */
    armadilha: z.string().max(500),
    /**
     * `null` é levantar na loja. Com morada, é uma entrega ao domicílio, e a hora
     * (`levantamentoEm`) passa a ser a **pretendida** para entregar: quem a fixa é
     * o orçamento da casa (`pedidos.md` › Entrega ao domicílio).
     */
    entrega: EsquemaMoradaEntrega.nullable().default(null),
  })
  .strict();

export type EntradaPedido = z.input<typeof EsquemaEntradaPedido>;

/**
 * O que o servidor sabe e o browser não manda. ⚠️ O `contaId` sai da sessão,
 * nunca do formulário — senão qualquer um punha pedidos na conta de outro.
 */
export type ContextoPedido = {
  agora: Date;
  ip: string | null;
  contaId: string | null;
  /**
   * O mapa que situa a morada de uma entrega (`src/lib/geocodificador.ts`). Entra
   * pelo contexto, e não pela fonte, porque é rede: a fronteira decide a zona com
   * ele, mas não o importa, e os testes dão-lhe um falso. **Sem ele não há
   * entregas** (`entrega-indisponivel`): é assim que a ação as desliga
   * (`ENTREGAS_ATIVAS`, em `src/lib/zona-entrega.ts`).
   */
  geocodificar?: Geocodificar;
};

// ——— A cotação: o preço que o servidor calcula ———

/**
 * - `escolha-invalida`: a personalização não bate com o produto (#88,
 *   `pedidos.md` › Personalização) — uma variância sem escolha ou com duas, uma
 *   escolha, opção ou extra que ele não tem ou está desligado, um extra acima do
 *   máximo. O browser não decide o que é válido (regra 1): um sabor inventado
 *   chegava à cozinha impresso no talão.
 */
export type ErroLinha =
  | "produto-desconhecido"
  | "variante-desconhecida"
  | "fora-de-venda"
  | "abaixo-do-minimo"
  | "fora-do-multiplo"
  | "escolha-invalida"
  | "bolo-invalido";

export type LinhaCotada = {
  produtoId: string;
  varianteId: string;
  quantidade: number;
  /** Só presente na encomenda à unidade de um produto ao kg. */
  encomendaEm?: "un";
  /** O preço **de agora**. Se o cesto guardou outro, o browser avisa. */
  precoUnitarioCent: number | null;
  totalCent: number | null;
  /**
   * O que se escolheu, em texto, uma linha cada (#88): o mesmo que a linha do
   * pedido guarda em `escolhas`. Vazio numa linha com erro.
   */
  detalhe: string[];
  erro: ErroLinha | null;
};

/**
 * O aviso «o preço deste artigo mudou» faz-se no browser, a comparar com o que
 * o cesto guardou ao juntar. O servidor decide o preço; o browser só avisa.
 */
export type Cotacao = {
  linhas: LinhaCotada[];
  /** A soma das linhas válidas e com preço, **antes** do desconto. É sobre ele que se confere o mínimo da loja. */
  subtotalCent: number;
  /** A percentagem do desconto da loja de agora (`DESCONTO_PERCENTAGEM`), `0` sem desconto. */
  descontoPercentagem: number;
  descontoCent: number;
  /** O que se paga pelas linhas com preço: o subtotal menos o desconto. É o que o pedido grava. */
  totalCent: number;
  /** Linhas válidas sob orçamento. Contam-se à parte, nunca como zero. */
  semPreco: number;
  valida: boolean;
};

export type ResultadoCotacao =
  | { ok: true; cotacao: Cotacao }
  | { ok: false; erro: "dados-invalidos" };

// ——— O pedido (pedidos.md) ———

/**
 * Os estados do contrato (`pedidos.md` › Os estados). Com o pagamento na loja,
 * um levantamento sem nada a confirmar nasce `confirmado`; o resto nasce
 * `por-confirmar`, e passa a `a-aguardar-aceite` quando a casa responde com
 * preço ou hora que o cliente ainda não viu. O `pendente` e o `pago` são do
 * pagamento online: **dormem** (nenhum pedido lá entra enquanto ele estiver
 * desligado), mas ficam, para o desenho não se perder.
 */
export const ESTADOS_PEDIDO = [
  "por-confirmar",
  "a-aguardar-aceite",
  "confirmado",
  "pendente",
  "pago",
  "entregue",
  "expirado",
  "cancelado",
] as const;

/**
 * Porque é que um pedido expirou (`pedidos.md` › Os estados): `expirado` e
 * `cancelado` não se confundem, e dentro do expirado a causa também conta. A
 * `sem-aceite-do-cliente` é a proposta que passou as 24 horas sem resposta do
 * cliente (`pedidos.md` › Em aberto, 2 — decidido pela Andreia a 25/11).
 */
export const CAUSAS_EXPIRACAO = ["sem-resposta-da-casa", "sem-pagamento", "sem-aceite-do-cliente"] as const;

/**
 * Como se paga (`pedidos.md` › Dinheiro): `na-loja` é o levantamento pago ao
 * balcão, no toque do `entregue`. O `total` e o `sinal` são do Stripe, e dormem
 * com ele. A `transferencia` é a das entregas ao domicílio (`pedidos.md` › O
 * orçamento e o aceite): paga-se depois do aceite, e não é pagamento online — o
 * site não vê a conta da casa, e alguém da equipa marca-a como recebida.
 *
 * ⚠️ **Para separar a loja do Stripe, perguntar se é online** (`pagoOnline`, logo
 * abaixo; `MODOS_ONLINE` em SQL), e não `=== "na-loja"`: a transferência não é
 * do Stripe. O sítio que ainda compara com `na-loja` fá-lo de propósito: o
 * «entregue» de um confirmado, que numa entrega espera pela transferência (#186,
 * etapa 4, a parte da transferência recebida).
 */
export const MODOS_PAGAMENTO = ["na-loja", "total", "sinal", "transferencia"] as const;

/**
 * Os pedidos ainda em curso, que contam nos limites de criar pedidos
 * (`robustez.md` › Limites): o `pendente` do Stripe e, com o pagamento na loja,
 * os que esperam pela casa ou pelo cliente e os `confirmado` por levantar.
 */
export const ESTADOS_EM_CURSO = [
  "por-confirmar",
  "a-aguardar-aceite",
  "confirmado",
  "pendente",
] as const satisfies readonly (typeof ESTADOS_PEDIDO)[number][];

/** Os modos do Stripe: só neles há `pendente`, `pago` e `pagoEm`. */
export const MODOS_ONLINE = ["total", "sinal"] as const satisfies readonly (typeof MODOS_PAGAMENTO)[number][];

/**
 * Se o pedido se paga pelo Stripe. ⚠️ É assim que se separa a loja do Stripe, e não
 * com `=== "na-loja"`: a transferência de uma entrega não é pagamento online, e seguia
 * o caminho do Stripe (ver `MODOS_PAGAMENTO`). Em SQL, `modo_pagamento in ('total', 'sinal')`.
 */
export const pagoOnline = (modo: (typeof MODOS_PAGAMENTO)[number]): boolean =>
  (MODOS_ONLINE as readonly string[]).includes(modo);

/** A referência de balcão: `DAM-DDMM-XXXX`, sem letras que se confundem ao telefone. */
export const FORMATO_REFERENCIA = /^DAM-[0-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

/**
 * Uma linha guardada é **uma fotografia do momento**: o nome, a variante e o
 * preço como estavam quando se pediu. Um pedido antigo nunca se recalcula a
 * partir do produto de hoje (`pedidos.md`).
 */
/**
 * **A cópia do que se escolheu** (#88), com os nomes e os preços do momento:
 * o produto pode mudar amanhã (`pedidos.md` › Personalização). Em português,
 * como o resto da linha.
 */
export const EsquemaPersonalizacao = z.object({
  /** `produto` é o nome do simples de dentro, num composto; `null` no próprio. */
  variancias: z.array(
    z.object({ produto: z.string().nullable(), nome: z.string(), escolha: z.string(), acrescimoCent: Cent }),
  ),
  /** O que se tira, pelo nome que a gerente lhe deu: o talão escreve «SEM» à frente. */
  opcoes: z.array(z.string()),
  /** Quantos **por unidade** do produto, e o preço de cada. */
  extras: z.array(z.object({ nome: z.string(), quantidade: z.number().int().positive(), precoCent: Cent })),
  /** Num composto, o que o grupo levava. */
  leva: z.array(z.object({ nome: z.string(), quantidade: z.number().positive().nullable() })),
  /**
   * Só no bolo personalizado (#51): as fotos, **em dois campos e não numa lista**
   * (`bolos-personalizados.md` › As duas fotos) — a de imprimir nunca se
   * confunde com uma de referência. As escolhas do bolo vão em texto nas
   * `escolhas` da linha, como as do resto. No `jsonb`, sem migração.
   */
  bolo: z
    .object({ fotos: z.object({ referencia: z.array(z.string()), imprimir: z.string().nullable() }) })
    .optional(),
});

export type Personalizacao = z.infer<typeof EsquemaPersonalizacao>;

export const EsquemaLinhaPedido = z.object({
  posicao: z.number().int().nonnegative().optional(),
  produtoId: z.string(),
  varianteId: z.string(),
  nome: z.string(),
  variante: z.string().nullable(),
  /**
   * O que se escolheu, **em texto, uma linha cada**: «Sabor: Manga», «SEM
   * fiambre», «+ 1 × Fatia de queijo». É o que o painel, o email e o talão de
   * antes já escreviam; a forma inteira está na `personalizacao`.
   */
  escolhas: z.array(z.string()),
  /** `null` nas linhas de antes da #88. */
  personalizacao: EsquemaPersonalizacao.nullable().default(null),
  unidade: z.enum(["un", "kg"]),
  /** Em kg no modo ao quilo e nos pedidos antigos; contagem nas novas linhas à unidade sem total. */
  quantidade: z.number().positive(),
  /**
   * As unidades pedidas de um produto ao kg (03/12,
   * `src/lib/ao-peso.ts`): o que a cozinha faz. `null`/ausente em tudo o resto.
   */
  unidades: z.number().int().positive().nullable().optional(),
  /**
   * `null` numa linha sem preço (o bolo por medida), até a gerente o fixar ao
   * responder. Nunca se soma como zero: o total do pedido é só a parte conhecida
   * (`pedidos.md` › Dinheiro). Ao kg à unidade, o preço do kg é conhecido e só o total é nulo.
   */
  precoUnitarioCent: Cent.nullable(),
  totalCent: Cent.nullable(),
  notas: z.string().nullable(),
  /**
   * O preço foi fixado pela casa numa proposta, e não visto pelo cliente ao pedir: é o que a página
   * do aceite e o email destacam (`pedidos.md` › O aceite do cliente).
   */
  precoDaProposta: z.boolean().default(false),
});

/** Um reembolso pedido ao Stripe. O estado vem do webhook, não da resposta (`pagamentos.md`). */
export const EsquemaReembolso = z.object({
  id: z.string(),
  valorCent: Cent.positive(),
  estado: z.enum(["pendente", "concluido", "falhado"]),
  pedidoEm: z.date(),
});

/** Os avisos que a gerente pode dar por tratados (`pedidos.md` › Avisos tratados). */
export const AVISOS_TRATAVEIS = ["chegou-tarde", "possivel-duplicado", "dia-fechado", "reembolso-falhado"] as const;

/**
 * De quem foi a iniciativa de cancelar (`pedidos.md` › Desistir, cancelar e alterar): o cliente,
 * que ligou ou passou na loja, ou a casa. Decide o email: «conforme solicitado» (T11) ou «não nos
 * será possível» (T12); e a casa a cancelar um pedido que nunca confirmou é recusá-lo (T16).
 */
export const INICIATIVAS_CANCELAMENTO = ["cliente", "loja"] as const;
export type IniciativaCancelamento = (typeof INICIATIVAS_CANCELAMENTO)[number];

/**
 * A entrega ao domicílio de um pedido (migração `0017`, `pedidos.md` › Entrega ao
 * domicílio). Num levantamento o pedido tem `entrega: null`, e na base de dados
 * isso é a morada vazia com `entrega_cent = 0`.
 */
export const EsquemaEntregaDoPedido = z.object({
  rua: z.string(),
  porta: z.string().nullable(),
  codigoPostal: z.string().regex(FORMATO_CODIGO_POSTAL),
  localidade: z.string(),
  /** Em linha reta desde a porta da loja, medida pelo servidor ao criar. Para a gerente a ver. */
  distanciaM: z.number().int().nonnegative(),
  /**
   * O custo da entrega. ⚠️ **`null` é «ainda não se sabe»**, até o orçamento o fixar;
   * a partir daí é um inteiro, mesmo `0` numa entrega grátis. Lido como zero, um
   * `null` anunciava uma entrega grátis que a casa não deu.
   */
  custoCent: Cent.nullable(),
  /** O fim do intervalo de entrega, quando o orçamento propõe um. O início é o `levantamentoEm`. */
  ate: z.date().nullable(),
  /** Até quando o cliente tem para transferir: fixa-o o orçamento. */
  transferenciaPrazo: z.date().nullable(),
  /**
   * Quando alguém da equipa marcou a transferência recebida, e com que papel (os
   * `PAPEIS`, escritos aqui porque são declarados mais abaixo). Não muda o estado.
   */
  transferenciaRecebidaEm: z.date().nullable(),
  transferenciaRecebidaPor: z.enum(["funcionario", "gerente"]).nullable(),
});

export type EntregaDoPedido = z.infer<typeof EsquemaEntregaDoPedido>;

export const EsquemaFotografiaEdicao = z.object({
  linhas: z.array(z.object({
    linhaId: z.number().int().nonnegative(),
    produtoId: z.string(),
    varianteId: z.string(),
    nome: z.string(),
    variante: z.string().nullable(),
    quantidade: z.number().positive(),
    unidades: z.number().int().positive().nullable(),
    totalCent: Cent.nullable(),
  })),
  levantamentoEm: z.iso.datetime(),
  entregaAte: z.iso.datetime().nullable(),
  totalCent: Cent,
});

export const EsquemaRegistoPedido = z.object({
  papel: z.enum(["funcionario", "gerente"]),
  sessaoId: z.uuid(),
  dispositivo: z.string().min(1),
  em: z.date(),
}).and(z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("editado"), iniciativa: z.enum(INICIATIVAS_CANCELAMENTO), antes: EsquemaFotografiaEdicao, depois: EsquemaFotografiaEdicao }),
  z.object({ acao: z.enum(["recusado", "cancelado", "cancelado-sem-pagamento"]), iniciativa: z.enum(INICIATIVAS_CANCELAMENTO), antes: z.null(), depois: z.null() }),
  /* Quem confirmou, e quem mandou a proposta (0027, 18/12): o balcão ou a gerente. Sem
     iniciativa — quem confirma é sempre a loja. Não vão no talão (pedido de 18/12). */
  z.object({ acao: z.enum(["confirmado", "respondido"]), iniciativa: z.null(), antes: z.null(), depois: z.null() }),
]));

export type RegistoPedido = z.infer<typeof EsquemaRegistoPedido>;

export const EsquemaPedido = z.object({
  registo: z.array(EsquemaRegistoPedido).default([]),
  id: z.string(),
  referencia: z.string().regex(FORMATO_REFERENCIA),
  estado: z.enum(ESTADOS_PEDIDO),
  criadoEm: z.date(),
  levantamentoEm: z.date(),
  cliente: EsquemaCliente.extend({ contaId: z.string().nullable() }),
  linhas: z.array(EsquemaLinhaPedido).min(1),
  observacoes: z.string().nullable(),
  /** Mensagem da gerente para o cliente, separada das notas que ele escreveu ao pedir.
   * Opcional durante a ligação da BD; uma leitura antiga equivale a `null`.
   */
  observacoesDaLoja: z.string().trim().max(1000).nullable().optional(),
  /**
   * O que o cliente paga, **já com o desconto da loja**: o subtotal é
   * `totalCent + descontoCent` (`src/lib/desconto.ts`, migração `0013`).
   */
  totalCent: Cent,
  /**
   * A percentagem do desconto com que o pedido nasceu (`0` sem desconto). Fica no
   * pedido, e não se lê do código, porque a resposta da casa que fixa um preço sob
   * orçamento recalcula o desconto com ela, mesmo que a loja já o tenha desligado.
   */
  descontoPercentagem: z.number().int().min(0).max(100),
  /** O desconto em cêntimos, sobre o subtotal (`descontoCent` em `src/lib/desconto.ts`). */
  descontoCent: Cent,
  modoPagamento: z.enum(MODOS_PAGAMENTO),
  /** `null` é levantar na loja. */
  entrega: EsquemaEntregaDoPedido.nullable(),
  pagoOnlineCent: Cent,
  /** Só reembolsos `concluido`. O que falta pagar na loja calcula-se, não se guarda. */
  reembolsadoCent: Cent,
  /** Cada reembolso, com o seu estado (`pedidos.md` › Reembolsos). */
  reembolsos: z.array(EsquemaReembolso),
  /** O que a gerente já decidiu: o facto fica, o aviso sai (`pedidos.md` › Avisos tratados). */
  avisosTratados: z.array(z.enum(AVISOS_TRATAVEIS)),
  chegouTarde: z.boolean(),
  /** Só do Stripe. Um pedido pago na loja nunca o tem: paga-se no toque do `entregue`. */
  pagoEm: z.date().nullable(),
  /**
   * Quando ficou `confirmado` — ao nascer, se não tinha nada a confirmar. Fica
   * depois de entregue ou cancelado: o tempo de serviço mede-se daqui ao
   * `entregueEm` (`pedidos.md`).
   */
  confirmadoEm: z.date().nullable(),
  /**
   * Até quando a casa tem para responder a um `por-confirmar`: `criadoEm + 48 h`
   * corridas (`pedidos.md` › Expirar às 48 horas). `null` num pedido que nasceu
   * confirmado. Fica depois de ele mudar de estado.
   */
  expiraEm: z.date().nullable(),
  /** Quando o cliente aceitou a resposta da casa (`pedidos.md` › O aceite do cliente). */
  aceiteEm: z.date().nullable(),
  /**
   * A versão da proposta da casa: sobe a cada resposta com preço ou hora novos. O link do aceite
   * assina-a, e uma resposta revista invalida o link anterior. `0` é «nunca houve proposta».
   */
  propostaVersao: z.number().int().nonnegative().default(0),
  propostaEm: z.date().nullable().default(null),
  /** A hora que o cliente pediu, quando a proposta a mudou («12h00, em vez das 10h30»). */
  levantamentoAnteriorEm: z.date().nullable().default(null),
  /** Só num `expirado`, e sempre nele. */
  causaExpiracao: z.enum(CAUSAS_EXPIRACAO).nullable(),
  /** A primeira impressão que a impressora confirmou. Reimprimir não o muda. */
  impressoEm: z.date().nullable(),
  /**
   * Quando a impressora confirmou o **talão de cancelamento** (migração `0018`). Um cancelado com
   * `impressoEm` e sem isto está na fila: o aparelho do balcão imprime-o quando abrir.
   */
  talaoCancelamentoEm: z.date().nullable().default(null),
  versao: z.number().int().positive().default(1),
  alteradoEm: z.date().nullable().default(null),
  talaoAlteracaoEm: z.date().nullable().default(null),
  entregueEm: z.date().nullable(),
  canceladoEm: z.date().nullable(),
  /* A 0027 reescreve os pedidos antigos; até lá, as duas fontes leem «gerente» como «loja». */
  canceladoPor: z.union([z.enum(INICIATIVAS_CANCELAMENTO), z.literal("gerente").transform(() => "loja" as const)]).nullable(),
  /** A última vez que a gerente mudou o levantamento (`pedidos.md` › Mudar o levantamento). */
  reagendadoEm: z.date().nullable(),
  /**
   * A hora de levantamento antes do último reagendamento: o «inicialmente previsto» dos emails
   * `reagendado-*`. `null` se nunca foi reagendado, ou se o foi antes da migração `0015`. Não é o
   * `levantamentoAnteriorEm`, que é a hora pedida antes de uma proposta.
   */
  reagendadoDe: z.date().nullable().default(null),
});

export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];
export type LinhaPedido = z.infer<typeof EsquemaLinhaPedido>;
export type Pedido = z.infer<typeof EsquemaPedido>;
export type AvisoEdicao = {
  tipo: "tempo-producao" | "dia-sem-encomenda" | "esgotado-hoje" | "minimo-loja" | "minimo-entrega"
    | "entrega-gratis" | "diferenca-a-acertar";
  produtoId?: string;
  diferencaCent?: number;
};

export type EdicaoPedido = { pedido: Pedido; avisos: AvisoEdicao[]; mudou: boolean };
export type PedidoGuardado = z.input<typeof EsquemaPedido>;
export type Reembolso = z.infer<typeof EsquemaReembolso>;
export type AvisoTratavel = (typeof AVISOS_TRATAVEIS)[number];

/**
 * Os erros de criar um pedido. As ações devolvem-nos, nunca rebentam para o
 * browser, e o texto vem do `next-intl` (`robustez.md` › Erros).
 *
 * - `recusado`: a armadilha. A ação mostra o mesmo que um sucesso, para o robô
 *   não aprender nada.
 * - `indisponivel`: a vaga não existe para este cesto — ou o calendário ainda
 *   não pode ser calculado, porque falta a cozinha ou um tempo de produção.
 * - `demasiados-pedidos`: o limite de pedidos em curso por IP e por email.
 *   **Conta-o a base de dados**; a implementação provisória não o conta.
 *
 * - `entrega-*`: a morada de uma entrega (`pedidos.md` › Entrega ao domicílio).
 *   `entrega-fora`, `entrega-inconclusiva` e `entrega-falha-servico` são os
 *   veredictos da zona (`src/lib/zona-entrega.ts`); `entrega-indisponivel` é não
 *   haver entregas — desligadas, ou sem base de dados onde as guardar;
 *   `entrega-abaixo-do-minimo` é um cesto com menos de 20 € de produtos. Em todos,
 *   nada se grava, e o levantamento continua disponível.
 *
 * Não há erro para um artigo sem preço: desde o pagamento na loja, o pedido
 * nasce `por-confirmar` e a gerente fixa o preço ao responder (`pedidos.md` ›
 * Confirmar). O `sob-orcamento` que o recusava saiu.
 */
export type ErroCriarPedido =
  | "dados-invalidos"
  | "recusado"
  | "artigo-invalido"
  | "loja-em-pausa"
  | "abaixo-do-minimo-da-loja"
  | "indisponivel"
  | "vaga-cheia"
  | "demasiados-pedidos"
  | "entrega-indisponivel"
  | "entrega-fora"
  | "entrega-inconclusiva"
  | "entrega-falha-servico"
  /** A hora pedida de uma entrega fora do horário das entregas (`HORARIO_ENTREGA`, em `src/lib/entregas.ts`). */
  | "entrega-fora-de-horas"
  /** Uma entrega pedida para um dia sem entregas (`DIAS_SEM_ENTREGA`, em `src/lib/entregas.ts`). */
  | "entrega-dia-sem-entregas"
  /** Uma entrega com menos de 20 € de produtos (`MINIMO_ENTREGA_CENT`, em `src/lib/entregas.ts`). */
  | "entrega-abaixo-do-minimo";

export type ResultadoCriarPedido =
  | { ok: true; pedido: Pedido }
  | { ok: false; erro: ErroCriarPedido; linhas?: LinhaCotada[] };

// ——— A casa ———

/**
 * A configuração do motor de horários, com a cozinha a poder faltar. A casa já
 * deu a dela (06:00–11:00, no `json.ts`), mas uma casa gravada sem cozinha
 * continua a ser válida: sem cozinha não há calendário, e o site diz isso em vez
 * de inventar um.
 */
export type ConfiguracaoDaCasa = Omit<ConfiguracaoHorarios, "cozinha"> & {
  cozinha: HorarioSemanal | null;
  /**
   * As cores da afluência no calendário, em **percentagem do limite por vaga**,
   * em três degraus (decidido a 04/10): até `livre` é verde, até `media` é
   * amarelo-laranja, acima disso vermelho. Sem limite por vaga
   * (`limitePorVaga: null`) não há cores — percentagem de nada não quer dizer
   * nada. A gerente afina no painel (#45).
   */
  limiaresAfluencia: { livre: number; media: number };
};

export type DefinicoesLoja = {
  /** Desligada por defeito (`pedidos.md` › Cancelar). */
  aceitarCancelamentosSite: boolean;
  devolverSinalAoCancelar: boolean;
  valorMinimoCent: number | null;
  /** A loja em pausa (`painel-balcao.md`). `null` = aberta. */
  pausaAte: Date | null;
};

/**
 * A ordem por que a ementa se lê: as cartas, as categorias dentro de cada uma,
 * os títulos dentro das bebidas. É um dado e não uma regra — a gerente vai
 * poder criar categorias — e não sai da ordem do catálogo, que é outra: o
 * impresso põe os pratos antes dos doces, o JSON não.
 */
export type OrdemEmenta = {
  cartas: string[];
  /**
   * **A gerente escolhe-a no painel** (#87, `guardarOrdemCategorias`). Até ela
   * mexer, é a do impresso. Vale para a ementa e para as encomendas; dentro de
   * cada categoria os artigos vão por ordem alfabética (`src/lib/ordenar.ts`).
   */
  categorias: string[];
  subcategorias: string[];
};

// ——— As famílias e as categorias (26/11) ———

/** Uma secção (27/11): o terceiro nível, dentro de uma categoria só. */
export type Seccao = { id: string; nome: Texto; categoriaId: string };

/** Uma categoria da gerente, dentro de uma família, com as secções dela pela ordem dela. */
export type Categoria = { id: string; nome: Texto; familiaId: string; seccoes: Seccao[] };

/**
 * O nível de cima da `/encomendas` (pedido de 26/11): Kit Festas, Bolo e mesa
 * decorada, Boxes, Da carta, Natal… **Pela ordem da gerente**, as categorias
 * também, e sem as arquivadas. O `id` é a âncora da secção, e nunca muda.
 */
/**
 * `oculta` é o «olhinho» fechado (ponto 45, migração `0022`): só o painel recebe
 * famílias ocultas com produtos — a loja já não vê os produtos delas, e uma
 * família sem produtos não chega à `/encomendas` (`familiasComProdutos`).
 */
export type Familia = { id: string; nome: Texto; categorias: Categoria[]; oculta?: true };

type Texto = z.infer<typeof Texto>;

const NomeDaGerente = z.string().trim().min(1).max(60);
const IdDoCatalogo = z.string().regex(/^[a-z0-9-]+$/).max(80);

/**
 * O que a gerente grava em «Famílias e categorias»: **a árvore inteira**, pela
 * ordem nova. Uma família ou uma categoria **sem `id` é nova**, e o servidor
 * dá-lhe um a partir do nome. Uma que existia e não vem é **apagada**. Mover
 * uma categoria para outra família é pô-la debaixo dela: os produtos vão com
 * ela.
 *
 * **Apagar uma categoria com produtos pede um destino** (27/11): em `destinos`,
 * o id da que sai → o id da categoria para onde os produtos dela passam, que
 * tem de existir e ficar na árvore. Todos passam, arquivados incluídos, e só
 * depois a categoria sai — nada se perde e os pedidos antigos continuam a
 * apontar para os mesmos produtos. Sem destino, recusa-se. Apagar uma família
 * é não a mandar, nem às categorias dela.
 *
 * **As secções vêm dentro de cada categoria** (27/11), com as mesmas regras de
 * id e de nome. Uma secção não muda de categoria (os produtos dela deixavam de
 * bater certo com a chave composta). Apagar uma secção com produtos não pede
 * destino: os produtos ficam na categoria, sem secção — continuam à vista.
 */
export const EsquemaFamilias = z
  .object({
    familias: z
      .array(
        z
          .object({
            id: IdDoCatalogo.optional(),
            nome: NomeDaGerente,
            /* O olhinho (ponto 45). Sem ele, fica como estava gravado. */
            oculta: z.boolean().optional(),
            categorias: z
              .array(
                z
                  .object({
                    id: IdDoCatalogo.optional(),
                    nome: NomeDaGerente,
                    seccoes: z
                      .array(z.object({ id: IdDoCatalogo.optional(), nome: NomeDaGerente }).strict())
                      .max(40)
                      .default([]),
                  })
                  .strict(),
              )
              .max(60),
          })
          .strict(),
      )
      .min(1)
      .max(30),
    destinos: z.record(IdDoCatalogo, IdDoCatalogo).optional(),
  })
  .strict();

export type EntradaFamilias = z.input<typeof EsquemaFamilias>;

// ——— O painel ———

export const PAPEIS = ["funcionario", "gerente"] as const;
export type Papel = (typeof PAPEIS)[number];

/**
 * Quem está a mexer, e quando. ⚠️ O `papel` sai da **sessão do painel** (#33),
 * nunca do formulário — como o `contaId` do pedido. Um papel mandado pelo
 * browser era um funcionário a escrever «gerente» e a mudar preços.
 */
export type ContextoPainel = { papel: Papel; agora: Date; sessao: { id: string; dispositivo: string } };

/**
 * - `sem-permissao`: o papel não chega. Verifica-se no `index.ts`, antes de a
 *   fonte ser chamada (regra 8 do AGENTS.md: esconder um botão não é proteger).
 * - `dados-invalidos`: com `campos`, os nomes dos campos que falharam, para o
 *   formulário os marcar.
 * - `nao-existe`: o id não é de produto nem de pedido nenhum.
 * - `estado-mudou`: o pedido já não está no estado de que a ação parte (alguém
 *   o cancelou, ou outro dispositivo já lhe tocou). O painel recarrega a lista.
 * - `falta-cobrar`: entregar um pedido com dinheiro em falta sem confirmar que
 *   se cobrou (`painel-balcao.md` › Entregar).
 * - `fora-do-prazo`: o balcão a desfazer um «entregue» depois dos 5 minutos.
 * - `indisponivel`: a fonte ainda não sabe gravar isto. Desde a #152 (as opções
 *   do bolo, tabela `opcoes_bolo`) nenhuma o devolve; fica para a próxima
 *   escrita que chegue ao painel antes da tabela dela.
 */
export type ErroPainel =
  | "pedido-mudou"
  | "vaga-cheia"
  | "sob-orcamento"
  | "sem-permissao"
  | "dados-invalidos"
  | "nao-existe"
  | "estado-mudou"
  | "falta-cobrar"
  | "fora-do-prazo"
  /** Cancelar uma entrega por falta de pagamento antes de acabar o prazo da transferência. */
  | "ainda-no-prazo"
  | "indisponivel";

/**
 * A resposta da casa a um pedido que espera por ela (`pedidos.md` › Confirmar e › O aceite do
 * cliente). Sem preços novos nem hora nova, é o «sim» — `confirmado`, e pode dá-lo o balcão. Com um
 * preço para uma linha sem preço, ou com outra hora, é uma **proposta** — `a-aguardar-aceite`, só da
 * gerente, porque fixa dinheiro. Responder outra vez a um `a-aguardar-aceite` revê a proposta, e o
 * link anterior deixa de aceitar.
 *
 * Os preços são **unitários**, em cêntimos, por posição da linha; o total de cada linha e do pedido
 * calcula-os o servidor. Só se fixam linhas sem preço, ou já fixadas numa proposta anterior: o
 * preço que o cliente viu ao pedir não se muda por aqui.
 */
export const EsquemaResposta = z.object({
  /** Ausente mantém a mensagem; `null` ou texto vazio retira-a. Só a gerente escreve. */
  observacoesDaLoja: z.string().trim().max(1000).nullable().optional(),
  precos: z
    /* Um teto de 10 000 € por unidade: um zero a mais por engano, vezes a quantidade, passava do
       `integer` do Postgres e rebentava ao gravar, em vez de ser recusado como dado inválido. */
    .array(z.object({ posicao: z.number().int().nonnegative(), precoUnitarioCent: Cent.max(1_000_000) }))
    .max(50),
  /** ISO, ou `null` para manter a hora. */
  levantamentoEm: z.string().nullable(),
  /**
   * O orçamento de uma entrega (#186, etapa 4): o custo, e o fim do intervalo quando a casa
   * propõe um (o início é a hora). **Obrigatório numa entrega e proibido num levantamento**,
   * e quem o confere é o `planearResposta`. Vem inteiro em cada proposta, também numa revista:
   * a página do cliente mostra a última, e não uma soma de remendos.
   */
  entrega: z
    .object({
      /* Um teto de 100 €: dentro dos 6 km, mais do que isso é um zero a mais por engano, e o
         cliente via-o no orçamento antes de a casa dar por ele. */
      custoCent: Cent.max(10_000),
      /** ISO, ou `null` para uma hora certa. */
      ate: z.string().nullable(),
    })
    .nullable()
    .default(null),
});
export type EntradaResposta = z.input<typeof EsquemaResposta>;

/**
 * O resultado do aceite ou da recusa pelo link do email. Um link de um pedido que já não espera o
 * aceite (aceite, cancelado, revisto) devolve `estado-mudou` **com o pedido**, para a página mostrar
 * em que ficou, sem mudar nada (`pedidos.md` › O orçamento e o aceite).
 */
export type ResultadoProposta =
  | { ok: true; pedido: Pedido }
  | { ok: false; erro: "nao-existe" }
  | { ok: false; erro: "estado-mudou"; pedido: Pedido };

/**
 * O que o `eliminarProduto` fez: `apagado` se saiu da base de dados, e o produto
 * como estava — o nome para a mensagem, as fotos para apagar do Blob quando
 * `apagado` (as de um marcado ficam, para o poder trazer de volta à mão).
 */
export type ProdutoEliminado = { apagado: boolean; produto: Produto };

/** As escritas devolvem um resultado e nunca rebentam para o browser (`robustez.md`). */
export type ResultadoPainel<T> =
  | { ok: true; valor: T }
  | { ok: false; erro: ErroPainel; campos?: string[] };

/**
 * Um produto como a gerente o grava. Sem o `id`, que se gera no servidor a
 * partir do nome e **nunca muda** (vai no URL e nos cestos de quem já o
 * juntou); sem o arquivado, o fora de venda e o esgotado, que têm funções
 * próprias. Uma variante nova vem sem `id`; uma que já existia traz o seu.
 */
export const EsquemaEntradaProduto = EsquemaProduto.omit({
  tempoProducaoDeExemplo: true,
  familiaOculta: true,
  id: true,
  arquivado: true,
  foraDeVenda: true,
  esgotadoNoDia: true,
})
  .extend({
    alergeniosRevistos: z.boolean().default(false),
    variantes: z.array(EsquemaVariante.extend({ id: z.string().min(1).max(100).optional() })).min(1),
    /* As peças da #88 também nascem sem id, que o servidor dá. ⚠️ Uma variância
       ou um extra **com** o id de outro produto é o «ligar»: grava-se por cima
       desse, e muda em todos os que o têm. */
    variancias: z
      .array(
        EsquemaVariancia.extend({
          id: IdPeca.optional(),
          escolhas: z.array(EsquemaVariancia.shape.escolhas.element.extend({ id: IdPeca.optional() })).min(1).max(40),
        }),
      )
      .max(20)
      .default([]),
    opcoes: z.array(EsquemaOpcao.extend({ id: IdPeca.optional() })).max(30).default([]),
    extras: z.array(EsquemaExtra.extend({ id: IdPeca.optional() })).max(30).default([]),
  })
  .strict()
  .superRefine((produto, ctx) => {
    /* Um composto escolhe-se pelo grupo, e o que leva já traz as variâncias dos
       simples: as opções e os extras são do simples (`painel-gerente.md`). */
    if (produto.tipo === "composto") {
      for (const campo of ["variancias", "opcoes", "extras"] as const) {
        if (produto[campo].length > 0) ctx.addIssue({ code: "custom", path: [campo], message: "só num simples" });
      }
    } else if (produto.variantes.some((v) => v.leva.length > 0)) {
      ctx.addIssue({ code: "custom", path: ["variantes"], message: "só um composto leva produtos" });
    }
    for (const variante of produto.variantes) {
      const levados = variante.leva.map((l) => l.produtoId);
      if (new Set(levados).size !== levados.length) {
        ctx.addIssue({ code: "custom", path: ["variantes"], message: "produto repetido no grupo" });
      }
    }
    const repetidos = (lista: readonly { id?: string }[]) => {
      const ids = lista.flatMap((x) => (x.id ? [x.id] : []));
      return new Set(ids).size !== ids.length;
    };
    if (repetidos(produto.variancias) || produto.variancias.some((v) => repetidos(v.escolhas))) {
      ctx.addIssue({ code: "custom", path: ["variancias"], message: "id repetido" });
    }
    if (repetidos(produto.opcoes)) ctx.addIssue({ code: "custom", path: ["opcoes"], message: "id repetido" });
    if (repetidos(produto.extras)) ctx.addIssue({ code: "custom", path: ["extras"], message: "id repetido" });
    /* ⚠️ Na venda à distância os alergénios têm de estar disponíveis antes da
       compra. `null` é «ninguém respondeu», e não conta como «não tem»
       (`painel-gerente.md` › Sem alergénios respondidos). */
    if ((produto.aVendaOnline || produto.alergeniosRevistos) && produto.alergenios === null) {
      ctx.addIssue({ code: "custom", path: ["alergenios"], message: "por responder" });
    }
    /* A ementa agrupa-se por `{carta}-{categoria}`: um artigo sem as duas não
       tinha secção onde aparecer. */
    if (produto.familia === "ementa") {
      if (produto.carta === null) ctx.addIssue({ code: "custom", path: ["carta"], message: "em falta" });
      if (produto.categoria === null) ctx.addIssue({ code: "custom", path: ["categoria"], message: "em falta" });
    }
    /* À unidade, o mínimo e o passo contam peças inteiras, sem depender de um peso. */
    if (produto.encomendaEm === "un" && produto.unidade !== "kg") {
      ctx.addIssue({ code: "custom", path: ["encomendaEm"], message: "só ao kg" });
    }
    if (produto.encomendaEm === "un" && produto.unidade === "kg" && !(Number.isInteger(produto.quantidadeMinima) && Number.isInteger(produto.multiplo))) {
      ctx.addIssue({ code: "custom", path: ["quantidadeMinima"], message: "em unidades inteiras" });
    }
    if ((produto.origem === "ementa") !== (produto.familia === "ementa")) {
      ctx.addIssue({ code: "custom", path: ["familia"], message: "não bate com a origem" });
    }
    const ids = produto.variantes.flatMap((v) => (v.id ? [v.id] : []));
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["variantes"], message: "id repetido" });
    }
  })
  .transform((produto) => ({
    ...produto,
    boloPersonalizavel: produto.familia === "medida" ? produto.boloPersonalizavel : true,
    boloCobertura: produto.familia === "medida" && produto.boloPersonalizavel ? produto.boloCobertura : null,
  }));

export type EntradaProduto = z.input<typeof EsquemaEntradaProduto>;

/* O motor rebenta com uma configuração impossível (`horarios.ts`); aqui
   recusa-se antes de a gravar, com o campo certo marcado. */
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const EsquemaIntervalo = z
  .object({ abre: z.string().regex(HORA), fecha: z.string().regex(HORA).or(z.literal("24:00")) })
  .strict()
  .refine(({ abre, fecha }) => abre < fecha, { message: "fecha antes de abrir", path: ["fecha"] });

/* Por ordem e sem se tocarem: dois períodos sobrepostos contavam as horas de
   cozinha duas vezes. */
const EsquemaDia = z
  .array(EsquemaIntervalo)
  .max(4)
  .refine((dia) => dia.every((p, i) => i === 0 || dia[i - 1].fecha <= p.abre), {
    message: "períodos sobrepostos ou fora de ordem",
  });

const EsquemaSemana = z
  .object({
    domingo: EsquemaDia,
    segunda: EsquemaDia,
    terca: EsquemaDia,
    quarta: EsquemaDia,
    quinta: EsquemaDia,
    sexta: EsquemaDia,
    sabado: EsquemaDia,
  })
  .strict() satisfies z.ZodType<HorarioSemanal>;

/** O que a gerente grava na secção Horários (`painel-gerente.md`). */
export const EsquemaHorarios = z
  .object({
    loja: EsquemaSemana,
    /** Pode continuar `null` até a casa a dar: o calendário fica «a confirmar». */
    cozinha: EsquemaSemana.nullable(),
    diasFechados: z
      .array(
        z
          .object({
            data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            fecha: z.enum(["cozinha", "loja", "ambas"]),
          })
          .strict(),
      )
      .max(366),
    duracaoVagaMinutos: z.number().int().min(5).max(240),
    limitePorVaga: z.number().int().positive().nullable(),
    diasAFrente: z.number().int().min(0).max(365),
    limiaresAfluencia: z
      .object({ livre: z.number().int().min(0).max(100), media: z.number().int().min(0).max(100) })
      .strict()
      .refine(({ livre, media }) => livre < media, { message: "livre tem de ser menor", path: ["livre"] }),
  })
  .strict() satisfies z.ZodType<ConfiguracaoDaCasa>;

/**
 * A ordem das categorias como a gerente a grava (#87): **todas as que existem,
 * cada uma uma vez**, pela ordem nova. Repetidas recusam-se aqui; faltar uma ou
 * trazer uma que não existe recusa-o a fonte, que sabe quais há. Uma categoria
 * esquecida não ia para o fim — desaparecia da ementa, porque a navegação sai
 * desta lista (`categoriasDaCarta`).
 */
export const EsquemaOrdemCategorias = z
  .object({
    categorias: z
      .array(z.string().min(1).max(60))
      .min(1)
      .max(50)
      .refine((lista) => new Set(lista).size === lista.length, { message: "categoria repetida" }),
  })
  .strict();

export type EntradaOrdemCategorias = z.input<typeof EsquemaOrdemCategorias>;

/** O que a gerente grava em Definições. A pausa tem função própria (`pausarLoja`). */
export const EsquemaDefinicoes = z
  .object({
    aceitarCancelamentosSite: z.boolean(),
    devolverSinalAoCancelar: z.boolean(),
    valorMinimoCent: Cent.nullable(),
  })
  .strict();

/**
 * A procura de pedidos do painel: as listas do balcão, o arquivo, a pesquisa e
 * os filtros da gerente são todos isto. Vem do browser, por isso valida-se.
 *
 * - `texto`: parte da referência (`4F7K`) ou do nome do cliente, sem contar
 *   maiúsculas nem acentos — quem liga diz «é a encomenda da Márcia».
 * - `cursor`: opaco. O browser devolve o `seguinte` da página anterior e não o
 *   interpreta; a base de dados escolhe o que lá põe (`robustez.md` › paginação).
 * - `ordem`: `levantamento` (o mais cedo primeiro, para as listas do dia) ou
 *   `recentes` (o último criado primeiro, para o arquivo).
 */
export const EsquemaFiltroPedidos = z
  .object({
    estados: z.array(z.enum(ESTADOS_PEDIDO)).min(1).optional(),
    levantamentoDesde: z.date().optional(),
    levantamentoAte: z.date().optional(),
    texto: z.string().trim().min(2).max(100).optional(),
    ordem: z.enum(["levantamento", "recentes"]).default("levantamento"),
    cursor: z.string().max(200).nullable().default(null),
    limite: z.number().int().min(1).max(100).default(50),
  })
  .strict();

export type FiltroPedidos = z.input<typeof EsquemaFiltroPedidos>;

/** Uma página. `seguinte` é `null` na última. */
export type PaginaPedidos = { pedidos: Pedido[]; seguinte: string | null };

/**
 * O que espera pela gerente no topo do painel (`painel-gerente.md` › Precisa de
 * atenção). Só os pedidos que ainda vão ser levantados: depois do dia, o aviso
 * já não serve de nada e sai sozinho, sem ninguém o ter de dispensar.
 *
 * Os três do Stripe estão já declarados, para o painel os saber mostrar; a
 * implementação provisória nunca os devolve, porque não há pagamentos (#42, #43,
 * #49). Os produtos por preencher não estão aqui: contam-se com o
 * `contarPorPreencher` (`src/lib/painel.ts`) sobre o `produtosDoPainel`.
 */
export type AvisoAtencao =
  | { tipo: "chegou-tarde"; pedidoId: string; referencia: string }
  | { tipo: "possivel-duplicado"; pedidoIds: [string, string]; referencias: [string, string] }
  | { tipo: "dia-fechado"; pedidoId: string; referencia: string; data: string }
  | { tipo: "reembolso-falhado"; pedidoId: string; referencia: string }
  | { tipo: "disputa"; pedidoId: string; referencia: string }
  | { tipo: "apanhado-pela-verificacao"; pedidoId: string; referencia: string };

/**
 * O que o painel lê e escreve. Cada função recebe o `ContextoPainel`; **quem
 * pode chamar cada uma decide-o o `index.ts`**, e a implementação recebe só as
 * chamadas que já passaram. O que vem do browser entra como `unknown`.
 */
export type FontePainel = {
  /**
   * Todos, arquivados incluídos. ⚠️ **Como estão gravados**: no modo de teste,
   * os tempos de exemplo tapam o que está por preencher só nas leituras da loja,
   * nunca aqui — senão a gerente gravava um tempo inventado como se fosse dela.
   */
  produtosDoPainel(ctx: ContextoPainel): Promise<Produto[]>;
  /**
   * A configuração da casa **como está gravada** — a que a gerente vê e edita em
   * «Horários». ⚠️ No modo de teste, o `configuracaoDaCasa` da loja tapa a
   * cozinha e o limite que faltam com os de exemplo, para o calendário
   * funcionar; se o painel lesse esse, a gerente gravava a cozinha de exemplo
   * como sendo a dela. Os dois papéis leem-na.
   */
  configuracaoDoPainel(ctx: ContextoPainel): Promise<ConfiguracaoDaCasa>;
  criarProduto(entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<Produto>>;
  editarProduto(id: string, entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<Produto>>;
  arquivarProduto(id: string, arquivado: boolean, ctx: ContextoPainel): Promise<ResultadoPainel<Produto>>;
  /**
   * «Eliminar» (ponto 44 do feedback da Andreia, 03/12/2026): tira um produto
   * **arquivado** de vez, também do painel. Só gerente. Se nada aponta para ele
   * (nenhum pedido, nenhum kit), apaga-se de verdade — `apagado: true`, e as
   * fotos dele ficam para quem chama apagar do Blob. Se já esteve num pedido,
   * fica na base com `eliminado_em` e nenhuma leitura o devolve: um pedido nunca
   * se perde (`base-de-dados.md` › a `0020`). Recusa (`dados-invalidos`) um que
   * não esteja arquivado (`campos: ["arquivado"]`) ou que um kit ainda leve
   * (`campos: ["kits"]`): é no kit que se tira. `nao-existe` num já eliminado.
   */
  eliminarProduto(id: string, ctx: ContextoPainel): Promise<ResultadoPainel<ProdutoEliminado>>;
  /** Guarda o dia de Lisboa do `ctx.agora`, ou limpa com `false`. */
  marcarEsgotadoHoje(id: string, esgotado: boolean, ctx: ContextoPainel): Promise<ResultadoPainel<Produto>>;
  tirarDeVenda(id: string, fora: boolean, ctx: ContextoPainel): Promise<ResultadoPainel<Produto>>;
  guardarHorarios(entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<ConfiguracaoDaCasa>>;
  guardarDefinicoes(entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<DefinicoesLoja>>;
  /** `null` retoma. O fim de cada opção do balcão calcula-o o `fimDaPausa` (`src/lib/painel.ts`). */
  pausarLoja(ate: Date | null, ctx: ContextoPainel): Promise<ResultadoPainel<DefinicoesLoja>>;
  /**
   * A ordem das categorias da ementa (#87), como `EsquemaOrdemCategorias`: uma
   * permutação das que o `ordemDaEmenta` devolve — senão `dados-invalidos`. Só
   * gerente. Devolve a ordem inteira, já com a nova; lê-se depois pelo
   * `ordemDaEmenta`, como sempre.
   */
  guardarOrdemCategorias(entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<OrdemEmenta>>;
  /**
   * As famílias e as categorias, todas de uma vez (`EsquemaFamilias`). Só
   * gerente. Recusa com `dados-invalidos` um `id` que não existe ou repetido, um
   * nome repetido (na mesma família, para as categorias) e apagar uma categoria
   * com produtos. Devolve a árvore já gravada, como o `familias` a lê.
   */
  guardarFamilias(entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<Familia[]>>;
  /**
   * As opções do bolo personalizado, todas de uma vez (`painel-gerente.md` ›
   * Bolos personalizados). Só a gerente. Na base de dados ficam na tabela
   * `opcoes_bolo` (#152): a primeira gravação cria a linha, as outras
   * substituem-na, e ganha a última.
   */
  guardarOpcoesDoBolo(entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<OpcoesBolo>>;

  // Pedidos

  listarPedidos(filtro: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<PaginaPedidos>>;
  pedidoDoPainel(id: string, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /**
   * `confirmado → entregue` num pedido pago na loja, ou `pago → entregue` no do
   * Stripe, **condicional**: dois toques ao mesmo tempo (ou em dois
   * dispositivos) entregam uma vez, e o segundo recebe o pedido já entregue.
   * Pago na loja, o dinheiro entra nesse toque e o `faltaCobrada` não conta. No
   * do Stripe, com dinheiro em falta, só com `faltaCobrada: true` — o painel
   * pergunta «Recebeu os 12,50 € em falta?» antes, e o servidor não confia que
   * perguntou.
   */
  marcarEntregue(id: string, faltaCobrada: boolean, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /**
   * Grava o `impressoEm`: a impressora confirmou o primeiro talão (`impressao.md`).
   * Quem imprime é o aparelho da loja, porque o servidor não chega à rede dela; isto
   * só regista que saiu. **Condicional**: só grava se ainda não havia, e um
   * reimprimir, ou o mesmo talão confirmado por dois aparelhos, devolve o pedido
   * como está, sem erro — a primeira impressão não se reescreve. Qualquer pessoa
   * da equipa.
   */
  marcarImpresso(id: string, ctx: ContextoPainel, edicao?: Date): Promise<ResultadoPainel<Pedido>>;
  /**
   * Grava o `talaoCancelamentoEm`: a impressora confirmou o talão de cancelamento. Só num
   * `cancelado` que teve o primeiro talão (`estado-mudou` nos outros); **condicional** como o
   * `marcarImpresso` — a primeira fica, e um reimprimir devolve o pedido como está. Qualquer
   * pessoa da equipa.
   */
  marcarCancelamentoImpresso(id: string, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /**
   * `entregue → confirmado` (pago na loja) ou `entregue → pago` (Stripe): volta
   * ao estado de onde veio. ⚠️ **A fonte verifica também o prazo**, porque depende do pedido: o balcão só nos 5 minutos a seguir ao
   * `entregueEm`; a gerente a qualquer momento (`pedidos.md`).
   */
  desfazerEntregue(id: string, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /**
   * Marca a transferência de uma entrega como recebida (`pedidos.md` › O orçamento e o aceite):
   * **qualquer pessoa da equipa**, porque quem foi ao banco é quem o regista. Guarda quando e com
   * que papel, e **não muda o estado**. Só numa entrega aceite (`confirmado`) ou já `entregue` — a
   * cozinha não espera pela transferência. **Condicional**: o segundo toque encontra-a marcada e
   * recebe o pedido como está, com a primeira marca. Num `confirmado`, grava na mesma instrução o
   * `transferencia-recebida-cliente` (T08); numa já entregue não, que dizia «será entregue».
   */
  marcarTransferenciaRecebida(id: string, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /**
   * `confirmado → cancelado` de uma entrega cuja transferência não chegou: **qualquer pessoa da
   * equipa**, mas só sem a transferência marcada e **com o prazo dela acabado** — antes disso é
   * `ainda-no-prazo`, e cancelar por outra razão é o `cancelarPedido` da equipa. O servidor
   * confere as três coisas na própria instrução. Fica `canceladoPor = loja` («a casa», seja quem
   * tocar), e grava na mesma instrução o `cancelado-sem-pagamento-cliente` (T15). Nada no site
   * chama isto sozinho. O segundo toque encontra-a cancelada e recebe-a como está.
   */
  cancelarSemPagamento(id: string, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  precisaDeAtencao(ctx: ContextoPainel): Promise<ResultadoPainel<AvisoAtencao[]>>;

  // Decisões do painel. A permissão de cada operação vive em papeis.ts.

  /** Dá um aviso por tratado. O facto (`chegouTarde`, o dia fechado) fica. */
  tratarAviso(id: string, tipo: AvisoTratavel, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /** A equipa edita um confirmado ou um pedido ainda dentro do prazo para confirmar. */
  editarPedido(id: string, entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<EdicaoPedido>>;
  preverEdicao(id: string, entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<EdicaoPedido>>;
  /**
   * Muda o levantamento de um pedido `confirmado` ou `pago`, depois de acordado com o cliente.
   * `levantamentoEm` em ISO; tem de ser uma hora em que a loja abre e com vaga
   * (`validarLevantamento` com o horário da loja), e no futuro. A vaga antiga liberta-se na mesma
   * transação, e a hora de antes fica em `reagendadoDe`. Pago na loja, grava na mesma instrução o
   * `reagendado-cliente` e o `reagendado-loja` (T09). A mesma hora não é um reagendamento:
   * devolve o pedido como está, sem gravar nada nem avisar ninguém. Falta o talão de alteração
   * (`impressao.md`, #47).
   */
  reagendarPedido(id: string, levantamentoEm: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /**
   * `→ cancelado`, pela equipa (só a gerente se houver dinheiro recebido): um pedido pago na loja `por-confirmar`,
   * `a-aguardar-aceite` ou `confirmado`, ou um `pago` do Stripe. Com o reembolso
   * escolhido: `0` é nenhum, e nunca mais do que o pago online ainda por
   * devolver — pago na loja, só `0`. Liberta a vaga. Um `por-confirmar` com
   * prazo terminado é recusado, mesmo antes da limpeza.
   *
   * `iniciativa` (`INICIATIVAS_CANCELAMENTO`) vai para o `canceladoPor`; outra coisa é
   * `dados-invalidos` com `campos: ["iniciativa"]`. **Recusar é esta mesma ação**: a casa a
   * cancelar um pedido pago na loja que nunca confirmou (`eRecusa`, em `src/lib/painel.ts`). Pago na
   * loja, grava na mesma instrução o email ao cliente: `recusado-cliente` (T16) numa recusa, senão
   * `cancelado-cliente` (T11 com `cliente`, T12 com `loja`). Com o Stripe, que dorme, nenhum.
   */
  cancelarPedido(
    id: string,
    reembolsoCent: number,
    iniciativa: unknown,
    ctx: ContextoPainel,
  ): Promise<ResultadoPainel<Pedido>>;
  /**
   * A resposta da casa (`EsquemaResposta`): confirma um `por-confirmar`, ou faz uma proposta com
   * preços ou hora novos e passa-o a `a-aguardar-aceite` — ou revê a proposta de um que já espera
   * o aceite. **Condicional** ao pedido estar como foi lido (estado, versão e hora): dois aparelhos
   * a responder ao mesmo tempo respondem uma vez. Grava, na mesma instrução, o email ao cliente
   * (`emails_por_enviar`). Confirmar é da equipa; propor é só da gerente, e quem o verifica é a
   * fonte, porque depende do que se envia.
   */
  responderPedido(id: string, entrada: unknown, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /**
   * Um reembolso sem cancelar (um artigo que faltou), num pedido **pago,
   * entregue ou cancelado** — cancelado sem reembolso e devolvido mais tarde.
   */
  reembolsarPedido(id: string, valorCent: number, ctx: ContextoPainel): Promise<ResultadoPainel<Pedido>>;
  /**
   * Um número que muda sempre que um pedido muda. É o que o painel pergunta de
   * 10 em 10 segundos, **servido da cache da Vercel** e invalidado a cada
   * alteração — o painel só vai à base de dados quando ele muda, e ela pode
   * dormir (`painel.md`, regra 6). Não diz nada sobre os pedidos, por isso não
   * pede papel nem sessão.
   */
  versaoPedidos(): Promise<number>;
};

// ——— A fronteira ———

/**
 * O que a base de dados tem de implementar para substituir os JSON: a loja e o
 * painel. Tudo `async`, já hoje, para as páginas não mudarem nesse dia.
 *
 * O que vem do browser entra como `unknown` e valida-se lá dentro: é o único
 * sítio em que se pode confiar que a validação acontece.
 */
export type FonteDeDados = FonteLoja & FontePainel & FonteEmails;

export type FonteLoja = {
  /**
   * **Pela ordem do catálogo** (a `posicao`), que é a dos kits, dos bolos e das
   * boxes. O `index.ts` reordena só os artigos com carta e categoria (#87): as
   * categorias pela ordem da gerente e os nomes por ordem alfabética
   * (`src/lib/ordenar.ts`). A base de dados não precisa de saber ordenar
   * português, mas ⚠️ **não pode deixar cair o `ORDER BY posicao`**: sem ele, os
   * kits trocam de lugar na `/encomendas` ao sabor do Postgres.
   */
  listarProdutos(filtro?: FiltroProdutos): Promise<Produto[]>;
  produtoPorId(id: string): Promise<Produto | null>;
  ordemDaEmenta(): Promise<OrdemEmenta>;
  /**
   * As famílias e as categorias, pela ordem da gerente (26/11), sem as
   * arquivadas. É o que desenha a `/encomendas`, e o que o painel edita.
   */
  familias(): Promise<Familia[]>;
  configuracaoDaCasa(): Promise<ConfiguracaoDaCasa>;
  definicoesLoja(): Promise<DefinicoesLoja>;
  /** ⚠️ **Nunca em cache** (`robustez.md`): uma vaga em cache vende-se duas vezes. */
  ocupacao(desde: Date, ate: Date): Promise<VagaOcupada[]>;
  cotarCesto(linhas: unknown): Promise<ResultadoCotacao>;
  /**
   * As opções do bolo personalizado, desligadas incluídas: o configurador mostra
   * só as ligadas, e o servidor recusa as outras (`validarBolo`).
   */
  opcoesDoBolo(): Promise<OpcoesBolo>;
  criarPedido(entrada: unknown, contexto: ContextoPedido): Promise<ResultadoCriarPedido>;
  pedidoPorReferencia(referencia: string): Promise<Pedido | null>;
  /**
   * O cliente aceita a proposta pelo link do email: `a-aguardar-aceite → confirmado`, **só na versão
   * que o link assina** — uma proposta revista já não se aceita pelo link antigo. Grava `aceiteEm` e
   * `confirmadoEm`, e os emails ao cliente e à loja, numa instrução só. ⚠️ A credencial do link
   * verifica-a quem chama (`src/lib/proposta.ts`), antes de chegar aqui: a referência sozinha não
   * autoriza nada.
   */
  aceitarProposta(referencia: string, versao: number, agora: Date): Promise<ResultadoProposta>;
  /**
   * O cliente recusa a proposta pelo link: `a-aguardar-aceite → cancelado`, com `canceladoPor =
   * cliente`, sem custos (`pedidos.md` § 4). Liberta a vaga. As mesmas condições do aceite.
   */
  recusarProposta(referencia: string, versao: number, agora: Date): Promise<ResultadoProposta>;
};

/** A fila interna do servidor. O destinatário é o fixado na transação original. */
export type LinhaEmail = {
  id: string;
  pedidoId: string;
  modelo: string;
  destinatario: string;
  criadoEm: Date;
  tentativas: number;
  ultimaTentativaEm: Date | null;
  ultimoErro: string | null;
  enviadoEm: Date | null;
};

export type FonteEmails = {
  emailsPendentes(opcoes: { agora: Date; limite: number }): Promise<LinhaEmail[]>;
  reservarEmail(id: string, agora: Date): Promise<LinhaEmail | null>;
  /** A tentativa devolvida pela reserva identifica o dono; um processo antigo não termina a nova. */
  marcarEmailEnviado(reserva: LinhaEmail, agora: Date): Promise<void>;
  registarFalhaEmail(reserva: LinhaEmail, codigo: string, definitiva: boolean): Promise<void>;
  pedidoDoEmail(pedidoId: string): Promise<Pedido | null>;
  emailsFalhados(limite: number): Promise<(LinhaEmail & { saltado: boolean })[]>;
};

// ——— As contas de cliente (`base-de-dados.md` › As contas de cliente) ———

/**
 * Por onde se entra numa conta de cliente. O `Fornecedor` de `src/lib/conta.ts`
 * sai daqui; vive aqui porque o esquema a usa num `CHECK`, e mudá-la tem de
 * gerar uma migração.
 */
export const FORNECEDORES_CONTA = ["google", "facebook"] as const;
