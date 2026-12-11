import { afterEach, expect, it, vi } from "vitest";
import { createChimes, beepCount, beepSpacing } from "../src/sound";
afterEach(() => vi.unstubAllGlobals());
function setup() {
  const sources: any[] = [];
  let context: any;
  const recording = { duration: 0.06 };
  class FakeAudio {
    state = "suspended";
    currentTime = 10;
    destination = {};
    constructor() {
      context = this;
    }
    resume = vi.fn(async () => {
      this.state = "running";
    });
    decodeAudioData = vi.fn(async () => recording);
    createBufferSource() {
      const o = {
        buffer: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        onended: () => {},
      };
      sources.push(o);
      return o;
    }
  }
  const construct = vi.fn(FakeAudio);
  vi.stubGlobal("AudioContext", construct);
  const fetcher = vi.fn(async () => ({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(8),
  }));
  vi.stubGlobal("fetch", fetcher);
  const report = vi.fn();
  const chimes = createChimes(report);
  return {
    sources,
    construct,
    fetcher,
    report,
    chimes,
    context: () => context,
    recording,
  };
}
it("schedules two/three copies of the same decoded recording and reuses context/buffer", async () => {
  const f = setup();
  await f.chimes.prepare();
  await f.chimes.play("focus");
  f.context().state = "suspended";
  await f.chimes.play("break");
  expect(beepCount).toEqual({ focus: 2, break: 3 });
  expect(f.sources.map((o) => o.start.mock.calls[0][0])).toEqual([
    10,
    10 + beepSpacing,
    10,
    10 + beepSpacing,
    10 + 2 * beepSpacing,
  ]);
  f.sources.forEach((o) => {
    expect(o.buffer).toBe(f.recording);
    o.onended();
    expect(o.disconnect).toHaveBeenCalledOnce();
  });
  expect(f.construct).toHaveBeenCalledOnce();
  expect(f.fetcher).toHaveBeenCalledOnce();
  expect(f.context().decodeAudioData).toHaveBeenCalledOnce();
  expect(f.context().resume).toHaveBeenCalledTimes(2);
  expect(f.report).not.toHaveBeenCalled();
});
it("reports failed fetch/decode and permits explicit retry without rejecting caller", async () => {
  const f = setup();
  f.fetcher.mockRejectedValueOnce(new Error("offline"));
  await expect(f.chimes.play("focus")).resolves.toBeUndefined();
  expect(f.sources).toHaveLength(0);
  expect(f.report).toHaveBeenCalledOnce();
  await f.chimes.play("focus");
  expect(f.sources).toHaveLength(2);
  const g = setup();
  g.context();
  await g.chimes.prepare();
  g.context().createBufferSource = () => {
    throw Error("device");
  };
  await expect(g.chimes.play("break")).resolves.toBeUndefined();
  expect(g.report).toHaveBeenCalledOnce();
});
it("handles resume/decode failure without playback", async () => {
  const f = setup();
  await f.chimes.prepare();
  f.context().state = "suspended";
  f.context().resume.mockRejectedValueOnce(Error("blocked"));
  await expect(f.chimes.play("focus")).resolves.toBeUndefined();
  expect(f.sources).toHaveLength(0);
  const g = setup();
  await g.chimes.prepare();
  g.context().state = "suspended";
  g.context().resume.mockRejectedValueOnce(Error("blocked"));
  await g.chimes.prepare();
  g.context().state = "running";
  g.context().decodeAudioData.mockRejectedValueOnce(Error("decode"));
  await expect(g.chimes.play("focus")).resolves.toBeUndefined();
  expect(g.sources).toHaveLength(0);
});
it("drops stale playback if audio resume was delayed", async () => {
  const f = setup();
  const now = vi.spyOn(performance, "now");
  now.mockReturnValueOnce(0).mockReturnValueOnce(3000);
  await f.chimes.play("break");
  expect(f.sources).toHaveLength(0);
  now.mockRestore();
});
