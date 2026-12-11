import beepUrl from "./assets/watch-beep.wav?url";

export const beepCount = { focus: 2, break: 3 } as const;
export const beepSpacing = 0.22;

// Reuse one context and decoded recording. Device routing belongs to macOS.
export function createChimes(report: (message: string) => void) {
  let audio: AudioContext | undefined;
  let buffer: Promise<AudioBuffer> | undefined;
  async function prepare(): Promise<boolean> {
    try {
      audio ??= new AudioContext();
      // Invoke resume in the user gesture, before awaiting loading/decoding.
      const resumed =
        audio.state === "running" ? Promise.resolve() : audio.resume();
      buffer ??= fetch(beepUrl).then(async (response) => {
        if (!response.ok) throw new Error("Beep file unavailable");
        return audio!.decodeAudioData(await response.arrayBuffer());
      });
      await Promise.all([resumed, buffer]);
      if (audio.state !== "running") throw new Error("Audio suspended");
      return true;
    } catch {
      buffer = undefined; // An explicit preview/start may retry a failed load.
      report(
        "알림음을 재생할 수 없습니다. 타이머는 계속 진행됩니다. 미리 듣기로 오디오를 다시 활성화할 수 있습니다.",
      );
      return false;
    }
  }
  async function play(phase: keyof typeof beepCount) {
    const requestedAt = performance.now();
    if (!(await prepare())) return;
    // Never queue an old alarm behind a long device/resume interruption.
    if (performance.now() - requestedAt > 2000) return;
    try {
      const context = audio!;
      const recording = await buffer!;
      const now = context.currentTime;
      for (let index = 0; index < beepCount[phase]; index++) {
        const source = context.createBufferSource();
        source.buffer = recording;
        source.connect(context.destination);
        source.onended = () => source.disconnect();
        source.start(now + index * beepSpacing);
      }
    } catch {
      report("알림음 재생에 실패했습니다. 타이머는 계속 진행됩니다.");
    }
  }
  return { prepare, play };
}
