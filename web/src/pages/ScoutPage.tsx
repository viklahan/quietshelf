import React from 'react';
import { Icon } from '../components/DesignSystem';
import * as api from '../api';
import type { ScoutHarvestResult, ScoutSynthResult } from '../types';

const QS_SCOUT_PROMPT_KEY = 'qs-scout-prompt';
const QS_SCOUT_SEEDS_KEY = 'qs-scout-seeds';
const QS_SCOUT_PROMPT_PREV_KEY = 'qs-scout-prompt-prev';

function scoutLoadSeeds(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(QS_SCOUT_SEEDS_KEY) || 'null');
    if (Array.isArray(raw)) return raw.slice(0, 4).map(String);
  } catch {
    /* ignore */
  }
  return [];
}

function scoutSaveSeeds(list: string[]) {
  try {
    window.localStorage.setItem(QS_SCOUT_SEEDS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

const QS_SCOUT_STARTER_PROMPT = [
  'You are an editorial researcher for a quiet, introspective video essay channel.',
  'Your job: find the CONTRADICTIONS people are living inside right now that this channel can investigate.',
  '',
  'A finding must have all five: (1) a lived contradiction, phrased X-yet-Y, not a topic;',
  '(2) a felt first-person sentence a viewer would recognize as their own 1am thought;',
  '(3) missing language - common experience, under-named; (4) 3-4 branching sub-questions',
  'that could sustain an essay; (5) convergence across at least two independent source types.',
  '',
  'Evidence rules: quote or closely paraphrase the MATERIAL, never invent statistics,',
  'and say "nothing this week" if the material clears no bars.',
  '',
  'Score each finding: evergreen depth /5 and current loudness /5 (quote the evidence of a spike).',
  '',
  'Output 4-6 findings, then THE ONE TO MAKE THIS WEEK with: 3 lowercase-calm titles,',
  '3 thumbnail hooks (2-6 words, ALL CAPS, declarative), and one opening-beat sentence.',
  'Voice: second person, calm. No self-help vocabulary.',
].join('\n');

function scoutLoadPrevPrompt(): string {
  try {
    return window.localStorage.getItem(QS_SCOUT_PROMPT_PREV_KEY) || '';
  } catch {
    return '';
  }
}

function scoutSavePrevPrompt(v: string) {
  try {
    window.localStorage.setItem(QS_SCOUT_PROMPT_PREV_KEY, v);
  } catch {
    /* ignore */
  }
}

function scoutLoadPrompt(): string {
  try {
    return window.localStorage.getItem(QS_SCOUT_PROMPT_KEY) || '';
  } catch {
    return '';
  }
}

function scoutSavePrompt(v: string) {
  try {
    window.localStorage.setItem(QS_SCOUT_PROMPT_KEY, v);
  } catch {
    /* ignore */
  }
}

export function ScoutPage() {
  const [seeds, setSeeds] = React.useState<string[]>(scoutLoadSeeds);
  const [seedDraft, setSeedDraft] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [result, setResult] = React.useState<ScoutHarvestResult | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [prompt, setPrompt] = React.useState(scoutLoadPrompt);
  const [synthBusy, setSynthBusy] = React.useState(false);
  const [synth, setSynth] = React.useState<ScoutSynthResult | null>(null);
  const [synthCopied, setSynthCopied] = React.useState(false);

  const [clearArmed, setClearArmed] = React.useState(false);
  const clearTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [prevPrompt, setPrevPrompt] = React.useState(scoutLoadPrevPrompt);

  function addSeed() {
    const s = seedDraft.trim();
    if (!s) return;
    if (seeds.length >= 4) {
      setError('Four seed phrases is the cap.');
      return;
    }
    const next = [...seeds, s];
    setSeeds(next);
    scoutSaveSeeds(next);
    setSeedDraft('');
    setError('');
  }

  function removeSeed(i: number) {
    const next = seeds.filter((_, j) => j !== i);
    setSeeds(next);
    scoutSaveSeeds(next);
  }

  function updatePrompt(v: string) {
    setPrompt(v);
    scoutSavePrompt(v);
  }

  function clearPrompt() {
    if (!clearArmed) {
      setClearArmed(true);
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
      clearTimerRef.current = setTimeout(() => setClearArmed(false), 3000);
      return;
    }
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    setClearArmed(false);
    scoutSavePrevPrompt(prompt);
    setPrevPrompt(prompt);
    updatePrompt('');
  }

  function restorePrevPrompt() {
    if (prevPrompt) updatePrompt(prevPrompt);
  }

  function synthesize() {
    if (!result || !prompt.trim() || synthBusy) return;
    setSynthBusy(true);
    setError('');
    setSynth(null);
    api
      .scoutSynthesize({ material: result.material, prompt })
      .then((d) => setSynth(d))
      .catch((e) => setError(e instanceof Error ? e.message : 'Synthesis failed.'))
      .finally(() => setSynthBusy(false));
  }

  function copySynth() {
    if (!synth) return;
    navigator.clipboard.writeText(synth.result).then(() => {
      setSynthCopied(true);
      setTimeout(() => setSynthCopied(false), 2000);
    });
  }

  function downloadSynth() {
    if (!synth) return;
    const blob = new Blob([synth.result], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'scout-findings.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function harvest() {
    if (!seeds.length || busy) return;
    setBusy(true);
    setError('');
    setCopied(false);
    api
      .scoutHarvest({ sources: [], seeds })
      .then((d) => setResult(d))
      .catch((e) => setError(e instanceof Error ? e.message : 'Harvest failed.'))
      .finally(() => setBusy(false));
  }

  function copyMaterial() {
    if (!result) return;
    navigator.clipboard.writeText(result.material).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function downloadMaterial() {
    if (!result) return;
    const blob = new Blob([result.material], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'scout-material.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="qs-page">
      <p className="qs-lead">
        What are people actually asking right now? Scout gathers recurring search questions from
        your seed phrases and distills them into research material.
      </p>

      <div className="qs-thumbrow">
        <label className="qs-thumblabel">Seeds</label>
        <div className="qs-groundrow" style={{ flexWrap: 'wrap', marginTop: 0 }}>
          {seeds.map((s, i) => (
            <span
              key={i}
              className="qs-pill qs-pill--on"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              {s}
              <button
                type="button"
                aria-label={`Remove ${s}`}
                onClick={() => removeSeed(i)}
                style={{
                  background: 'none',
                  border: 0,
                  color: 'inherit',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'inline-flex',
                }}
              >
                <Icon name="x" size={12} />
              </button>
            </span>
          ))}
          <input
            className="qs-input"
            style={{ maxWidth: '220px' }}
            value={seedDraft}
            placeholder={seeds.length ? 'add another' : 'e.g. feeling stuck'}
            onChange={(e) => setSeedDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addSeed();
            }}
          />
          <button type="button" className="qs-payoff__again" onClick={addSeed}>
            Add
          </button>
        </div>
      </div>
      <p className="qs-quiethint" style={{ margin: '0 0 var(--space-4)' }}>
        Seed phrases expand into lived reader questions across reflective, practical, and essay
        angles — ready for your editorial prompt.
      </p>

      <div
        className="qs-actionrow"
        style={{ justifyContent: 'flex-start', gap: 'var(--space-3)' }}
      >
        <button
          type="button"
          className="qs-payoff__again"
          onClick={harvest}
          disabled={busy || !seeds.length}
        >
          <Icon name="search" size={13} />
          {busy ? 'Harvesting…' : 'Harvest this week'}
        </button>
      </div>

      {error ? (
        <p className="qs-note">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}

      {result ? (
        <div style={{ marginTop: 'var(--space-6)' }}>
          <p className="qs-quiethint">
            {result.post_count ? `${result.post_count} conversations · ` : ''}
            {result.suggestion_count ? `${result.suggestion_count} search suggestions · ` : ''}
            {result.word_count} words
            {result.errors && result.errors.length
              ? ` · some sources failed: ${result.errors.join(', ')}`
              : ''}
          </p>
          <div
            className="qs-actionrow"
            style={{ justifyContent: 'flex-start', gap: 'var(--space-3)', margin: 'var(--space-3) 0' }}
          >
            <button type="button" className="qs-payoff__again" onClick={copyMaterial}>
              <Icon name="copy" size={13} />
              {copied ? 'Copied' : 'Copy material'}
            </button>
            <button type="button" className="qs-payoff__again" onClick={downloadMaterial}>
              <Icon name="download" size={13} />
              Download .md
            </button>
          </div>
          <div
            className="qs-thumbrow"
            style={{ alignItems: 'flex-start', marginTop: 'var(--space-5)' }}
          >
            <label className="qs-thumblabel" style={{ paddingTop: '10px' }}>
              Prompt
            </label>
            <div style={{ flex: 1, minWidth: 0 }}>
              <textarea
                className="qs-input qs-scout__prompt"
                rows={7}
                value={prompt}
                placeholder="Paste your editorial research prompt here. It stays in your browser."
                onChange={(e) => updatePrompt(e.target.value)}
              />
              {!prompt.trim() ? (
                <div
                  className="qs-groundrow"
                  style={{ gap: 'var(--space-3)', marginTop: 'var(--space-2)', flexWrap: 'wrap' }}
                >
                  <button
                    type="button"
                    className="qs-payoff__again"
                    onClick={() => updatePrompt(QS_SCOUT_STARTER_PROMPT)}
                  >
                    <Icon name="sparkles" size={13} />
                    Load a starter prompt
                  </button>
                  {prevPrompt ? (
                    <button
                      type="button"
                      className="qs-payoff__again"
                      onClick={restorePrevPrompt}
                    >
                      Restore previous prompt
                    </button>
                  ) : null}
                </div>
              ) : (
                <button
                  type="button"
                  className="qs-payoff__again"
                  style={{ marginTop: 'var(--space-2)' }}
                  onClick={clearPrompt}
                  aria-label={clearArmed ? 'Confirm starting a new prompt' : 'Start a new prompt'}
                >
                  <Icon name="x" size={13} />
                  {clearArmed ? 'Start fresh?' : 'New prompt'}
                </button>
              )}
            </div>
          </div>
          <div
            className="qs-actionrow"
            style={{ justifyContent: 'flex-start', gap: 'var(--space-3)' }}
          >
            <button
              type="button"
              className="qs-payoff__again"
              onClick={synthesize}
              disabled={synthBusy || !prompt.trim()}
            >
              <Icon name="feather" size={13} />
              {synthBusy ? 'Thinking…' : 'Find this week’s questions'}
            </button>
          </div>
          {synth ? (
            <div style={{ marginTop: 'var(--space-5)' }}>
              {synth.material_truncated ? (
                <p className="qs-quiethint">
                  Material was trimmed to fit — the loudest questions made the cut.
                </p>
              ) : null}
              <div
                className="qs-actionrow"
                style={{
                  justifyContent: 'flex-start',
                  gap: 'var(--space-3)',
                  margin: 'var(--space-2) 0',
                }}
              >
                <button type="button" className="qs-payoff__again" onClick={copySynth}>
                  <Icon name="copy" size={13} />
                  {synthCopied ? 'Copied' : 'Copy findings'}
                </button>
                <button type="button" className="qs-payoff__again" onClick={downloadSynth}>
                  <Icon name="download" size={13} />
                  Download .md
                </button>
              </div>
              <pre className="qs-scout__material qs-scout__findings">{synth.result}</pre>
            </div>
          ) : null}
          <details style={{ marginTop: 'var(--space-5)' }}>
            <summary className="qs-quiethint" style={{ cursor: 'pointer' }}>
              Raw material ({result.word_count} words)
            </summary>
            <pre className="qs-scout__material">{result.material}</pre>
          </details>
        </div>
      ) : null}
    </div>
  );
}
