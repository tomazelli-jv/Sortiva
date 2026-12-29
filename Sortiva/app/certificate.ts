import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { money } from "./numbered";
import { dateTime } from "./identity";
export async function certificate(
  o: {
    title: string;
    code: string;
    name: string;
    cpfMask: string;
    paid: number;
    amount: number;
    scheduled: string;
    quantity: number;
    width: number;
    numbers: number[];
  },
  cover: string | null,
) {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold),
    font = await doc.embedFont(StandardFonts.Helvetica);
  const violet = rgb(0.35, 0.17, 0.75),
    ink = rgb(0.13, 0.1, 0.21);
  const safe = (s: string) => s.normalize("NFC").replace(/[^\x20-\xff]/g, " ");
  let page = doc.addPage([595, 842]),
    y = 0;
  function header() {
    page.drawRectangle({ x: 0, y: 750, width: 595, height: 92, color: ink });
    page.drawText("Sortiva", {
      x: 38,
      y: 794,
      size: 24,
      font: bold,
      color: rgb(1, 1, 1),
    });
    page.drawText("COMPROVANTE DE PARTICIPAÇÃO   /   " + o.code, {
      x: 38,
      y: 768,
      size: 11,
      font: bold,
      color: rgb(0.82, 0.74, 1),
    });
    page.drawText("DOCUMENTO DE TESTE  -  SEM VALIDADE FINANCEIRA", {
      x: 38,
      y: 714,
      size: 13,
      font: bold,
      color: violet,
    });
    y = 678;
  }
  function line(s: string, strong = false, max = 510) {
    let row = "";
    for (const ch of safe(s)) {
      if (bold.widthOfTextAtSize(row + ch, 12) > max) {
        print(row);
        row = "";
      }
      row += ch;
    }
    print(row);
    function print(text: string) {
      if (y < 48) {
        page = doc.addPage([595, 842]);
        header();
      }
      page.drawText(text, {
        x: 38,
        y,
        size: 12,
        font: strong ? bold : font,
        color: strong ? violet : ink,
      });
      y -= 21;
    }
  }
  header();
  if (cover) {
    const img = cover.startsWith("data:image/png")
      ? await doc.embedPng(cover)
      : await doc.embedJpg(cover);
    const size = img.scaleToFit(115, 100);
    page.drawImage(img, { x: 438, y: 595, ...size });
  }
  line(o.title, true, 380);
  line(o.name, false, 380);
  line("CPF " + o.cpfMask);
  line("Pagamento confirmado em " + dateTime(o.paid));
  line("Valor pago " + money(o.amount));
  line("Sorteio previsto para " + o.scheduled.replace("T", " "));
  line("Participação confirmada", true);
  y -= 12;
  line("Números adquiridos (" + o.quantity + ")", true);
  for (let i = 0; i < o.numbers.length; i += 9)
    line(
      o.numbers
        .slice(i, i + 9)
        .map((n) => String(n).padStart(o.width, "0"))
        .join("     "),
    );
  return doc.save();
}
