import { useEffect, useRef } from "react";

import {
  CELLS,
  CELLS_PER_COLUMN,
  COLUMNS,
  FRAGMENT,
  VERTEX,
} from "./spectrumShader.js";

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
// Полоса капсул: у каждого голоса свои чернила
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
    const cells = uniform("uCells");

    gl.uniform3fv(uniform("uColors"), colors.flatMap(hexToRgb));

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const data = new Float32Array(CELLS * 3);
    const sweep = [1, 1];
    const levels = [0, 0];

    // Где сейчас течёт каждый голос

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

        levels[voice] = approach(
          levels[voice],
          readLevel(channel, volumes[voice]),
          0.12,
          delta,
        );

        sweep[voice] = approach(sweep[voice], view.sweep[voice], 0.15, delta);

        // Чернила голоса перетекают от ноты к ноте

        if (playing !== null) {
          glide(runners[voice], playing, ease ? 0.3 : 0.18, delta);
        }

        // Капсулы быстро впитывают цвет и медленно бледнеют

        const position = runners[voice].position;
        const strength = playing === null ? 0 : 0.45 + levels[voice] * 0.55;

        for (let i = 0; i < CELLS; i++) {
          const offset = (i + 0.5) / CELLS_PER_COLUMN - 0.5 - position;
          const ink = strength * Math.exp(-offset * offset * 7);
          const at = i * 3 + 1 + voice;

          data[at] = approach(
            data[at],
            ink,
            ink > data[at] ? 0.09 : 0.5,
            delta,
          );
        }
      });

      for (let i = 0; i < CELLS; i++) {
        const active = selected.includes(Math.floor(i / CELLS_PER_COLUMN));
        const ink = Math.max(data[i * 3 + 1], data[i * 3 + 2]);

        data[i * 3] = approach(
          data[i * 3],
          Math.max(active ? 1 : 0.2, Math.min(1, ink * 1.5)),
          0.25,
          delta,
        );
      }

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
      gl.uniform3fv(cells, data);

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
