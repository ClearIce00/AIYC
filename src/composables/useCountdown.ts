import { onBeforeUnmount, ref } from 'vue';

/** 秒级倒计时：start(seconds) 或 startUntil(timestamp) */
export function useCountdown() {
  const remaining = ref(0);
  const running = ref(false);
  let timer: number | undefined;

  function stop() {
    if (timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
    running.value = false;
  }

  function run(onDone?: () => void) {
    stop();
    if (remaining.value <= 0) {
      remaining.value = 0;
      onDone?.();
      return;
    }
    running.value = true;
    timer = window.setInterval(() => {
      remaining.value = Math.max(0, remaining.value - 1);
      if (remaining.value <= 0) {
        stop();
        onDone?.();
      }
    }, 1000);
  }

  function start(seconds: number, onDone?: () => void) {
    remaining.value = Math.max(0, Math.ceil(seconds));
    run(onDone);
  }

  function startUntil(timestamp: number, onDone?: () => void) {
    remaining.value = Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
    run(onDone);
  }

  onBeforeUnmount(stop);

  return { remaining, running, start, startUntil, stop };
}
