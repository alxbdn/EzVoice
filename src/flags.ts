import type { Language } from "./settings";

const SVG = "http://www.w3.org/2000/svg";

interface FlagPart {
  tag: "rect" | "path" | "circle";
  attrs: Record<string, string>;
}

interface FlagSpec {
  viewBox: string;
  parts: FlagPart[];
}

const rect = (x: string, y: string, width: string, height: string, fill: string): FlagPart => ({
  tag: "rect",
  attrs: { x, y, width, height, fill },
});

const path = (d: string, stroke: string, width: string): FlagPart => ({
  tag: "path",
  attrs: { d, stroke, "stroke-width": width },
});

const circle = (cx: string, cy: string, r: string, fill: string): FlagPart => ({
  tag: "circle",
  attrs: { cx, cy, r, fill },
});

const vbands = (a: string, b: string, c: string): FlagSpec => ({
  viewBox: "0 0 3 2",
  parts: [rect("0", "0", "1", "2", a), rect("1", "0", "1", "2", b), rect("2", "0", "1", "2", c)],
});

const hbands = (a: string, b: string, c: string): FlagSpec => ({
  viewBox: "0 0 3 3",
  parts: [rect("0", "0", "3", "1", a), rect("0", "1", "3", "1", b), rect("0", "2", "3", "1", c)],
});

const FLAGS: Record<Language, FlagSpec> = {
  fr: vbands("#002654", "#ffffff", "#CE1126"),
  en: {
    viewBox: "0 0 60 30",
    parts: [
      rect("0", "0", "60", "30", "#012169"),
      path("M0,0 60,30M60,0 0,30", "#ffffff", "6"),
      path("M0,0 60,30M60,0 0,30", "#C8102E", "2"),
      path("M30,0v30M0,15h60", "#ffffff", "10"),
      path("M30,0v30M0,15h60", "#C8102E", "6"),
    ],
  },
  es: {
    viewBox: "0 0 3 2",
    parts: [rect("0", "0", "3", "2", "#AA151B"), rect("0", "0.5", "3", "1", "#F1BF00")],
  },
  de: hbands("#000000", "#DD0000", "#FFCE00"),
  it: vbands("#008C45", "#F4F5F0", "#CD212A"),
  pt: {
    viewBox: "0 0 5 3",
    parts: [rect("0", "0", "5", "3", "#FF0000"), rect("0", "0", "2", "3", "#006600"), circle("2", "1.5", "0.6", "#FFCC00")],
  },
  nl: hbands("#AE1C28", "#FFFFFF", "#21468B"),
};

export function flag(language: Language, small = false): HTMLSpanElement {
  const wrap = document.createElement("span");
  wrap.className = small ? "lang-flag sm" : "lang-flag";
  const spec = FLAGS[language];
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", spec.viewBox);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  for (const part of spec.parts) {
    const node = document.createElementNS(SVG, part.tag);
    for (const [key, value] of Object.entries(part.attrs)) node.setAttribute(key, value);
    svg.append(node);
  }
  wrap.append(svg);
  return wrap;
}
