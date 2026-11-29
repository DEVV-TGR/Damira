import { expect, it } from "vitest";
import { URL_SITE } from "@/lib/site";
import { urlDosEmails } from "./endereco";

it("usa o domínio da branch em Preview, ou o do deploy quando a branch não tem URL", () => {
  const ambiente = {
    VERCEL_ENV: "preview",
    VERCEL_BRANCH_URL: "damira-git-teste.vercel.app",
    VERCEL_URL: "damira-deploy.vercel.app",
  };
  expect(urlDosEmails(ambiente)).toBe("https://damira-git-teste.vercel.app");
  expect(urlDosEmails({ ...ambiente, VERCEL_BRANCH_URL: undefined })).toBe("https://damira-deploy.vercel.app");
});

it("mantém o domínio público em Production e em local", () => {
  expect(urlDosEmails({ VERCEL_ENV: "production", VERCEL_URL: "damira-deploy.vercel.app" })).toBe(URL_SITE);
  expect(urlDosEmails({})).toBe(URL_SITE);
});
