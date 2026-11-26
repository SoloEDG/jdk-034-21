import type {
  Balance,
  Checkpoint,
  Contacts,
  DepartureWindow,
  Failure,
  Move,
  Route,
  TimedPreview,
} from '../../../shared/types';
import { holdAt } from '../../wall/lib/holds';
import { airborneBody, balance } from '../../limbs/lib/support';
import { measureReach } from '../../limbs/lib/reach';
import { moveCost } from '../../stamina/lib/cost';
import { routeAt } from './tracks';

/**
 * 动作时长（挑战时钟秒）：移动得越慢越久。
 * 取基准岩壁（t=0）上的行程即可，轨道偏移只影响相位不影响动作本身耗时。
 */
export function moveDuration(route: Route, contacts: Contacts, move: Move) {
  const from = holdAt(route, contacts[move.limb]);
  const to = holdAt(route, move.target);
  const travel = Math.hypot(from.x - to.x, from.y - to.y);
  return Math.round((0.9 + travel / 150) * 10) / 10;
}

/** 等待期间当前姿态是否仍能承重（三个以上承重点随轨道漂移时逐刻检查） */
export function stanceSafety(route: Route, contacts: Contacts, t: number): Balance {
  return balance(routeAt(route, t), contacts);
}

/**
 * 在统一挑战时钟上评估一次出发：
 * t0 离点 → t0+dur/2 中途（目标可能同时远离、其余支点也在各自轨道上）→ t0+dur 重新承重。
 * 三个检查点分别检查支撑、可触及和体力，任意一点失败则该出发时刻不可行。
 */
export function evaluateAt(
  route: Route,
  contacts: Contacts,
  move: Move,
  energy: number,
  t0: number,
): TimedPreview {
  const duration = moveDuration(route, contacts, move);
  const mid = t0 + duration / 2;
  const end = t0 + duration;
  const next: Contacts = { ...contacts, [move.limb]: move.target };
  const target = holdAt(route, move.target);

  // 离点时刻：三个剩余承重点 + 目标在 t0 的实际位置
  const releaseRoute = routeAt(route, t0);
  const releaseSupport = balance(releaseRoute, contacts, move.limb);
  const releaseMeasure = measureReach(releaseRoute, contacts, move.limb, target.id, energy);
  const releaseCost = moveCost(releaseMeasure.travel, target.kind, route.tilt, releaseSupport.margin);
  const release: Checkpoint = {
    at: t0,
    ok: releaseSupport.margin >= 0 && releaseMeasure.distance <= releaseMeasure.reach,
    reason: releaseMeasure.distance > releaseMeasure.reach ? 'reach'
      : releaseSupport.margin < 0 ? 'support' : null,
    distance: releaseMeasure.distance,
    reach: releaseMeasure.reach,
    support: releaseSupport,
  };

  // 中途时刻：移动肢体悬空，只靠另外三个承重点；目标仍需够得着
  const midRoute = routeAt(route, mid);
  const midSupport = balance(midRoute, contacts, move.limb);
  const center = airborneBody(midRoute, contacts, move.limb);
  const midMeasure = measureReach(midRoute, contacts, move.limb, target.id, energy, center);
  const midPoint: Checkpoint = {
    at: mid,
    ok: midSupport.margin >= 0 && midMeasure.distance <= midMeasure.reach,
    reason: midMeasure.distance > midMeasure.reach ? 'reach'
      : midSupport.margin < 0 ? 'support' : null,
    distance: midMeasure.distance,
    reach: midMeasure.reach,
    support: midSupport,
  };

  // 重新承重时刻：四点全部落到各自岩板的实际位置
  const landingRoute = routeAt(route, end);
  const landingBalance = balance(landingRoute, next);
  const landingPoint: Checkpoint = {
    at: end,
    ok: landingBalance.margin >= 0,
    reason: landingBalance.margin < 0 ? 'support' : null,
    distance: releaseMeasure.distance,
    reach: releaseMeasure.reach,
    support: landingBalance,
  };

  const cost = releaseCost;
  const failedCheck = [release, midPoint, landingPoint].find(point => !point.ok) ?? null;
  const failure: Failure | null = failedCheck
    ? failedCheck.reason
    : energy < cost ? 'energy' : null;

  return {
    move,
    next,
    cost,
    distance: releaseMeasure.distance,
    reach: releaseMeasure.reach,
    support: releaseSupport,
    landing: landingBalance,
    failure,
    duration,
    feasible: !failure,
    releasePoint: release,
    midPoint,
    landingPoint,
    windows: [],
  };
}

const STEP = 0.1; // 扫描步长（秒）

/** 在可行/不可行边界附近二分细化，得到精确的窗口端点 */
function refine(
  feasibleAt: (t: number) => boolean,
  a: number,
  b: number,
  valueAtB: boolean,
): number {
  let lo = a;
  let hi = b;
  for (let i = 0; i < 18 && hi - lo > 0.005; i += 1) {
    const midT = (lo + hi) / 2;
    if (feasibleAt(midT) === valueAtB) hi = midT;
    else lo = midT;
  }
  return Math.round(((lo + hi) / 2) * 100) / 100;
}

/**
 * 在 [now, now + waitLimit] 内扫描全部安全出发窗口。
 * 多条轨道周期不同，可行域是各周期约束的交集，因此逐时刻采样再合并连续可行段。
 */
export function scanWindows(
  route: Route,
  contacts: Contacts,
  move: Move,
  energy: number,
  now: number,
  waitLimit: number,
): DepartureWindow[] {
  const feasibleAt = (t: number) => evaluateAt(route, contacts, move, energy, t).feasible;
  const limit = now + waitLimit;
  const windows: DepartureWindow[] = [];
  let open: number | null = null;
  let prevT = now;
  let prevOk = feasibleAt(now);
  if (prevOk) open = now;

  for (let t = now + STEP; t <= limit + 1e-9; t += STEP) {
    const clamped = Math.min(t, limit);
    const ok = feasibleAt(clamped);
    if (ok && !prevOk) open = refine(feasibleAt, prevT, clamped, true);
    if (!ok && prevOk && open !== null) {
      windows.push({ start: open, end: refine(feasibleAt, prevT, clamped, false) });
      open = null;
    }
    prevT = clamped;
    prevOk = ok;
  }
  if (open !== null) windows.push({ start: open, end: Math.round(limit * 100) / 100 });
  return windows;
}
