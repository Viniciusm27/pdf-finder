export type LibraryItem = {
  id: string;
  name: string;
  type: "pdf" | "sheet";
  pages?: number;
  status: "processando" | "pronto" | "erro";
  message?: string;
};
