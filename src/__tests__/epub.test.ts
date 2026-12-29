// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { chapterLines } from "../epub/epub-text";
import { readSettings, voiceName } from "../settings";

test("a chapter becomes one line per paragraph, without notes, menus and pictures", () => {
  const doc = new DOMParser().parseFromString(`<html><head><title>Hidden</title></head><body>
    <nav><ol><li>Chapter 1</li></ol></nav>
    <h1>The  old
      port</h1>
    <div>It wakes <em>up</em> slowly<sup role="doc-noteref"><a href="#n1">1</a></sup>.<p>Boats leave.<br/>Birds stay.</p>The end</div>
    <aside role="doc-footnote">A note</aside><svg><text>drawing</text></svg><script>no()</script>
  </body></html>`, "text/html");
  doc.querySelector("sup")!.setAttribute("epub:type", "noteref");
  doc.querySelector("aside")!.setAttribute("epub:type", "footnote");
  expect(chapterLines(doc)).toEqual(["The old port", "It wakes up slowly.", "Boats leave. Birds stay.", "The end"]);
});

test("unknown settings fall back to the first voice of each language", () => {
  const settings = readSettings('{"language":"xx","voices":{"fr":"alex","de":"nobody"},"speed":9}');
  expect([settings.language, settings.voices.fr, settings.voices.de, settings.speed]).toEqual([null, "alex", "heidi", 1]);
  expect(readSettings("not json").voices.en).toBe("ashley");
  expect(readSettings('{"language":"nl"}').language).toBe("nl");
});

test("a voice keeps the accents of its name", () => {
  expect(["amelie", "joao", "kees"].map(voiceName)).toEqual(["Amélie", "João", "Kees"]);
});
