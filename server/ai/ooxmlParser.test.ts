import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import {
  OOXML_MAX_ZIP_ENTRIES,
  detectOoxmlKind,
  extractOoxmlTextFromBuffer,
} from "./ooxmlParser";

function buildTestZip(entries: Array<{ name: string; content: string; deflate?: boolean }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const item of entries) {
    const nameBuf = Buffer.from(item.name, "utf8");
    const rawBuf = Buffer.from(item.content, "utf8");
    const useDeflate = item.deflate !== false;
    const dataBuf = useDeflate ? deflateRawSync(rawBuf) : rawBuf;
    const method = useDeflate ? 8 : 0;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, dataBuf);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(dataBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt32LE(offset, 42);

    cdParts.push(cd, nameBuf);
    offset += lfh.length + nameBuf.length + dataBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

test("detectOoxmlKind identifies DOCX, XLSX, PPTX by extension or MIME type", () => {
  assert.equal(detectOoxmlKind("report.docx", ""), "docx");
  assert.equal(detectOoxmlKind("budget.xlsx", ""), "xlsx");
  assert.equal(detectOoxmlKind("deck.pptx", ""), "pptx");
  assert.equal(
    detectOoxmlKind("blob", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    "docx"
  );
  assert.equal(detectOoxmlKind("notes.txt", "text/plain"), null);
});

test("extractOoxmlTextFromBuffer extracts paragraphs and entities from .docx", () => {
  const docxBuf = buildTestZip([
    {
      name: "word/document.xml",
      content: `<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Hello &amp; Welcome to Sarvagya AI</w:t></w:r></w:p><w:p><w:r><w:t>Q4 Revenue &lt; $10M</w:t></w:r></w:p></w:body></w:document>`,
    },
  ]);

  const parsed = extractOoxmlTextFromBuffer(docxBuf, "summary.docx");
  assert.equal(parsed.kind, "docx");
  assert.match(parsed.text, /Hello & Welcome to Sarvagya AI/);
  assert.match(parsed.text, /Q4 Revenue < \$10M/);
});

test("extractOoxmlTextFromBuffer resolves sharedStrings and cells from .xlsx", () => {
  const xlsxBuf = buildTestZip([
    {
      name: "xl/sharedStrings.xml",
      content: `<sst><si><t>Region</t></si><si><t>Revenue</t></si><si><t>APAC</t></si></sst>`,
    },
    {
      name: "xl/worksheets/sheet1.xml",
      content: `<worksheet><sheetData><row r="1"><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row><row r="2"><c t="s"><v>2</v></c><c><v>4250</v></c></row></sheetData></worksheet>`,
    },
  ]);

  const parsed = extractOoxmlTextFromBuffer(xlsxBuf, "metrics.xlsx");
  assert.equal(parsed.kind, "xlsx");
  assert.match(parsed.text, /--- Sheet 1 ---/);
  assert.match(parsed.text, /Region \| Revenue/);
  assert.match(parsed.text, /APAC \| 4250/);
});

test("extractOoxmlTextFromBuffer extracts ordered slides from .pptx", () => {
  const pptxBuf = buildTestZip([
    {
      name: "ppt/slides/slide2.xml",
      content: `<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Second Slide Insight</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
    },
    {
      name: "ppt/slides/slide1.xml",
      content: `<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Executive Overview</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
    },
  ]);

  const parsed = extractOoxmlTextFromBuffer(pptxBuf, "brief.pptx");
  assert.equal(parsed.kind, "pptx");
  const idx1 = parsed.text.indexOf("--- Slide 1 ---");
  const idx2 = parsed.text.indexOf("--- Slide 2 ---");
  assert.ok(idx1 >= 0 && idx2 > idx1);
  assert.match(parsed.text, /Executive Overview/);
  assert.match(parsed.text, /Second Slide Insight/);
});

test("extractOoxmlTextFromBuffer rejects ZIP archives exceeding entry bomb threshold or invalid data", () => {
  const manyEntries = Array.from({ length: OOXML_MAX_ZIP_ENTRIES + 2 }, (_, i) => ({
    name: `word/part${i}.xml`,
    content: "<t>x</t>",
    deflate: false,
  }));
  const bombZip = buildTestZip(manyEntries);

  assert.throws(
    () => extractOoxmlTextFromBuffer(bombZip, "bomb.docx"),
    /entries/
  );
  assert.throws(
    () => extractOoxmlTextFromBuffer(Buffer.from("not-a-zip"), "broken.docx"),
    /Invalid|missing ZIP/
  );
});
