/** Small SVG charts for the seller screens. Every chart page also has a table with the values. */
import { useEffect, useRef, useState } from 'react';

export const SERIES = { actual: '#008a7c', forecast: '#c2571a', third: '#4b4ac0' };

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const measure = () => ref.current && setWidth(ref.current.clientWidth || 720);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return [ref, width];
}

function niceTicks(max) {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= raw) * power;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
export const compact = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : v >= 1e4 ? `${+(v / 1e3).toFixed(1)}K` : v.toLocaleString('en-PK', { maximumFractionDigits: 0 }));

export function Legend({ series }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
      {series.map((s) => (
        <li key={s.name} className="flex items-center gap-2">
          <svg width="20" height="8" aria-hidden="true"><line x1="0" y1="4" x2="20" y2="4" stroke={s.color} strokeWidth="3" strokeDasharray={s.dashed ? '5 3' : undefined} /></svg>
          {s.name}
        </li>
      ))}
    </ul>
  );
}

/**
 * @param series  [{ name, color, values (null = no value), dashed }]
 * @param band    { low, high, color } shaded range
 * @param lines   [{ value, label }] horizontal reference lines
 */
export function LineChart({ labels, series, band, lines = [], format = compact, height = 280, label }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const m = { top: 16, right: 24, bottom: 30, left: 56 };
  const ticks = niceTicks(Math.max(...series.flatMap((s) => s.values), ...(band?.high || []), ...lines.map((l) => l.value)) * 1.04);
  const top = ticks[ticks.length - 1];
  const x = (i) => m.left + (i * (width - m.left - m.right)) / (labels.length - 1);
  const y = (v) => height - m.bottom - (v / top) * (height - m.top - m.bottom);
  const points = (values) => values.map((v, i) => [i, v]).filter(([, v]) => v !== null && v !== undefined);
  const every = Math.ceil(labels.length / Math.max(2, Math.floor((width - 80) / 74)));
  const bandPoints = band && [...points(band.high).map(([i, v]) => `${x(i)},${y(v)}`), ...points(band.low).reverse().map(([i, v]) => `${x(i)},${y(v)}`)].join(' ');

  return (
    <div className="space-y-3">
      {series.length > 1 && <Legend series={series} />}
      <div ref={ref} className="relative">
        <svg width={width} height={height} role="img" aria-label={label} className="block max-w-full"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
            setHover(Math.max(0, Math.min(labels.length - 1, Math.round(((px - m.left) / (width - m.left - m.right)) * (labels.length - 1)))));
          }}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />
              <text x={m.left - 10} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--color-muted)">{format(t)}</text>
            </g>
          ))}
          {labels.map((l, i) => i % every === 0 && <text key={l} x={x(i)} y={height - 8} textAnchor="middle" fontSize="12" fill="var(--color-muted)">{l}</text>)}
          {band && <polygon points={bandPoints} fill={band.color} opacity="0.12" />}
          {lines.map((l) => (
            <g key={l.label}>
              <line x1={m.left} x2={width - m.right} y1={y(l.value)} y2={y(l.value)} stroke="var(--color-ink-soft)" strokeWidth="1.5" strokeDasharray="6 4" />
              <text x={width - m.right} y={y(l.value) - 6} textAnchor="end" fontSize="12" fill="var(--color-ink-soft)">{l.label}</text>
            </g>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.top} y2={height - m.bottom} stroke="var(--color-line-strong)" />}
          {series.map((s, si) => {
            const p = points(s.values);
            const [lastI, lastV] = p[p.length - 1];
            const gradientId = `area-${label || 'chart'}-${si}`.replace(/\W/g, '');
            return (
              <g key={s.name}>
                {!s.dashed && si === 0 && (
                  <>
                    <defs>
                      <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor={s.color} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={s.color} stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <polygon
                      className="fade-up"
                      fill={`url(#${gradientId})`}
                      points={`${x(p[0][0])},${y(0)} ${p.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')} ${x(lastI)},${y(0)}`}
                    />
                  </>
                )}
                <polyline points={p.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
                  strokeDasharray={s.dashed ? '6 4' : undefined} pathLength={s.dashed ? undefined : 1} className={s.dashed ? 'fade-up' : 'draw'} />
                <circle cx={x(lastI)} cy={y(lastV)} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" className="pop" />
                {hover !== null && s.values[hover] != null && <circle cx={x(hover)} cy={y(s.values[hover])} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" />}
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <div className="pointer-events-none absolute top-2 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm" style={x(hover) > width / 2 ? { right: width - x(hover) + 10 } : { left: x(hover) + 10 }}>
            <p className="font-semibold">{labels[hover]}</p>
            {series.map((s) => s.values[hover] != null && <p key={s.name} className="text-ink-soft">{s.name}: <span className="font-semibold text-ink">{format(s.values[hover])}</span></p>)}
          </div>
        )}
      </div>
    </div>
  );
}

/** Horizontal bars with the value at the end. rows: [{ label, value, muted }] */
export function Bars({ rows, format = compact, color = SERIES.actual, label }) {
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <ul className="space-y-3" aria-label={label}>
      {rows.map((r, n) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}`}>
          <p className="mb-1 text-sm text-ink-soft">{r.label}</p>
          <div className="flex items-center gap-2">
            <div className="grow-x h-4 rounded-r" style={{ width: `${Math.max(1, (r.value / max) * 78)}%`, background: r.muted ? 'var(--color-line-strong)' : color, animationDelay: `${n * 60}ms` }} />
            <span className="text-sm font-semibold">{format(r.value)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Vertical columns around a baseline, e.g. a seasonal index against 100. */
export function Columns({ labels, values, base = 0, height = 240, format = compact, label }) {
  const [ref, width] = useWidth();
  const span = Math.max(...values.map((v) => Math.abs(v - base)));
  const slot = width / labels.length;
  const middle = height / 2 - 8;
  return (
    <div ref={ref}>
      <svg width={width} height={height} role="img" aria-label={label} className="block max-w-full">
        {values.map((v, i) => {
          const h = (Math.abs(v - base) / span) * (middle - 26);
          const up = v >= base;
          return (
            <g key={labels[i]}>
              <title>{`${labels[i]}: ${format(v)}`}</title>
              <rect x={i * slot + slot / 2 - 11} y={up ? middle - h : middle} width="22" height={Math.max(1, h)} rx="3" fill={up ? SERIES.actual : 'var(--color-line-strong)'}
                className={up ? 'grow-y' : 'fade-up'} style={{ animationDelay: `${i * 45}ms` }} />
              <text x={i * slot + slot / 2} y={up ? middle - h - 7 : middle + h + 16} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--color-ink)">{format(v)}</text>
              <text x={i * slot + slot / 2} y={height - 4} textAnchor="middle" fontSize="12" fill="var(--color-muted)">{labels[i]}</text>
            </g>
          );
        })}
        <line x1="0" x2={width} y1={middle} y2={middle} stroke="var(--color-ink-soft)" />
      </svg>
    </div>
  );
}
