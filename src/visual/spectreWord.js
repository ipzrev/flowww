// ==============================
// СЛОВО SPECTRE ШРИФТОМ PHOENIX-A
// Только контуры букв, сам шрифт не выкладываем
// ==============================

const MODULE = 5.12;

export const LETTER_HEIGHT = 44.8;

const LETTER_GAP = 9;

// left и top — положение буквы в исходном макете

const LETTERS = {
  S: {
    left: 228.005,
    top: 110.2,
    width: 32.576,
    path: "M260.581 155H228.005V149.88H255.461V140.92H246.821C244.005 140.92 241.701 138.616 241.701 135.8V129.4H233.125C230.309 129.4 228.005 127.096 228.005 124.28V115.32C228.005 112.504 230.309 110.2 233.125 110.2H260.581V115.32H233.125V124.28H241.701C244.517 124.28 246.821 126.584 246.821 129.4V135.8H255.461C258.277 135.8 260.581 138.104 260.581 140.92V155Z",
  },
  P: {
    left: 182.855,
    top: 110.2,
    width: 36.16,
    path: "M182.855 155V110.2H213.895V115.32H219.015V131.96C219.015 134.776 216.711 137.08 213.895 137.08H187.975V155H182.855ZM187.975 115.32V131.96H213.895V115.32H187.975Z",
  },
  E: {
    left: 393.105,
    top: 110.2,
    width: 33.024,
    path: "M426.129 115.32H398.225V128.12H426.129V133.24H398.225V149.88H426.129V155H393.105V115.32C393.105 112.504 395.409 110.2 398.225 110.2H426.129V115.32Z",
  },
  C: {
    left: 178.98,
    top: 40.2,
    width: 37.888,
    path: "M216.868 45.32H184.1V79.88H216.868V85H178.98V45.32C178.98 42.504 181.284 40.2 184.1 40.2H216.868V45.32Z",
  },
  R: {
    left: 435.068,
    top: 110.2,
    width: 37.248,
    path: "M435.068 155V110.2H467.195V115.32H472.316V131.96C472.316 134.776 470.012 137.08 467.195 137.08H440.188V141.304H467.195C470.012 141.304 472.316 143.608 472.316 146.424V155H467.195V146.424H440.188V155H435.068ZM467.195 115.32H440.188V131.96H467.195V115.32Z",
  },

  // T собрана из модуля шрифта: заменить контуром из phoenix-a

  T: {
    left: 0,
    top: 0,
    width: 37.12,
    path: `M0 0H37.12V${MODULE}H21.12V44.8H16V${MODULE}H0Z`,
  },
};

const WORD = [..."SPECTRE"].map((letter) => LETTERS[letter]);

export const WORD_WIDTH =
  WORD.reduce((sum, letter) => sum + letter.width, 0) +
  LETTER_GAP * (WORD.length - 1);

// Середины букв, доля ширины слова

export const LETTER_CENTERS = WORD.map(({ width }, index) => {
  const start = WORD.slice(0, index).reduce(
    (sum, letter) => sum + letter.width + LETTER_GAP,
    0,
  );

  return (start + width / 2) / WORD_WIDTH;
});

// Где начинается последняя буква, доля ширины слова

export const LAST_LETTER_START =
  1 - (WORD[WORD.length - 1].width + LETTER_GAP / 2) / WORD_WIDTH;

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
