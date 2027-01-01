/**
 * Small motion helpers: count-up numbers, a typing placeholder and a
 * cycling index. They respect prefers-reduced-motion.
 */
import { useEffect, useRef, useState } from 'react';

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Animates the first number inside a text, e.g. "Rs 1,245,000" or "82%". */
export function CountUp({ value, duration = 900 }) {
  const text = String(value ?? '');
  const found = text.match(/-?\d[\d,]*(\.\d+)?/);
  // Only figures that start with the number (or a currency or sign) count up; dates and names stay still
  const match = found && /^(Rs\s?|[−+])?$/.test(text.slice(0, found.index)) ? found : null;
  const [shown, setShown] = useState(() => (match && !reduced() ? 0 : null));
  const frame = useRef();

  useEffect(() => {
    if (!match || reduced()) return setShown(null);
    const target = Number(match[0].replace(/,/g, ''));
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setShown(t >= 1 ? null : target * eased);
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  if (shown === null || !match) return text;
  const decimals = match[1] ? match[1].length - 1 : 0;
  const number = shown.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: match[0].includes(','),
  });
  return text.slice(0, match.index) + number + text.slice(match.index + match[0].length);
}

/** Types each phrase, waits, deletes it and moves to the next. */
export function useTyping(phrases, { speed = 45, hold = 1600, rounds = 1 } = {}) {
  const [text, setText] = useState(reduced() ? phrases[0] : '');
  useEffect(() => {
    if (reduced()) return undefined;
    let index = 0;
    let length = 0;
    let deleting = false;
    let timer;
    const step = () => {
      const phrase = phrases[index % phrases.length];
      length += deleting ? -1 : 1;
      setText(phrase.slice(0, length));
      let delay = deleting ? speed / 2 : speed;
      if (!deleting && length === phrase.length) {
        deleting = true;
        delay = hold;
      } else if (deleting && length === 0) {
        deleting = false;
        index += 1;
        delay = 350;
      }
      // Decorative motion stops after the set number of rounds and rests on the last phrase
      if (index >= phrases.length * rounds - 1 && deleting) {
        setText(phrase);
        return;
      }
      index %= phrases.length * rounds;
      timer = setTimeout(step, delay);
    };
    timer = setTimeout(step, 500);
    return () => clearTimeout(timer);
  }, [phrases, speed, hold, rounds]);
  return text;
}

/** True once `ms` have passed while `on` stays true; avoids flashing loaders for quick work. */
export function useDelayed(on, ms = 250) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!on) return setShown(false);
    const id = setTimeout(() => setShown(true), ms);
    return () => clearTimeout(id);
  }, [on, ms]);
  return shown;
}

/**
 * Index that advances every `ms` milliseconds. Loops for loading indicators;
 * with once=true it plays a single pass and then returns `count` (all done).
 */
export function useCycle(count, ms = 1400, { active = true, once = false, runKey = 0 } = {}) {
  const [i, setI] = useState(once && reduced() ? count : 0);
  useEffect(() => {
    if (!active || reduced() || count < 2) return undefined;
    setI(0);
    const id = setInterval(() => {
      setI((v) => {
        if (once && v + 1 >= count) {
          clearInterval(id);
          return count;
        }
        return (v + 1) % count;
      });
    }, ms);
    return () => clearInterval(id);
  }, [count, ms, active, once, runKey]);
  return i;
}
