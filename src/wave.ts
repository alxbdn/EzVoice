import { el } from "./elements";

const COLUMNS = 45;
const MOST_DOTS = 4;
const DOT = 3;
const LOUD = 0.55;

export const SLICE = 0.05;

export class Wave {
  readonly el = el("span", "wave", {}, ...Array.from({ length: COLUMNS }, () => el("i", "")));
  private readonly columns = [...this.el.children] as HTMLElement[];
  private heights: number[] = [];
  private timer = 0;

  constructor(private readonly level: () => number) {
    this.el.setAttribute("aria-hidden", "true");
    this.stop();
  }

  start(): void {
    this.stop();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    this.timer = window.setInterval(() => this.add(this.level()), SLICE * 1000);
  }

  stop(): void {
    clearInterval(this.timer);
    this.heights = new Array<number>(COLUMNS).fill(0);
    for (const column of this.columns) column.style.removeProperty("--cut");
  }

  private add(level: number): void {
    this.heights.push(Math.round(Math.min(1, level / LOUD) * MOST_DOTS));
    this.heights.shift();
    this.columns.forEach((column, at) => column.style.setProperty("--cut", `${(MOST_DOTS - this.heights[at]!) * DOT}px`));
  }
}
