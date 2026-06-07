import { mkdir, writeFile } from "node:fs/promises";
import { PDFDocument, StandardFonts } from "pdf-lib";

const document = await PDFDocument.create();
const page = document.addPage([612, 792]);
const font = await document.embedFont(StandardFonts.Helvetica);
const lines = [
  "Network Security Notes",
  "Subnetting divides a network into smaller logical networks.",
  "CIDR notation identifies the network prefix length.",
  "Authentication proves identity.",
  "Authorization determines permitted access.",
  "Incident response includes preparation, containment, and recovery."
];

lines.forEach((line, index) => {
  page.drawText(line, {
    x: 54,
    y: 730 - index * 28,
    size: index === 0 ? 18 : 12,
    font
  });
});

await mkdir("test/fixtures", { recursive: true });
await writeFile("test/fixtures/network-security.pdf", await document.save());
