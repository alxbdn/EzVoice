import { icon, type IconName } from "./icons";

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className: string, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const made = Object.assign(document.createElement(tag), props);
  if (className) made.className = className;
  made.append(...children);
  return made;
}

export function iconButton(name: IconName, title: string, run: () => void): HTMLButtonElement {
  const button = el("button", "icon-btn", { type: "button", title }, icon(name));
  button.setAttribute("aria-label", title);
  button.addEventListener("click", run);
  return button;
}
