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

// Громкость голоса от 0 до 1

function readLevel(channel, volume) {
  const values = channel.waveform.getValue();
  const sum = values.reduce((total, value) => total + value * value, 0);

  const level = Math.min(1, Math.sqrt(sum / values.length) * 3.5);

  return level * Math.min(1, Math.sqrt(volume) * 1.6);
}

// ==============================
// ЭКРАН
// Верхний ряд — wave-1, нижний — wave-2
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
    const warp = uniform("uWarp");
    const open = uniform("uOpen");
    const blobs = uniform("uBlobs");

    gl.uniform3fv(uniform("uColors"), colors.flatMap(hexToRgb));

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const data = new Float32Array(BLOBS * 4);
    const sweep = [1, 1];

    let distortion = 0;
    let previous = performance.now();
    let frame;

    // Неподвижные капли: по одной на цвет в каждом ряду

    for (let i = 0; i < BLOBS; i++) {
      const row = i < COLUMNS * 2 ? Math.floor(i / COLUMNS) : i - COLUMNS * 2;

      data[i * 4] = i < COLUMNS * 2 ? (i % COLUMNS) + 0.5 : COLUMNS / 2;
      data[i * 4 + 1] = 1.5 - row;
    }

    function draw(now) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(0.1, (now - previous) / 1000);
      const { selected, view, volumes, ease } = live.current;

      previous = now;

      channels.forEach((channel, row) => {
        const playing = view.playing[row];
        const level = readLevel(channel, volumes[row]);

        for (let column = 0; column < COLUMNS; column++) {
          const at = (row * COLUMNS + column) * 4;
          const active = selected.includes(column);
          const current = playing === column;

          const radius = current
            ? 0.34 + level * 0.3
            : active
              ? 0.25 + level * 0.06
              : 0.15;

          const light = current || active ? 1 : 0.16;

          data[at + 2] = approach(
            data[at + 2],
            radius,
            current ? 0.03 : 0.16,
            delta,
          );

          data[at + 3] = approach(data[at + 3], light, 0.12, delta);
        }

        // Бегущая капля переходит от ноты к ноте

        const runner = (COLUMNS * 2 + row) * 4;

        if (playing !== null) {
          data[runner] = approach(
            data[runner],
            playing + 0.5,
            ease ? 0.09 : 0.04,
            delta,
          );
        }

        data[runner + 2] = approach(
          data[runner + 2],
          playing === null ? 0 : 0.2 + level * 0.22,
          0.08,
          delta,
        );

        data[runner + 3] = 1;

        sweep[row] = approach(sweep[row], view.sweep[row], 0.12, delta);
      });

      distortion = approach(
        distortion,
        live.current.distortion ? 1 : 0,
        0.15,
        delta,
      );

      const ratio = Math.min(1.5, window.devicePixelRatio || 1);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }

      gl.uniform2f(size, width, height);
      gl.uniform1f(time, calm ? 0 : (now / 1000) % 1000);
      gl.uniform1f(warp, distortion);
      gl.uniform2f(open, sweep[0], sweep[1]);
      gl.uniform4fv(blobs, data);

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
