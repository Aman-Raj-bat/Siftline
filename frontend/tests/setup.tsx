import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { navigation } from "./helpers";

// jsdom has no layout engine, so these browser APIs need stand-ins.
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", Observer);
vi.stubGlobal("IntersectionObserver", Observer);
vi.stubGlobal("PointerEvent", class extends MouseEvent {});
window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as never;
Element.prototype.scrollIntoView = () => {};
Element.prototype.getAnimations ??= () => [];

vi.mock("next/navigation", async () => (await import("./helpers")).navigationMock);

afterEach(() => {
  cleanup();
  navigation.reset();
});

// jsdom has no canvas. The decorative threads then draw nothing, as in a browser without WebGL.
HTMLCanvasElement.prototype.getContext = () => null;

// jsdom has no modal dialogs. These do the part the tests rely on: open, close and say so.
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
HTMLDialogElement.prototype.show ??= function show(this: HTMLDialogElement) { this.setAttribute("open", ""); };
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
  this.dispatchEvent(new Event("close"));
};
