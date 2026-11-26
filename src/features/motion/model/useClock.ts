import { onUnmounted, ref } from 'vue';

/**
 * 挑战时钟：rAF 驱动的秒表。
 * 暂停时时钟冻结，窗口扫描与所有检查点都读取这个时间，因此暂停不消耗窗口。
 */
export function useClock(autoStart = true) {
  const time = ref(0);
  const running = ref(autoStart);
  let raf = 0;
  let last = 0;

  function tick(now: number) {
    if (running.value) {
      if (last) time.value += (now - last) / 1000;
      last = now;
    } else {
      last = 0;
    }
    raf = requestAnimationFrame(tick);
  }

  function play() {
    running.value = true;
  }
  function pause() {
    running.value = false;
  }
  function reset() {
    time.value = 0;
    running.value = true;
  }
  /** 跳转到指定时刻（回看或测试用），不改变运行状态 */
  function seek(t: number) {
    time.value = Math.max(0, t);
  }

  raf = requestAnimationFrame(tick);
  onUnmounted(() => cancelAnimationFrame(raf));

  return { time, running, play, pause, reset, seek };
}
