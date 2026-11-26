import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routes } from '../src/features/wall/lib/routes.ts';
import { evaluateAt, scanWindows, stanceSafety, moveDuration } from '../src/features/motion/lib/timing.ts';
import { routeAt, motionFrame, routeFromFrame, trackOffset } from '../src/features/motion/lib/tracks.ts';

const route = routes[0];
const start = { ...route.start };
const energy = route.energy;

test('轨道周期互不相同且偏移随时间往返', () => {
  const periods = route.tracks.map(t => t.period);
  assert.equal(new Set(periods).size, periods.length, '各轨道周期必须不同');
  const t1 = route.tracks[0];
  assert.ok(Math.abs(trackOffset(t1, 0) - trackOffset(t1, t1.period)) < 1e-9, '一个周期后回到原位');
  assert.ok(Math.abs(trackOffset(t1, t1.period / 2) + trackOffset(t1, 0)) < 1e-9, '半周期反相（正弦）');
  // 振幅始终被限制在 amp 内，且存在相位能到达正负端点
  for (let t = 0; t < t1.period; t += 0.05) assert.ok(Math.abs(trackOffset(t1, t)) <= t1.amp + 1e-9);
  const phaseZero = { ...t1, phase: 0 };
  assert.ok(Math.abs(trackOffset(phaseZero, t1.period / 4) - t1.amp) < 1e-9, '零初相时四分之一周期到端点');
});

test('routeAt 只移动挂轨岩板，静止岩板坐标不变', () => {
  const snapshot = routeAt(route, 3.2);
  const moving = snapshot.holds.find(h => h.id === '01');
  const still = snapshot.holds.find(h => h.id === '16');
  const base01 = route.holds.find(h => h.id === '01');
  const base16 = route.holds.find(h => h.id === '16');
  assert.notEqual(moving.x, base01.x);
  assert.equal(still.x, base16.x);
  assert.equal(still.y, base16.y);
});

test('窗口扫描在等待上限内返回一段或多段可行窗口，端点有序', () => {
  const move = { limb: 'lf' as const, target: '06' };
  const windows = scanWindows(route, start, move, energy, 0, 30);
  assert.ok(windows.length >= 1, '30 秒内至少应有一段安全窗口');
  for (const win of windows) {
    assert.ok(win.end > win.start);
    assert.ok(win.start >= 0 && win.end <= 30 + 1e-6);
  }
  for (let i = 1; i < windows.length; i += 1) assert.ok(windows[i].start > windows[i - 1].end);
});

test('窗口内每个采样出发时刻三检查点全部通过，检查点时钟严格递增', () => {
  const move = { limb: 'lf' as const, target: '06' };
  const windows = scanWindows(route, start, move, energy, 0, 30);
  const win = windows[0];
  for (let t = win.start + 0.05; t < win.end; t += 0.2) {
    const preview = evaluateAt(route, start, move, energy, t);
    assert.ok(preview.feasible, `窗口内部 t=${t.toFixed(2)} 必须可行`);
    assert.ok(preview.releasePoint.ok && preview.midPoint.ok && preview.landingPoint.ok);
    assert.ok(preview.releasePoint.at < preview.midPoint.at && preview.midPoint.at < preview.landingPoint.at);
    assert.equal(preview.duration, moveDuration(route, start, move));
  }
});

test('不同轨道相位下同一动作的可行性随出发时刻变化', () => {
  const move = { limb: 'lh' as const, target: '10' };
  const flags = new Set<boolean>();
  for (let t = 0; t <= 30; t += 0.25) flags.add(evaluateAt(route, start, move, energy, t).feasible);
  assert.ok(flags.has(true) && flags.has(false), '相位变化应同时产生可行与不可行时刻');
});

test('等待姿态随承重点漂移，部分时刻支撑余量转负（实际失衡可被检测）', () => {
  let sawNegative = false;
  let sawPositive = false;
  for (let t = 0; t < 60; t += 0.2) {
    const margin = stanceSafety(route, start, t).margin;
    if (margin < 0) sawNegative = true;
    if (margin >= 2) sawPositive = true;
  }
  assert.ok(sawPositive, '起始姿态应存在安全相位');
  assert.ok(sawNegative, '承重点漂移后应出现失衡相位');
});

test('体力不足时即使相位正确也判定 energy 失败', () => {
  const move = { limb: 'lf' as const, target: '06' };
  const windows = scanWindows(route, start, move, energy, 0, 30);
  const t0 = windows[0].start + 0.1;
  const exhausted = evaluateAt(route, start, move, 1, t0);
  assert.equal(exhausted.feasible, false);
  assert.equal(exhausted.failure, 'energy');
});

test('动作记录帧可重建岩壁，且与同一时钟时刻的实况一致', () => {
  const t = 5.5;
  const frame = motionFrame(route, t);
  const rebuilt = routeFromFrame(route, frame);
  const live = routeAt(route, t);
  for (const hold of rebuilt.holds) {
    const actual = live.holds.find(h => h.id === hold.id);
    assert.ok(Math.abs(hold.x - actual.x) < 1e-9 && Math.abs(hold.y - actual.y) < 1e-9);
  }
});

test('三条路线各自的窗口都可计算且不为空（放宽到 60 秒）', () => {
  for (const item of routes) {
    const move = { limb: 'lf' as const, target: item.id === 'lunar' ? '06' : '17' };
    const windows = scanWindows(item, { ...item.start }, { ...move }, item.energy, 0, 60);
    assert.ok(windows.length >= 1, `${item.name} 60 秒内应有安全窗口`);
  }
});

test('出发时刻与各检查点共用同一挑战时钟，暂停语义下时间偏移固定', () => {
  const move = { limb: 'lf' as const, target: '17' };
  const preview = evaluateAt(route, start, move, energy, 12.3);
  assert.equal(preview.releasePoint.at, 12.3);
  assert.ok(Math.abs(preview.midPoint.at - (12.3 + preview.duration / 2)) < 1e-9);
  assert.ok(Math.abs(preview.landingPoint.at - (12.3 + preview.duration)) < 1e-9);
});
