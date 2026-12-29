// ==============================
// АВТОМАТИЗАЦИЯ И РАНДОМ
// ==============================

export const COLOR_COUNT = 6;
export const STEPS_PER_BAR = 16;

// Период автоматизации в тактах

export const RATES = [8, 4, 2, 1];

const SWEEP_MIN = 250;
const SWEEP_MAX = 8000;

export const SWEEP_OPEN = 20000;

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// SCATTER — рассеивание.
// Каждый голос решает сам, поэтому левый
// и правый каналы расходятся.

export function scatterStep(index, selected, chance) {
  // Пауза

  if (Math.random() < chance * 0.35) return null;

  return {
    // Случайный цвет из выбранных вместо ноты арпеджио

    index: Math.random() < chance ? pick(selected) : index,

    // Скачок на октаву вверх

    octave: Math.random() < chance * 0.3 ? 2 : 1,

    // Случайная динамика

    velocity: 1 - Math.random() * chance * 0.5,
  };
}

// DRIFT — дрейф спектра.
// Один цвет появляется, гаснет
// или перетекает в соседний.

export function driftColors(selected) {
  const free = Array.from({ length: COLOR_COUNT }, (_, i) => i).filter(
    (i) => !selected.includes(i),
  );

  if (selected.length < 3) return [...selected, pick(free)];

  const moves = selected.flatMap((from) =>
    [from - 1, from + 1]
      .filter((to) => free.includes(to))
      .map((to) => ({ from, to })),
  );

  const action =
    selected.length >= 5
      ? pick(["remove", "move"])
      : pick(["add", "move", "move", "remove"]);

  if (action === "add") return [...selected, pick(free)];

  if (action === "move" && moves.length > 0) {
    const { from, to } = pick(moves);

    return selected.map((i) => (i === from ? to : i));
  }

  const gone = pick(selected);

  return selected.filter((i) => i !== gone);
}

// SWEEP — движение фильтра от 0 до 1.
// Голоса идут в противофазе.

export function sweepPosition(step, bars, voice) {
  const phase = (step / (bars * STEPS_PER_BAR) + voice * 0.5) * Math.PI * 2;

  return 0.5 + 0.5 * Math.cos(phase);
}

export function sweepFrequency(position) {
  return SWEEP_MIN * Math.pow(SWEEP_MAX / SWEEP_MIN, position);
}
