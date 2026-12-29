import type { vi } from "vitest";
import html from "../../index.html?raw";

export function openWindow(): void {
  document.body.innerHTML = html.slice(html.indexOf("<main>"), html.indexOf("</main>"));
}

export const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function type(text: string): void {
  byId<HTMLTextAreaElement>("text").value = text;
  byId("text").dispatchEvent(new Event("input"));
}

export const calls = (invoke: ReturnType<typeof vi.fn>, name: string) => invoke.mock.calls.filter(([command]) => command === name).map(([, args]) => args);
