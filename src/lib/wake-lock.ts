/**
 * Keeps the screen on while `work` runs. A phone that locks itself suspends the page, and with it
 * the solver. Browsers without the API, or refusing it (low battery), run the work all the same.
 */
export async function awake<T>(work: () => Promise<T>): Promise<T> {
  const held: Array<WakeLockSentinel> = [];
  const hold = async () => {
    if ("wakeLock" in navigator && document.visibilityState === "visible") {
      try {
        held.push(await navigator.wakeLock.request("screen"));
      } catch {
        // Refused: the screen may turn off, as without this.
      }
    }
  };
  // The browser lets go of the lock whenever the page is hidden.
  const again = () => void hold();
  document.addEventListener("visibilitychange", again);
  await hold();
  try {
    return await work();
  } finally {
    document.removeEventListener("visibilitychange", again);
    await Promise.all(held.map((lock) => lock.release()));
  }
}
