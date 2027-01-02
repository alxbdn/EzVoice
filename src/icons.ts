interface Shape { d: string; look: "line" | "solid"; width?: number }

const line = (d: string, width?: number): Shape => ({ d, look: "line", width });
const solid = (d: string): Shape => ({ d, look: "solid" });

const ICONS = {
  play: [solid("M8 5.9v12.2a1.6 1.6 0 0 0 2.45 1.36l9.7-6.1a1.6 1.6 0 0 0 0-2.72l-9.7-6.1A1.6 1.6 0 0 0 8 5.9z")],
  stop: [solid("M7.8 6h8.4A1.8 1.8 0 0 1 18 7.8v8.4a1.8 1.8 0 0 1-1.8 1.8H7.8A1.8 1.8 0 0 1 6 16.2V7.8A1.8 1.8 0 0 1 7.8 6z")],
  microphone: [solid("M12 1.5a4 4 0 0 0-4 4v6a4 4 0 0 0 8 0v-6a4 4 0 0 0-4-4z"), line("M19.5 10.5v1a7.5 7.5 0 0 1-15 0v-1M12 19v3", 2.2)],
  translate: [
    line("M2.5 4.5h9M7 2.5v2M9.5 4.5C9 8 6.5 10.5 3 12", 2.2),
    solid("M11.5 8.5h8A2.5 2.5 0 0 1 22 11v8.5a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 9 19.5V11a2.5 2.5 0 0 1 2.5-2.5zM14.4 11l-3 8.5h2.2l.6-1.8h2.6l.6 1.8h2.2l-3-8.5zM15.5 13.7l.7 2.2h-1.4z"),
  ],
  folder: [solid("M4.5 3.5h4.2a2.5 2.5 0 0 1 2 1L11.8 6h7.7A2.5 2.5 0 0 1 22 8.5V18a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 18V6a2.5 2.5 0 0 1 2.5-2.5z")],
  copy: [
    solid("M8.5 3A2.5 2.5 0 0 0 6 5.5V7h1.5V5.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H15V18h1.5A2.5 2.5 0 0 0 19 15.5v-10A2.5 2.5 0 0 0 16.5 3h-8z"),
    solid("M5.5 7A2.5 2.5 0 0 0 3 9.5v9A2.5 2.5 0 0 0 5.5 21h7A2.5 2.5 0 0 0 15 18.5v-9A2.5 2.5 0 0 0 12.5 7h-7z"),
  ],
  chevronDown: [solid("M6.56 7.94 12 13.38 17.44 7.94Q17.65 7.73 17.93 7.61Q18.2 7.5 18.5 7.5Q18.8 7.5 19.07 7.61Q19.35 7.73 19.56 7.94Q19.77 8.15 19.89 8.43Q20 8.7 20 9Q20 9.3 19.89 9.57Q19.77 9.85 19.56 10.06L13.06 16.56Q12.85 16.77 12.57 16.89Q12.3 17 12 17Q11.7 17 11.43 16.89Q11.15 16.77 10.94 16.56L4.44 10.06Q4.23 9.85 4.11 9.57Q4 9.3 4 9Q4 8.7 4.11 8.43Q4.23 8.15 4.44 7.94Q4.65 7.73 4.93 7.61Q5.2 7.5 5.5 7.5Q5.8 7.5 6.07 7.61Q6.35 7.73 6.56 7.94Z")],
  check: [solid("M5.06 11.44 9 15.38 18.94 5.44Q19.15 5.23 19.43 5.11Q19.7 5 20 5Q20.3 5 20.57 5.11Q20.85 5.23 21.06 5.44Q21.27 5.65 21.39 5.93Q21.5 6.2 21.5 6.5Q21.5 6.8 21.39 7.07Q21.27 7.35 21.06 7.56L10.06 18.56Q9.85 18.77 9.57 18.89Q9.3 19 9 19Q8.7 19 8.43 18.89Q8.15 18.77 7.94 18.56L2.94 13.56Q2.73 13.35 2.61 13.07Q2.5 12.8 2.5 12.5Q2.5 12.2 2.61 11.93Q2.73 11.65 2.94 11.44Q3.15 11.23 3.43 11.11Q3.7 11 4 11Q4.3 11 4.57 11.11Q4.85 11.23 5.06 11.44Z")],
  again: [line("M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5")],
  x: [line("M18 6L6 18M6 6l12 12")],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;

const SVG = "http://www.w3.org/2000/svg";

export function icon(name: IconName, size = 16): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  svg.append(...ICONS[name].map(({ d, look, width }: Shape) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.classList.add(look);
    if (width) path.setAttribute("stroke-width", String(width));
    return path;
  }));
  return svg;
}
