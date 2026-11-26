import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ref } from 'vue';
import { routes } from '../src/features/wall/lib/routes.ts';
import { evaluateAt, scanWindows } from '../src/features/motion/lib/timing.ts';
import type { Contacts, Limb } from '../src/shared/types.ts';
import { useActions } from '../src/features/actions/model/useActions.ts';

function harness(routeIndex = 0) {
  const route = ref(routes[routeIndex]);
  const contacts = ref<Contacts>({ ...route.value.start });
  const selected = ref<Limb>('lf');
  const energy = ref(route.value.energy);
  const clock = ref(0);
  const actions = useActions(route, contacts, selected, energy, clock);
  return { route, contacts, selected, energy, clock, actions };
}

test('选点后窗口随等待上限出现，且窗口内 canGoNow 为真', () => {
  const { clock, actions } = harness();
  assert.equal(actions.preview.value, null);
  actions.choose('06');
  assert.ok(actions.preview.value);
  assert.ok(actions.windows.value.length >= 1, '默认等待上限内应给出安全窗口');
  const win = actions.windows.value[0];
  clock.value = win.start + (win.end - win.start) / 2;
  assert.equal(actions.canGoNow.value, true, '窗口中央当前相位可行');
  clock.value = win.start - 0.2;
  if (win.start > 0.3) assert.equal(actions.canGoNow.value, false, '窗口外当前相位不可执行');
});

test('暂停语义：时钟不动，窗口与可行性保持不变', () => {
  const { clock, actions } = harness();
  actions.choose('06');
  const win = actions.windows.value[0];
  clock.value = win.start + 0.1;
  const snapshot = JSON.stringify(actions.windows.value);
  const feasible = actions.canGoNow.value;
  // 模拟暂停：时钟连续读取同一时刻（rAF 不再累加）
  for (let i = 0; i < 5; i += 1) clock.value = clock.value;
  assert.equal(JSON.stringify(actions.windows.value), snapshot);
  assert.equal(actions.canGoNow.value, feasible);
});

test('确认执行后生成三检查点记录并落地，体力扣减', () => {
  const { route, clock, actions } = harness();
  actions.choose('06');
  const win = actions.windows.value[0];
  const plannedCount = actions.windows.value.length;
  clock.value = win.start + (win.end - win.start) / 2;
  const record = actions.execute();
  assert.ok(record);
  assert.equal(record!.phase, 'move');
  assert.equal(record!.failure, null);
  assert.ok(record!.releasePoint && record!.midPoint && record!.landingPoint);
  assert.equal(record!.frames.length, 3);
  assert.ok(record!.releasePoint.at < record!.midPoint.at && record!.midPoint.at < record!.landingPoint.at);
  assert.equal(record!.windows.length, plannedCount, '记录快照保留制定计划时的预计窗口');
  assert.equal(record!.energyAfter, route.value.energy - record!.cost, '记录给出扣减后的体力');
  assert.equal(record!.next.lf, '06', '记录的下一姿态已落到目标岩板');
});

test('已跨出可行区域时拒绝执行而不是制造坠落', () => {
  const { clock, actions } = harness();
  const move = { limb: 'lf' as const, target: '06' };
  const r = routes[0];
  let parked = -1;
  for (let t = 0; t < 30; t += 0.2) {
    if (!evaluateAt(r, { ...r.start }, move, 100, t).feasible) { parked = t; break; }
  }
  assert.ok(parked >= 0, '该动作必须存在不可行相位');
  actions.choose('06');
  clock.value = parked;
  assert.equal(actions.canGoNow.value, false);
  assert.equal(actions.execute(), null, '不可行相位下 execute 必须返回 null');
  assert.equal(actions.result.value, null);
  assert.equal(actions.moves.value.length, 0);
});

test('等待失衡：waitFall 在当前时刻生成 support 坠落记录并锁定', () => {
  const { clock, actions } = harness();
  actions.choose('06');
  clock.value = 12.3;
  const record = actions.waitFall();
  assert.ok(record);
  assert.equal(record!.phase, 'wait');
  assert.equal(record!.failure, 'support');
  assert.equal(record!.releasePoint, null);
  assert.equal(record!.frames.length, 1);
  assert.equal(record!.frames[0].at, 12.3);
  assert.equal(actions.result.value, 'fall');
  // 坠落后不能再选点或执行
  actions.choose('10');
  assert.equal(actions.target.value, null);
  assert.equal(actions.execute(), null);
});

test('reset 清空记录并允许重新开始', () => {
  const { actions } = harness();
  actions.choose('06');
  actions.waitFall();
  actions.reset();
  assert.equal(actions.result.value, null);
  assert.equal(actions.moves.value.length, 0);
  assert.equal(actions.target.value, null);
});

test('扫描窗口与直接时序评估在同一时刻结论一致', () => {
  const r = routes[0];
  const move = { limb: 'lf' as const, target: '06' };
  const found = scanWindows(r, { ...r.start }, move, 100, 0, 30);
  for (const win of found) {
    const t = (win.start + win.end) / 2;
    assert.equal(evaluateAt(r, { ...r.start }, move, 100, t).feasible, true);
  }
});
