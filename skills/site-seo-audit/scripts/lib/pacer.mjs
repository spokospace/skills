// How fast to ask: one request at a time while the server struggles, back to full speed step by step.

const THROTTLED_DELAY = 1000;
const MAX_DELAY = 10_000;
const CALM_BATCHES = 5; // answered without trouble before the next step up

export class Pacer {
  #full;
  #calm = 0;

  constructor({ concurrency, delay }) {
    this.#full = { concurrency, delay };
    this.concurrency = concurrency;
    this.delay = delay;
  }

  /** @returns {number} the pause in ms before the next batch */
  afterBatch({ isThrottled, retryAfterMs = 0 }) {
    if (isThrottled) {
      this.#calm = 0;
      this.concurrency = 1;
      this.delay = Math.max(this.#full.delay, Math.min(MAX_DELAY, Math.max(THROTTLED_DELAY, this.delay * 2)));
    } else if (++this.#calm >= CALM_BATCHES) {
      this.#calm = 0;
      if (this.delay > this.#full.delay) this.delay = Math.max(this.#full.delay, Math.floor(this.delay / 2));
      else if (this.concurrency < this.#full.concurrency) this.concurrency++;
    }
    return Math.max(this.delay, retryAfterMs);
  }
}
