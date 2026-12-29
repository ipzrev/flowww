// ==============================
// СЛОВО FLOWWW ШРИФТОМ PHOENIX-A
// Только контуры букв, сам шрифт не выкладываем
// ==============================

export const LETTER_HEIGHT = 44.8;

const LETTER_GAP = 9;

// left и top — положение буквы в исходном макете

const LETTERS = {
  F: {
    left: 588.205,
    top: 40.2,
    width: 30.656,
    path: "M618.861 45.32H593.325V58.12H618.861V63.24H593.325V85H588.205V45.32C588.205 42.504 590.509 40.2 593.325 40.2H618.861V45.32Z",
  },
  L: {
    left: 503.68,
    top: 110.2,
    width: 32.256,
    path: "M535.936 155H508.8V149.88H503.68V110.2H508.8V149.88H535.936V155Z",
  },
  O: {
    left: 627.793,
    top: 40.2,
    width: 47.423,
    path: "M670.096 45.32H632.913V79.88H670.096V85H632.913V79.88H627.793V45.32C627.793 42.504 630.096 40.2 632.913 40.2H670.096V45.32ZM670.096 79.88V45.32H675.216V79.88H670.096Z",
  },
  W: {
    left: 444.88,
    top: 40.2,
    width: 56.96,
    path: "M501.84 40.2V79.88H496.72V85H475.92C473.104 85 470.8 82.696 470.8 79.88V40.2H475.92V79.88H496.72V40.2H501.84ZM450 40.2V79.88H470.8C470.8 82.696 468.496 85 465.68 85H450V79.88H444.88V40.2H450Z",
  },
};

const WORD = [..."FLOWWW"].map((letter) => LETTERS[letter]);

export const WORD_WIDTH =
  WORD.reduce((sum, letter) => sum + letter.width, 0) +
  LETTER_GAP * (WORD.length - 1);

export const LETTER_COUNT = WORD.length;

// Середины букв, доля ширины слова

export const LETTER_CENTERS = WORD.map(({ width }, index) => {
  const start = WORD.slice(0, index).reduce(
    (sum, letter) => sum + letter.width + LETTER_GAP,
    0,
  );

  return (start + width / 2) / WORD_WIDTH;
});

export function drawWord(context) {
  let x = 0;

  WORD.forEach(({ left, top, width, path }) => {
    context.save();
    context.translate(x - left, -top);
    context.fill(new Path2D(path));
    context.restore();

    x += width + LETTER_GAP;
  });
}

// Номер буквы по положению в слове от 0 до 1

export function letterAt(position) {
  let end = -LETTER_GAP / 2;

  const index = WORD.findIndex(({ width }) => {
    end += width + LETTER_GAP;

    return position * WORD_WIDTH < end;
  });

  return index === -1 ? WORD.length - 1 : index;
}
