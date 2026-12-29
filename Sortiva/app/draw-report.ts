import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatNumber, type Config } from "./numbered";
import { dateTime } from "./identity";
import type { Official } from "./draw-engine";
export async function drawPDF(r: Official, c: Config) {
  const pdf = await PDFDocument.create(),
    p = pdf.addPage([595, 842]),
    font = await pdf.embedFont(StandardFonts.Helvetica);
  const lines = [
    "Sortiva  /  Apuração administrativa",
    "HOMOLOGAÇÃO · DEMONSTRATIVO SEM VALIDADE OFICIAL",
    c.title,
    c.prize,
    "Encerramento · " + dateTime(r.closed),
    "Congelamento · " + dateTime(r.frozen),
    "Seleção · " + dateTime(r.selected),
    "Revelação · " + dateTime(r.revealed!),
    "Publicação · " + (r.published ? dateTime(r.published) : "Pendente"),
    r.total + " participações · " + r.people + " compradores",
    "Vencedor · " + formatNumber(c, r.number) + " · " + r.label,
    "Responsável · " + r.actor + " · " + r.engine,
    "Referência · " + r.ref,
    "SHA-256 das participações",
    r.hash,
    "Compromisso",
    r.commitment,
    "Nonce",
    r.nonce,
  ];
  let y = 785;
  for (const [i, line] of lines.entries()) {
    const text = line.replace(/[^\x20-\xff–—]/gu, " ");
    p.drawText(text, {
      font,
      size: i === 0 ? 23 : Math.min(13, 500 / font.widthOfTextAtSize(text, 1)),
      x: 40,
      y,
      color:
        i === 0 || i === 10 ? rgb(0.38, 0.15, 0.76) : rgb(0.15, 0.12, 0.26),
    });
    y -= i === 0 ? 48 : 34;
  }
  return new Response(new Uint8Array(await pdf.save()), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "attachment; filename=apuracao.pdf",
    },
  });
}
