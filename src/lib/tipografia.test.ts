import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Os textos do site, do painel, dos emails e do talão escrevem-se com aspas “ ”
 * e hífen -, nunca com « » nem travessão — (pedido da Andreia, F3, 02/12). Os
 * comentários e a documentação continuam com «» e —: não são texto que alguém
 * da casa ou um cliente leia, e é justamente por estarem por todo o lado que
 * um texto novo os apanha por hábito. Este teste lê só strings, templates e
 * texto JSX, como o TypeScript os lê.
 */

const RAIZ = path.resolve(__dirname, "../..");
const PROIBIDOS = /[«»—–]/;

/** O que só um programador lê, e a linha que testa se a impressora tem o «. */
const DE_FORA = [
  /^src\/data\/[^/]+\.ts$/,
  /^src\/db\//,
  /^src\/lib\/dados\/bd\.ts$/,
  /^src\/lib\/dados\/json\.ts$/,
  /^src\/lib\/produtos\.ts$/,
  /^src\/lib\/site\.ts$/,
  /\.test\.tsx?$/,
];
const LINHA_DE_TESTE_DA_IMPRESSORA = "outros: € º ª « » · ×";

function ficheiros(pasta: string): string[] {
  return readdirSync(path.join(RAIZ, pasta), { withFileTypes: true }).flatMap((entrada) => {
    const relativo = `${pasta}/${entrada.name}`;
    if (entrada.isDirectory()) return ficheiros(relativo);
    return /\.tsx?$/.test(entrada.name) && !DE_FORA.some((r) => r.test(relativo)) ? [relativo] : [];
  });
}

function textosComProibidos(relativo: string): string[] {
  const codigo = readFileSync(path.join(RAIZ, relativo), "utf8");
  if (!PROIBIDOS.test(codigo)) return [];
  const tipo = relativo.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const fonte = ts.createSourceFile(relativo, codigo, ts.ScriptTarget.Latest, true, tipo);
  const achados: string[] = [];
  const visitar = (no: ts.Node) => {
    if (
      ts.isStringLiteral(no) ||
      ts.isNoSubstitutionTemplateLiteral(no) ||
      ts.isTemplateHead(no) ||
      ts.isTemplateMiddle(no) ||
      ts.isTemplateTail(no) ||
      ts.isJsxText(no)
    ) {
      const texto = no.getText(fonte);
      if (PROIBIDOS.test(texto) && !texto.includes(LINHA_DE_TESTE_DA_IMPRESSORA)) {
        const { line } = fonte.getLineAndCharacterOfPosition(no.getStart(fonte));
        achados.push(`${relativo}:${line + 1}  ${texto.trim().slice(0, 80)}`);
      }
    }
    ts.forEachChild(no, visitar);
  };
  visitar(fonte);
  return achados;
}

describe("aspas e traços nos textos", () => {
  it("o código não escreve « » nem travessões em texto", () => {
    expect(ficheiros("src").flatMap(textosComProibidos)).toEqual([]);
  });

  it.each(["messages/pt.json", "messages/en.json", ...readdirSync(path.join(RAIZ, "src/data")).filter((f) => f.endsWith(".json")).map((f) => `src/data/${f}`)])(
    "%s não tem « » nem travessões",
    (relativo) => {
      const linhas = readFileSync(path.join(RAIZ, relativo), "utf8").split("\n");
      expect(linhas.filter((linha) => PROIBIDOS.test(linha))).toEqual([]);
    },
  );
});
