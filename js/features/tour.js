// 経絡を順に見る循環ツアー。いま何本目かだけを持ち、利用者の絞り込みには触らない。
export function createTour({ order, onStep, onEnd, interval = 4200 }) {
  let timer = null;
  const tour = {
    index: -1,
    get current() { return timer === null ? null : order[tour.index]; },
    start() {
      tour.stop();
      tour.index = -1;
      timer = setInterval(step, interval);
      step();
    },
    stop() {
      if (timer === null) return;
      clearInterval(timer);
      timer = null;
      onEnd();
    },
  };
  function step() {
    if (tour.index + 1 >= order.length) return tour.stop();
    tour.index += 1;
    onStep(order[tour.index]);
  }
  return tour;
}
