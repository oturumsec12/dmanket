"use strict";

// Onaylanan önizlemenin hücre biçimleri. Çalışma kitabı her indirmede yeniden oluşturulur.
const AdminExcel = (() => {
  const styles = `<?xml version="1.0" encoding="utf-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3"><numFmt numFmtId="200" formatCode="dd.mm.yyyy hh:mm" /><numFmt numFmtId="201" formatCode="@" /><numFmt numFmtId="202" formatCode="0.00%" /></numFmts>
  <fonts count="3"><font><sz val="11" /><name val="Calibri" /></font><font><sz val="11" /><color rgb="FF253D58" /><name val="Calibri" /></font><font><b /><sz val="11" /><color rgb="FFFFFFFF" /><name val="Calibri" /></font></fonts>
  <fills count="4"><fill><patternFill patternType="none" /></fill><fill><patternFill patternType="gray125" /></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF" /></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF18385F" /></patternFill></fill></fills>
  <borders count="1"><border><left /><right /><top /><bottom /><diagonal /></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" /></cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" />
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" /></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" /></xf>
    <xf numFmtId="200" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" /></xf>
    <xf numFmtId="201" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" /></xf>
    <xf numFmtId="202" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" /></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1" /></xf>
  </cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" /></cellStyles>
  </styleSheet>`;
  const NORMAL = 1, HEADER = 2, DATE = 3, CODE = 4, PERCENT = 5, QUESTION = 6;
  const statusColumns = [
    ["Anket Kodu", "anket_kodu", CODE], ["Rol", "rol"],
    ["Katılımcı Kodu", "katilimci_kodu", CODE], ["Maskeli İsim", "maskeli_isim"],
    ["Tamamlanan Blok Sayısı", "tamamlanan_blok_sayisi"],
    ["Cevaplanan Skala Sorusu Sayısı", "cevaplanan_skala_sorusu_sayisi"],
    ["İlerleme Yüzdesi", "ilerleme_yuzdesi", PERCENT], ["Anket Durumu", "anket_durumu"],
    ["Son Kayıt Tarihi", "son_kayit_tarihi", DATE], ["Tamamlanma Tarihi", "tamamlanma_tarihi", DATE]
  ];
  const answerColumns = [
    ["Anket Kodu", "anket_kodu", CODE], ["Soru", "soru", QUESTION], ["Cevap", "cevap"],
    ["Soru Kodu", "soru_kodu", CODE], ["Rol", "rol"], ["Katılımcı Kodu", "katilimci_kodu", CODE],
    ["Blok No", "blok_no"], ["Soru Sıra No", "soru_sira_no"], ["İfade Kodu", "ifade_kodu", CODE],
    ["Bölüm No", "bolum_no"], ["Blok İçi Sıra No", "blok_ici_sira_no"],
    ["Anket Durumu", "anket_durumu"], ["Son Kayıt Tarihi", "son_kayit_tarihi", DATE]
  ];
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const letter = i => String.fromCharCode(65 + i);
  const escape = text => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/_x[\da-f]{4}_/gi, code => "_x005F_" + code.slice(1))
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function cell(address, value, style = NORMAL) {
    const start = `<c r="${address}" s="${style}"`;
    if (value == null) return start + "/>";
    if (typeof value === "number" && style !== CODE) {
      if (!Number.isFinite(value)) throw new Error();
      return start + "><v>" + value + "</v></c>";
    }
    // Formüle benzeyen ifadeler ve tamamen sayısal anket kodları da metin olarak kalır.
    return start + ' t="inlineStr"><is><t xml:space="preserve">' + escape(value) + "</t></is></c>";
  }

  function sheet(columns, rows, turkeyTime) {
    const ctx = document.createElement("canvas").getContext("2d");
    const font = "11pt Calibri, Arial, sans-serif";
    const measure = value => ctx.measureText(String(value)).width;
    ctx.font = font;
    const unit = Math.min(7, measure("0") || 7);
    ctx.font = "bold " + font;
    const widths = columns.map(([title]) => measure(title) + 26);
    ctx.font = font;
    const cache = new Map(), heights = new Map(), dates = new Map();
    function width(value) {
      if (!cache.has(value)) cache.set(value, measure(value));
      return cache.get(value);
    }
    function questionHeight(text) {
      if (!heights.has(text)) {
        let line = "", lines = 1;
        for (const word of text.split(/\s+/)) {
          const next = line ? line + " " + word : word;
          if (line && measure(next) > unit * 62) {
            line = word;
            lines++;
          } else {
            line = next;
          }
        }
        heights.set(text, Math.max(35, lines * 16 + 4));
      }
      return heights.get(text);
    }
    const output = ['<row r="1" ht="25" customHeight="1">',
      ...columns.map(([title], i) => cell(letter(i) + "1", title, HEADER)), "</row>"];
    rows.forEach((row, index) => {
      const n = index + 2;
      const height = row.soru == null ? 23 : questionHeight(row.soru);
      output.push(`<row r="${n}" ht="${height}" customHeight="1">`);
      columns.forEach(([, key, style], i) => {
        let value = row[key];
        let display = value ?? "";
        if (style === DATE) {
          display = "28.12.2027 23:59";
          if (value != null) {
            // Excel tarihleri saat dilimi içermez. Türkiye'deki yerel saat esas alınır.
            if (!dates.has(value)) dates.set(value, Date.parse(turkeyTime(value) + ":00Z") / 86400000 + 25569);
            value = dates.get(value);
          }
        } else if (style === PERCENT) {
          value /= 100;
          display = "100,00%";
        }
        if (style !== QUESTION) widths[i] = Math.max(widths[i], width(display) + 16);
        output.push(cell(letter(i) + n, value, style));
      });
      output.push("</row>");
    });

    const range = "A1:" + letter(columns.length - 1) + (rows.length + 1);
    const cols = widths.map((px, i) => {
      const size = columns[i][2] === QUESTION ? 65 : Math.ceil(px / unit + 1);
      return `<col min="${i+1}" max="${i+1}" width="${size}" customWidth="1"/>`;
    });
    return `<worksheet xmlns="${ns}">
      <dimension ref="${range}"/>
      <sheetViews><sheetView workbookViewId="0">
        <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      </sheetView></sheetViews>
      <cols>${cols.join("")}</cols>
      <sheetData>${output.join("")}</sheetData>
      <autoFilter ref="${range}"/>
    </worksheet>`;
  }

  async function create(rows, answers, turkeyTime) {
    const zip = new JSZip();
    zip.file("[Content_Types].xml", `<Types xmlns="${pkg}/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${mime}sheet.main+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="${mime}styles+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}worksheet+xml"/>
      <Override PartName="/xl/worksheets/sheet2.xml" ContentType="${mime}worksheet+xml"/>
    </Types>`);
    zip.file("_rels/.rels", `<Relationships xmlns="${pkg}/relationships">
      <Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`);
    zip.file("xl/workbook.xml", `<workbook xmlns="${ns}" xmlns:r="${rel}">
      <bookViews><workbookView/></bookViews><sheets>
        <sheet name="Durumlar" sheetId="1" r:id="rId1"/>
        <sheet name="Cevaplar" sheetId="2" r:id="rId2"/>
      </sheets></workbook>`);
    zip.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${pkg}/relationships">
      <Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/>
      <Relationship Id="rId3" Type="${rel}/styles" Target="styles.xml"/>
    </Relationships>`);
    zip.file("xl/styles.xml", styles);
    zip.file("xl/worksheets/sheet1.xml", sheet(statusColumns, rows, turkeyTime));
    zip.file("xl/worksheets/sheet2.xml", sheet(answerColumns, answers, turkeyTime));
    return zip.generateAsync({ type: "blob", mimeType: mime + "sheet", compression: "DEFLATE" });
  }
  return Object.freeze({ create });
})();
