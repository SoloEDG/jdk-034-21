import { computed, ref, watch, type Ref } from 'vue';
import type {
  Checkpoint, Contacts, DepartureWindow, Limb, MoveRecord, Route, TimedPreview,
} from '../../../shared/types';
import { evaluate } from '../lib/evaluate';
import { evaluateAt, moveDuration, scanWindows, stanceSafety } from '../../motion/lib/timing';
import { motionFrame } from '../../motion/lib/tracks';

const WINDOW_REFRESH = 0.25; // 窗口扫描节奏（秒），避免逐帧重算
const DEFAULT_WAIT_LIMIT = 30;

export function useActions(
  route: Ref<Route>,
  contacts: Ref<Contacts>,
  selected: Ref<Limb>,
  energy: Ref<number>,
  clock: Ref<number>,
) {
  const target = ref<string | null>(null);
  const moves = ref<MoveRecord[]>([]);
  const result = ref<'success' | 'fall' | null>(null);
  const waitLimit = ref(DEFAULT_WAIT_LIMIT);
  /** 制定计划的时刻：预计窗口是相对这一时刻的旧预览，回看时与实际位置区分 */
  const planTime = ref(0);
  const inTransit = ref(false);
  const windows = ref<DepartureWindow[]>([]);

  const move = computed(() => target.value ? { limb: selected.value, target: target.value } : null);

  /** 基于当前挑战时钟的时序评估：三检查点取各自时刻的实际岩板位置 */
  const timed = computed<TimedPreview | null>(() => {
    if (!move.value) return null;
    return evaluateAt(route.value, contacts.value, move.value, energy.value, clock.value);
  });

  /**
   * 等待上限内的全部安全出发窗口。
   * 多条轨道周期不同，可行域是各周期约束的交集；时钟逐帧变化，按固定节奏重扫，
   * 目标/肢体/路线/体力/等待上限变化时立即重扫。
   */
  let lastScan = -1;
  let lastSignature = '';
  watch(
    [clock, target, selected, route, contacts, energy, waitLimit, result, inTransit],
    () => {
      if (!move.value || result.value || inTransit.value) {
        windows.value = [];
        return;
      }
      const signature = [target.value, selected.value, route.value.id, JSON.stringify(contacts.value),
        energy.value, waitLimit.value].join('|');
      const inputChanged = signature !== lastSignature;
      if (!inputChanged && lastScan >= 0 && clock.value - lastScan < WINDOW_REFRESH) return;
      lastSignature = signature;
      lastScan = clock.value;
      windows.value = scanWindows(
        route.value, contacts.value, move.value, energy.value, clock.value, waitLimit.value,
      );
    },
    { immediate: true, flush: 'sync' },
  );

  const preview = computed(() => {
    if (!timed.value) return null;
    return { ...timed.value, windows: windows.value };
  });

  /** 当前相位是否可以立即确认执行（起点与终点此刻都够得着、三检查点全过） */
  const canGoNow = computed(() => Boolean(timed.value?.feasible && !result.value && !inTransit.value));

  /** 距下一个安全出发窗口还有多少秒 */
  const nextWindowIn = computed(() => {
    const next = windows.value.find(item => item.end >= clock.value);
    if (!next) return null;
    return Math.max(0, Math.round((next.start - clock.value) * 10) / 10);
  });

  const states = computed(() => Object.fromEntries(route.value.holds.map(hold => {
    if (hold.id === target.value) return [hold.id, 'target'];
    if (Object.values(contacts.value).includes(hold.id)) return [hold.id, 'occupied'];
    const option = evaluate(route.value, contacts.value, { limb: selected.value, target: hold.id }, energy.value);
    return [hold.id, option && !option.failure ? 'available' : 'idle'];
  })));

  function choose(id: string) {
    if (result.value || inTransit.value) return;
    target.value = id;
    planTime.value = clock.value;
    lastScan = -1;
  }

  function buildRecord(
    timedPreview: TimedPreview,
    plannedWindows: DepartureWindow[],
    phase: 'move' | 'wait',
    checkpoints: { releasePoint: Checkpoint | null; midPoint: Checkpoint | null; landingPoint: Checkpoint | null },
    frameTimes: number[],
  ): MoveRecord {
    return {
      move: timedPreview.move,
      next: timedPreview.next,
      cost: timedPreview.cost,
      distance: timedPreview.distance,
      reach: timedPreview.reach,
      support: timedPreview.support,
      landing: timedPreview.landing,
      failure: timedPreview.failure,
      before: { ...contacts.value },
      energyBefore: energy.value,
      energyAfter: Math.max(0, energy.value - timedPreview.cost),
      phase,
      plannedAt: planTime.value,
      waitLimit: waitLimit.value,
      windows: plannedWindows,
      duration: timedPreview.duration,
      releasePoint: checkpoints.releasePoint,
      midPoint: checkpoints.midPoint,
      landingPoint: checkpoints.landingPoint,
      frames: frameTimes.map((t, index) => ({
        ...motionFrame(route.value, t),
        kind: phase === 'wait' ? 'wait-fall' as const : (['release', 'mid', 'landing'] as const)[index],
      })),
    };
  }

  /** 确认按当前相位执行：时钟继续走，离点/中途/重新承重按同一时钟检查 */
  function execute(): MoveRecord | null {
    if (result.value || inTransit.value || !timed.value || !move.value) return null;
    const plannedWindows = windows.value;
    const t0 = clock.value;
    const atGo = evaluateAt(route.value, contacts.value, move.value, energy.value, t0);
    if (!atGo.feasible) return null; // 已跨出可行区域，拒绝执行而不是制造坠落

    inTransit.value = true;
    const duration = moveDuration(route.value, contacts.value, move.value);
    const end = t0 + duration;
    const frameTimes = [t0, t0 + duration / 2, end];
    const record = buildRecord(atGo, plannedWindows, 'move',
      { releasePoint: atGo.releasePoint, midPoint: atGo.midPoint, landingPoint: atGo.landingPoint }, frameTimes);
    moves.value.push(record);

    const finish = route.value.finish === move.value.target;
    result.value = finish ? 'success' : null;
    target.value = null;
    inTransit.value = false;
    return record;
  }

  /** 等待期间实际失衡：承重点随各自轨道漂移，支撑跌破 0 的那一刻停下 */
  function waitFall(): MoveRecord | null {
    if (result.value || inTransit.value || !move.value) return null;
    const timedPreview = evaluateAt(route.value, contacts.value, move.value, energy.value, clock.value);
    timedPreview.failure = 'support';
    timedPreview.feasible = false;
    const record = buildRecord(timedPreview, windows.value, 'wait',
      { releasePoint: null, midPoint: null, landingPoint: null }, [clock.value]);
    moves.value.push(record);
    result.value = 'fall';
    target.value = null;
    return record;
  }

  function reset() {
    target.value = null;
    moves.value = [];
    result.value = null;
    inTransit.value = false;
    planTime.value = 0;
    lastScan = -1;
    lastSignature = '';
    windows.value = [];
  }

  const currentStance = computed(() =>
    result.value || inTransit.value ? null : stanceSafety(route.value, contacts.value, clock.value));

  return {
    target, moves, result, preview, timed, windows, canGoNow, nextWindowIn, states,
    waitLimit, inTransit, currentStance, planTime, choose, execute, waitFall, reset,
  };
}
