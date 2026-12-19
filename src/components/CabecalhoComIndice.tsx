/**
 * O herói tijolo com o índice da página em botões: o do catálogo e o das
 * perguntas frequentes.
 *
 * Vive num componente só porque os botões têm de ser **os mesmos** nas duas
 * páginas (pedido de 10/12): uma cópia da classe em cada página era garantir
 * que uma delas ficava para trás no próximo ajuste.
 *
 * ⚠️ **O índice está dentro do herói e não numa barra colada.** O catálogo tem
 * várias secções e mede vários ecrãs; sem isto, quem vem buscar uma box tem de
 * percorrer os kits de festa todos. Uma barra fixa era mais uma coisa a tapar
 * conteúdo no telemóvel — aqui vê-se uma vez, no princípio, que é quando se
 * decide para onde ir. No telemóvel, uma grelha de duas colunas com as entradas
 * todas à vista (03/12): em filas soltas ocupavam meio herói, e numa linha a
 * deslizar escondiam entradas, que é o contrário de um índice. Com um número
 * ímpar, a última ocupa as duas colunas.
 *
 * ⚠️ O subtítulo do catálogo fica numa linha só, justificado à largura do
 * título (`.cabecalho-encomendas`, em `globals.css`): só resulta quando os dois
 * medem o mesmo. Um título que parte em duas linhas, como «Perguntas
 * frequentes» no telemóvel, espalhava as palavras do subtítulo pela largura
 * toda: aí vai `subtituloSolto`, alinhado à esquerda.
 */
export function CabecalhoComIndice({
  titulo,
  subtitulo,
  rotuloDoIndice,
  entradas,
  linguaDasEntradas,
  subtituloSolto = false,
}: {
  titulo: string;
  subtitulo: string;
  rotuloDoIndice: string;
  entradas: { href: string; rotulo: string }[];
  /** Quando as entradas não estão na língua da página (o texto das FAQs é só português). */
  linguaDasEntradas?: string;
  subtituloSolto?: boolean;
}) {
  return (
    <div className="bloco-tijolo relative overflow-hidden">
      <span
        aria-hidden
        className="traco pointer-events-none absolute -right-[6%] top-1/2 hidden h-[150%] w-[38%] -translate-y-1/2 opacity-[0.13] lg:block"
        style={{
          maskImage: "url(/marca/simbolo.svg)",
          WebkitMaskImage: "url(/marca/simbolo.svg)",
        }}
      />
      <div className="envolvente relative py-[clamp(1.5rem,3vw,2.5rem)]">
        <div className={`cabecalho-encomendas${subtituloSolto ? " cabecalho-encomendas--solto" : ""}`}>
          <h1 className="titulo-display uppercase">{titulo}</h1>
          <p className="titulo-display">{subtitulo}</p>
        </div>

        <nav aria-label={rotuloDoIndice} className="mt-5">
          <ul className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" lang={linguaDasEntradas}>
            {entradas.map((entrada) => (
              <li key={entrada.href} className="flex odd:last:col-span-2">
                <a
                  href={entrada.href}
                  className="premivel alvo-toque flex min-h-11 w-full items-center justify-center rounded-full border border-papel/30 bg-papel/10 px-3 py-1.5 text-center text-[0.8125rem] font-semibold leading-tight transition-colors hover:bg-papel hover:text-tijolo sm:inline-flex sm:w-auto sm:border-papel/40 sm:bg-transparent sm:px-5 sm:py-0 sm:text-sm"
                >
                  {entrada.rotulo}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
