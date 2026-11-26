import { centroid, distance } from '../../../shared/geometry';
import type { Balance, Contacts, Limb, Point, Route } from '../../../shared/types';
import { grip, holdAt } from '../../wall';
import { trackById } from '../../motion/lib/tracks';

export const limbs: Limb[] = ['lh', 'rh', 'lf', 'rf'];
export const limbNames = { lh: '左手', rh: '右手', lf: '左脚', rf: '右脚' };
export const limbTags = { lh: 'LH', rh: 'RH', lf: 'LF', rf: 'RF' };

export function body(route: Route, contacts: Contacts): Point {
  const hands = centroid([holdAt(route, contacts.lh), holdAt(route, contacts.rh)]);
  const feet = centroid([holdAt(route, contacts.lf), holdAt(route, contacts.rf)]);
  return { x: hands.x * .52 + feet.x * .48, y: hands.y * .53 + feet.y * .47 };
}

/** 某肢体离点悬空时，仅用剩余三个承重点估算身体中心（中途检查点用） */
export function airborneBody(route: Route, contacts: Contacts, released: Limb): Point {
  const anchors = limbs.filter(limb => limb !== released).map(limb => holdAt(route, contacts[limb]));
  return centroid(anchors);
}

/**
 * 移动岩板的控制代价：承重点漂离基准位置越远，越要持续发力把身体拉回。
 * routeAt 快照在挂轨岩板上保留了 base 基准坐标，因此无需把时钟透传进支撑层。
 */
function motionControl(route: Route, contacts: Contacts, activeLimbs: Limb[]) {
  let penalty = 0;
  for (const limb of activeLimbs) {
    const id = contacts[limb];
    const trackId = route.riding[id];
    if (!trackId) continue;
    const track = trackById(route, trackId);
    const hold = holdAt(route, id);
    if (!track || track.amp === 0 || !hold.base) continue;
    const drift = Math.abs(track.axis === 'x' ? hold.x - hold.base.x : hold.y - hold.base.y) / track.amp;
    penalty += 0.5 + Math.min(1, drift) * 2.4;
  }
  return penalty;
}

export function balance(route: Route, contacts: Contacts, released?: Limb): Balance {
  const activeLimbs = limbs.filter(limb => limb !== released);
  const anchors = activeLimbs.map(limb => holdAt(route, contacts[limb]));
  const center = body(route, contacts);
  const anchorCenter = centroid(anchors);
  const span = Math.max(...anchors.map(anchor => distance(center, anchor)));
  // 带符号的横向/纵向杠杆：承重点沿轨道整体漂向一侧时，失衡会持续累积
  const leverage = (Math.abs(center.x - anchorCenter.x) + Math.abs(center.y - anchorCenter.y) * .6) / 26;
  const strength = anchors.reduce((sum, anchor) => sum + grip[anchor.kind].support, 0);
  const demand = 4.1 + route.tilt / 36 + leverage + Math.max(0, span - 100) / 34
    + motionControl(route, contacts, activeLimbs);
  return { margin: Math.round((strength - demand) * 10) / 10, span: Math.round(span) };
}
