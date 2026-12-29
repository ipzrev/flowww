// ==============================
// ШЕЙДЕР ЭКРАНА
// 7 цветов × 2 голоса + 2 бегущие капли
// ==============================

export const COLUMNS = 7;
export const BLOBS = COLUMNS * 2 + 2;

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
uniform float uWarp;
uniform vec2 uOpen;
uniform vec3 uColors[${COLUMNS}];

// x, y, радиус, яркость

uniform vec4 uBlobs[${BLOBS}];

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
  float unit = min(uSize.x / ${COLUMNS}.0, uSize.y / 2.0);
  vec2 cell = vec2(uSize.x / ${COLUMNS}.0, uSize.y / 2.0) / unit;
  vec2 p = gl_FragCoord.xy / unit;

  // Живое колебание, distortion рвёт форму

  vec2 flow = vec2(
    noise(p * 1.3 + vec2(0.0, uTime * 0.25)),
    noise(p * 1.3 + vec2(7.0, -uTime * 0.25))
  ) - 0.5;

  vec2 tear = vec2(
    noise(vec2(p.y * 15.0, uTime * 3.0)),
    noise(vec2(p.x * 5.0, uTime * 2.0 + 9.0))
  ) - 0.5;

  p += flow * (0.16 + uWarp * 0.12) + tear * vec2(0.46, 0.05) * uWarp;

  // Метаболлы

  float field = 0.0;
  float total = 0.0;
  float hue = 0.0;
  float light = 0.0;

  for (int i = 0; i < ${BLOBS}; i++) {
    vec4 blob = uBlobs[i];
    vec2 d = p - blob.xy * cell;

    float f = blob.z * blob.z / (dot(d, d) + 0.0004);
    f *= sqrt(f);

    // Тусклые капли не перекрывают яркие

    float w = min(f, 3.0) * (0.002 + blob.w * blob.w);

    field += f;
    total += w;
    hue += w * (blob.x - 0.5);
    light += w * blob.w;
  }

  hue /= total;
  light /= total;

  // Закрытый фильтр sweep расфокусирует свой ряд

  float open = mix(
    uOpen.y,
    uOpen.x,
    smoothstep(0.7, 1.3, p.y / cell.y)
  );

  float body = smoothstep(
    mix(0.02, 0.93, open),
    mix(6.0, 1.05, open),
    field
  );

  // От ореола к ядру цвет проходит по спектру

  float depth = log(max(field, 0.001));
  float shift = -2.6 * exp(-max(depth, 0.0) * mix(0.8, 1.7, open));

  vec3 inside = spectrum(hue + shift);
  inside += 0.22 * smoothstep(1.2, 4.0, depth) * light;

  vec3 halo = spectrum(hue - 1.0);
  float glow = pow(clamp(field, 0.0, 1.0), 0.75) * 0.5;

  vec3 background = vec3(0.071);
  vec3 color = background + halo * glow * light * light;

  color = mix(color, mix(background, inside, light), body);

  // Плёночное зерно

  float grain = hash(gl_FragCoord.xy + floor(uTime * 14.0) * 17.0) - 0.5;
  float brightness = dot(color, vec3(0.3, 0.5, 0.2));

  color += grain * (0.05 + 0.3 * sqrt(brightness) + 0.1 * uWarp);

  gl_FragColor = vec4(color, 1.0);
}
`;
