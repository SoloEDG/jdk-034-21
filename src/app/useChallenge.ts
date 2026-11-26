import { computed, watch } from 'vue';
import type { Contacts, Limb } from '../shared/types';
import { holdAt, routes, useWall } from '../features/wall';
import { balance, useLimbs } from '../features/limbs';
import { useStamina } from '../features/stamina';
import { useActions } from '../features/actions';
import { useRecords } from '../features/records';
import { routeAt, routeFromFrame, useClock } from '../features/motion';

export function useChallenge() {
  const wall = useWall();
  const limbs = useLimbs(wall.route.value.start);
  const stamina = useStamina(wall.route.value.energy);
  const clock = useClock(true);
  const actions = useActions(
    wall.route, limbs.contacts, limbs.selected, stamina.remaining, clock.time,
  );
  const records = useRecords();

  /** 实况岩壁：按挑战时钟取各移动岩板的实际位置 */
  const liveRoute = computed(() => routeAt(wall.route.value, clock.time.value));

  const reviewFrame = computed(() => records.motionFrameAt.value);

  const shownRoute = computed(() => {
    const recordRoute = routes.find(item => item.id === records.active.value?.routeId) ?? wall.route.value;
    return reviewFrame.value ? routeFromFrame(recordRoute, reviewFrame.value) : liveRoute.value;
  });

  const shownContacts = computed<Contacts>(() => {
    const current = records.frame.value;
    if (!current) return limbs.contacts.value;
    // 等待失衡与离点帧展示原姿态；中途帧移动肢体已离点（从接触映射移除）；重新承重帧展示新姿态
    if (current.phase === 'wait' || records.frameIndex.value === 0) return current.before;
    if (records.frameIndex.value === 2) return current.next;
    const partial: Contacts = { ...current.before };
    delete partial[current.move.limb];
    return partial;
  });
  /** 中途帧：该肢体悬空，姿态组件不再画它的接触点与四肢连线 */
  const airborneLimb = computed(() => {
    const current = records.frame.value;
    return current && current.phase === 'move' && records.frameIndex.value === 1 ? current.move.limb : null;
  });
  const shownBalance = computed(() => balance(shownRoute.value, shownContacts.value));
  const targetMark = computed(() => {
    const target = records.frame.value?.move.target ?? actions.target.value;
    return target ? holdAt(shownRoute.value, target) : null;
  });
  const shownStates = computed(() => records.active.value
    ? { ...Object.fromEntries(Object.values(shownContacts.value).map(id => [id, 'occupied'])), ...(targetMark.value ? { [targetMark.value.id]: 'target' } : {}) }
    : actions.states.value);
  const locked = computed(() => Boolean(records.active.value || actions.result.value));

  /** 等待阶段：承重点沿各自轨道漂移，一旦实际失衡就在那一刻停下并记坠落 */
  watch(
    [clock.time, actions.target, actions.result, actions.inTransit, actions.currentStance],
    () => {
      if (records.active.value || actions.result.value || actions.inTransit.value || !actions.target.value) return;
      const stance = actions.currentStance.value;
      if (stance && stance.margin < 0) {
        clock.pause();
        const record = actions.waitFall();
        if (record) records.add(wall.route.value.id, 'fall', actions.moves.value);
      }
    },
  );

  function start(id: string) {
    records.close();
    wall.choose(id);
    limbs.reset(wall.route.value.start);
    stamina.reset(wall.route.value.energy);
    actions.reset();
    clock.reset();
  }
  function chooseLimb(limb: Limb) {
    if (locked.value) return;
    limbs.selected.value = limb;
    actions.target.value = null;
  }
  function execute() {
    if (locked.value) return;
    const move = actions.execute();
    if (!move) return;
    stamina.spend(move.cost);
    if (!move.failure) limbs.land(move.next);
    if (actions.result.value) {
      clock.pause();
      records.add(wall.route.value.id, actions.result.value, actions.moves.value);
    }
  }
  function togglePause() {
    if (locked.value) return;
    if (clock.running.value) clock.pause();
    else clock.play();
  }

  return {
    ...wall, ...limbs, ...stamina, ...actions, ...records,
    clock, liveRoute, shownRoute, shownContacts, shownBalance, shownStates, targetMark, locked,
    airborneLimb, start, chooseLimb, execute, togglePause,
    chooseHold: actions.choose,
  };
}
