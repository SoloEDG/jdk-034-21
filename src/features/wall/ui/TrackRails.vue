<script setup lang="ts">
import { computed } from 'vue';
import type { Route } from '../../../shared/types';
import { trackById, trackEndpoints } from '../../motion';

/** 导轨层：在基准岩壁上画出每条轨道的行程范围，岩板本体由 HoldMarker 按实际位置渲染 */
const props = defineProps<{ base: Route; actual: Route }>();

const rails = computed(() => props.base.holds
  .filter(hold => props.base.riding[hold.id])
  .map(hold => {
    const track = trackById(props.base, props.base.riding[hold.id])!;
    const [a, b] = trackEndpoints(hold, track);
    const now = props.actual.holds.find(item => item.id === hold.id)!;
    return { id: hold.id, a, b, now, axis: track.axis };
  }));
</script>

<template>
  <g class="tracks" aria-hidden="true">
    <g v-for="rail in rails" :key="rail.id">
      <line :x1="rail.a.x" :y1="rail.a.y" :x2="rail.b.x" :y2="rail.b.y" class="track-rail" />
      <circle :cx="rail.a.x" :cy="rail.a.y" r="3" class="track-end" />
      <circle :cx="rail.b.x" :cy="rail.b.y" r="3" class="track-end" />
      <circle :cx="rail.now.x" :cy="rail.now.y" r="26" class="track-sweep" />
      <text :x="rail.axis === 'x' ? rail.a.x : rail.a.x - 6"
        :y="rail.axis === 'x' ? rail.a.y - 22 : rail.a.y - 8" class="track-tag">轨道 {{ rail.id }}</text>
    </g>
  </g>
</template>
