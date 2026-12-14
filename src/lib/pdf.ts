import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { brl, monthLabel, formatDateBR } from "./format";
import { dueDate } from "./derive";
import type { Client } from "./types";
import type { MonthlyPoint } from "./derive";

type PdfReport = {
  monthly: MonthlyPoint[];
  received: number;
  pending: number;
  overdue: number;
  overdueCount: number;
  activeCount: number;
  overdueClients: Client[];
  wallets: { name: string; amount: number; previous: number }[];
  accounts: { name: string; amount: number; previous: number }[];
};

export function reportPdf(data: PdfReport, month: string, tab: string) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const accent: [number, number, number] = [18, 107, 96];

  doc.setFillColor(...accent);
  doc.rect(0, 0, width, 30, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("Gestão", 14, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("Relatório financeiro", 14, 21);
  doc.text(`${monthLabel(month)} · ${tab === "all" ? "Todas as carteiras" : tab}`, width - 14, 21, {
    align: "right",
  });

  doc.setTextColor(32, 40, 46);
  doc.setFontSize(9);
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, 14, 38);

  autoTable(doc, {
    startY: 44,
    head: [["Indicador", "Valor"]],
    body: [
      ["Recebido no mês", brl(data.received)],
      ["A receber", brl(data.pending)],
      ["Inadimplência", `${brl(data.overdue)} · ${data.overdueCount} clientes`],
      ["Clientes ativos", String(data.activeCount)],
    ],
    theme: "grid",
    headStyles: { fillColor: accent, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 2.5 },
  });

  const monthlyRows = data.monthly.map((row) => [
    monthLabel(row.month),
    brl(row.amount),
    Object.entries(row.wallets)
      .map(([wallet, amount]) => `${wallet}: ${brl(amount)}`)
      .join(" · ") || "—",
  ]);

  const afterKpi = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  autoTable(doc, {
    startY: afterKpi,
    head: [["Mês", "Recebido", "Por carteira"]],
    body: monthlyRows,
    theme: "striped",
    headStyles: { fillColor: accent, fontSize: 9 },
    styles: { fontSize: 8, cellPadding: 1.8 },
    columnStyles: { 1: { halign: "right", cellWidth: 30 } },
  });

  const afterMonthly = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  autoTable(doc, {
    startY: afterMonthly,
    head: [["Origem", "Recebido", "Variação"]],
    body: [
      ...data.wallets.map((row) => [
        `Carteira · ${row.name}`,
        brl(row.amount),
        row.previous ? `${(((row.amount - row.previous) / row.previous) * 100).toFixed(1)}%` : "—",
      ]),
      ...data.accounts.map((row) => [
        `Conta · ${row.name}`,
        brl(row.amount),
        row.previous ? `${(((row.amount - row.previous) / row.previous) * 100).toFixed(1)}%` : "—",
      ]),
    ],
    theme: "grid",
    headStyles: { fillColor: [60, 70, 78], fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 2 },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } },
  });

  if (data.overdueClients.length) {
    doc.addPage();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("Clientes em atraso", 14, 18);
    autoTable(doc, {
      startY: 24,
      head: [["Cliente", "Carteira", "Vencimento", "Valor"]],
      body: data.overdueClients.map((client) => [
        client.name,
        client.tab,
        formatDateBR(dueDate(client, month)),
        brl(client.value),
      ]),
      theme: "grid",
      headStyles: { fillColor: [178, 60, 42], fontSize: 9 },
      styles: { fontSize: 8.5, cellPadding: 2 },
      columnStyles: { 3: { halign: "right" } },
    });
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(120, 130, 135);
    doc.text(`Gestão · página ${page} de ${pages}`, width / 2, doc.internal.pageSize.getHeight() - 8, {
      align: "center",
    });
  }

  return doc.output("blob");
}

export function reportFilename(month: string, tab: string, extension: string) {
  const wallet = tab === "all" ? "todas-carteiras" : tab.toLowerCase().replace(/\s+/g, "-");
  return `gestao-relatorio-${month}-${wallet}.${extension}`;
}
