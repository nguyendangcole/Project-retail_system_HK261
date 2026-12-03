/*
 * A steady tick for /kiosk/reader (public/kiosk-reader.js), which relays the
 * reader's reads to kiosk screens. That page usually sits in a background tab
 * behind the kiosk, and Chrome holds a hidden tab's own timers back to once a
 * second (once a minute after five minutes): the reads would reach the kiosk
 * in bursts its placement filter takes for swipes. A dedicated worker's timers
 * are not held back.
 *
 *   postMessage({ ms: 100 }) → a message every 100 ms · postMessage({ ms: 0 }) → stop
 */
var timer = null;
self.onmessage = function (e) {
  clearInterval(timer);
  timer = null;
  var ms = Number(e.data && e.data.ms) || 0;
  if (ms > 0) timer = setInterval(function () { self.postMessage(0); }, ms);
};
