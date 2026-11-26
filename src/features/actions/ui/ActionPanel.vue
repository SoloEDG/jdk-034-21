<script setup lang="ts">
import { ArrowUpRight, Clock3, Hourglass, MoveUpRight, Pause, Play, TriangleAlert } from 'lucide-vue-next';
import type { TimedPreview } from '../../../shared/types';
import { limbNames } from '../../limbs';
import { failures } from '../lib/evaluate';

const props = defineProps<{
  preview: TimedPreview | null;
  invalidTarget: boolean;
  locked: boolean;
  clock: number;
  running: boolean;
  waitLimit: number;
  canGoNow: boolean;
  nextWindowIn: number | null;
}>();
const emit = defineEmits<{ execute: []; pause: []; updateWaitLimit: [value: number] }>();

function fmt(t: number) {
  return t.toFixed(1) + 's';
}
function onLimit(event: Event) {
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isFinite(value) && value > 0) emit('updateWaitLimit', Math.min(120, Math.round(value * 10) / 10));
}
</script>

<template>
  <section class="console-section action-panel" aria-label="动作执行">
    <h2>动作预览</h2>
    <div class="clock-row">
      <span><Clock3 :size="15" /> 挑战时钟</span>
      <b>{{ fmt(clock) }}</b>
      <button class="mini-button" :disabled="locked" :aria-label="running ? '暂停时钟' : '继续时钟'" @click="emit('pause')">
        <Pause v-if="running" :size="14" /><Play v-else :size="14" />
        {{ running ? '暂停' : '继续' }}
      </button>
    </div>
    <p class="clock-hint">暂停冻结挑战时钟，不消耗出发窗口</p>

    <label class="wait-limit">
      <span><Hourglass :size="15" /> 等待上限（秒）</span>
      <input type="number" min="1" max="120" step="1" :value="waitLimit" :disabled="locked" @change="onLimit" />
    </label>

    <dl v-if="preview" class="action-data">
      <div><dt>{{ limbNames[preview.move.limb] }} → {{ preview.move.target }}</dt><dd>−{{ preview.cost }} 体力</dd></div>
      <div><dt>动作时长</dt><dd>{{ preview.duration.toFixed(1) }}s</dd></div>
      <div><dt>离点 距离/可触及</dt><dd>{{ preview.releasePoint.distance }} / {{ preview.releasePoint.reach }}</dd></div>
      <div><dt>中途 距离/可触及</dt><dd>{{ preview.midPoint.distance }} / {{ preview.midPoint.reach }}</dd></div>
      <div><dt>离点 / 落点支撑余量</dt><dd>{{ preview.support.margin }} / {{ preview.landing.margin }}</dd></div>
    </dl>
    <div v-else class="no-action"><MoveUpRight :size="18" />{{ invalidTarget ? '岩点已占用或与肢体不匹配' : '尚未选择岩点' }}</div>

    <div v-if="preview" class="window-block">
      <div class="window-head">
        <h3>安全出发窗口 <small>（预计 · 基于 {{ fmt(clock) }} 的相位）</small></h3>
        <span class="window-count">{{ preview.windows.length }} 段</span>
      </div>
      <p v-if="!preview.windows.length" class="action-warning" role="status">
        <TriangleAlert :size="15" /> 等待上限内没有可行窗口，可延长等待或更换岩点
      </p>
      <ul v-else class="window-list">
        <li v-for="(win, index) in preview.windows.slice(0, 5)" :key="index"
          :class="{ current: clock >= win.start && clock <= win.end, missed: clock > win.end }">
          <b>{{ fmt(win.start) }} – {{ fmt(win.end) }}</b>
          <span>{{ (win.end - win.start).toFixed(1) }}s</span>
          <em v-if="clock >= win.start && clock <= win.end">当前相位可行</em>
          <em v-else-if="clock > win.end">已错过</em>
        </li>
      </ul>
      <p v-if="nextWindowIn !== null && nextWindowIn > 0" class="next-window">距下一窗口 {{ nextWindowIn.toFixed(1) }}s</p>
    </div>

    <p v-if="preview?.failure" class="action-warning" role="status"><TriangleAlert :size="15" /> 当前相位：{{ failures[preview.failure] }}</p>
    <button class="execute" :disabled="!canGoNow || locked" @click="emit('execute')">
      {{ canGoNow ? '确认按当前相位执行' : '等待安全相位中…' }} <ArrowUpRight :size="17" />
    </button>
  </section>
</template>
