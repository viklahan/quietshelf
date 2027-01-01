import React from 'react';
import { Button, Icon, ScriptTextarea, Stamp } from '../components/DesignSystem';
import {
  Becoming,
  CopyButton,
  StartOver,
  Tooltip,
  saveLastMap,
  useKeptDraft,
} from '../components/SharedUi';
import * as api from '../api';
import { SAMPLE_MAP, SAMPLE_STORY, SAMPLE_TITLE } from '../sampleStory';
import { buildPins, buildThreads, charId, drawStrings, layoutCork, layoutPins, notePosition, placeLabels } from '../corkboard';
import type { Box, StoryPin } from '../corkboard';
import { cleanCastings, cleanPictures, withoutPictures } from '../safeUrl';
import { freshId, removePerson, savePerson, tidyMap, tiesOf, type Tie } from '../cast';
import { ImaginedOpening, openingText } from '../components/ImaginedOpening';
import { dropDesk, holdDesk, keepDesk, loadDesk, type MapDesk } from '../mapStore';
import { boardPicture } from '../boardPicture';
import { saveBlob } from '../make/saveBlob';
import { readPicture } from '../picture';
import { PIN_ICONS, pinIcon } from '../pinIcons';
import type {
  Character,
  CharacterTexture,
  CorkPosition,
  StoryMapData,
  StoryPromptsData,
} from '../types';

const QS_SM_MIN_WORDS = 10;
const QS_SM_MAX_WORDS = 3000;

const QS_SM_HIDDEN_INPUT: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
  opacity: 0,
};

const QS_IMAGINE_MODES = [
  {
    id: 'seed', label: 'Seed a cast', hint: 'A few characters to start from.',
    tip: 'Invents a small cast, about 2 to 4 people, and how they know each other. Good when you have a mood or a few notes and nobody in them yet.',
  },
  {
    id: 'full', label: 'Imagine it all', hint: 'A complete invented map.',
    tip: 'Invents a whole cast, about 4 to 7 people, with a central figure, how everyone is connected and how each one changes.',
  },
  {
    id: 'prompts', label: 'Ask me questions', hint: 'Questions that open doors — no invented people.',
    tip: 'Invents nobody. You get about 4 to 6 questions, the kind a good editor asks, to help you find the story yourself. You can copy or download them.',
  },
];

function countWordsSm(s: string): number {
  const t = (s || '').trim();
  return t ? t.split(/\s+/).length : 0;
}

function roleTone(role: string): 'ember' | 'oxblood' | 'paper' {
  const r = (role || '').toLowerCase();
  if (/(protagonist|lead|main|hero|heroine|narrator)/.test(r)) return 'ember';
  if (/(antagonist|villain|rival)/.test(r)) return 'oxblood';
  return 'paper';
}

const QS_TEXTURE_LABELS: Array<[keyof CharacterTexture, string]> = [
  ['appearance', 'Appearance'],
  ['clothing', 'Clothing'],
  ['habits', 'Habits'],
  ['routines', 'Routines'],
  ['notable_objects', 'Objects'],
  ['associated_places', 'Places'],
];

function Importance({ n }: { n?: number }) {
  const v = Math.max(1, Math.min(5, n || 3));
  return (
    <span className="qs-imp" aria-label={`importance ${v} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`qs-imp__dot${i <= v ? ' qs-imp__dot--on' : ''}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

const QS_CORK_W = 1200;
const QS_CORK_H = 680;
const QS_CARD_W = 190;
// Tallest card (name, role, two lines of texture) — used to keep cards apart.
const QS_CARD_H = 130;
const QS_BOARD: Box = { w: QS_CORK_W, h: QS_CORK_H };
const QS_CARD: Box = { w: QS_CARD_W, h: QS_CARD_H };
// Label pill width estimate: 10px type, ~6px per character, plus padding.
function pillWidth(label: string): number {
  return label.length * 6 + 18;
}
// Thread note box; the height is a ceiling for two short notes.
const QS_NOTE: Box = { w: 260, h: 120 };

function qsRelStroke(label: string): string {
  const t = (label || '').toLowerCase();
  if (/(rival|enem|antagon|conflict|betray|oppos)/.test(t)) return '#7e2b23';
  if (/(love|romance|spouse|partner|married|crush)/.test(t)) return '#d9a458';
  if (/(family|father|mother|parent|sibling|brother|sister|son|daughter|cousin|grand)/.test(t)) {
    return '#c5893b';
  }
  return '#a89b82';
}

const QS_PIN: Box = { w: 142, h: 60 };

/** Positions hold cards and pins; strings and labels only care about cards. */
function onlyCast(cast: Character[], positions: Record<string, CorkPosition>): Record<string, CorkPosition> {
  const out: Record<string, CorkPosition> = {};
  cast.forEach((c, i) => {
    const id = charId(c, i);
    if (positions[id]) out[id] = positions[id];
  });
  return out;
}

function CorkBoard({
  cast,
  pins,
  positions,
  onChange,
  onCommit,
  selectedId,
  onSelect,
}: {
  cast: Character[];
  pins: StoryPin[];
  positions: Record<string, CorkPosition>;
  onChange: (next: Record<string, CorkPosition>) => void;
  onCommit: () => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const canvasRef = React.useRef<HTMLDivElement | null>(null);
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const dragRef = React.useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const threads = React.useMemo(() => buildThreads(cast), [cast]);
  const [scale, setScale] = React.useState(1);
  const [openThread, setOpenThread] = React.useState<string | null>(null);
  const names: Record<string, string> = {};
  cast.forEach((c, i) => (names[charId(c, i)] = c.name));

  const drawn = React.useMemo(
    () => drawStrings(threads, onlyCast(cast, positions), QS_CARD, pillWidth),
    [cast, threads, positions]
  );
  const labelAt = React.useMemo(
    () =>
      placeLabels(
        drawn.map((x) => x.mid),
        24,
        drawn.map((x) => (x.t.label ? pillWidth(x.t.label) : 0))
      ),
    [drawn]
  );
  const openIdx = drawn.findIndex((x) => x.t.key === openThread);
  const openNote =
    openIdx >= 0 ? { t: drawn[openIdx].t, at: notePosition(labelAt[openIdx], QS_NOTE, QS_BOARD) } : null;

  React.useEffect(() => {
    function fit() {
      if (!frameRef.current) return;
      const w = frameRef.current.clientWidth;
      setScale(Math.min(1, w / QS_CORK_W));
    }
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const pinned = new Set(pins.map((x) => x.id));

  function down(id: string, e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const p = positions[id] || { x: 0, y: 0 };
    dragRef.current = {
      id,
      dx: (e.clientX - rect.left) / scale - p.x,
      dy: (e.clientY - rect.top) / scale - p.y,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function move(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const size = pinned.has(d.id) ? QS_PIN : QS_CARD;
    const x = Math.round(
      Math.max(4, Math.min(QS_CORK_W - size.w - 4, (e.clientX - rect.left) / scale - d.dx))
    );
    const y = Math.round(
      Math.max(10, Math.min(QS_CORK_H - size.h - 4, (e.clientY - rect.top) / scale - d.dy))
    );
    const cur = positions[d.id];
    if (!d.moved && cur && Math.abs(x - cur.x) < 4 && Math.abs(y - cur.y) < 4) return;
    d.moved = true;
    onChange({ ...positions, [d.id]: { x, y } });
  }

  function up() {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.moved) onCommit();
    else {
      const pin = pins.find((x) => x.id === d.id);
      onSelect(pin ? pin.owners[0] : d.id);
    }
  }

  return (
    <div className="qs-cork" ref={frameRef} style={{ height: `${Math.round(QS_CORK_H * scale)}px` }}>
      <div
        ref={canvasRef}
        className="qs-cork__canvas"
        style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpenThread(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpenThread(null);
        }}
      >
        <svg className="qs-cork__svg">
          {pins.map((x) =>
            x.owners.map((o) => {
              const at = positions[x.id];
              const to = positions[o];
              return at && to ? (
                <line
                  key={`${x.id}|${o}`}
                  className="qs-pintie"
                  x1={at.x + QS_PIN.w / 2}
                  y1={at.y + QS_PIN.h / 2}
                  x2={to.x + QS_CARD.w / 2}
                  y2={to.y + QS_CARD.h / 2}
                />
              ) : null;
            })
          )}
          {drawn.map(({ t, d }) => {
            const col = qsRelStroke(t.type);
            const open = openThread === t.key;
            const toggle = () => setOpenThread(open ? null : t.key);
            return (
              <g key={t.key} className={`qs-thread${open ? ' qs-thread--open' : ''}`}>
                <path d={d} fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth="3" strokeLinecap="round" transform="translate(1,2)" />
                <path d={d} fill="none" stroke={col} strokeWidth={open ? 3 : 2} strokeLinecap="round" />
                <path
                  d={d}
                  className="qs-thread__hit"
                  fill="none"
                  stroke="transparent"
                  strokeWidth="14"
                  role="button"
                  tabIndex={0}
                  aria-expanded={open}
                  aria-label={`${names[t.a]} and ${names[t.b]}${t.label ? `: ${t.label}` : ''}`}
                  onClick={toggle}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggle();
                    }
                  }}
                />
              </g>
            );
          })}
        </svg>
        {cast.map((c, i) => {
          const id = charId(c, i);
          const p = positions[id];
          if (!p) return null;
          const tex = c.texture || {};
          const texLine = QS_TEXTURE_LABELS.map(([k]) => tex[k]).find(Boolean);
          return (
            <div
              key={id}
              className={`qs-pincard${c.image ? ' qs-pincard--face' : ''}${selectedId === id ? ' qs-pincard--sel' : ''}`}
              style={{ left: `${p.x}px`, top: `${p.y}px` }}
              onPointerDown={(e) => down(id, e)}
              onPointerMove={move}
              onPointerUp={up}
              role="button"
              tabIndex={0}
              aria-label={`${c.name}, ${c.role || 'supporting'}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(id);
                }
              }}
            >
              <span className="qs-pincard__pin" aria-hidden="true" />
              <div className="qs-pincard__top">
                {c.image ? <img className="qs-pincard__face" src={c.image} alt="" draggable={false} /> : null}
                <div className="qs-pincard__who">
                  <h4 className="qs-pincard__name">{c.name}</h4>
                  <div className="qs-pincard__meta">
                    <Stamp tone={roleTone(c.role)}>{c.role || 'supporting'}</Stamp>
                    <Importance n={c.importance} />
                  </div>
                </div>
              </div>
              {texLine ? <p className="qs-pincard__tex">{texLine}</p> : null}
            </div>
          );
        })}
        {pins.map((x) => {
          const p = positions[x.id];
          if (!p) return null;
          return (
            <div
              key={x.id}
              className={`qs-storypin qs-storypin--${x.kind}`}
              style={{ left: `${p.x}px`, top: `${p.y}px`, width: `${QS_PIN.w}px`, height: `${QS_PIN.h}px` }}
              title={`${x.kind === 'place' ? 'Place' : 'Object'}: ${x.text}`}
              role="button"
              tabIndex={0}
              aria-label={`${x.kind === 'place' ? 'Place' : 'Object'}: ${x.text}, ${x.owners.map((o) => names[o]).join(' and ')}`}
              onPointerDown={(e) => down(x.id, e)}
              onPointerMove={move}
              onPointerUp={up}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(x.owners[0]);
                }
              }}
            >
              <svg
                className="qs-storypin__icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
                dangerouslySetInnerHTML={{ __html: PIN_ICONS[pinIcon(x.kind, x.text)] }}
              />
              <span className="qs-storypin__text">{x.text}</span>
            </div>
          );
        })}
        {/* Labels and the open note sit above the cards so nothing hides them. */}
        <div className="qs-cork__overlay">
          {drawn.map(({ t }, i) =>
            t.label ? (
              <span
                key={t.key}
                className="qs-corklabel qs-corklabel--float"
                style={{ left: `${labelAt[i].x}px`, top: `${labelAt[i].y}px`, borderColor: qsRelStroke(t.type) }}
              >
                {t.label}
              </span>
            ) : null
          )}
          {openNote ? (
            <div
              className="qs-threadnote"
              role="note"
              style={{ left: `${openNote.at.x}px`, top: `${openNote.at.y}px`, width: `${QS_NOTE.w}px` }}
            >
              {openNote.t.sides.map((sd, k) => (
                <p key={k}>
                  <b>{names[sd.from]}:</b> {sd.note || sd.label || sd.type}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Edit a character, or add, change or remove their picture. The file never leaves the browser. */
function PictureControl({ ch, onPicture, onEdit }: { ch: Character; onPicture: (image: string | undefined) => void; onEdit?: () => void }) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [problem, setProblem] = React.useState('');

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setProblem('');
    try {
      onPicture(await readPicture(f));
    } catch {
      setProblem('I couldn’t open that picture. Try a JPG, PNG or WebP.');
    }
  }

  return (
    <div className="qs-char__picrow">
      <input ref={inputRef} type="file" accept="image/*" onChange={pick} style={QS_SM_HIDDEN_INPUT} tabIndex={-1} aria-hidden="true" />
      {onEdit ? (
        <button type="button" className="qs-payoff__again" aria-label={`Edit ${ch.name}`} onClick={onEdit}>
          Edit
        </button>
      ) : null}
      <button
        type="button"
        className="qs-payoff__again"
        aria-label={`${ch.image ? 'Change' : 'Add'} picture for ${ch.name}`}
        onClick={() => inputRef.current?.click()}
      >
        {ch.image ? 'Change picture' : 'Add picture'}
      </button>
      {ch.image ? (
        <button
          type="button"
          className="qs-payoff__again"
          aria-label={`Remove picture for ${ch.name}`}
          onClick={() => {
            setProblem('');
            onPicture(undefined);
          }}
        >
          Remove picture
        </button>
      ) : null}
      {problem ? <span role="alert">{problem}</span> : null}
    </div>
  );
}

function CharacterCard({
  ch,
  names,
  imagined,
  onPicture,
  onEdit,
}: {
  ch: Character;
  names: Record<string, string>;
  imagined: boolean;
  onPicture?: (image: string | undefined) => void;
  onEdit?: () => void;
}) {
  const texture = ch.texture || {};
  const textureRows = QS_TEXTURE_LABELS.filter(([k]) => texture[k]);
  const rels = ch.relationships || [];
  return (
    <section className={`qs-char${imagined ? ' qs-char--imagined' : ''}`}>
      {ch.image ? <img className="qs-char__face" src={ch.image} alt={`Picture of ${ch.name}`} /> : null}
      <div className="qs-char__head">
        <h3 className="qs-char__name">{ch.name}</h3>
        <span className="qs-char__meta">
          {ch.added ? <Stamp tone="paper">Added by you</Stamp> : imagined ? <Stamp tone="ember">Imagined</Stamp> : null}
          <Stamp tone={roleTone(ch.role)}>{ch.role || 'supporting'}</Stamp>
          <Importance n={ch.importance} />
        </span>
      </div>
      {ch.personality ? <p className="qs-char__personality">{ch.personality}</p> : null}
      {ch.arc ? (
        <p className="qs-char__arc">
          <Icon name="arrow-right" size={13} className="qs-char__arcico" />
          {ch.arc}
        </p>
      ) : null}
      {textureRows.length ? (
        <dl className="qs-char__texture">
          {textureRows.map(([k, label]) => (
            <div className="qs-char__trow" key={k}>
              <dt>{label}</dt>
              <dd>{texture[k]}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {rels.length ? (
        <ul className="qs-char__rels">
          {rels.map((r, i) => (
            <li className="qs-rel" key={i}>
              <span className="qs-rel__who">{names[r.with] || r.with}</span>
              <span className="qs-rel__type">{r.type || 'other'}</span>
              {r.note ? <span className="qs-rel__note">{r.note}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {onPicture ? <PictureControl ch={ch} onPicture={onPicture} onEdit={onEdit} /> : null}
    </section>
  );
}

function ImagineDoor({
  prominent,
  busy,
  onImagine,
}: {
  prominent?: boolean;
  busy: boolean;
  onImagine: (mode: string, nudge: string) => void;
}) {
  const [open, setOpen] = React.useState(!!prominent);
  const [mode, setMode] = React.useState('seed');
  const [nudge, setNudge] = React.useState('');

  if (!open) {
    return (
      <div className="qs-actionrow qs-actionrow--center">
        <button type="button" className="qs-payoff__again" onClick={() => setOpen(true)}>
          <Icon name="sparkles" size={13} />
          Open the Imagine door
        </button>
        <Tooltip label="About the Imagine door" text="For when you’re stuck. Ask the AI to make up characters, or ask you questions, starting from your story. You get people on the corkboard, stamped Imagined, and then you can ask for an opening scene with them. Nothing is made until you press Imagine." />
      </div>
    );
  }

  const chosen = QS_IMAGINE_MODES.find((m) => m.id === mode) || QS_IMAGINE_MODES[0];
  return (
    <section className="qs-imagine">
      <div className="qs-imagine__head">
        <Icon name="sparkles" size={16} className="qs-imagine__ico" />
        <span className="qs-imagine__title">The Imagine door</span>
        <Stamp tone="ember">Invents on request</Stamp>
      </div>
      <p className="qs-imagine__line">
        Ask, and I’ll dream something up from your material. Everything that comes through this door
        is stamped as imagined — never passed off as found on the page.
      </p>
      <div className="qs-pills">
        {QS_IMAGINE_MODES.map((m) => (
          <span key={m.id} className="qs-imagine__mode">
            <button
              type="button"
              className={`qs-pill${mode === m.id ? ' qs-pill--on' : ''}`}
              onClick={() => setMode(m.id)}
              aria-pressed={mode === m.id}
            >
              {m.label}
            </button>
            <Tooltip label={`About ${m.label}`} text={m.tip} />
          </span>
        ))}
      </div>
      <p className="qs-quiethint" style={{ marginTop: 'var(--space-3)' }}>
        {chosen.hint}
      </p>
      <div className="qs-imagine__nudge">
        <input
          className="qs-input"
          value={nudge}
          onChange={(e) => setNudge(e.target.value)}
          placeholder="A nudge, if you like — a genre, a mood, a premise…"
          aria-label="Nudge for the imagine engine"
        />
        <Tooltip label="About the nudge" text="Steers what comes back, for example “a ghost story” or “two sisters who don’t speak”. Leave it empty to go by your story alone." />
      </div>
      <div className="qs-actionrow">
        <Button size="lg" icon="sparkles" onClick={() => onImagine(mode, nudge)} disabled={busy}>
          {busy ? 'Imagining…' : 'Imagine'}
        </Button>
      </div>
    </section>
  );
}

function EditCharacterPanel({
  ch,
  id,
  cast,
  onSave,
  onCancel,
  onRemove,
}: {
  ch: Character;
  id: string;
  cast: Character[];
  onSave: (patch: Partial<Character>, ties: Tie[]) => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [name, setName] = React.useState(ch.name || '');
  const [role, setRole] = React.useState(ch.role || '');
  const [importance, setImportance] = React.useState(Math.max(1, Math.min(5, ch.importance || 3)));
  const [personality, setPersonality] = React.useState(ch.personality || '');
  const [arc, setArc] = React.useState(ch.arc || '');
  const [texture, setTexture] = React.useState<CharacterTexture>(() => ({ ...(ch.texture || {}) }));
  const [ties, setTies] = React.useState<Array<Tie & { fresh?: boolean }>>(() => tiesOf(cast, id));
  const [removing, setRemoving] = React.useState(false);
  const everyone = cast.map((c, i) => ({ id: charId(c, i), name: c.name }));
  const others = everyone.filter((o) => o.id !== id);
  const nameOf = (who: string) => everyone.find((o) => o.id === who)?.name || who;
  const setTie = (at: number, patch: Partial<Tie>) => setTies((all) => all.map((t, j) => (j === at ? { ...t, ...patch } : t)));

  function save() {
    const cleanTex: CharacterTexture = {};
    (Object.keys(texture) as Array<keyof CharacterTexture>).forEach((k) => {
      const v = (texture[k] || '').trim();
      if (v) cleanTex[k] = v;
    });
    onSave(
      {
      name: name.trim() || ch.name,
      role: role.trim() || ch.role,
      importance,
      personality: personality.trim(),
      arc: arc.trim(),
      texture: cleanTex,
      },
      ties
    );
  }

  const labelStyle: React.CSSProperties = {
    display: 'block',
    margin: '0 0 4px',
    fontSize: 'var(--fs-small)',
    color: 'var(--text-faint)',
  };
  const rowStyle: React.CSSProperties = { marginTop: 'var(--space-4)' };

  return (
    <section className="qs-char" style={{ marginTop: 'var(--space-6)' }}>
      <div className="qs-char__head">
        <h3 className="qs-char__name">{ch.name ? 'Editing' : 'Someone new'}</h3>
        <span className="qs-char__meta">
          <Stamp tone="paper">yours to change</Stamp>
        </span>
      </div>

      <div style={rowStyle}>
        <label style={labelStyle} htmlFor="qs-edit-name">
          Name
        </label>
        <input
          id="qs-edit-name"
          className="qs-input"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div style={rowStyle}>
        <label style={labelStyle} htmlFor="qs-edit-role">
          Role
        </label>
        <input
          id="qs-edit-role"
          className="qs-input"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder="protagonist, rival, mentor…"
        />
      </div>

      <div style={rowStyle}>
        <span style={labelStyle}>Importance</span>
        <div className="qs-pills">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={`qs-pill${importance === n ? ' qs-pill--on' : ''}`}
              onClick={() => setImportance(n)}
              aria-pressed={importance === n}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div style={rowStyle}>
        <label style={labelStyle} htmlFor="qs-edit-personality">
          Personality
        </label>
        <textarea
          id="qs-edit-personality"
          className="qs-input"
          style={{ minHeight: '72px', resize: 'vertical' }}
          value={personality}
          onChange={(e) => setPersonality(e.target.value)}
        />
      </div>

      <div style={rowStyle}>
        <label style={labelStyle} htmlFor="qs-edit-arc">
          Arc
        </label>
        <textarea
          id="qs-edit-arc"
          className="qs-input"
          style={{ minHeight: '56px', resize: 'vertical' }}
          value={arc}
          onChange={(e) => setArc(e.target.value)}
        />
      </div>

      {QS_TEXTURE_LABELS.map(([k, label]) => (
        <div style={rowStyle} key={k}>
          <label style={labelStyle} htmlFor={`qs-edit-tex-${k}`}>
            {label}
          </label>
          <input
            id={`qs-edit-tex-${k}`}
            className="qs-input"
            value={texture[k] || ''}
            onChange={(e) => setTexture((t) => ({ ...t, [k]: e.target.value }))}
          />
        </div>
      ))}

      <div style={rowStyle}>
        <span style={labelStyle}>
          Relationships{' '}
          <Tooltip text="Each one is a string on the corkboard. When two people describe it differently, the board shows the more important person’s words, cut short to fit. Removing one here removes the string for both." />
        </span>
        {ties.map((t, i) => (
          <div className="qs-tie" key={i}>
            {t.fresh ? (
              <select
                className="qs-input"
                aria-label="Who"
                value={t.with}
                onChange={(e) => setTie(i, { with: e.target.value })}
              >
                <option value="">Who?</option>
                {others.filter((o) => o.id === t.with || !ties.some((x) => x.with === o.id)).map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            ) : (
              <b className="qs-tie__who">{nameOf(t.with)}</b>
            )}
            <input
              className="qs-input"
              value={t.what}
              aria-label={`What ${nameOf(t.with) || 'they'} is to ${name || 'this person'}`}
              placeholder="father, rival, old friend…"
              onChange={(e) => setTie(i, { what: e.target.value })}
            />
            <button type="button" className="qs-payoff__again" aria-label={`Remove relationship with ${nameOf(t.with) || 'nobody yet'}`} onClick={() => setTies((all) => all.filter((_, j) => j !== i))}>
              Remove
            </button>
            <input
              className="qs-input qs-tie__note"
              value={t.note}
              aria-label={`Note about ${nameOf(t.with) || 'them'}`}
              placeholder="What is between them"
              onChange={(e) => setTie(i, { note: e.target.value })}
            />
            {t.theirs ? <span className="qs-quiethint qs-tie__note">{nameOf(t.with)}’s side: {t.theirs}</span> : null}
          </div>
        ))}
        {others.some((o) => !ties.some((t) => t.with === o.id)) ? (
          <button type="button" className="qs-payoff__again" onClick={() => setTies((all) => [...all, { with: '', what: '', note: '', fresh: true }])}>
            Add a relationship
          </button>
        ) : null}
      </div>

      <div className="qs-actionrow">
        <Button size="lg" icon="feather" onClick={save} disabled={!name.trim() && !ch.name}>
          Save changes
        </Button>
        <button type="button" className="qs-payoff__again" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {onRemove ? (
        <div className="qs-actionrow">
          {removing ? (
            <>
              <span>Remove {ch.name} and every string to them?</span>
              <button type="button" className="qs-payoff__again" onClick={onRemove}>Yes, remove</button>
              <button type="button" className="qs-payoff__again" onClick={() => setRemoving(false)}>Keep</button>
            </>
          ) : (
            <button type="button" className="qs-payoff__again" onClick={() => setRemoving(true)}>Remove from the map</button>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Asks before anything that would throw the writer's map away. */
function AskFirst({ ask, onNo }: { ask: { say: string; yes: string; go: () => void }; onNo: () => void }) {
  return (
    <div className="qs-actionrow qs-actionrow--center" role="group" aria-label={ask.say}>
      <span>{ask.say}</span>
      <button type="button" className="qs-payoff__again" autoFocus onClick={ask.go}>{ask.yes}</button>
      <button type="button" className="qs-payoff__again" onClick={onNo}>Keep it</button>
    </div>
  );
}

/** 2026-12-31, by the writer's own clock. */
function today(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

function questionText(p: StoryPromptsData): string {
  return ['Imagined questions', ...(p.prompts || []).map((q, i) => `${i + 1}. ${q.question}${q.angle ? `\n   ${q.angle}` : ''}`)].join('\n\n');
}

export function StoryMapPage() {
  const [phase, setPhase] = React.useState<'compose' | 'becoming' | 'map' | 'prompts'>('compose');
  const [text, setText] = useKeptDraft('qs.draft.storymap');
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState('');
  const [sample, setSample] = React.useState(false); // the sample is on show, not the writer's own story
  const [ownMap, setOwnMap] = React.useState<StoryMapData | null>(null); // the writer's map, set aside while the sample is up
  const [map, setMap] = React.useState<StoryMapData | null>(null);
  const [foundMap, setFoundMap] = React.useState<StoryMapData | null>(null);
  const [prompts, setPrompts] = React.useState<StoryPromptsData | null>(null);
  const [scanNames, setScanNames] = React.useState<string[]>([]);
  const [imagining, setImagining] = React.useState(false);
  const [writing, setWriting] = React.useState(false);
  const [openingError, setOpeningError] = React.useState('');
  const [lastImagine, setLastImagine] = React.useState<{ mode: string; nudge: string } | null>(null);
  const [view, setView] = React.useState<'board' | 'list'>('board');
  // On a phone the whole board shrinks to fit; small notes would only be clutter.
  const [showPins, setShowPins] = React.useState(() => window.innerWidth >= 700);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [editingChar, setEditingChar] = React.useState(false);
  const [ready, setReady] = React.useState(false); // the map left open last time has been looked for
  const [unkept, setUnkept] = React.useState(false);
  const [ask, setAsk] = React.useState<{ say: string; yes: string; go: () => void } | null>(null);
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const mapFileRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!selectedId) return;
    const el = document.querySelector<HTMLButtonElement>('.qs-smdrawer__x');
    if (el) el.focus();
  }, [selectedId]);

  // An open question belongs to the view it was asked in.
  React.useEffect(() => setAsk(null), [phase, view]);

  React.useEffect(() => {
    let on = true;
    void loadDesk().then((d) => {
      if (!on) return;
      if (d) {
        setMap(d.map);
        setFoundMap(d.foundMap);
        setOwnMap(d.ownMap);
        setSample(d.sample);
        setPrompts(d.prompts);
        setLastImagine(d.lastImagine);
        setPhase(d.phase);
      }
      setReady(true);
    });
    return () => {
      on = false;
    };
  }, []);

  // Kept as it changes. While a map is being made, the one before it stays kept.
  React.useEffect(() => {
    if (!ready || phase === 'becoming') return undefined;
    const open = phase === 'map' ? !!map?.characters?.length : phase === 'prompts' && !!prompts;
    if (!open) return undefined;
    holdDesk({ phase: phase as MapDesk['phase'], map, foundMap, ownMap, sample, prompts, lastImagine });
    const id = window.setTimeout(() => {
      keepDesk().then(() => setUnkept(false), () => setUnkept(true));
    }, 400);
    return () => window.clearTimeout(id);
  }, [ready, phase, map, foundMap, ownMap, sample, prompts, lastImagine]);

  // Leaving inside that moment: write it now.
  React.useEffect(() => {
    const now = () => void keepDesk().catch(() => undefined);
    window.addEventListener('pagehide', now);
    return () => {
      window.removeEventListener('pagehide', now);
      now();
    };
  }, []);

  const words = countWordsSm(text);

  // Blurb and Promote read the last map kept: the sample must never become it.
  function keepMap(m: StoryMapData) {
    if (!sample) saveLastMap(m);
  }

  async function showSample() {
    setError('');
    setOwnMap(sample ? ownMap : map && map.fabricated ? foundMap : map); // `map` holds dragged cards
    setSelectedId(null);
    setEditingChar(false);
    setSample(true);
    setScanNames(SAMPLE_MAP.characters.map((c) => c.name.split(' ')[0]));
    setPhase('becoming');
    await api.calmDelay(1200);
    setMap(SAMPLE_MAP);
    setFoundMap(SAMPLE_MAP);
    setLastImagine(null);
    setView('board');
    setPhase('map');
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!['docx', 'rtf', 'txt'].includes(ext)) {
      setError('I can only read Word (.docx), RTF, or text files for now. Try one of those?');
      return;
    }
    setError('');
    setFile(f);
  }

  function clearFile() {
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function mapStory() {
    if (!file && words < QS_SM_MIN_WORDS) {
      setError('Need a bit more text to map — paste a few sentences of story, or bring the file.');
      return;
    }
    if (!file && words > QS_SM_MAX_WORDS) {
      setError(
        `Story Map v1 maps up to ${QS_SM_MAX_WORDS.toLocaleString()} words — try a chapter or excerpt.`
      );
      return;
    }
    setError('');
    setScanNames([]);
    setPhase('becoming');
    api
      .storymapScan({ text, file })
      .then((s) => setScanNames((s.characters || []).slice(0, 6)))
      .catch(() => {});
    try {
      const [result] = await Promise.all([
        api.storymapMap({ text, file }),
        api.calmDelay(1200),
      ]);
      setMap(result);
      setFoundMap(result);
      setLastImagine(null);
      if ((result.characters || []).length) keepMap(result);
      setPhase('map');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      setPhase('compose');
    }
  }

  async function imagine(mode: string, nudge: string, reroll: boolean) {
    const existing =
      foundMap && foundMap.story_detected ? foundMap.characters.map((c) => c.name) : [];
    setImagining(true);
    setError('');
    try {
      // A reload drops the file, and a loaded map never had a story here: go by the map itself.
      const words = text.trim() || file ? text : foundMap || map ? notionText((foundMap || map)!) : '';
      const result = await api.storymapImagine({ text: sample ? SAMPLE_STORY : words, file: sample ? null : file, mode, nudge, existing, reroll });
      setLastImagine({ mode, nudge });
      if (mode === 'prompts') {
        setPrompts(result as StoryPromptsData);
        setPhase('prompts');
      } else {
        const mapped: StoryMapData = { ...(result as StoryMapData), ...(nudge.trim() ? { nudge: nudge.trim() } : {}) };
        setOpeningError('');
        setSelectedId(null);
        setEditingChar(false);
        setMap(mapped);
        if ((mapped.characters || []).length) keepMap(mapped);
        setPhase('map');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t imagine a story this time. Try again.');
    } finally {
      setImagining(false);
    }
  }

  function backToOwnMap() {
    setSample(false);
    setSelectedId(null);
    setEditingChar(false);
    setLastImagine(null);
    setMap(ownMap);
    setFoundMap(ownMap);
    setOwnMap(null);
    setPhase('map');
  }

  function reset() {
    setAsk(null);
    setUnkept(false);
    void dropDesk().catch(() => undefined);
    setOwnMap(null);
    setSample(false);
    setPhase('compose');
    setMap(null);
    setFoundMap(null);
    setPrompts(null);
    setScanNames([]);
    setLastImagine(null);
    setSelectedId(null);
    setEditingChar(false);
    setError('');
  }

  /** Everything off the page, the pasted story too. Names what would go, so nobody is surprised. */
  const going = [
    sample ? 'the sample' : '',
    ownMap || (!sample && map) ? 'your map' : '',
    prompts && phase === 'prompts' ? 'these questions' : '',
    text || file ? 'your story' : '',
  ].filter(Boolean);
  const startOver = (
    <StartOver
      text={`Clear ${going.join(' and ')}?${!sample && map && phase === 'map' ? ' Save map keeps a copy.' : ''}`}
      disabled={!going.length || imagining}
      onYes={() => {
        reset();
        setText('');
        clearFile();
      }}
    />
  );

  /** Their own map is on screen or set aside: starting again would lose it. */
  function askReset() {
    if (sample && !ownMap) reset();
    else setAsk({ say: 'This clears your map, with its edits and pictures. Save map keeps a copy.', yes: 'Yes, clear it', go: reset });
  }

  async function writeOpening() {
    if (!map) return;
    const asked = map.characters;
    setWriting(true);
    setOpeningError('');
    try {
      const opening = await api.storymapOpening({ story_map: withoutPictures(map), nudge: map.nudge || '', reroll: !!map.opening });
      // The writer may have moved a card, edited someone or left this cast while it was written.
      setMap((now) => {
        if (!now || !now.fabricated || !now.characters.some((c) => asked.some((a) => a.id === c.id && a.name === c.name))) return now;
        const next = { ...now, opening: { ...opening, ...(now.characters === asked ? {} : { older: true }) } };
        keepMap(next);
        return next;
      });
    } catch (err) {
      setOpeningError(err instanceof Error ? err.message : 'Couldn’t write an opening this time. Try again.');
    } finally {
      setWriting(false);
    }
  }

  /** An imagined map the writer has worked on is only replaced if they say so. */
  function askReplace(go: () => void) {
    const worked = !!map && (map.edited || !!map.opening || map.characters.some((c) => c.image));
    const then = () => {
      setAsk(null);
      go();
    };
    if (worked) setAsk({ say: map?.opening ? 'This replaces the cast and its opening. Save map keeps a copy.' : 'You’ve changed this cast. This replaces it.', yes: 'Yes, replace it', go: then });
    else then();
  }

  async function saveBoard() {
    const board = document.querySelector<HTMLElement>('.qs-cork__canvas');
    if (!board || !map) return;
    setError('');
    try {
      const note = map.fabricated ? 'Imagined on request' : sample ? `Sample story: ${SAMPLE_TITLE}` : '';
      saveBlob(`corkboard-${today()}.png`, await boardPicture(board, note));
    } catch {
      setError('This browser couldn’t make the picture. Save map still works.');
    }
  }

  async function downloadMap(m: StoryMapData) {
    // The sample's pictures are this site's own files: put them in, as the page promises.
    const characters = await Promise.all(
      m.characters.map(async (c) => {
        if (!c.image?.startsWith('/')) return c;
        try {
          const blob = await (await fetch(c.image)).blob();
          return { ...c, image: await readPicture(new File([blob], 'cast', { type: blob.type })) };
        } catch {
          return c;
        }
      })
    );
    let out: StoryMapData = { ...m, characters };
    try {
      const castings = JSON.parse(localStorage.getItem('qs.promote.castings') || 'null') as
        | Record<string, { url: string }>
        | null;
      const mine = Object.entries(castings || {}).filter(([name]) => m.characters.some((c) => c.name === name));
      if (mine.length) out = { ...out, castings: Object.fromEntries(mine) };
    } catch {
      /* ignore */
    }
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `story-map-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  }

  function onPickMap(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    if (mapFileRef.current) mapFileRef.current.value = '';
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = tidyMap(JSON.parse(String(reader.result || '')));
        if (!raw) {
          setError('That file doesn’t look like a saved story map. Save one from this tab first.');
          return;
        }
        const m = cleanPictures(raw);
        setError('');
        setMap(m);
        if (!m.fabricated && m.story_detected) setFoundMap(m);
        keepMap(m);
        if (m.castings && typeof m.castings === 'object' && !Array.isArray(m.castings)) {
          try {
            localStorage.setItem('qs.promote.castings', JSON.stringify({ ...cleanCastings(JSON.parse(localStorage.getItem('qs.promote.castings') || '{}')), ...cleanCastings(m.castings) }));
          } catch {
            /* ignore */
          }
        }
        setPhase('map');
      } catch {
        setError('That file doesn’t look like a saved story map. Save one from this tab first.');
      }
    };
    reader.readAsText(f);
  }

  function notionText(m: StoryMapData): string {
    const names: Record<string, string> = {};
    m.characters.forEach((c) => {
      names[c.id] = c.name;
    });
    const header = m.fabricated
      ? '> Imagined on request — invented, not found in the text.\n\n'
      : '';
    return (
      header +
      (m.opening ? `${openingText(m.opening)}\n\n` : '') +
      m.characters
        .map((c) => {
          const lines = [
            `## ${c.name} · ${c.role || 'supporting'} · ${'●'.repeat(
              Math.max(1, Math.min(5, c.importance || 3))
            )}`,
          ];
          if (c.personality) lines.push(c.personality);
          if (c.arc) lines.push(`Arc: ${c.arc}`);
          const t = c.texture || {};
          QS_TEXTURE_LABELS.forEach(([k, label]) => {
            if (t[k]) lines.push(`${label}: ${t[k]}`);
          });
          (c.relationships || []).forEach((r) => {
            lines.push(`— ${names[r.with] || r.with} (${r.type || 'other'})${r.note ? ': ' + r.note : ''}`);
          });
          return lines.join('\n');
        })
        .join('\n\n')
    );
  }

  // Board layout runs a force pass (and a grid scan on crowded boards), so it
  // is computed once per map or drag, not on every render of the page.
  const mapCast = map ? map.characters : undefined;
  const mapPositions = map ? map.positions : undefined;
  const boardPositions = React.useMemo(() => {
    const c = mapCast || [];
    return layoutCork(c, buildThreads(c), QS_BOARD, QS_CARD, mapPositions);
  }, [mapCast, mapPositions]);
  const allPins = React.useMemo(() => buildPins(mapCast || []), [mapCast]);
  const draggingRef = React.useRef(false); // mid-drag, no pin may appear in a gap that just opened
  const pinPositions = React.useMemo(() => {
    if (!showPins) return {};
    const strings = drawStrings(buildThreads(mapCast || []), boardPositions, QS_CARD, pillWidth);
    const pins = draggingRef.current ? allPins.filter((x) => mapPositions && mapPositions[x.id]) : allPins;
    return layoutPins(pins, boardPositions, strings, pillWidth, QS_BOARD, QS_CARD, QS_PIN, mapPositions);
  }, [showPins, allPins, mapCast, boardPositions, mapPositions]);
  const pinsShown = allPins.filter((x) => pinPositions[x.id]);

  if (!ready) return <div className="qs-page qs-page--narrow" aria-busy="true" />;

  if (phase === 'becoming') {
    const lines = scanNames.length
      ? [
          `Found ${scanNames.slice(0, 3).join(', ')}…`,
          'Following how they connect…',
          'Reading only what’s on the page…',
        ]
      : [
          'Reading your story…',
          'Listening for who’s there…',
          'Reading only what’s on the page…',
        ];
    return (
      <div className="qs-page qs-page--narrow">
        <Becoming lines={lines} sub="Mapping your story." duration={3600} />
      </div>
    );
  }

  if (phase === 'prompts' && prompts) {
    return (
      <div className="qs-page qs-page--narrow">
        <div className="qs-pagetop">
          <p className="qs-lead">Questions, not answers — each one opens a door.</p>
          {startOver}
        </div>
        {prompts.note ? (
          <p className="qs-quiethint" style={{ marginBottom: 'var(--space-6)' }}>
            {prompts.note}
          </p>
        ) : null}
        <div className="qs-results">
          {(prompts.prompts || []).map((p, i) => (
            <section className="qs-rcard" key={i} style={{ animationDelay: `${i * 60}ms` }}>
              <div className="qs-rcard__head">
                <span className="qs-rcard__label">{String(i + 1).padStart(2, '0')}</span>
                <Stamp tone="ember">Imagined</Stamp>
              </div>
              <p className="qs-prompt__q">{p.question}</p>
              {p.angle ? <p className="qs-prompt__angle">{p.angle}</p> : null}
            </section>
          ))}
        </div>
        {error ? (
          <p className="qs-note">
            <Icon name="circle-alert" size={16} />
            {error}
          </p>
        ) : null}
        <div className="qs-actionrow qs-actionrow--center">
          <CopyButton text={questionText(prompts)} label="Copy the questions" />
          <button type="button" className="qs-copy" onClick={() => saveBlob('story-questions.txt', new Blob([questionText(prompts)], { type: 'text/plain' }))}>
            <Icon name="download" size={13} />
            Download
          </button>
        </div>
        <div className="qs-actionrow qs-actionrow--center">
          <button
            type="button"
            className="qs-payoff__again"
            disabled={imagining}
            onClick={() => imagine('prompts', (lastImagine && lastImagine.nudge) || '', true)}
          >
            <Icon name="rotate-ccw" size={13} />
            {imagining ? 'Imagining…' : 'Different questions'}
          </button>
          {foundMap ? (
            <button
              type="button"
              className="qs-payoff__again"
              onClick={() => {
                setMap(foundMap);
                setPhase('map');
              }}
            >
              Back to the map
            </button>
          ) : null}
          {ask ? null : (
            <button type="button" className="qs-payoff__again" onClick={foundMap?.characters?.length ? askReset : reset}>
              {sample ? 'Map my own story' : 'Map a different story'}
            </button>
          )}
        </div>
        {ask ? <AskFirst ask={ask} onNo={() => setAsk(null)} /> : null}
      </div>
    );
  }

  if (phase === 'map' && map) {
    const imagined = !!map.fabricated;
    const cast = map.characters || [];
    const names: Record<string, string> = {};
    cast.forEach((c) => {
      names[c.id] = c.name;
    });

    const changeCast = (changed: StoryMapData) => {
      const next = changed.opening ? { ...changed, opening: { ...changed.opening, older: true } } : changed;
      setMap(next);
      if (!next.fabricated && next.story_detected) setFoundMap(next);
      keepMap(next);
      setEditingChar(false);
    };
    const remover = (id: string) =>
      cast.length > 1
        ? () => {
            changeCast(removePerson(map, id));
            setSelectedId(null);
          }
        : undefined;

    // A picture takes a moment to read, so it is put on whatever the map is by then.
    const setPicture = (id: string, image: string | undefined) => {
      const put = (m: StoryMapData | null) =>
        m ? { ...m, characters: m.characters.map((c, i) => (charId(c, i) === id ? { ...c, image } : c)) } : m;
      setMap(put);
      if (!map.fabricated) setFoundMap(put);
    };

    if (!imagined && !map.story_detected) {
      return (
        <div className="qs-page qs-page--narrow">
          <div className="qs-pagetop">
            <p className="qs-lead">I read it carefully — there’s no story to map here yet.</p>
            {startOver}
          </div>
          {map.note ? (
            <p className="qs-quiethint" style={{ marginBottom: 'var(--space-8)' }}>
              {map.note}
            </p>
          ) : null}
          <ImagineDoor
            prominent
            busy={imagining}
            onImagine={(mode, nudge) => imagine(mode, nudge, false)}
          />
          {error ? (
            <p className="qs-note">
              <Icon name="circle-alert" size={16} />
              {error}
            </p>
          ) : null}
          <div className="qs-actionrow qs-actionrow--center">
            <button type="button" className="qs-payoff__again" onClick={reset}>
              <Icon name="rotate-ccw" size={13} />
              Try a different piece
            </button>
          </div>
        </div>
      );
    }

    const selectedChar = cast.find((c, i) => charId(c, i) === selectedId) || null;
    const closeDrawer = () => {
      setEditingChar(false);
      setSelectedId(null);
    };

    return (
      <div className="qs-page qs-page--narrow">
        <div className="qs-pagetop">
        <p className="qs-lead">
          {imagined
            ? 'A cast, imagined for you. Take what sparks; leave the rest.'
            : sample
              ? 'A sample story with ten people in it. Go on, move things around.'
              : map.edited
                ? 'Your cast, with your changes.'
                : 'Your cast, read from your pages.'}
        </p>
        {startOver}
        </div>

        {imagined ? (
          <div className="qs-imagined-banner">
            <Stamp tone="ember">Imagined</Stamp>
            <span>
              {map.edited ? 'This cast was invented on request, then changed by you' : 'Everything below was invented on request'} — it is not a reading of your text.
            </span>
          </div>
        ) : null}

        <div className="qs-mapline">
          <Icon name="search" size={16} />
          <span className="qs-mapline__count">
            {String(cast.length).padStart(2, '0')} {cast.length === 1 ? 'character' : 'characters'}
            {map.edited ? '' : imagined ? ' imagined' : ' found'}
          </span>
          {!imagined && !sample ? (
            <Tooltip text="Confidence is the engine's own read on how clear this story was to map — not a judgment of your writing. Each card below also shows dots for importance: more filled means more central to the story." />
          ) : null}
          {sample ? <Stamp tone="paper">Sample</Stamp> : null}
          {!imagined && !sample ? <Stamp tone="paper">{`confidence · ${map.confidence || 'low'}`}</Stamp> : null}
          <div className="qs-mapline__save">
          <button type="button" className="qs-copy" onClick={() => void downloadMap(map)}>
            <Icon name="file-text" size={13} />
            Save map
          </button>
          {view === 'board' ? (
            <button type="button" className="qs-copy" onClick={() => void saveBoard()}>
              <Icon name="image" size={13} />
              Save as picture
            </button>
          ) : null}
          <CopyButton text={notionText(map)} label="Copy for Notion" />
          <Tooltip label="About saving" text="Your map stays in this browser on its own. Save map makes a file you can load again anywhere, pictures included. Save as picture is the corkboard as you see it. Copy for Notion is the words only." />
          </div>
        </div>
        {map.note ? (
          <p className="qs-quiethint" style={{ margin: '0 0 var(--space-6) 0' }}>
            {map.note}
          </p>
        ) : null}

        {sample && !imagined ? (
          <details className="qs-sample">
            <summary>Read the story: {SAMPLE_TITLE}</summary>
            {SAMPLE_STORY.split('\n\n').map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </details>
        ) : null}

        <div className="qs-pills" style={{ marginBottom: 'var(--space-4)' }} aria-label="Map view">
          <button
            type="button"
            className={`qs-pill${view === 'board' ? ' qs-pill--on' : ''}`}
            onClick={() => {
              if (view === 'list') closeDrawer();
              setView('board');
            }}
            aria-pressed={view === 'board'}
          >
            Corkboard
          </button>
          <button
            type="button"
            className={`qs-pill${view === 'list' ? ' qs-pill--on' : ''}`}
            onClick={() => {
              if (view === 'board') closeDrawer();
              setView('list');
            }}
            aria-pressed={view === 'list'}
          >
            List
          </button>
          {!sample && !imagined ? (
            <button type="button" className="qs-pill qs-samplebtn" onClick={() => void showSample()}>
              See the sample: 10 people
            </button>
          ) : null}
          {sample && ownMap ? (
            <button type="button" className="qs-pill qs-samplebtn" onClick={backToOwnMap}>
              Back to my map
            </button>
          ) : null}
          {view === 'board' && allPins.length ? (
            <button
              type="button"
              className={`qs-pill${showPins ? ' qs-pill--on' : ''}`}
              onClick={() => setShowPins((v) => !v)}
              aria-pressed={showPins}
            >
              Places & objects
            </button>
          ) : null}
        </div>

        {view === 'board' ? (
          <>
            <CorkBoard
              cast={cast}
              pins={pinsShown}
              positions={{ ...boardPositions, ...pinPositions }}
              onChange={(p) => {
                draggingRef.current = true;
                setMap((prev) => (prev ? { ...prev, positions: { ...prev.positions, ...p } } : prev));
              }}
              onCommit={() => {
                draggingRef.current = false;
                setMap((prev) => {
                  if (prev && (prev.characters || []).length) keepMap(prev);
                  return prev;
                });
              }}
              selectedId={selectedId}
              onSelect={(id) => {
                setEditingChar(false);
                setSelectedId((cur) => (cur === id ? null : id));
              }}
            />
            <p className="qs-cork__hint">
              {sample
                ? 'Drag a card to rearrange it.'
                : 'Drag a card to rearrange — your layout saves with the map.'}{' '}
              Click a card for the full profile, or a string to see what’s between two people. Add people and pictures in List.
              {showPins && allPins.length > pinsShown.length
                ? ` ${allPins.length - pinsShown.length} more ${allPins.length - pinsShown.length === 1 ? 'place or object is' : 'places and objects are'} in the profiles.`
                : ''}
            </p>
            {selectedChar && selectedId ? (
              <aside
                className="qs-smdrawer"
                role="complementary"
                aria-label={`${selectedChar.name} — character profile`}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') closeDrawer();
                }}
              >
                <div className="qs-smdrawer__head">
                  <h3 className="qs-smdrawer__name">{selectedChar.name}</h3>
                  <button
                    type="button"
                    className="qs-smdrawer__x"
                    aria-label="Close character panel"
                    onClick={closeDrawer}
                  >
                    <Icon name="x" size={15} />
                  </button>
                </div>
                <div className="qs-smdrawer__body">
                  {editingChar ? (
                    <EditCharacterPanel
                      key={selectedId}
                      ch={selectedChar}
                      id={selectedId}
                      cast={cast}
                      onRemove={remover(selectedId)}
                      onSave={(patch, ties) => changeCast(savePerson(map, selectedId, patch, ties))}
                      onCancel={() => setEditingChar(false)}
                    />
                  ) : (
                    <>
                      <CharacterCard ch={selectedChar} names={names} imagined={imagined} />
                      <div className="qs-actionrow">
                        <button
                          type="button"
                          className="qs-payoff__again"
                          onClick={() => setEditingChar(true)}
                        >
                          Edit this character
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </aside>
            ) : null}
          </>
        ) : (
          <div className="qs-board">
            {cast.map((c, idx) => {
              const id = charId(c, idx);
              // The form is much taller than the card, so bring the card back into view.
              const done = () => {
                closeDrawer();
                requestAnimationFrame(() => document.getElementById(`qs-person-${id}`)?.scrollIntoView({ block: 'nearest' }));
              };
              return (
                <div className="qs-deal qs-person" id={`qs-person-${id}`} key={id} style={{ animationDelay: `${idx * 60}ms` }}>
                  {editingChar && selectedId === id ? (
                    <EditCharacterPanel
                      ch={c}
                      id={id}
                      cast={cast}
                      onRemove={remover(id)}
                      onSave={(patch, ties) => {
                        changeCast(savePerson(map, id, patch, ties));
                        done();
                      }}
                      onCancel={done}
                    />
                  ) : (
                    <CharacterCard
                      ch={c}
                      names={names}
                      imagined={imagined}
                      onPicture={(image) => setPicture(id, image)}
                      onEdit={() => {
                        setSelectedId(id);
                        setEditingChar(true);
                      }}
                    />
                  )}
                </div>
              );
            })}
            {editingChar && selectedId === '' ? (
              <EditCharacterPanel
                ch={{ id: '', name: '', role: '', importance: 3 }}
                id=""
                cast={cast}
                onSave={(patch, ties) => {
                  const id = freshId(cast);
                  changeCast(savePerson(map, id, patch, ties));
                  requestAnimationFrame(() => document.getElementById(`qs-person-${id}`)?.scrollIntoView({ block: 'nearest' }));
                }}
                onCancel={closeDrawer}
              />
            ) : (
              <div className="qs-actionrow" style={{ marginTop: 0 }}>
                <button
                  type="button"
                  className="qs-payoff__again"
                  onClick={() => {
                    setSelectedId('');
                    setEditingChar(true);
                  }}
                >
                  Add someone
                </button>
              </div>
            )}
            <p className="qs-quiethint">Pictures show on the corkboard and are never uploaded.</p>
          </div>
        )}

        {error ? (
          <p className="qs-note">
            <Icon name="circle-alert" size={16} />
            {error}
          </p>
        ) : null}

        {unkept ? (
          <p className="qs-note" role="alert">
            <Icon name="circle-alert" size={16} />
            This browser won’t keep your map. Use Save map before you leave.
          </p>
        ) : null}

        {imagined ? (
          <ImaginedOpening
            opening={map.opening}
            busy={writing}
            locked={imagining}
            error={openingError}
            onWrite={() => {
              if (!map.opening) void writeOpening();
              else
                setAsk({
                  say: 'This replaces the opening you have. Copy or download it first if you like it.',
                  yes: 'Yes, write a different one',
                  go: () => {
                    setAsk(null);
                    void writeOpening();
                  },
                });
            }}
          />
        ) : null}

        {ask ? (
          <AskFirst ask={ask} onNo={() => setAsk(null)} />
        ) : imagined ? (
          <div
            className="qs-actionrow qs-actionrow--center"
            style={{ marginTop: 'var(--space-12)' }}
          >
            <button
              type="button"
              className="qs-payoff__again"
              disabled={imagining || writing}
              onClick={() =>
                askReplace(() =>
                  void imagine((lastImagine && lastImagine.mode) || 'seed', (lastImagine && lastImagine.nudge) || '', true)
                )
              }
            >
              <Icon name="rotate-ccw" size={13} />
              {imagining ? 'Imagining…' : 'Imagine a different take'}
            </button>
            {foundMap && foundMap.story_detected ? (
              <button
                type="button"
                className="qs-payoff__again"
                onClick={() =>
                  askReplace(() => {
                    closeDrawer();
                    setMap(foundMap);
                    setPhase('map');
                  })
                }
              >
                Back to what’s on the page
              </button>
            ) : null}
            <button type="button" className="qs-payoff__again" onClick={askReset}>
              {sample ? 'Map my own story' : 'Map a different story'}
            </button>
          </div>
        ) : (
          <div style={{ marginTop: 'var(--space-12)' }}>
            <ImagineDoor
              busy={imagining}
              onImagine={(mode, nudge) => imagine(mode, nudge, false)}
            />
            <div className="qs-actionrow qs-actionrow--center">
              <button type="button" className="qs-payoff__again" onClick={askReset}>
                <Icon name="rotate-ccw" size={13} />
                {sample ? 'Map my own story' : 'Map a different story'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="qs-page qs-page--narrow">
      <div className="qs-pagetop">
        <p className="qs-lead">
          Who’s in your story? I’ll map the people and how they connect — only what’s on the page.
        </p>
        {startOver}
      </div>

      <div className="qs-step">
        <div className="qs-markwrap">
          {!text && !file ? (
            <span className="qs-markwrap__ico" aria-hidden="true">
              <Icon name="search" size={120} />
            </span>
          ) : null}
          <ScriptTextarea
            value={text}
            onChange={setText}
            placeholder="Paste your story here…"
            minHeight={220}
            ariaLabel="Your story"
            className="qs-scene qs-scene--stars"
          />
          {!text && !file ? (
            <button type="button" className="qs-payoff__again qs-usesample" onClick={() => void showSample()}>
              Or use a sample story
            </button>
          ) : null}
        </div>
        <div className="qs-or">
          <span>or</span>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".docx,.rtf,.txt"
          onChange={onPick}
          style={QS_SM_HIDDEN_INPUT}
          tabIndex={-1}
        />
        {file ? (
          <div className="qs-file qs-drop--filled">
            <span className="qs-file__name">
              <Icon name="file-text" size={18} className="qs-file__ico" />
              {file.name}
            </span>
            <button type="button" className="qs-payoff__again" onClick={clearFile}>
              Remove
            </button>
          </div>
        ) : (
          <button type="button" className="qs-drop qs-scene qs-scene--stars" onClick={() => fileRef.current?.click()}>
            <span className="qs-drop__ico">
              <Icon name="file-text" size={28} />
            </span>
            <p className="qs-drop__line">Bring me your story.</p>
            <p className="qs-drop__hint">Word, RTF, or text · up to 3,000 words</p>
          </button>
        )}
        {!file && text ? (
          <div className="qs-meter">
            <span>
              <strong>{words.toLocaleString()}</strong> words
            </span>
            <span aria-hidden="true">·</span>
            <span>
              ≈ <strong>{Math.max(1, Math.round(words / 230))}</strong> min read
            </span>
            <span aria-hidden="true">·</span>
            <span>draft kept</span>
          </div>
        ) : null}
        {error ? (
          <p className="qs-note">
            <Icon name="circle-alert" size={16} />
            {error}
          </p>
        ) : null}
      </div>

      <div className="qs-actionrow">
        <Button size="lg" icon="search" onClick={mapStory}>
          Map my story
        </Button>
        <input
          ref={mapFileRef}
          type="file"
          accept=".json,application/json"
          onChange={onPickMap}
          style={QS_SM_HIDDEN_INPUT}
          tabIndex={-1}
        />
        <button
          type="button"
          className="qs-payoff__again"
          onClick={() => mapFileRef.current?.click()}
        >
          Load a saved map
        </button>
        {text || file ? (
          <button type="button" className="qs-pill qs-samplebtn" onClick={() => void showSample()}>
            See the sample: 10 people
          </button>
        ) : null}
      </div>
      <p className="qs-quiethint" style={{ marginTop: 'var(--space-4)' }}>
        The map only looks for what you wrote. It’s read by AI, so check it against your pages. If there’s nothing
        to find yet, I’ll offer you the Imagine door.
      </p>
    </div>
  );
}
