import { useEffect, useRef } from "react";

import {
  LAST_LETTER_START,
  LETTER_CENTERS,
  LETTER_HEIGHT,
  WORD_WIDTH,
  drawWord,
  letterAt,
} from "./spectreWord.js";

// ==============================
// НАСТРОЙКИ ВОЛНЫ
// ==============================

// Сила волны на полной громкости: больше 1 — появляется зеркало

const POWER = 3.4;
const MAX_POWER = 2.6;

// Расстояние между волнами, доля ширины слова

const LENGTH_LOW = 0.85;
const LENGTH_HIGH = 0.5;

// Частоты нот D4 и A5

const PITCH_LOW = 293.7;
const PITCH_HIGH = 880;

// Скорость волны: в тишине стоит, на громком звуке бежит

const SPEED = 0.95;

const BACKGROUND = "#121212";

// Насколько далеко цвет затекает в соседние буквы: в тишине и на громком звуке

const BLEED_QUIET = 0.04;
const BLEED_LOUD = 0.085;

// Насколько цветные буквы сильнее белых, чтобы цвет не бледнел

const COLOR_LIFT = 7;

// Размах движения цвета, доля ширины слова

const FLOW = 0.15;

// ==============================
// ШЕЙДЕР
// ==============================

const VERTEX = `
attribute vec2 p;
varying vec2 uv;

void main() {
  uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// Для каждой точки экрана решаем, какую точку слова показать

const FRAGMENT = `
precision highp float;

varying vec2 uv;

uniform sampler2D word;
uniform float phase;
uniform float waves;
uniform float pixel;
uniform vec3 background;

// Цвета букв и их середины

uniform vec3 inks[7];
uniform float centers[7];
uniform float flow;
uniform float bleed;
uniform float lift;
uniform float last;

// Сила волны: слева от wave-1, справа от wave-2

uniform vec2 power;

// Цвет в точке слова: плавная смесь ближайших букв

vec3 inkAt(float x) {
  vec3 color = vec3(0.0);
  float total = 0.0;

  for (int i = 0; i < 7; i++) {
    float d = (x - centers[i]) / bleed;
    float weight = exp(-0.5 * d * d) + 0.000001;

    float high = max(inks[i].r, max(inks[i].g, inks[i].b));
    float low = min(inks[i].r, min(inks[i].g, inks[i].b));

    weight *= 1.0 + (high - low) * lift;

    color += inks[i] * weight;
    total += weight;
  }

  return color / total;
}

void main() {
  float mask = 0.0;
  float place = 0.0;

  for (int i = 0; i < 8; i++) {
    float t = uv.x + (float(i) - 3.5) / 8.0 * pixel;
    float k = 6.2831853 * waves;

    // К краям волна затихает: первая и последняя буквы держат границы

    float edge = smoothstep(0.0, 0.3, t) * smoothstep(0.0, 0.3, 1.0 - t);
    float strength = mix(power.x, power.y, smoothstep(0.25, 0.75, t));

    float x = t - strength / k * edge * sin(k * (t - 0.5) - phase);

    // За краями слова только фон

    mask += texture2D(word, vec2(x, uv.y)).r * step(0.0, x) * step(x, 1.0);
    place += x;
  }

  mask /= 8.0;
  place /= 8.0;

  // Цвет едет вместе с буквой, а волна гонит его дальше

  float stream = sin(6.2831853 * uv.x - phase)
    + 0.35 * sin(3.0 * uv.y + 12.566371 * uv.x + phase);

  // Смешение в линейном свете, чтобы переходы не темнели

  vec3 light = inkAt(place + flow * stream);

  // Последняя буква держит свой серый: чужой цвет в неё не затекает

  light = mix(light, inks[6], step(last, place));

  vec3 ink = pow(light, vec3(1.0 / 2.2));

  gl_FragColor = vec4(mix(background, ink, mask), 1.0);
}
`;

// #rrggbb → линейный свет

function hexToLinear(hex) {
  return [1, 3, 5].map((i) =>
    Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2),
  );
}

function createProgram(gl) {
  const program = gl.createProgram();

  [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ].forEach(([type, source]) => {
    const shader = gl.createShader(type);

    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });

  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));

    return null;
  }

  return program;
}

// ==============================
// КАКАЯ БУКВА ВИДНА В ТОЧКЕ
// Та же формула, что в шейдере
// ==============================

function smoothstep(from, to, value) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));

  return t * t * (3 - 2 * t);
}

function visibleLetter(t, { phase, waves, power }) {
  const k = Math.PI * 2 * waves;
  const edge = smoothstep(0, 0.3, t) * smoothstep(0, 0.3, 1 - t);
  const side = smoothstep(0.25, 0.75, t);
  const strength = power[0] + (power[1] - power[0]) * side;

  return letterAt(t - (strength / k) * edge * Math.sin(k * (t - 0.5) - phase));
}

// ==============================
// ЗВУК
// ==============================

// Плавное приближение, не зависящее от частоты кадров

function approach(from, to, seconds, delta) {
  return to + (from - to) * Math.exp(-delta / seconds);
}

// Громкость голоса от 0 до 1, с учётом ручки volume

function readLevel(channel, volume) {
  const values = channel.waveform.getValue();
  const sum = values.reduce((total, value) => total + value * value, 0);

  const level = Math.min(1, Math.sqrt(sum / values.length) * 3.5);

  return level * Math.min(1, Math.sqrt(volume) * 1.6);
}

// Высота ноты от 0 до 1

function readPitch(channel) {
  const ratio =
    Math.log(channel.synth.frequency.value / PITCH_LOW) /
    Math.log(PITCH_HIGH / PITCH_LOW);

  return Math.min(1, Math.max(0, ratio || 0));
}

// ==============================
// ЭКРАН SPECTRE
// ==============================

export default function SpectreWave({
  channels,
  colors,
  volumes,
  distortion,
  onSelect,
}) {
  const canvasRef = useRef(null);
  const live = useRef({ colors, volumes, distortion });

  // Последний кадр волны и буква, на которую нажали

  const wave = useRef({ phase: 0, waves: 1, power: [0, 0] });
  const pressed = useRef(null);

  useEffect(() => {
    live.current = { colors, volumes, distortion };
  }, [colors, volumes, distortion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext("webgl", { antialias: false });
    const program = gl && createProgram(gl);

    if (!program) return;

    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const position = gl.getAttribLocation(program, "p");

    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());

    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) =>
      gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE),
    );

    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) =>
      gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR),
    );

    const uniform = Object.fromEntries(
      [
        "phase",
        "waves",
        "pixel",
        "power",
        "background",
        "inks",
        "centers",
        "flow",
        "bleed",
        "lift",
        "last",
      ].map((name) => [name, gl.getUniformLocation(program, name)]),
    );

    const shade = parseInt(BACKGROUND.slice(1, 3), 16) / 255;

    gl.uniform3f(uniform.background, shade, shade, shade);
    gl.uniform1fv(uniform.centers, LETTER_CENTERS);
    gl.uniform1f(uniform.last, LAST_LETTER_START);

    // Слово рисуется заново только при смене размера

    function paint(width, height) {
      canvas.width = width;
      canvas.height = height;

      const source = document.createElement("canvas");
      const context = source.getContext("2d");

      source.width = width * 2;
      source.height = height;

      context.fillStyle = "#ffffff";

      // Слово занимает экран от края до края

      context.scale(source.width / WORD_WIDTH, height / LETTER_HEIGHT);
      drawWord(context);

      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );

      gl.viewport(0, 0, width, height);
      gl.uniform1f(uniform.pixel, 1 / width);
    }

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const levels = [0, 0];

    // Цвета букв, проявляются и гаснут постепенно

    const inks = live.current.colors.flatMap(hexToLinear);

    let stream = 0;
    let pitch = 0;
    let drive = 1;
    let phase = 0;
    let previous = performance.now();
    let frame;

    function draw(now) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(0.1, (now - previous) / 1000);
      const state = live.current;

      previous = now;

      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);

      if (!width || !height) return;

      if (canvas.width !== width || canvas.height !== height) {
        paint(width, height);
      }

      channels.forEach((channel, i) => {
        const level = calm ? 0 : readLevel(channel, state.volumes[i]);

        levels[i] = approach(
          levels[i],
          level,
          level > levels[i] ? 0.07 : 0.3,
          delta,
        );
      });

      const loudness = (levels[0] + levels[1]) / 2;

      // Высокие ноты сжимают волну

      if (loudness > 0.02) {
        const target = (readPitch(channels[0]) + readPitch(channels[1])) / 2;

        pitch = approach(pitch, target, 0.35, delta);
      }

      state.colors.flatMap(hexToLinear).forEach((target, i) => {
        inks[i] = approach(inks[i], target, 0.28, delta);
      });

      // Течение цвета спокойнее, чем пульс отдельных нот

      stream = approach(stream, loudness, 0.6, delta);

      drive = approach(drive, state.distortion ? 1.5 : 1, 0.3, delta);

      phase += delta * Math.PI * 2 * SPEED * loudness;
      phase %= Math.PI * 2;

      const power = levels.map((level) =>
        Math.min(MAX_POWER * drive, level * POWER * drive),
      );

      const length = LENGTH_LOW + (LENGTH_HIGH - LENGTH_LOW) * pitch;

      wave.current = { phase, waves: 1 / length, power };

      gl.uniform1f(uniform.phase, phase);
      gl.uniform3fv(uniform.inks, inks);
      const spill = Math.min(1, stream * 1.6);

      gl.uniform1f(uniform.flow, FLOW * stream);
      gl.uniform1f(uniform.lift, COLOR_LIFT * spill);
      gl.uniform1f(
        uniform.bleed,
        BLEED_QUIET + (BLEED_LOUD - BLEED_QUIET) * spill,
      );
      gl.uniform1f(uniform.waves, 1 / length);
      gl.uniform2f(uniform.power, power[0], power[1]);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    frame = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(frame);
  }, [channels]);

  // Буква запоминается в момент касания: пока палец отпускают, волна уходит

  function handlePointerDown(e) {
    const box = e.currentTarget.getBoundingClientRect();

    pressed.current = visibleLetter(
      (e.clientX - box.left) / box.width,
      wave.current,
    );
  }

  function handleClick() {
    if (pressed.current !== null) onSelect(pressed.current);

    pressed.current = null;
  }

  return (
    <section className="display" role="img" aria-label="SPECTRE">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onClick={handleClick}
        style={{ aspectRatio: WORD_WIDTH / LETTER_HEIGHT }}
      />
    </section>
  );
}
