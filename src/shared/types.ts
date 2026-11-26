export type Limb = 'lh' | 'rh' | 'lf' | 'rf';
export type Contacts = Record<Limb, string>;
export type HoldKind = 'jug' | 'edge' | 'slope' | 'step';
export type Axis = 'x' | 'y';

export interface Point {
  x: number;
  y: number;
}

export interface Hold extends Point {
  id: string;
  kind: HoldKind;
  angle: number;
  /** 移动岩板在 routeAt 快照中附带的基准坐标（静止岩板不出现） */
  base?: Point;
}

/** 一条轨道：岩板沿 x 或 y 轴做 amp * sin(2πt/period + phase) 的缓慢往返 */
export interface Track {
  id: string;
  axis: Axis;
  amp: number;
  period: number;
  phase: number;
}

export interface Route {
  id: string;
  name: string;
  grade: string;
  color: string;
  tilt: number;
  energy: number;
  start: Contacts;
  finish: string;
  holds: Hold[];
  /** 路线上全部轨道，周期互不相同 */
  tracks: Track[];
  /** 岩点 id -> 轨道 id，未列出的岩点静止 */
  riding: Record<string, string>;
}

export interface Move {
  limb: Limb;
  target: string;
}

export interface Balance {
  margin: number;
  span: number;
}

export type Failure = 'reach' | 'support' | 'energy';

/** 挑战时钟上的一段安全出发窗口（绝对时钟秒） */
export interface DepartureWindow {
  start: number;
  end: number;
}

/** 单个检查点在挑战时钟上的实测结果 */
export interface Checkpoint {
  at: number;
  ok: boolean;
  reason: Failure | null;
  distance: number;
  reach: number;
  support: Balance;
}

export interface MotionFrame {
  at: number;
  /** 该时刻所有移动岩板的实际位置 */
  positions: Record<string, Point>;
  /** move 记录的三帧分别对应离点/中途/重新承重；wait 记录只有失衡一帧 */
  kind?: 'release' | 'mid' | 'landing' | 'wait-fall';
}

export interface Preview {
  move: Move;
  next: Contacts;
  cost: number;
  distance: number;
  reach: number;
  support: Balance;
  landing: Balance;
  failure: Failure | null;
}

/** 动作前的完整时序预览：离点 / 中途 / 重新承重共用同一挑战时钟 */
export interface TimedPreview extends Preview {
  duration: number;
  feasible: boolean;
  releasePoint: Checkpoint;
  midPoint: Checkpoint;
  landingPoint: Checkpoint;
  windows: DepartureWindow[];
}

export type MovePhase = 'move' | 'wait';

export interface MoveRecord extends Preview {
  before: Contacts;
  energyBefore: number;
  energyAfter: number;
  /** move = 动作坠落/完成；wait = 等待窗口期间姿态失衡 */
  phase: MovePhase;
  /** 制定计划（计算预计窗口）时的挑战时钟 */
  plannedAt: number;
  waitLimit: number;
  /** 旧预览给出的预计出发窗口，回看时与实际位置区分 */
  windows: DepartureWindow[];
  duration: number;
  releasePoint: Checkpoint | null;
  midPoint: Checkpoint | null;
  landingPoint: Checkpoint | null;
  /** 各检查点移动岩板的实际位置快照 */
  frames: MotionFrame[];
}

export interface Attempt {
  id: string;
  routeId: string;
  result: 'success' | 'fall';
  moves: MoveRecord[];
  at: number;
}
