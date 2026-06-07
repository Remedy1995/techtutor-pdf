import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { extractPdfText } from "../lib/pdf.mjs";

test("extracts text from a modern PDF", async () => {
  const buffer = await readFile("test/fixtures/network-security.pdf");
  const text = await extractPdfText(buffer);
  assert.match(text, /Subnetting divides a network/i);
  assert.match(text, /Authentication proves identity/i);
});
