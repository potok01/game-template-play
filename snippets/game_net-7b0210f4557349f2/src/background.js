// Browsers stop animation frames, which run the game, while a tab is hidden. If that tab is
// hosting, everyone else would be dropped. While hidden, take the frames from a worker's timer
// instead, which browsers leave running.
let installed = false;
// A tab opened in the background waits until it is looked at, as pages normally do.
let seen = false;

export function run_while_hidden(milliseconds) {
  if (installed) return;
  installed = true;

  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  const waiting = new Map();
  let last = 0;

  const run = (id, time) => {
    const frame = waiting.get(id);
    if (!frame) return;
    waiting.delete(id);
    cancel(frame.id);
    frame.callback(time);
  };
  window.requestAnimationFrame = (callback) => {
    const id = ++last;
    waiting.set(id, { callback, id: request((time) => {
      seen = true;
      run(id, time);
    }) });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const frame = waiting.get(id);
    if (frame) cancel(frame.id);
    waiting.delete(id);
  };

  // Ticks only once the last one was handled. On a slow computer they would otherwise pile up,
  // and everyone would see the world further and further in the past.
  const timer = `let timer, ready;
    onmessage = ({ data }) => {
      ready = true;
      if (data === "handled") return;
      clearInterval(timer);
      if (data === "hidden") timer = setInterval(() => {
        if (ready) postMessage(0);
        ready = false;
      }, ${milliseconds});
    };`;
  const worker = new Worker(URL.createObjectURL(new Blob([timer])));
  worker.onmessage = () => {
    if (document.hidden && seen) {
      for (const id of [...waiting.keys()]) run(id, performance.now());
    }
    worker.postMessage("handled");
  };
  const update = () => worker.postMessage(document.hidden ? "hidden" : "visible");
  document.addEventListener("visibilitychange", update);
  update();
}
