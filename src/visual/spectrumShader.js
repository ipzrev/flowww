// ==============================
// ШЕЙДЕР ЭКРАНА
// 7 цветов в ряд + бегущая капля каждого голоса
// ==============================

export const COLUMNS = 7;
export const BLOBS = COLUMNS + 2;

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

// Позиция в ряду, радиус, яркость

uniform vec3 uBlobs[${BLOBS}];

// Мягкость слияния: меньше — шире перемычки

const float SOFTNESS = 1.35;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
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
  // Шаг между кругами с запасом по краям

  float unit = min(uSize.x / (${COLUMNS}.0 + 0.6), uSize.y / 1.5);
  float gap = uSize.x / (${COLUMNS}.0 + 0.6) / unit;

  vec2 p = (gl_FragCoord.xy - uSize * 0.5) / unit;

  float field = 0.0;
  float total = 0.0;
  float hue = 0.0;
  float light = 0.0;

  float glow = 0.0;
  float glowHue = 0.0;

  for (int i = 0; i < ${BLOBS}; i++) {
    vec3 blob = uBlobs[i];

    vec2 d = p - vec2((blob.x - ${(COLUMNS - 1) / 2}.0) * gap, 0.0);

    float ratio = dot(d, d) / (blob.y * blob.y + 0.00001);

    // Одиночный круг ровный, соседние плавно стекаются

    float f = exp(SOFTNESS * (1.0 - ratio)) * smoothstep(0.0, 0.1, blob.y);
    float w = f * (0.002 + blob.z * blob.z) + 0.0000001;

    field += f;
    total += w;
    hue += w * blob.x;
    light += w * blob.z;

    float g = blob.z * blob.z / (1.0 + ratio * 0.7);
    g *= g;

    glow += g;
    glowHue += g * blob.x;
  }

  hue /= total;
  light /= total;
  glowHue /= glow + 0.00001;

  // Sweep: левый край следует за wave-1, правый за wave-2

  float open = mix(
    uOpen.x,
    uOpen.y,
    smoothstep(0.2, 0.8, gl_FragCoord.x / uSize.x)
  );

  float body = smoothstep(
    mix(0.03, 0.93, open),
    mix(3.2, 1.08, open),
    field
  );

  // От края к центру цвет проходит по спектру

  float depth = max(log(max(field, 0.001)), 0.0);
  float shift = -2.4 * exp(-depth * 1.9);

  // Distortion: концентрические кольца, форма остаётся круглой

  shift += uRings * 1.3 * sin(depth * 9.0 - uTime * 4.0);

  vec3 inside = spectrum(hue + shift);
  inside += 0.2 * smoothstep(0.5, 2.0, depth) * light;

  vec3 background = vec3(0.071);

  vec3 color = background
    + spectrum(glowHue - 0.8) * min(glow, 1.0) * mix(0.3, 0.2, open);

  color = mix(color, mix(background, inside, light), body);

  // Незаметный дизеринг, чтобы градиент не шёл ступенями

  color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;

  gl_FragColor = vec4(color, 1.0);
}
`;
