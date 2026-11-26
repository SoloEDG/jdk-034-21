import type { Attempt, Checkpoint, DepartureWindow, MoveRecord, MotionFrame } from '../../../shared/types';

const key = 'crux-jdk034-attempts-v2';

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isWindow(item: unknown): item is DepartureWindow {
  const value = item as DepartureWindow;
  return Boolean(value) && isNumber(value.start) && isNumber(value.end) && value.end >= value.start;
}

function isCheckpoint(item: unknown): item is Checkpoint {
  const value = item as Checkpoint;
  return Boolean(value) && isNumber(value.at) && typeof value.ok === 'boolean'
    && isNumber(value.distance) && isNumber(value.reach)
    && Boolean(value.support) && isNumber(value.support.margin) && isNumber(value.support.span);
}

function isFrame(item: unknown): item is MotionFrame {
  const value = item as MotionFrame;
  return Boolean(value) && isNumber(value.at) && Boolean(value.positions) && typeof value.positions === 'object';
}

function recordShape(item: MoveRecord) {
  return item && item.before && item.next && item.move && item.support && item.landing
    && isNumber(item.energyAfter) && isNumber(item.energyBefore)
    && (item.phase === 'move' || item.phase === 'wait')
    && isNumber(item.plannedAt) && isNumber(item.waitLimit) && isNumber(item.duration)
    && Array.isArray(item.windows) && item.windows.every(isWindow)
    && (item.phase === 'wait' || (isCheckpoint(item.releasePoint) && isCheckpoint(item.midPoint) && isCheckpoint(item.landingPoint)))
    && Array.isArray(item.frames) && item.frames.every(isFrame);
}

export function readAttempts(storage: Storage): Attempt[] {
  try {
    const raw = JSON.parse(storage.getItem(key) ?? '[]') as Attempt[];
    if (!Array.isArray(raw)) return [];
    return raw.filter(item => item && typeof item.id === 'string' && typeof item.routeId === 'string'
      && (item.result === 'success' || item.result === 'fall') && Number.isFinite(item.at)
      && Array.isArray(item.moves) && item.moves.length > 0 && item.moves.every(recordShape)).slice(0, 30);
  } catch {
    return [];
  }
}

export function saveAttempts(storage: Storage, attempts: Attempt[]) {
  try {
    storage.setItem(key, JSON.stringify(attempts));
    return true;
  } catch {
    return false;
  }
}
