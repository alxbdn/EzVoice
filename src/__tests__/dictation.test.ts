import { beforeEach, expect, test, vi } from "vitest";

interface Sent { id: number; heard: { onmessage: (news: unknown) => void } }
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel: class { onmessage = null; } }));
const { Dictation } = await import("../dictation");

let end: { resolve: () => void; reject: (error: unknown) => void };
let sent: Sent;
const events = { state: vi.fn(), level: vi.fn(), text: vi.fn(), failed: vi.fn() };
const states = () => events.state.mock.calls.map(([state]) => state);

beforeEach(() => {
  vi.clearAllMocks();
  invoke.mockImplementation((command: string, args: Sent) => {
    if (command !== "dictate") return Promise.resolve();
    sent = args;
    return new Promise<void>((resolve, reject) => { end = { resolve, reject }; });
  });
});

test("the words said before the stop are all written", async () => {
  const dictation = new Dictation(events);
  dictation.start();
  dictation.start();
  expect(invoke).toHaveBeenCalledOnce();
  sent.heard.onmessage({ level: 0.2 });
  const stopped = dictation.stop();
  sent.heard.onmessage({ level: 0.3 });
  sent.heard.onmessage({ text: "Bonjour." });
  end.resolve();
  await stopped;
  expect(events.text).toHaveBeenCalledWith("Bonjour.");
  expect(events.level).toHaveBeenCalledOnce();
  expect(states()).toEqual(["listening", "writing", "idle"]);
  expect(invoke).toHaveBeenLastCalledWith("stop_dictation", { id: sent.id, forget: false });
});

test("a forgotten dictation writes nothing, even when its words come late", async () => {
  const dictation = new Dictation(events);
  dictation.start();
  const first = { ...sent };
  dictation.forget();
  expect(invoke).toHaveBeenLastCalledWith("stop_dictation", { id: first.id, forget: true });
  dictation.start();
  expect(sent.id).toBeGreaterThan(first.id);
  first.heard.onmessage({ text: "Trop tard." });
  expect(events.text).not.toHaveBeenCalled();
  expect(dictation.state).toBe("listening");
});

test("a microphone that cannot be used says why and leaves the dictation idle", async () => {
  const dictation = new Dictation(events);
  dictation.start();
  end.reject("no-microphone");
  await vi.waitFor(() => expect(dictation.state).toBe("idle"));
  expect(events.failed).toHaveBeenCalledWith("no-microphone");
});
