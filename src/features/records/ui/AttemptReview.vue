<script setup lang="ts">
import { ChevronLeft, ChevronRight, Timer, X } from 'lucide-vue-next';
import type { Attempt, MoveRecord } from '../../../shared/types';
import { limbNames } from '../../limbs';
import { failures } from '../../actions';

defineProps<{ attempt: Attempt; frame: MoveRecord; step: number; frameIndex: number }>();
const emit = defineEmits<{ jump: [index: number]; close: []; selectFrame: [index: number] }>();

function fmt(t: number) {
  return t.toFixed(1) + 's';
}
const frameLabels = { release: '离点', mid: '中途', landing: '重新承重', 'wait-fall': '失衡时刻' };
</script>

<template>
  <section class="console-section replay" aria-label="动作回看">
    <div class="section-heading"><h2>动作回看</h2>
      <button class="icon-button" aria-label="关闭回看" @click="emit('close')"><X :size="17" /></button>
    </div>
    <div class="review-nav">
      <button class="icon-button" aria-label="上一步" :disabled="step === 0" @click="emit('jump',step-1)"><ChevronLeft :size="17" /></button>
      <b>第 {{ step + 1 }} / {{ attempt.moves.length }} 步</b>
      <button class="icon-button" aria-label="下一步" :disabled="step === attempt.moves.length - 1" @click="emit('jump',step+1)"><ChevronRight :size="17" /></button>
    </div>

    <div v-if="frame.frames.length > 1" class="frame-tabs" role="tablist" aria-label="检查点实际位置">
      <button v-for="(item, index) in frame.frames" :key="index" role="tab"
        :class="{ selected: frameIndex === index }" :aria-selected="frameIndex === index"
        @click="emit('selectFrame', index)">
        {{ frameLabels[item.kind ?? 'release'] }}<small>{{ fmt(item.at) }}</small>
      </button>
    </div>

    <p class="review-phase" :class="frame.phase">
      <Timer :size="14" />
      {{ frame.phase === 'wait' ? '等待窗口期间失衡坠落' : '动作执行（离点 → 中途 → 重新承重）' }}
    </p>

    <dl class="action-data">
      <div><dt>{{ limbNames[frame.move.limb] }}</dt><dd>{{ frame.before[frame.move.limb] }} → {{ frame.move.target }}</dd></div>
      <div><dt>体力变化</dt><dd>{{ frame.energyBefore }} → {{ frame.energyAfter }}</dd></div>
      <template v-if="frame.phase === 'move'">
        <div :class="{ dimmed: frameIndex !== 0 }"><dt>离点 @{{ fmt(frame.releasePoint!.at) }}</dt><dd>余量 {{ frame.releasePoint!.support.margin }} · {{ frame.releasePoint!.distance }}/{{ frame.releasePoint!.reach }}</dd></div>
        <div :class="{ dimmed: frameIndex !== 1 }"><dt>中途 @{{ fmt(frame.midPoint!.at) }}</dt><dd>余量 {{ frame.midPoint!.support.margin }} · {{ frame.midPoint!.distance }}/{{ frame.midPoint!.reach }}</dd></div>
        <div :class="{ dimmed: frameIndex !== 2 }"><dt>重新承重 @{{ fmt(frame.landingPoint!.at) }}</dt><dd>余量 {{ frame.landingPoint!.support.margin }}</dd></div>
      </template>
      <div v-else><dt>失衡时刻</dt><dd>@{{ fmt(frame.frames[0].at) }}</dd></div>
    </dl>

    <div class="review-windows">
      <h3>旧预览的预计出发窗口 <small>制定于 {{ fmt(frame.plannedAt) }} · 等待上限 {{ frame.waitLimit }}s</small></h3>
      <p v-if="!frame.windows.length" class="action-warning">当时等待上限内无可行窗口</p>
      <ul v-else class="window-list compact">
        <li v-for="(win, index) in frame.windows" :key="index"
          :class="{ used: frame.releasePoint && frame.releasePoint.at >= win.start && frame.releasePoint.at <= win.end }">
          <b>{{ fmt(win.start) }} – {{ fmt(win.end) }}</b>
          <em v-if="frame.releasePoint && frame.releasePoint.at >= win.start && frame.releasePoint.at <= win.end">实际出发窗口</em>
        </li>
      </ul>
      <p class="review-note">岩壁上的岩板位置为各检查点实际位置，与预计窗口相互独立</p>
    </div>

    <p v-if="frame.failure" class="action-warning" role="status">{{ failures[frame.failure] }}</p>
  </section>
</template>
