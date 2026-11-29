export const CAMPOS_MORADA_ENTREGA = [
  { nome: "rua", autoComplete: "address-line1", maxLength: 160 },
  { nome: "porta", autoComplete: "address-line2", maxLength: 24 },
  { nome: "codigoPostal", autoComplete: "postal-code", maxLength: 8 },
  { nome: "localidade", autoComplete: "address-level2", maxLength: 100 },
] as const;
