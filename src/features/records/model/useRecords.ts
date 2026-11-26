import { computed, ref } from 'vue';
import type { Attempt, MoveRecord } from '../../../shared/types';
import { readAttempts, saveAttempts } from '../lib/storage';

export function useRecords() {
  const attempts = ref(readAttempts(window.localStorage));
  const active = ref<Attempt | null>(null);
  const step = ref(0);
  const frameIndex = ref(0);
  const stored = ref(true);
  const frame = computed(() => active.value?.moves[step.value] ?? null);
  const motionFrameAt = computed(() => {
    const current = frame.value;
    if (!current) return null;
    return current.frames[Math.min(frameIndex.value, current.frames.length - 1)] ?? null;
  });
  function add(routeId: string, result: Attempt['result'], moves: MoveRecord[]) {
    const item = { id: crypto.randomUUID(), routeId, result, moves: [...moves], at: Date.now() };
    attempts.value = [item, ...attempts.value].slice(0, 30);
    stored.value = saveAttempts(window.localStorage, attempts.value);
  }
  function open(attempt: Attempt) {
    active.value = attempt;
    step.value = attempt.moves.length - 1;
    frameIndex.value = 0;
  }
  function jump(index: number) {
    if (active.value && Number.isInteger(index) && index >= 0 && index < active.value.moves.length) {
      step.value = index;
      frameIndex.value = 0;
    }
  }
  function selectMotionFrame(index: number) {
    const current = frame.value;
    if (current && Number.isInteger(index) && index >= 0 && index < current.frames.length) frameIndex.value = index;
  }
  function close() {
    active.value = null;
    step.value = 0;
    frameIndex.value = 0;
  }

  return { attempts, active, frame, frameIndex, motionFrameAt, step, stored, add, open, jump, selectMotionFrame, close };
}
