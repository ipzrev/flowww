import { useEffect, useRef } from "react";

import { BLOBS, COLUMNS, FRAGMENT, VERTEX } from "./spectrumShader.js";

// ==============================
// WEBGL
// ==============================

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

function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

// Плавное приближение, не зависящее от частоты кадров

function approach(from, to, seconds, delta) {
  return to + (from - to) * Math.exp(-delta / seconds);
}

// Движение с инерцией: разгон и торможение без рывков

function glide(body, target, seconds, delta) {
  const omega = 2 / seconds;
  const decay = Math.exp(-omega * delta);
  const offset = body.position - target;
  const drift = (body.velocity + omega * offset) * delta;

  body.velocity = (body.velocity - omega * drift) * decay;
  body.position = target + (offset + drift) * decay;
}

// Громкость голоса от 0 до 1

function readLevel(channel, volume) {
  const values = channel.waveform.getValue();
  const sum = values.reduce((total, value) => total + value * value, 0);

  const level = Math.min(1, Math.sqrt(sum / values.length) * 3.5);

  return level * Math.min(1, Math.sqrt(volume) * 1.6);
}

// ==============================
// ЭКРАН
// Семь цветов в ряд, у каждого голоса своя бегущая капля
// ==============================

export default function Display({ channels, colors, ...state }) {
  const canvasRef = useRef(null);
  const live = useRef(state);

  useEffect(() => {
    live.current = state;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext("webgl", { antialias: false });
    const program = gl && createProgram(gl);

    if (!program) return;

    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );

    const position = gl.getAttribLocation(program, "position");

    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniform = (name) => gl.getUniformLocation(program, name);

    const size = uniform("uSize");
    const time = uniform("uTime");
    const rings = uniform("uRings");
    const open = uniform("uOpen");
    const blobs = uniform("uBlobs");

    gl.uniform3fv(uniform("uColors"), colors.flatMap(hexToRgb));

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const data = new Float32Array(BLOBS * 3);
    const sweep = [1, 1];
    const levels = [0, 0];

    // Радиус каждого круга и позиция каждой капли

    const circles = colors.map(() => ({ position: 0, velocity: 0 }));

    const runners = channels.map(() => ({
      position: (COLUMNS - 1) / 2,
      velocity: 0,
    }));

    let distortion = 0;
    let previous = performance.now();
    let frame;

    function draw(now) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(0.1, (now - previous) / 1000);
      const { selected, view, volumes, ease } = live.current;

      previous = now;

      const seconds = calm ? 0 : (now / 1000) % 1000;

      channels.forEach((channel, voice) => {
        const playing = view.playing[voice];
        const at = (COLUMNS + voice) * 3;

        levels[voice] = approach(
          levels[voice],
          readLevel(channel, volumes[voice]),
          0.12,
          delta,
        );

        sweep[voice] = approach(sweep[voice], view.sweep[voice], 0.15, delta);

        // Капля голоса перетекает от ноты к ноте

        if (playing !== null) {
          glide(runners[voice], playing, ease ? 0.3 : 0.18, delta);
        }

        data[at] = runners[voice].position;

        data[at + 1] = approach(
          data[at + 1],
          playing === null ? 0 : 0.25 + levels[voice] * 0.14,
          0.25,
          delta,
        );

        data[at + 2] = 1;
      });

      circles.forEach((circle, column) => {
        const at = column * 3;
        const active = selected.includes(column);

        // Круг растёт от каждого голоса, который на нём стоит

        const energy = view.playing.reduce(
          (sum, playing, voice) =>
            playing === column ? sum + 0.05 + levels[voice] * 0.09 : sum,
          0,
        );

        glide(circle, (active ? 0.33 : 0.16) + energy, 0.26, delta);

        const breath = 1 + 0.03 * Math.sin(seconds * 1.1 + column * 0.9);

        data[at] = column;
        data[at + 1] = Math.max(0, circle.position) * breath;

        data[at + 2] = approach(
          data[at + 2],
          active || energy > 0 ? 1 : 0.16,
          0.25,
          delta,
        );
      });

      distortion = approach(
        distortion,
        live.current.distortion ? 1 : 0,
        0.3,
        delta,
      );

      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }

      gl.uniform2f(size, width, height);
      gl.uniform1f(time, seconds);
      gl.uniform1f(rings, distortion);
      gl.uniform2f(open, sweep[0], sweep[1]);
      gl.uniform3fv(blobs, data);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    frame = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(frame);
  }, [channels, colors]);

  return (
    <section className="display" aria-hidden="true">
      <canvas ref={canvasRef} />
    </section>
  );
}
