import React, { useEffect, useRef, useState } from 'react';
import { SoundKit } from '../engines/sound.js';
import { AVATARS, FACES } from '../lib/avatars.js';
import Brand from '../lib/Brand.jsx';
import { isRemembered, lastLook, rememberLook } from '../lib/me.js';
import { cleanNickname } from '../lib/nickname.js';
import { settingsText } from '../lib/settings.js';
import SoundButton from '../lib/SoundButton.jsx';
import { NOT_SAVED } from './Room.jsx';
import './Guest.css';

const PROBLEMS = {
  nickname_missing: 'Enter a nickname so your friends know who you are.',
  server_trouble: 'That did not work. Try again in a moment.',
};

/* A guest picks a nickname and picture before going in. preview is what the server tells people who have not joined;
   it changes while they choose, when somebody else takes a picture or the last place. */
export default function Guest({ live, preview, joining, problem, freed }) {
  const last = useRef(null); last.current ??= lastLook();
  const free = (id) => !preview.taken.includes(id), firstFree = () => FACES.find(([id]) => free(id))?.[0] ?? '';
  const [nickname, setNickname] = useState(last.current.nickname);
  const [avatar, setAvatar] = useState(() => (AVATARS[last.current.avatar] && free(last.current.avatar) ? last.current.avatar : firstFree()));
  const [moved, setMoved] = useState(false), [bad, setBad] = useState(false);
  const field = useRef(null), full = preview.count >= 8, host = preview.host;

  useEffect(() => { SoundKit.music('menu'); if (matchMedia('(hover: hover)').matches) field.current?.focus(); }, []);
  // Someone took the chosen picture first
  useEffect(() => { if (avatar && !free(avatar) && !full && !joining) { setAvatar(firstFree()); setMoved(true); } }, [preview, joining]);
  useEffect(() => { if (problem === 'nickname_missing') setBad(true); }, [problem]);

  function submit(e) {
    e.preventDefault();
    if (joining || live.lost) return;
    const name = cleanNickname(nickname);
    if (!name) { setBad(true); field.current.focus(); return; }
    rememberLook(name, avatar); live.join(name, avatar);
  }

  const others = preview.count === 1 ? '1 player is in' : preview.count + ' players are in';
  const about = preview.status === 'playing' ? 'They have already started, so you begin at zero.' : preview.status === 'results' ? 'They just finished a game. The next one will start soon.' : '';
  return (
    <div className="screen-guest">
      <header>
        <a href="#/" aria-label="Back to the home page"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M11 3.5 L5.5 9 L11 14.5" fill="none" stroke="#151515" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></a>
        <p><Brand /><span>Join a game</span></p>
        <SoundButton music />
      </header>
      <main>
        <h1>{full ? (host ? `${host}’s game is full` : 'This game is full') : host ? `Join ${host}’s game` : 'Join this game'}</h1>
        <p className="guest-about">{settingsText(preview.settings)}<br /><span aria-live="polite">{full ? 'All 8 places are taken. A place may open up when somebody leaves.' : others + '. ' + about}</span></p>
        {freed && !full ? <p className="guest-freed">You were away for a while, so your place was given up. You can join again.</p> : null}
        {full ? (
          <div className="guest-full"><button type="button" className="guest-go" onClick={() => live.sync()}>Try again</button></div>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className="guest-card">
              <label htmlFor="nickname">Your nickname</label>
              <input ref={field} id="nickname" type="text" maxLength="16" autoComplete="nickname" enterKeyHint="go" value={nickname} readOnly={joining} aria-invalid={bad} aria-describedby="nick-note" onChange={(e) => { setNickname(e.target.value); setBad(false); }} />
              <p id="nick-note" aria-live="polite" data-bad={bad}>{bad ? PROBLEMS.nickname_missing : 'Up to 16 characters. Friends see it next to your cursor.'}</p>
              <fieldset disabled={joining}>
                <legend>Your picture</legend>
                <div className="faces">
                  {FACES.map(([id, label]) => (
                    <label key={id} className={'face' + (avatar === id ? ' on' : '') + (free(id) ? '' : ' taken')}>
                      <input type="radio" name="avatar" value={id} checked={avatar === id} disabled={!free(id)} aria-label={label + (free(id) ? '' : ', taken')} onChange={() => { setAvatar(id); setMoved(false); }} />
                      <img src={AVATARS[id]} alt="" />
                      {free(id) ? null : <span aria-hidden="true">Taken</span>}
                      {avatar === id ? <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#151515" stroke="#ffffff" strokeWidth="2" /><path d="M7.5 12.4 L10.7 15.4 L16.3 8.8" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
                    </label>
                  ))}
                </div>
                <p className="guest-moved" role="status">{moved ? 'Somebody just took that picture, so we picked a free one.' : ''}</p>
              </fieldset>
            </div>
            {problem && problem !== 'nickname_missing' && problem !== 'room_full' ? <p role="alert" className="guest-problem">{PROBLEMS.server_trouble}</p> : null}
            {isRemembered() ? null : <p className="guest-freed">{NOT_SAVED}</p>}
            <button type="submit" className="guest-go" disabled={joining}>{joining ? 'Joining' : 'Join game'}</button>
          </form>
        )}
      </main>
    </div>
  );
}
