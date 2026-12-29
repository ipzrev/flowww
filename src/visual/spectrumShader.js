// ==============================
// ШЕЙДЕР ЭКРАНА
// Хроматограмма: полоса капсул,
// по которой растекаются чернила двух голосов
// ==============================

export const COLUMNS = 7;
export const CELLS_PER_COLUMN = 5;
export const CELLS = COLUMNS * CELLS_PER_COLUMN;

export const VERTEX = `
attribute vec2 position;

void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

export const FRAGMENT = `
precision highp float;

uniform vec2 uSize;
uniform float uTime;
uniform float uRings;
uniform vec2 uOpen;
uniform vec3 uColors[${COLUMNS}];

// Яркость, чернила wave-1, чернила wave-2

uniform vec3 uCells[${CELLS}];

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// Спектр замкнут в кольцо: за фиолетовым снова красный

vec3 spectrum(float x) {
  x = mod(x, ${COLUMNS}.0);

  vec3 color = vec3(0.0);

  for (int i = 0; i < ${COLUMNS}; i++) {
    float d = abs(x - float(i));
    d = min(d, ${COLUMNS}.0 - d);
    color += uColors[i] * smoothstep(1.0, 0.0, d);
  }

  return color;
}

void main() {
  // Единица — шаг между капсулами

  float unit = uSize.x / (${CELLS}.0 + 2.0);
  vec2 p = (gl_FragCoord.xy - uSize * 0.5) / unit;

  float rest = uSize.y / unit * 0.2;

  // Sweep: левый край следует за wave-1, правый за wave-2

  float open = mix(
    uOpen.x,
    uOpen.y,
    smoothstep(0.2, 0.8, gl_FragCoord.x / uSize.x)
  );

  float soft = mix(0.3, 0.7 / unit + 0.02, open);
  float line = mix(0.16, 0.055, open);

  // Чернила растекаются неровно и медленно

  float seep = 0.75 + 0.5 * noise(vec2(p.x * 0.35, p.y * 0.3 + uTime * 0.2));

  float fill = 0.0;
  float outline = 0.0;
  float core = 0.0;
  float hue = 0.0;
  float weight = 0.00001;

  float halo = 0.0;
  float haloHue = 0.0;

  for (int i = 0; i < ${CELLS}; i++) {
    vec3 cell = uCells[i];

    float index = float(i);
    float x = p.x - (index - ${(CELLS - 1) / 2}.0);
    float tone = (index + 0.5) / ${CELLS}.0 * ${COLUMNS}.0 - 0.5;

    float ink = max(cell.y, cell.z);
    float tall = rest * (1.0 + ink * 0.45);

    // Расстояние до края капсулы

    float distance = length(
      vec2(x, max(abs(p.y) - tall + 0.42, 0.0))
    ) - 0.42;

    // Ореол: wave-1 растекается наружу

    float spread = (0.55 + cell.y * 0.95) * seep * (1.0 + uRings * 0.5);
    float reach = max(distance, 0.0) / spread;
    float h = (cell.y + cell.z * 0.15) * exp(-reach * reach);

    halo += h;
    haloHue += h * tone;

    // Сердцевина: wave-2 течёт сплошной полосой по центру

    core += cell.z * smoothstep(1.0, 0.0, abs(x));

    if (abs(x) < 1.0) {
      float mask = smoothstep(soft, -soft, distance);
      float edge = (distance + 0.07) / line;

      // Distortion: контур повторяется внутрь капсулы

      float rings = 0.5 + 0.5 * cos(distance * 38.0 + uTime * 3.0);
      float body = 0.5 + 0.5 * ink + uRings * (rings - 0.5) * 0.9;

      fill += mask * cell.x * clamp(body, 0.05, 1.0);
      outline += exp(-edge * edge) * cell.x;

      hue += tone * (mask + 0.001);
      weight += mask + 0.001;
    }
  }

  hue /= weight;
  haloHue /= halo + 0.00001;
  halo = 1.0 - exp(-halo * 0.9);

  float band = p.y / (rest * 0.42);

  core = clamp(core, 0.0, 1.0) * exp(-band * band * band * band);

  // Краски накладываются на бумагу и затемняют друг друга

  vec3 color = vec3(0.98, 0.98, 0.96);

  vec3 pigment = spectrum(hue);

  color *= mix(vec3(1.0), spectrum(haloHue - 2.0), halo * 0.85);
  color *= mix(vec3(1.0), spectrum(hue + 2.6), core * 0.7);
  color *= mix(vec3(1.0), pigment, clamp(fill, 0.0, 1.0));
  color *= mix(vec3(1.0), pigment * 0.55, clamp(outline, 0.0, 1.0) * 0.85);

  // Незаметный дизеринг, чтобы градиент не шёл ступенями

  color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;

  gl_FragColor = vec4(color, 1.0);
}
`;
