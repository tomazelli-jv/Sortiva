import { zipSync, strToU8 } from "fflate";
import { display, monetary, type Row, type Cell } from "./admin-model";
import { dateTime } from "./identity";
const escape = (s: string) =>
  s
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const csv = (s: string) =>
  '"' + (/^\s*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
export async function download(
  format: string,
  name: string,
  rows: Row[],
  m: Row,
  filters: string,
) {
  const keys = Object.keys(rows[0] || {}).filter((k) => !k.startsWith("_"));
  const title =
    "Sortiva · Homologação · " + name + " · " + dateTime(Date.now());
  const totals =
    rows.length +
    " registros · Período · Bruto " +
    display("Bruto", m.gross) +
    " · Taxas " +
    display("Taxas", m.fees) +
    " · Devoluções " +
    display("Devoluções", m.refunds) +
    " · Líquido " +
    display("Líquido", m.net) +
    (m.missing ? " (provisório)" : "");
  const matrix = rows.map((r) => keys.map((k) => display(k, r[k])));
  const headers = {
    "Cache-Control": "private, no-store",
    "Content-Disposition":
      "attachment; filename=Sortiva-" + Date.now() + "." + format,
    "Content-Type": "text/csv; charset=utf-8",
  };
  if (format === "csv")
    return new Response(
      "\ufeff" +
        [[title], [filters], [totals], keys, ...matrix]
          .map((r) => r.map(csv).join(";"))
          .join("\r\n"),
      { headers },
    );
  if (format === "xlsx") {
    const ns = "http://schemas.openxmlformats.org/",
      s = ns + "spreadsheetml/2006/main",
      rel = ns + "officeDocument/2006/relationships",
      pkg = ns + "package/2006/relationships";
    const line = (cells: Cell[], i: number) =>
      '<row r="' +
      i +
      '">' +
      cells
        .map((v, j) => {
          const k = keys[j];
          if (i > 4 && typeof v === "number" && monetary.includes(k))
            return '<c s="1"><v>' + v / 100 + "</v></c>";
          return (
            '<c t="inlineStr"><is><t>' +
            escape(i > 4 ? display(k, v) : String(v)) +
            "</t></is></c>"
          );
        })
        .join("") +
      "</row>";
    const body = [
      [title],
      [filters],
      [totals],
      keys,
      ...rows.map((r) => keys.map((k) => r[k])),
    ]
      .map((r, i) => line(r, i + 1))
      .join("");
    const files = zipSync(
      {
        "[Content_Types].xml": strToU8(
          `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>${["workbook", "styles", "worksheets/sheet1"].map((n, i) => '<Override PartName="/xl/' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' + ["sheet.main", "styles", "worksheet"][i] + '+xml"/>').join("")}</Types>`,
        ),
        "_rels/.rels": strToU8(
          `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        ),
        "xl/workbook.xml": strToU8(
          `<workbook xmlns="${s}" xmlns:r="${rel}"><sheets><sheet name="Sortiva" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        ),
        "xl/_rels/workbook.xml.rels": strToU8(
          `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
        ),
        "xl/styles.xml": strToU8(
          `<styleSheet xmlns="${s}"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
        ),
        "xl/worksheets/sheet1.xml": strToU8(
          `<worksheet xmlns="${s}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="20" width="27" customWidth="1"/></cols><sheetData>${body}</sheetData>${keys.length ? '<autoFilter ref="A4:' + String.fromCharCode(64 + keys.length) + (4 + rows.length) + '"/>' : ""}</worksheet>`,
        ),
      },
      { level: 3 },
    );
    return new Response(new Uint8Array(files), {
      headers: {
        ...headers,
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  }
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib"),
    pdf = await PDFDocument.create(),
    font = await pdf.embedFont(StandardFonts.Helvetica),
    width = Math.max(842, keys.length * 114 + 50);
  for (let n = 0; n < Math.max(1, rows.length); n += 22) {
    const page = pdf.addPage([width, 595]);
    const write = (s: string, x: number, y: number, size = 9) =>
      page.drawText(s.replace(/[^\x20-\xff•–—]/gu, " "), {
        x,
        y,
        font,
        size,
        color: rgb(0.1, 0.18, 0.32),
      });
    write(title, 24, 559, 15);
    write(filters, 24, 537);
    write(totals, 24, 518);
    write(
      "Página " +
        (1 + n / 22) +
        " / " +
        Math.max(1, Math.ceil(rows.length / 22)),
      width - 105,
      18,
    );
    const w = (width - 48) / Math.max(1, keys.length);
    [keys, ...matrix.slice(n, n + 22)].forEach((r, i) =>
      r.forEach((v, j) => {
        const lines = v.match(
          new RegExp(".{1," + Math.floor(w / 5) + "}", "gu"),
        ) || [""];
        lines
          .slice(0, 2)
          .forEach((l, k) => write(l, 24 + j * w, 488 - i * 20 - k * 9, 8));
      }),
    );
  }
  return new Response(new Uint8Array(await pdf.save()), {
    headers: { ...headers, "Content-Type": "application/pdf" },
  });
}
