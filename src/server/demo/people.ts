import type { Lang } from "@/core/types";

export const DEMO_ID = "oja-oba-demo";

export interface DemoPerson {
  id: string;
  name: string;
  lang: Lang;
  bankCode: string;
  bankName: string;
  /** demo-only account numbers: they start with 00000 and are not real accounts */
  accountNumber: string;
  guarantor?: { name: string; relation: string };
  word: string;
}

/** Fictional members of the demo group (Oja-Oba market, Ilorin). */
export const PEOPLE: DemoPerson[] = [
  { id: "d_risi", name: "Risikat Adebayo", lang: "yo", bankCode: "090405", bankName: "Moniepoint", accountNumber: "0000016702", word: "adire" },
  { id: "d_halima", name: "Halima Bello", lang: "ha", bankCode: "000014", bankName: "Access Bank", accountNumber: "0000027712", word: "tuwo", guarantor: { name: "Malam Sani Bello", relation: "brother" } },
  { id: "d_ngozi", name: "Ngozi Eze", lang: "ig", bankCode: "000016", bankName: "First Bank", accountNumber: "0000033390", word: "okpa" },
  { id: "d_bose", name: "Bosede Alabi", lang: "yo", bankCode: "100004", bankName: "OPay", accountNumber: "0000041458", word: "ewedu", guarantor: { name: "Iya Tunde", relation: "market leader" } },
  { id: "d_chinedu", name: "Chinedu Okeke", lang: "pcm", bankCode: "000013", bankName: "GTBank", accountNumber: "0000050821", word: "agbada", guarantor: { name: "Ada Okeke", relation: "sister" } },
  { id: "d_aisha", name: "Aisha Lawal", lang: "ha", bankCode: "000015", bankName: "Zenith Bank", accountNumber: "0000065567", word: "fura" },
  { id: "d_funmi", name: "Funmilayo Ojo", lang: "yo", bankCode: "090267", bankName: "Kuda", accountNumber: "0000079034", word: "amala" },
  { id: "d_kehinde", name: "Kehinde Bakare", lang: "pcm", bankCode: "100033", bankName: "PalmPay", accountNumber: "0000082219", word: "danfo" },
  { id: "d_zainab", name: "Zainab Musa", lang: "ha", bankCode: "000004", bankName: "UBA", accountNumber: "0000094476", word: "kosai", guarantor: { name: "Alhaji Musa", relation: "father" } },
  { id: "d_tunde", name: "Tunde Oyelaran", lang: "yo", bankCode: "000017", bankName: "Wema Bank", accountNumber: "0000106610", word: "gele" },
];

export const accountNameOf = (p: DemoPerson) => p.name.toUpperCase();
