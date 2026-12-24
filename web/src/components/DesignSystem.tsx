import React from 'react';

const ICON_PATHS: Record<string, string> = {
  feather:
    '<path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z"></path><path d="M16 8 2 22"></path><path d="M17.5 15H9"></path>',
  'pen-line':
    '<path d="M12 20h9"></path><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"></path>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"></rect><path d="M7 3v18"></path><path d="M3 7.5h4"></path><path d="M3 12h18"></path><path d="M3 16.5h4"></path><path d="M17 3v18"></path><path d="M17 7.5h4"></path><path d="M17 16.5h4"></path>',
  clapperboard:
    '<path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"></path><path d="m6.2 5.3 3.1 3.9"></path><path d="m12.4 3.4 3.1 4"></path><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"></path>',
  search: '<circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path>',
  clock: '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>',
  sparkles:
    '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path><path d="M20 3v4"></path><path d="M22 5h-4"></path><path d="M4 17v2"></path><path d="M5 18H3"></path>',
  'circle-check': '<circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path>',
  check: '<path d="M20 6 9 17l-5-5"></path>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>',
  'rotate-ccw':
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path>',
  'refresh-cw':
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path>',
  image:
    '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"></rect><circle cx="9" cy="9" r="2"></circle><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"></path>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" x2="12" y1="19" y2="22"></line>',
  download:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" x2="12" y1="15" y2="3"></line>',
  'chevron-down': '<path d="m6 9 6 6 6-6"></path>',
  table:
    '<path d="M12 3v18"></path><rect width="18" height="18" x="3" y="3" rx="2"></rect><path d="M3 9h18"></path><path d="M3 15h18"></path>',
  upload:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" x2="12" y1="3" y2="15"></line>',
  shuffle:
    '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.8-1.1 2-1.7 3.3-1.7H22"></path><path d="m18 2 4 4-4 4"></path><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"></path><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"></path><path d="m18 14 4 4-4 4"></path>',
  'arrow-left': '<path d="m12 19-7-7 7-7"></path><path d="M19 12H5"></path>',
  x: '<path d="M18 6 6 18"></path><path d="m6 6 12 12"></path>',
  'circle-alert':
    '<circle cx="12" cy="12" r="10"></circle><line x1="12" x2="12" y1="8" y2="12"></line><line x1="12" x2="12.01" y1="16" y2="16"></line>',
  'external-link':
    '<path d="M15 3h6v6"></path><path d="M10 14 21 3"></path><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>',
  'list-checks':
    '<path d="m3 17 2 2 4-4"></path><path d="m3 7 2 2 4-4"></path><path d="M13 6h8"></path><path d="M13 12h8"></path><path d="M13 18h8"></path>',
  'book-open':
    '<path d="M12 7v14"></path><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"></path>',
  'file-text':
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"></path><path d="M14 2v4a2 2 0 0 0 2 2h4"></path><path d="M10 9H8"></path><path d="M16 13H8"></path><path d="M16 17H8"></path>',
  'arrow-right': '<path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path>',
  compass:
    '<circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon>',
  'bar-chart':
    '<line x1="18" x2="18" y1="20" y2="10"></line><line x1="12" x2="12" y1="20" y2="4"></line><line x1="6" x2="6" y1="20" y2="14"></line>',
  'help-circle':
    '<circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path>',
  info:
    '<circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path>',
  globe:
    '<circle cx="12" cy="12" r="10"></circle><line x1="2" x2="22" y1="12" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>',
  activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>',
  'log-in':
    '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" x2="3" y1="12" y2="12"></line>',
  'log-out':
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" x2="9" y1="12" y2="12"></line>',
  sun: '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path>',
  play: '<polygon points="6 3 20 12 6 21 6 3"></polygon>',
  pause: '<rect x="14" y="4" width="4" height="16" rx="1"></rect><rect x="6" y="4" width="4" height="16" rx="1"></rect>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>',
};

export interface IconProps {
  name: string;
  size?: number;
  strokeWidth?: number;
  color?: string;
  style?: React.CSSProperties;
  className?: string;
  title?: string;
}

export function Icon({
  name,
  size = 16,
  strokeWidth = 2,
  color = 'currentColor',
  style,
  className,
  title,
}: IconProps) {
  const inner = ICON_PATHS[name];
  if (!inner) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      className={className}
      style={{ flexShrink: 0, ...style }}
      dangerouslySetInnerHTML={{
        __html: (title ? `<title>${title}</title>` : '') + inner,
      }}
    />
  );
}

export interface ButtonProps {
  children?: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: string;
  iconAfter?: string;
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  ariaLabel?: string;
  style?: React.CSSProperties;
  className?: string;
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  icon,
  iconAfter,
  disabled = false,
  onClick,
  ariaLabel,
  style,
  className,
}: ButtonProps) {
  const iconSize = size === 'lg' ? 16 : 14;
  return (
    <button
      type="button"
      className={`qs-btn qs-btn--${variant} qs-btn--${size}${className ? ' ' + className : ''}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      style={style}
    >
      {icon ? <Icon name={icon} size={iconSize} /> : null}
      {children}
      {iconAfter ? <Icon name={iconAfter} size={iconSize} /> : null}
    </button>
  );
}

export function FoundCheckbox({
  checked = false,
  onChange,
  label = 'Found it',
  style,
  className,
}: {
  checked?: boolean;
  onChange?: (next: boolean) => void;
  label?: string;
  style?: React.CSSProperties;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      className={`qs-found${className ? ' ' + className : ''}`}
      onClick={() => onChange && onChange(!checked)}
      style={style}
    >
      <span className="qs-found__box" aria-hidden="true">
        <Icon name="check" size={13} strokeWidth={3} className="qs-found__check" />
      </span>
      <span>{label}</span>
    </button>
  );
}

export function ProgressBar({
  value = 0,
  label,
  style,
  className,
}: {
  value?: number;
  label?: string;
  style?: React.CSSProperties;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      className={`qs-progress${className ? ' ' + className : ''}`}
      style={style}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={label || 'Progress'}
    >
      {label ? <span className="qs-progress__label">{label}</span> : null}
      <div className="qs-progress__track">
        <div className="qs-progress__fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function SearchChip({
  term,
  best = false,
  href,
  onClick,
  onTermChange,
  onSelect,
  active = false,
  disabled = false,
  style,
  className,
}: {
  term: string;
  best?: boolean;
  href?: string;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  onTermChange?: (next: string) => void;
  onSelect?: () => void; // show this search's clips here, instead of linking out
  active?: boolean; // its clips are the ones showing
  disabled?: boolean;
  style?: React.CSSProperties;
  className?: string;
}) {
  const url = href || `https://www.pexels.com/search/videos/${encodeURIComponent(term)}/`;
  const look = `${best ? ' qs-chip--best' : ''}${onSelect ? ' qs-chip--pick' : ''}${active ? ' qs-chip--on' : ''}${className ? ' ' + className : ''}`;
  if (onSelect && !onTermChange) {
    return (
      <button type="button" className={`qs-chip${look}`} style={style} aria-pressed={active} disabled={disabled} onClick={onSelect}>
        <Icon name="search" size={13} className="qs-chip__icon" />
        <span>{term}</span>
        {best ? <span className="qs-chip__best-tag">best bet</span> : null}
      </button>
    );
  }
  if (onTermChange) {
    return (
      // A click anywhere on the box selects it. Tabbing through does not: each
      // selection can cost a search from an allowance every visitor shares.
      <span className={`qs-chip qs-chip--edit${look}`} style={style} onClick={disabled ? undefined : onSelect}
        title={onSelect && !active ? 'Show clips for this search' : undefined}>
        {onSelect ? (
          <button type="button" className="qs-chip__go" aria-pressed={active} aria-label={`Show clips for ${term}`} disabled={disabled}>
            <Icon name="search" size={13} className="qs-chip__icon" />
          </button>
        ) : (
          <a
            className="qs-chip__go"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClick}
            aria-label={`Search stock footage for ${term}`}
          >
            <Icon name="search" size={13} className="qs-chip__icon" />
          </a>
        )}
        <input
          className="qs-chip__input"
          type="text"
          value={term}
          spellCheck={false}
          size={Math.max(4, (term || '').length)}
          disabled={disabled}
          onChange={(e) => {
            onSelect?.();
            onTermChange(e.target.value);
          }}
          aria-label="Edit search term"
        />
        {best ? <span className="qs-chip__best-tag">best bet</span> : null}
      </span>
    );
  }
  return (
    <a
      className={`qs-chip${best ? ' qs-chip--best' : ''}${className ? ' ' + className : ''}`}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      style={style}
      aria-label={`Search stock footage for “${term}”${best ? ' (best bet)' : ''}`}
    >
      <Icon name="search" size={13} className="qs-chip__icon" />
      <span>{term}</span>
      {best ? <span className="qs-chip__best-tag">best bet</span> : null}
    </a>
  );
}

export function Stamp({
  children,
  tone = 'neutral',
  style,
  className,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'ember' | 'oxblood' | 'paper';
  style?: React.CSSProperties;
  className?: string;
}) {
  const toneClass = tone !== 'neutral' ? ` qs-stamp--${tone}` : '';
  return (
    <span className={`qs-stamp${toneClass}${className ? ' ' + className : ''}`} style={style}>
      {children}
    </span>
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function ManuscriptCard({
  index,
  startTime,
  endTime,
  excerpt,
  mood,
  moodTone = 'neutral',
  clipDurationSeconds,
  terms = [],
  onTermChange,
  termHref,
  activeTerm,
  onTermSelect,
  found = false,
  onFoundChange,
  style,
  className,
}: {
  index: number;
  startTime: string;
  endTime: string;
  excerpt: string;
  mood?: string;
  moodTone?: 'neutral' | 'ember' | 'oxblood' | 'paper';
  clipDurationSeconds?: number;
  terms?: string[];
  onTermChange?: (termIdx: number, value: string) => void;
  termHref?: (term: string) => string;
  activeTerm?: number;
  onTermSelect?: (termIdx: number) => void;
  found?: boolean;
  onFoundChange?: (next: boolean) => void;
  style?: React.CSSProperties;
  className?: string;
}) {
  return (
    <article className={`qs-mcard${found ? ' qs-mcard--done' : ''}${className ? ' ' + className : ''}`} style={style}>
      <div className="qs-mcard__head">
        <span className="qs-mcard__id">
          <strong>{pad2(index)}</strong> · {startTime}–{endTime}
        </span>
        <span className="qs-mcard__meta">
          {mood ? <Stamp tone={moodTone}>{mood}</Stamp> : null}
          {clipDurationSeconds ? (
            <span className="qs-mcard__clock">
              <Icon name="clock" size={13} />~{clipDurationSeconds}s clip
            </span>
          ) : null}
        </span>
      </div>
      <p className="qs-mcard__excerpt">{excerpt}</p>
      <div className="qs-mcard__terms">
        {terms.map((term, i) => (
          <SearchChip
            key={i}
            term={term}
            best={i === 0}
            href={termHref ? termHref(term) : undefined}
            onTermChange={onTermChange ? (v) => onTermChange(i, v) : undefined}
            active={i === activeTerm}
            onSelect={onTermSelect ? () => onTermSelect(i) : undefined}
          />
        ))}
      </div>
      <FoundCheckbox checked={found} onChange={onFoundChange} />
      <span className="qs-mcard__stampbox" aria-hidden="true">
        <Icon name="circle-check" size={14} />found
      </span>
    </article>
  );
}

export function ScriptTextarea({
  value,
  onChange,
  placeholder = 'Paste your script. Every word of it.',
  minHeight = 280,
  ariaLabel = 'Your script',
  style,
  className,
}: {
  value: string;
  onChange?: (next: string) => void;
  placeholder?: string;
  minHeight?: number;
  ariaLabel?: string;
  style?: React.CSSProperties;
  className?: string;
}) {
  return (
    <textarea
      className={`qs-scriptta${className ? ' ' + className : ''}`}
      value={value}
      onChange={(e) => onChange && onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      spellCheck={false}
      style={{ minHeight, ...style }}
    />
  );
}
