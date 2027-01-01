/**
 * The query, with every understood phrase highlighted and labelled
 * underneath with what the agents took it to mean.
 */
import { annotateQuery } from '../lib/annotate';

export function AnnotatedQuery({ query, understood, segments, size = 'md', animate = false }) {
  const parts = segments || annotateQuery(query, understood);
  const text = size === 'lg' ? 'text-2xl sm:text-[2rem]' : 'text-lg sm:text-xl';
  let labelIndex = 0;

  return (
    <p className={`${text} font-medium leading-[2.6] text-ink`}>
      {parts.map((part, i) => {
        if (!part.label) return <span key={i}>{part.text}</span>;
        const delay = animate ? { animationDelay: `${200 + labelIndex++ * 160}ms` } : undefined;
        return (
          <span key={i} className="relative inline-block whitespace-nowrap">
            {/* Invisible copy of the label keeps the word at least as wide as its label, so labels never overlap; it comes first so the word stays on the text baseline */}
            <span aria-hidden="true" className="invisible block h-0 overflow-hidden pr-2 text-[0.7rem] font-semibold leading-none sm:text-xs">
              ↳ {part.label}
            </span>
            <span className="mark">{part.text}</span>
            <span
              className={`absolute left-0 top-full -mt-2 whitespace-nowrap text-[0.7rem] font-semibold leading-none text-marker-ink sm:text-xs ${animate ? 'annotate-in' : ''}`}
              style={delay}
            >
              <span aria-hidden="true">↳ </span>
              <span className="sr-only">(understood as </span>
              {part.label}
              <span className="sr-only">)</span>
            </span>
          </span>
        );
      })}
    </p>
  );
}
