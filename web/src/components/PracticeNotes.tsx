import React from 'react';
import * as api from '../api';

function Scene({ title, scene }: { title: string; scene: api.PracticeScene }) {
  return (
    <>
      <h4 className="qs-kicker">{title}</h4>
      <p className="qs-visits__said"><strong>{scene.title}</strong></p>
      <p className="qs-visits__said">{scene.text}</p>
    </>
  );
}

/** For the owner: what the nightly practice openings keep getting wrong. */
export function PracticeNotes({ code }: { code: string }) {
  const [got, setGot] = React.useState<api.Practice | null>(null);
  React.useEffect(() => {
    let gone = false;
    api.practice(code).then((p) => { if (!gone) setGot(p); }).catch(() => {});
    return () => { gone = true; };
  }, [code]);
  if (!got) return null;
  return (
    <div className="qs-practice">
      <h3 className="qs-kicker">Practice openings</h3>
      <p className="qs-left__note">
        Each night Story Map writes one opening for a cast we made up, and Google’s free writer marks it.
        No visitor’s writing is used. {got.nights.length ? `Nights with each fault, out of ${got.nights.length}:` : 'The first one comes after ten tonight, Pacific time.'}
      </p>
      {got.faults.length ? (
        <ul>
          {got.faults.map((f) => (
            <li key={f.name} className="qs-left__row"><span>{f.name}</span><span className="qs-left__value">{f.count}</span></li>
          ))}
        </ul>
      ) : null}
      {got.nights.slice(0, 7).map((n) => (
        <details key={n.day}>
          <summary>{n.day}: {n.people.join(' and ')}{n.nudge ? `, ${n.nudge}` : ''}</summary>
          {n.marks.length ? (
            <ul>
              {n.marks.map((m, i) => (
                <li key={i}>
                  <p className="qs-visits__said">“{m.quote}”</p>
                  <p className="qs-left__note">{m.kind}. {m.why}</p>
                </li>
              ))}
            </ul>
          ) : <p className="qs-left__note">Nothing marked.</p>}
          <Scene title="As a visitor gets it" scene={n.ours} />
          {n.google ? <Scene title="Google’s free writer, same cast" scene={n.google} /> : null}
        </details>
      ))}
    </div>
  );
}
