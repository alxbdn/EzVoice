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
  again: [line("M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5")],
  x: [line("M18 6L6 18M6 6l12 12")],
  sidebar: [line("M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM15 3v18")],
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

const WAVE_COLUMNS = 5;

export function wave(): HTMLElement {
  const made = document.createElement("span");
  made.className = "wave";
  made.setAttribute("aria-hidden", "true");
  made.append(...Array.from({ length: WAVE_COLUMNS }, () => document.createElement("i")));
  return made;
}
