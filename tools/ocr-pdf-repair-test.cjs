const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const PDFLib = require("../lib/pdf-lib.min.js");
const pdfjs = require("../lib/pdf.min.js");
pdfjs.GlobalWorkerOptions.workerSrc = require.resolve("../lib/pdf.worker.min.js");

const source = fs.readFileSync(path.join(__dirname, "../template/template.html"), "utf8");
const replacePage = vm.runInNewContext(source.slice(source.indexOf("const ocrReplacePage="),
  source.indexOf("const ocrRepair=")) + "ocrReplacePage", {PDFLib});

// A two-pixel white JPEG is the visual layer for this text-placement test.
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD9U6KKKAP/2Q==", "base64");

async function verifyRepair() {
  const original = await PDFLib.PDFDocument.create();
  const first = original.addPage([500, 700]);
  first.setCropBox(20, 40, 450, 620);
  first.setRotation(PDFLib.degrees(90));
  first.drawText("Broken original layer");
  original.addPage().drawText("Unscanned page");
  const originalBytes = await original.save();
  const input = await pdfjs.getDocument({data: originalBytes.slice()}).promise;
  const viewport = (await input.getPage(1)).getViewport({scale: 1});
  const pageRef = first.ref.toString();
  const words = [{t: "Readable", x: 50, y: 90, w: 42, h: 12}, {t: "text", x: 98, y: 90, w: 25, h: 12}];
  let outputBytes = originalBytes;
  for (let pass = 0; pass < 2; pass++) {
    const repaired = await PDFLib.PDFDocument.load(outputBytes);
    const font = await repaired.embedFont(PDFLib.StandardFonts.Helvetica);
    assert(await replacePage(repaired, repaired.getPage(0), font, viewport, Uint8Array.from(jpeg), words));
    outputBytes = await repaired.save();
  }
  const reopened = await PDFLib.PDFDocument.load(outputBytes);
  assert.equal(reopened.getPage(0).ref.toString(), pageRef);
  const output = await pdfjs.getDocument({data: outputBytes.slice()}).promise;
  const repairedPage = await output.getPage(1);
  const selected = (await repairedPage.getTextContent()).items;
  assert.equal(selected.map(item => item.str).join(" ").replace(/\s+/g, " ").trim(), "Readable text");
  const [x,y] = repairedPage.getViewport({scale: 1}).convertToViewportPoint(...selected[0].transform.slice(4));
  assert(Math.abs(x - 50) < .1 && Math.abs(y - 100.2) < .1);
  assert.equal((await (await output.getPage(2)).getTextContent()).items[0].str, "Unscanned page");
  await input.destroy();
  await output.destroy();
  console.log("OCR PDF repair removes the old layer, aligns selectable text on a rotated crop, and preserves other pages.");
}

verifyRepair().catch(error => { console.error(error); process.exitCode = 1; });
