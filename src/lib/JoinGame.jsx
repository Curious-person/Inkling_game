import React, { useEffect, useRef, useState } from 'react';
import { mount, INK } from '../engines/join-octopus.js';
import { CODE_LENGTH, cleanCode, findRoom } from './rooms.js';
import './JoinGame.css';

const PATIENCE = 8000; // give up on a silent server after this long
const HINT = 'It is the last part of the link your friend sent.';
const PROBLEMS = {
  room_not_found: 'No game has that code. Check it with your friend.',
  room_closed: 'That game has closed. Ask your friend for a new code.',
  room_full: 'That game is full. It already has 8 players.',
  too_many_tries: 'Too many tries. Wait a moment before the next one.',
  offline: 'You are offline. Reconnect, then try again.',
  unreachable: 'We could not reach the game. Try again in a moment.',
};
const NEEDS_NEW_CODE = ['room_not_found', 'room_closed']; // trying the same code again cannot help

/* The Join a game window. onClose: it was dismissed. onJoined(room): the code was right and the octopus has celebrated. */
export default function JoinGame({ onClose, onJoined }) {
  const [code, setCode] = useState('');
  const [refused, setRefused] = useState(false);
  const [problem, setProblem] = useState('');
  const [phase, setPhase] = useState('typing'); // typing, looking, found
  const [room, setRoom] = useState(null);
  const [wait, setWait] = useState(0);
  const dialog = useRef(null), stage = useRef(null), field = useRef(null), octopus = useRef(null), search = useRef(null);

  useEffect(() => {
    const el = dialog.current;
    octopus.current = mount(stage.current);
    el.showModal(); // the browser keeps focus inside, closes on Escape, and gives focus back afterwards
    field.current.focus();
    return () => { search.current?.abort(); octopus.current.destroy(); if (el.open) el.close(); };
  }, []);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => { setWait(wait - 1); if (wait === 1) setProblem(''); }, 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  useEffect(() => {
    if (phase !== 'found') return;
    const timer = setTimeout(() => dialog.current?.close(), room.playing && !room.mine ? 2400 : 1500);
    return () => clearTimeout(timer);
  }, [phase]);

  const full = code.length === CODE_LENGTH, busy = phase !== 'typing';
  const ready = full && !busy && !wait && !NEEDS_NEW_CODE.includes(problem);

  function change(raw) {
    if (busy) return;
    const next = cleanCode(raw);
    setRefused(next.refused);
    if (next.code === code) return;
    setCode(next.code);
    if (!wait) setProblem('');
    octopus.current.mood('write');
  }

  async function submit(e) {
    e.preventDefault();
    if (!ready) return; // Enter does nothing until the code is complete
    const mine = search.current = new AbortController();
    const slow = setTimeout(() => mine.abort(new Error('unreachable')), PATIENCE);
    setPhase('looking'); setProblem(''); setRefused(false);
    octopus.current.mood('search');
    try {
      const found = await findRoom(code, { signal: mine.signal });
      if (!dialog.current) return;
      setRoom(found); setPhase('found');
      octopus.current.mood('found');
    } catch (error) {
      if (!dialog.current) return; // closed while looking
      setPhase('typing'); setProblem(PROBLEMS[error.message] ? error.message : 'unreachable'); setWait(error.wait ?? 0);
      octopus.current.mood('wrong');
      field.current.focus();
    } finally { clearTimeout(slow); }
  }

  // The code is always typed at its end, so the drawn cursor and the real one agree
  const toEnd = (e) => { const el = e.currentTarget, n = el.value.length; if (el.selectionStart === el.selectionEnd && el.selectionEnd !== n) el.setSelectionRange(n, n); };

  const note = phase === 'found' ? (room.mine ? 'Found it. Taking you back to your place.' : room.playing ? 'Found it. They have already started, so you begin at zero.' : 'Found it. Next, pick a nickname and picture.')
    : phase === 'looking' ? 'Looking for your game.'
    : problem ? PROBLEMS[problem]
    : refused ? 'Codes never use 0, 1, I, L or O.' : HINT;
  const label = phase === 'found' ? 'Found' : phase === 'looking' ? 'Looking' : wait ? 'Try again in ' + wait : problem && ready ? 'Try again' : 'Join game';

  return (
    <dialog ref={dialog} className="join-game" aria-labelledby="join-title" onClose={() => (phase === 'found' ? onJoined(room) : onClose())} onMouseDown={(e) => { if (e.target === dialog.current) { e.preventDefault(); dialog.current.close(); } /* or the press takes focus away from "Join a game" again */ }}>
      <form className="join-card" onSubmit={submit} noValidate>
        <button type="button" className="join-close" aria-label="Close" onClick={() => dialog.current.close()}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2 14 14M14 2 2 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>
        <div ref={stage} className="join-stage" />
        <h2 id="join-title">Join a game</h2>
        <label htmlFor="game-code">Type the {CODE_LENGTH}-character game code</label>
        <div className="join-field" data-wrong={!!problem} style={{ '--ink': INK, '--typed': code.length / CODE_LENGTH }}>
          <span className="join-ink" aria-hidden="true" />
          <input ref={field} id="game-code" type="text" value={code} readOnly={busy} onChange={(e) => change(e.target.value)} onSelect={toEnd}
            onPaste={(e) => { e.preventDefault(); change(e.clipboardData.getData('text')); }}
            aria-invalid={!!problem} aria-describedby="join-note" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
          <span className="join-slots" aria-hidden="true">
            {Array.from({ length: CODE_LENGTH }, (_, i) => <span key={i} data-here={!busy && i === code.length}>{(code[i] ?? '').toUpperCase()}</span>)}
          </span>
        </div>
        <p id="join-note" role="status" data-wrong={!!problem}>
          {problem ? <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="9" fill="#d92818" /><path d="M9 4.4v5.4M9 13v.2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /></svg> : null}
          <span>{note}</span>
        </p>
        <button type="submit" className="join-go" disabled={!ready} data-busy={busy}>{label}</button>
      </form>
    </dialog>
  );
}
