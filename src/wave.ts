import { el } from "./elements";

const COLUMNS = 45;
const MOST_DOTS = 4;
const DOT = 3;
const LOUD = 0.55;

export const SLICE = 0.05;

export class Wave {
  readonly el: HTMLElement;
  private readonly columns: HTMLElement[];
  private heights: number[] = [];
  private timer = 0;

  constructor(columns = COLUMNS) {
    this.columns = Array.from({ length: columns }, () => el("i", ""));
    this.el = el("span", "wave", {}, ...this.columns);
    this.el.setAttribute("aria-hidden", "true");
    this.stop();
  }

  start(level: () => number): void {
    this.stop();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    this.timer = window.setInterval(() => this.add(level() / LOUD), SLICE * 1000);
  }

  stop(): void {
    clearInterval(this.timer);
    this.heights = new Array<number>(this.columns.length).fill(0);
    for (const column of this.columns) column.style.removeProperty("--cut");
  }

  add(share: number): void {
    this.heights.push(Math.round(Math.min(1, share) * MOST_DOTS));
    this.heights.shift();
    this.columns.forEach((column, at) => column.style.setProperty("--cut", `${(MOST_DOTS - this.heights[at]!) * DOT}px`));
  }
}
