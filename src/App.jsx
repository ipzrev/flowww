import { useState, useRef, useEffect } from "react";
import * as Tone from "tone";
import { wave1, wave2, initAudio } from "./audio/engine.js";
import {
  RATES,
  STEPS_PER_BAR,
  SWEEP_OPEN,
  driftColors,
  scatterStep,
  sweepFrequency,
  sweepPosition,
} from "./audio/automation.js";

// ==============================
// ОСНОВНЫЕ НАСТРОЙКИ
// ==============================

const BPM = 105;
const NOTE_INTERVAL = "16n";
const NOTE_DURATION = "16n";

const EASE_TIME = 0.085;
const DISTORTION_EASING = 0.4;

const WAVEFORMS = ["sine", "square", "sawtooth", "triangle"];

const VELOCITIES = [0.85, 0.65, 0.75, 0.55, 0.9, 0.7, 0.6, 0.45];

// ==============================
// ЦВЕТОВОЙ СПЕКТР — Dm7
// ==============================

const SPECTRUM = [
  {
    color: "#ff1010",
    name: "Red",
    wavelength: 700,
    note: "D4",
  },
  {
    color: "#ff4050",
    name: "Scarlet",
    wavelength: 660,
    note: "F4",
  },
  {
    color: "#ff781e",
    name: "Orange",
    wavelength: 610,
    note: "A4",
  },
  {
    color: "#ffff20",
    name: "Yellow",
    wavelength: 570,
    note: "C5",
  },
  {
    color: "#8bc34a",
    name: "Green",
    wavelength: 530,
    note: "D5",
  },
  {
    color: "#65d9e8",
    name: "Cyan",
    wavelength: 490,
    note: "F5",
  },
  {
    color: "#c046e8",
    name: "Violet",
    wavelength: 420,
    note: "A5",
  },
].map((item) => {
  const frequency = Tone.Frequency(item.note).toFrequency();

  return {
    ...item,
    frequency,
    soundWavelength: 343 / frequency,
  };
});

// ==============================
// РЕГУЛЯТОРЫ
// ==============================

const PARAMETERS = [
  { name: "attack", min: 0, max: 1, step: 0.01 },
  { name: "sustain", min: 0, max: 1, step: 0.01 },
  { name: "release", min: 0, max: 1, step: 0.01 },
  { name: "volume", min: 0, max: 1, step: 0.01, initial: 0.2 },
];

const INITIAL_SETTINGS = {
  attack: 0,
  sustain: 0,
  release: 0,
  volume: 0.2,
};

const CHANNELS = [wave1, wave2];

const SILENT_VIEW = { playing: [null, null], sweep: [1, 1] };

const INITIAL_AUTOMATION = {
  scatter: false,
  drift: false,
  sweep: false,
  chance: 0.4,
  rate: 1,
};

// Физические клавиши: работают в любой раскладке

const KEY_ACTIONS = {
  KeyQ: "ease",
  KeyW: "distortion",
  KeyA: "scatter",
  KeyS: "drift",
  KeyD: "sweep",
  Space: "power",
};

// ==============================
// ГЕНЕРАЦИЯ АРПЕДЖИО
// ==============================

function createArpeggio(selected) {
  const ascending = selected.slice().sort((a, b) => a - b);

  if (ascending.length <= 2) {
    return ascending;
  }

  return [...ascending, ...ascending.slice(1, -1).reverse()];
}

// ==============================
// EASE IN-OUT
// ==============================

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function createEaseCurve(from, to) {
  const points = 64;

  return Array.from({ length: points }, (_, i) => {
    const t = i / (points - 1);
    const eased = smoothstep(t);

    return from * Math.pow(to / from, eased);
  });
}

// ==============================
// КРУГЛЫЙ РЕГУЛЯТОР
// ==============================

function Knob({
  name,
  value,
  min,
  max,
  step,
  initial = 0,
  format = (v) => v.toFixed(2),
  inline = false,
  onChange,
}) {
  const drag = useRef(null);

  const angle = -135 + ((value - min) / (max - min)) * 270;

  function update(next) {
    const clamped = Math.min(max, Math.max(min, next));

    onChange(Number((Math.round(clamped / step) * step).toFixed(2)));
  }

  function handlePointerDown(e) {
    e.preventDefault();

    drag.current = {
      y: e.clientY,
      value,
    };

    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e) {
    if (!drag.current) return;

    const delta = drag.current.y - e.clientY;

    update(drag.current.value + (delta / 100) * (max - min));
  }

  function handleKeyDown(e) {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      update(value + step);
    }

    if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      update(value - step);
    }

    if (e.key === "Home") {
      e.preventDefault();
      update(min);
    }

    if (e.key === "End") {
      e.preventDefault();
      update(max);
    }
  }

  return (
    <div className={`knob-container ${inline ? "inline" : ""}`}>
      <div
        className="knob"
        role="slider"
        tabIndex={0}
        title={name}
        aria-label={name}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={format(value)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => update(initial)}
      >
        <div
          className="knob-indicator"
          style={{
            transform: `rotate(${angle}deg)`,
          }}
        />

        <div className="knob-center" />
      </div>

      <span className="knob-value">{format(value)}</span>

      <span className="knob-label">{name}</span>
    </div>
  );
}

// ==============================
// ВЫБОР ФОРМЫ ВОЛНЫ
// ==============================

function WaveSelector({ title, selected, onSelect }) {
  return (
    <section className="wave-panel">
      <div className="panel-title">{title}</div>

      <div className="wave-buttons">
        {WAVEFORMS.map((type) => (
          <button
            key={type}
            className={`wave-button ${selected === type ? "selected" : ""}`}
            aria-pressed={selected === type}
            onClick={() => onSelect(type)}
          >
            {type}
          </button>
        ))}
      </div>
    </section>
  );
}

// ==============================
// ГРУППА РЕГУЛЯТОРОВ
// ==============================

function WaveControls({ title, values, onChange }) {
  return (
    <div className="wave-controls">
      <div className="knob-row">
        {PARAMETERS.map((param) => (
          <Knob
            key={param.name}
            {...param}
            value={values[param.name]}
            onChange={(value) => onChange(param.name, value)}
          />
        ))}
      </div>

      <div className="bracket" />

      <div className="group-title">{title}</div>
    </div>
  );
}

// ==============================
// КНОПКА С КЛАВИШЕЙ
// ==============================

function ToggleButton({ name, hotkey, active, onClick, title }) {
  return (
    <button
      className={`control-button ${active ? "selected" : ""}`}
      aria-pressed={active}
      aria-label={name}
      title={title}
      onClick={onClick}
    >
      {name}
      <span className="hotkey" aria-hidden="true">
        {hotkey}
      </span>
    </button>
  );
}

// ==============================
// ОСЦИЛЛОГРАФ ГОЛОСА
// ==============================

function Scope({ channel, colorIndex, volume, sweep }) {
  const canvasRef = useRef(null);
  const look = useRef({ color: "#404040", volume: 0 });

  useEffect(() => {
    // Во время паузы остаётся последний цвет

    if (colorIndex !== null) look.current.color = SPECTRUM[colorIndex].color;

    look.current.volume = volume;
  }, [colorIndex, volume]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas.getContext("2d");

    let frame;

    function draw() {
      frame = requestAnimationFrame(draw);

      const ratio = window.devicePixelRatio || 1;
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const values = channel.waveform.getValue();
      const scale = height * Math.sqrt(look.current.volume);

      context.clearRect(0, 0, width, height);
      context.beginPath();

      values.forEach((value, i) => {
        const x = (i / (values.length - 1)) * width;
        const y = height / 2 - value * scale;

        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });

      context.lineWidth = 3 * ratio;
      context.strokeStyle = look.current.color;
      context.stroke();
    }

    draw();

    return () => cancelAnimationFrame(frame);
  }, [channel]);

  return (
    <div className="scope" aria-hidden="true">
      <canvas ref={canvasRef} className="scope-canvas" />

      {/* Насколько открыт фильтр sweep */}

      <div className="scope-sweep">
        <div style={{ transform: `scaleX(${sweep})` }} />
      </div>
    </div>
  );
}

// ==============================
// ПАНЕЛЬ АВТОМАТИЗАЦИИ
// ==============================

function AutomationPanel({ values, onToggle, onChange }) {
  return (
    <section className="automation-panel">
      <div className="panel-title">automation</div>

      <div className="automation-cell">
        <ToggleButton
          name="scatter"
          hotkey="A"
          active={values.scatter}
          title="Random notes, rests and octaves, separate for each wave"
          onClick={() => onToggle("scatter")}
        />
      </div>

      <div className="automation-cell">
        <ToggleButton
          name="drift"
          hotkey="S"
          active={values.drift}
          title="The spectrum changes its own colors"
          onClick={() => onToggle("drift")}
        />
      </div>

      <div className="automation-main">
        <ToggleButton
          name="sweep"
          hotkey="D"
          active={values.sweep}
          title="Filter moves between left and right"
          onClick={() => onToggle("sweep")}
        />

        <div className="knob-row">
          <Knob
            name="chance"
            value={values.chance}
            min={0}
            max={1}
            step={0.01}
            initial={INITIAL_AUTOMATION.chance}
            inline
            onChange={(value) => onChange("chance", value)}
          />

          <Knob
            name="rate"
            value={values.rate}
            min={0}
            max={RATES.length - 1}
            step={1}
            initial={INITIAL_AUTOMATION.rate}
            format={(value) => `${RATES[value]} bar`}
            inline
            onChange={(value) => onChange("rate", value)}
          />
        </div>
      </div>
    </section>
  );
}

// ==============================
// ЦВЕТОВОЙ СЕКВЕНСОР
// ==============================

function Spectrum({ selected, playing, onSelect }) {
  return (
    <section className="spectrum">
      <div
        className="spectrum-colors"
        style={{
          gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
        }}
      >
        {SPECTRUM.map((item, index) => (
          <button
            key={item.name}
            className={`color-button ${
              selected.includes(index) ? "active-color" : ""
            }`}
            style={{
              "--spectrum-color": item.color,

              backgroundColor: item.color,

              border: "none",

              opacity: selected.includes(index) ? 1 : 0.15,

              transition: "opacity 200ms ease-in-out",
            }}
            aria-pressed={selected.includes(index)}
            aria-label={`${item.name}, ${item.note}`}
            title={
              `${item.name} / ${item.note}\n` +
              `Light: ${item.wavelength} nm\n` +
              `Sound: ${item.frequency.toFixed(1)} Hz\n` +
              `Sound wavelength: ${(item.soundWavelength * 100).toFixed(1)} cm`
            }
            onClick={() => onSelect(index)}
          />
        ))}
      </div>

      {/* Какой цвет сейчас играет каждый голос */}

      {playing.map((current, voice) => (
        <div key={voice} className="playhead" aria-hidden="true">
          {SPECTRUM.map((item, index) => (
            <span
              key={item.name}
              style={{
                backgroundColor: current === index ? item.color : "#262626",
              }}
            />
          ))}
        </div>
      ))}

      <div className="spectrum-bracket" />

      <div
        className="spectrum-title"
        style={{
          color: "#ffffff",
        }}
      >
        SPECTRE
      </div>
    </section>
  );
}

// ==============================
// ОСНОВНОЙ КОМПОНЕНТ
// ==============================

export default function App() {
  const [power, setPower] = useState(false);
  const [busy, setBusy] = useState(false);

  const [ease, setEase] = useState(false);
  const [distortion, setDistortion] = useState(false);

  const [selected, setSelected] = useState([]);
  const [error, setError] = useState("");

  const [types, setTypes] = useState(["sine", "triangle"]);

  const [settings, setSettings] = useState([
    { ...INITIAL_SETTINGS },
    { ...INITIAL_SETTINGS },
  ]);

  const [automation, setAutomation] = useState(INITIAL_AUTOMATION);
  const [view, setView] = useState(SILENT_VIEW);

  const loopRef = useRef(null);

  const live = useRef({
    power: false,
    ease: false,
    automation: INITIAL_AUTOMATION,
    selected: [],
    notes: [],
    noteIndex: 0,
    step: 0,
    previous: [null, null],
    lastTime: 0,
    lastReleaseTime: 0,
  });

  // ==============================
  // ПАРАМЕТРЫ ОСЦИЛЛЯТОРОВ
  // ==============================

  useEffect(() => {
    CHANNELS.forEach((channel, i) => {
      const params = settings[i];

      // Форма волны

      channel.synth.oscillator.type = types[i];

      // Attack

      channel.synth.envelope.attack = 0.005 + params.attack * 0.25;

      // Sustain

      channel.synth.envelope.sustain = params.sustain;

      // Release

      channel.synth.envelope.release = 0.03 + params.release * 5;

      // Volume

      channel.gain.gain.rampTo(Math.pow(params.volume, 1.5) * 0.9, 0.05);

      // Стандартный Glide отключён

      channel.synth.portamento = 0;
    });
  }, [types, settings]);

  // ==============================
  // EASE
  // ==============================

  useEffect(() => {
    live.current.ease = ease;
  }, [ease]);

  // ==============================
  // АВТОМАТИЗАЦИЯ
  // ==============================

  useEffect(() => {
    live.current.automation = automation;
  }, [automation]);

  useEffect(() => {
    if (automation.sweep) return;

    // Возврат фильтра в открытое положение

    CHANNELS.forEach((channel) => {
      channel.sweep.frequency.cancelScheduledValues(Tone.now());
      channel.sweep.frequency.rampTo(SWEEP_OPEN, 0.4);
    });
  }, [automation.sweep]);

  function toggleAutomation(name) {
    setAutomation((previous) => ({ ...previous, [name]: !previous[name] }));
  }

  function updateAutomation(name, value) {
    setAutomation((previous) => ({ ...previous, [name]: value }));
  }

  // ==============================
  // DISTORTION
  // ==============================

  useEffect(() => {
    CHANNELS.forEach((channel) => {
      channel.distortion?.wet.rampTo(distortion ? 1 : 0, DISTORTION_EASING);

      channel.drive?.gain.rampTo(distortion ? 6 : 1, DISTORTION_EASING);

      channel.compensation?.gain.rampTo(
        distortion ? 0.4 : 1,
        DISTORTION_EASING,
      );

      channel.lowpass?.frequency.rampTo(
        distortion ? 10000 : 4500,
        DISTORTION_EASING,
      );
    });
  }, [distortion]);

  // ==============================
  // ОБНОВЛЕНИЕ АРПЕДЖИО
  // ==============================

  useEffect(() => {
    // Drift уже обновил ноты точно в долю

    if (live.current.selected === selected) return;

    live.current.selected = selected;
    live.current.notes = createArpeggio(selected);

    live.current.noteIndex = 0;

    if (selected.length === 0) {
      live.current.previous = [null, null];
    }
  }, [selected]);

  // ==============================
  // ВЫБОР ЦВЕТОВ
  // ==============================

  function toggleColor(index) {
    setSelected((previous) =>
      previous.includes(index)
        ? previous.filter((item) => item !== index)
        : [...previous, index],
    );
  }

  // ==============================
  // КЛАВИАТУРА: 1–7, Q W, A S D, ПРОБЕЛ
  // ==============================

  const actions = useRef({});

  useEffect(() => {
    actions.current = {
      ease: () => setEase((previous) => !previous),
      distortion: () => setDistortion((previous) => !previous),
      scatter: () => toggleAutomation("scatter"),
      drift: () => toggleAutomation("drift"),
      sweep: () => toggleAutomation("sweep"),
      power: togglePower,
    };
  });

  useEffect(() => {
    function handleKeyboard(e) {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;

      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName))
      )
        return;

      const action = KEY_ACTIONS[e.code];

      if (action) {
        // Пробел не должен нажимать кнопку в фокусе

        e.preventDefault();
        actions.current[action]();

        return;
      }

      const digit = /^(?:Digit|Numpad)([1-7])$/.exec(e.code);

      if (!digit) return;

      const index = Number(digit[1]) - 1;

      setSelected((previous) =>
        previous.includes(index)
          ? previous.filter((item) => item !== index)
          : [...previous, index],
      );
    }

    window.addEventListener("keydown", handleKeyboard);

    return () => {
      window.removeEventListener("keydown", handleKeyboard);
    };
  }, []);

  // ==============================
  // ИЗМЕНЕНИЕ РЕГУЛЯТОРОВ
  // ==============================

  function updateSetting(index, name, value) {
    setSettings((previous) =>
      previous.map((item, i) =>
        i === index
          ? {
              ...item,
              [name]: value,
            }
          : item,
      ),
    );
  }

  function updateWave(index, type) {
    setTypes((previous) =>
      previous.map((item, i) => (i === index ? type : item)),
    );
  }

  // ==============================
  // ОСТАНОВКА СИНТЕЗАТОРА
  // ==============================

  function stopAudio() {
    live.current.power = false;

    loopRef.current?.dispose();
    loopRef.current = null;

    Tone.getTransport().stop();
    Tone.getDraw().cancel(0);

    setView(SILENT_VIEW);

    const stopTime = Math.max(Tone.now(), live.current.lastReleaseTime + 0.001);

    CHANNELS.forEach(({ synth }) => {
      synth.triggerRelease(stopTime);
    });

    live.current.previous = [null, null];
  }

  // ==============================
  // ВКЛЮЧЕНИЕ / ВЫКЛЮЧЕНИЕ
  // ==============================

  async function togglePower() {
    if (busy) return;

    // Выключение

    if (power) {
      stopAudio();
      setPower(false);

      return;
    }

    // Включение

    setBusy(true);
    setError("");

    try {
      await initAudio();

      await Promise.all(CHANNELS.map((channel) => channel.reverb?.ready));

      const transport = Tone.getTransport();

      transport.bpm.value = BPM;
      transport.position = 0;

      const startDelay = Math.max(
        0.1,
        live.current.lastReleaseTime - Tone.now() + 0.02,
      );

      live.current.power = true;
      live.current.noteIndex = 0;
      live.current.step = 0;
      live.current.previous = [null, null];
      live.current.lastTime = 0;

      // ==============================
      // ЦИКЛ АРПЕДЖИО Dm7
      // ==============================

      loopRef.current = new Tone.Loop(
        (time) => {
          const current = live.current;

          if (!current.power) return;

          const auto = current.automation;
          const bars = RATES[auto.rate];
          const step = current.step++;

          const interval = Tone.Time(NOTE_INTERVAL).toSeconds();

          // Drift: спектр меняет цвет на границе периода

          if (
            auto.drift &&
            step % (bars * STEPS_PER_BAR) === 0 &&
            (step > 0 || current.selected.length === 0)
          ) {
            const next = driftColors(current.selected);

            current.selected = next;
            current.notes = createArpeggio(next);
            current.noteIndex = 0;

            setSelected(next);
          }

          // Sweep: фильтры голосов движутся навстречу

          const sweep = CHANNELS.map((channel, voice) => {
            if (!auto.sweep) return 1;

            const position = sweepPosition(step, bars, voice);

            channel.sweep.frequency.exponentialRampTo(
              sweepFrequency(position),
              interval,
              time,
            );

            return position;
          });

          // Если цвета не выбраны,
          // синтезатор молчит.

          if (current.notes.length === 0) {
            Tone.getDraw().schedule(
              () => setView({ playing: [null, null], sweep }),
              time,
            );

            return;
          }

          const base = current.notes[current.noteIndex % current.notes.length];

          const accent = VELOCITIES[current.noteIndex % VELOCITIES.length];

          // Небольшой зазор между нотами
          // для корректной повторной атаки.

          const duration = current.ease
            ? interval * 0.95
            : Math.min(Tone.Time(NOTE_DURATION).toSeconds(), interval * 0.9);

          const playing = CHANNELS.map(({ synth }, voice) => {
            // Scatter: свой случайный выбор у каждого голоса

            const note = auto.scatter
              ? scatterStep(base, current.selected, auto.chance)
              : { index: base, octave: 1, velocity: 1 };

            if (note === null) return null;

            const frequency = SPECTRUM[note.index].frequency * note.octave;
            const previous = current.previous[voice];

            synth.frequency.cancelScheduledValues(time);

            // Повторная атака каждой ноты

            synth.triggerAttackRelease(
              current.ease && previous !== null ? previous : frequency,
              duration,
              time,
              accent * note.velocity,
            );

            // Мягкий переход частоты

            if (current.ease && previous !== null && previous !== frequency) {
              const transitionTime = Math.min(EASE_TIME, interval * 0.7);

              const curve = createEaseCurve(previous, frequency);

              synth.frequency.cancelScheduledValues(time);

              synth.frequency.setValueCurveAtTime(curve, time, transitionTime);
            } else {
              synth.frequency.setValueAtTime(frequency, time);
            }

            current.previous[voice] = frequency;

            return note.index;
          });

          Tone.getDraw().schedule(() => setView({ playing, sweep }), time);

          current.lastTime = time;
          current.lastReleaseTime = time + duration;

          current.noteIndex++;
        },

        NOTE_INTERVAL,
      ).start(0);

      transport.start(`+${startDelay}`);

      setPower(true);
    } catch (err) {
      stopAudio();

      setPower(false);
      setError(err.message);

      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  // ==============================
  // ОЧИСТКА
  // ==============================

  useEffect(() => {
    return () => {
      if (loopRef.current) {
        live.current.power = false;

        loopRef.current.dispose();
        loopRef.current = null;

        Tone.getTransport().stop();

        const time = Math.max(Tone.now(), live.current.lastReleaseTime + 0.001);

        CHANNELS.forEach(({ synth }) => {
          synth.triggerRelease(time);
        });
      }
    };
  }, []);

  // ==============================
  // ИНТЕРФЕЙС CHROMA
  // ==============================

  return (
    <main className="chroma">
      <header className="brand">CHROMA</header>

      <div className="synth-frame">
        {/* Левый осциллятор */}

        <WaveSelector
          title="wave-1"
          selected={types[0]}
          onSelect={(type) => updateWave(0, type)}
        />

        {/* Правый осциллятор */}

        <WaveSelector
          title="wave-2"
          selected={types[1]}
          onSelect={(type) => updateWave(1, type)}
        />

        {/* Панель управления */}

        <section className="control-panel">
          <div className="control-groups">
            <WaveControls
              title="wave-1"
              values={settings[0]}
              onChange={(name, value) => updateSetting(0, name, value)}
            />

            <WaveControls
              title="wave-2"
              values={settings[1]}
              onChange={(name, value) => updateSetting(1, name, value)}
            />
          </div>

          {/* Осциллографы */}

          <div className="scopes">
            {CHANNELS.map((channel, i) => (
              <Scope
                key={i}
                channel={channel}
                colorIndex={view.playing[i]}
                volume={settings[i].volume}
                sweep={view.sweep[i]}
              />
            ))}
          </div>

          {/* Эффекты */}

          <div className="bottom-controls">
            <ToggleButton
              name="ease"
              hotkey="Q"
              active={ease}
              onClick={() => setEase((prev) => !prev)}
            />

            <ToggleButton
              name="distortion"
              hotkey="W"
              active={distortion}
              onClick={() => setDistortion((prev) => !prev)}
            />
          </div>
        </section>

        {/* Автоматизация и рандом */}

        <AutomationPanel
          values={automation}
          onToggle={toggleAutomation}
          onChange={updateAutomation}
        />
      </div>

      {/* Спектр и питание */}

      <div className="lower-panel">
        <Spectrum
          selected={selected}
          playing={view.playing}
          onSelect={toggleColor}
        />

        <div className="power-panel">
          <button
            className={`power-button ${power ? "powered" : ""}`}
            aria-pressed={power}
            disabled={busy}
            onClick={togglePower}
          >
            {busy ? "loading" : power ? "turn off" : "turn on"}
          </button>
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
