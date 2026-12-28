import React from 'react';
import { Icon } from './DesignSystem';
import { Tooltip } from './SharedUi';
import { QS_NARRATE_VOICES } from '../narration';

/**
 * The voices, each with a short sample made by the same engine that records (public/assets/voices),
 * so hearing one needs no recording and no voice model. Hearing never chooses.
 */
export function VoicePicker({ voice, disabled, onChoose, label }: { voice: string; disabled: boolean; onChoose: (id: string) => void; label: string }) {
  const [hearing, setHearing] = React.useState('');
  const [failed, setFailed] = React.useState(false);
  const audio = React.useRef<HTMLAudioElement | null>(null);

  const stop = React.useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    setHearing('');
  }, []);

  // Another player on the page starting ends the sample; so does leaving.
  React.useEffect(() => {
    document.addEventListener('play', stop, true);
    return () => {
      document.removeEventListener('play', stop, true);
      audio.current?.pause();
      audio.current = null;
    };
  }, [stop]);

  function hear(id: string) {
    const again = hearing === id;
    stop();
    setFailed(false);
    if (again) return;
    document.querySelectorAll('audio').forEach((el) => el.pause());
    const a = new Audio(`/assets/voices/${id}.mp3`);
    audio.current = a;
    setHearing(id);
    a.onended = () => audio.current === a && stop();
    a.play().catch(() => {
      if (audio.current !== a) return; // stopped before it began
      stop();
      setFailed(true);
    });
  }

  return (
    <div className="qs-voices">
      <p className="qs-make__label">Voice <Tooltip text="Hear it plays a short sample and changes nothing. Click a name to choose that voice for the recording." /></p>
      <div className="qs-voices__row" role="group" aria-label={label}>
        {QS_NARRATE_VOICES.map((v) => {
          const [name, about] = v.label.split(' — ');
          const on = voice === v.id;
          return (
            <div key={v.id} className={`qs-voice${on ? ' qs-voice--on' : ''}`}>
              <button type="button" className="qs-voice__pick" aria-pressed={on} disabled={disabled} onClick={() => onChoose(v.id)}>
                <b>{name}</b>
                <span>{about}</span>
              </button>
              <button type="button" className="qs-voice__hear" aria-label={`${hearing === v.id ? 'Stop' : 'Hear'} ${name}`} onClick={() => hear(v.id)}>
                <Icon name={hearing === v.id ? 'pause' : 'play'} size={13} />
                {hearing === v.id ? 'Stop' : 'Hear it'}
              </button>
            </div>
          );
        })}
      </div>
      {failed ? <p className="qs-quiethint" role="status">That sample wouldn’t play. Try again.</p> : null}
    </div>
  );
}
