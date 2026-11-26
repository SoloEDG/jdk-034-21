import type { Hold, Point, Route, Track } from '../../../shared/types';

/** 轨道在挑战时钟 t（秒）上的偏移量；不同轨道周期/初相不同，不做同步假设 */
export function trackOffset(track: Track, t: number) {
  return track.amp * Math.sin((2 * Math.PI * t) / track.period + track.phase);
}

export function trackById(route: Route, id: string): Track | undefined {
  return route.tracks.find(track => track.id === id);
}

/** 某个岩点在挑战时钟 t 上的实际位置（静止岩点返回基准坐标） */
export function ridingPosition(route: Route, hold: Hold, t: number): Point {
  const trackId = route.riding[hold.id];
  if (!trackId) return { x: hold.x, y: hold.y };
  const track = trackById(route, trackId);
  if (!track) return { x: hold.x, y: hold.y };
  const offset = trackOffset(track, t);
  return track.axis === 'x'
    ? { x: hold.x + offset, y: hold.y }
    : { x: hold.x, y: hold.y + offset };
}

/** 路线在挑战时钟 t 上的快照：仅替换移动岩板坐标，并保留其基准位置供支撑层计算漂移 */
export function routeAt(route: Route, t: number): Route {
  return {
    ...route,
    holds: route.holds.map(hold => {
      const point = ridingPosition(route, hold, t);
      return route.riding[hold.id] ? { ...hold, ...point, base: { x: hold.x, y: hold.y } } : { ...hold };
    }),
  };
}

/** 取该路线上所有移动岩点在 t 时刻的位置（用于回看帧与实况动画） */
export function motionFrame(route: Route, t: number): { at: number; positions: Record<string, Point> } {
  const positions: Record<string, Point> = {};
  for (const hold of route.holds) {
    if (route.riding[hold.id]) positions[hold.id] = ridingPosition(route, hold, t);
  }
  return { at: t, positions };
}

/** 用回看保存的实际位置重建岩壁（帧里没有的岩点回落到基准坐标） */
export function routeFromFrame(route: Route, frame: { at: number; positions: Record<string, Point> }): Route {
  return {
    ...route,
    holds: route.holds.map(hold => {
      const point = frame.positions[hold.id];
      return point ? { ...hold, ...point } : { ...hold };
    }),
  };
}

/** 轨道在某段时间内扫过的两个端点（用于绘制导轨） */
export function trackEndpoints(hold: Hold, track: Track): [Point, Point] {
  if (track.axis === 'x') {
    return [{ x: hold.x - track.amp, y: hold.y }, { x: hold.x + track.amp, y: hold.y }];
  }
  return [{ x: hold.x, y: hold.y - track.amp }, { x: hold.x, y: hold.y + track.amp }];
}
