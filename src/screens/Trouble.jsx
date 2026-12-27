import React, { useEffect, useState } from 'react';
import { SoundKit } from '../engines/sound.js';
import Brand from '../lib/Brand.jsx';
import JoinGame from '../lib/JoinGame.jsx';
import { goTo } from '../lib/route.js';
import './Trouble.css';

const SAY = {
  incomplete: { title: 'That link is not complete', text: 'A game code has 6 characters. Check the link, or type the code.', type: true },
  room_not_found: { title: 'No game has that code', text: 'The link may be old or mistyped. Check it with your friend.', type: true },
  room_closed: { title: 'This game has closed', text: 'The link no longer works. You can start a new game and share that one.', create: true },
  too_many_tries: { title: 'Too many tries', text: 'Wait a moment before you try another code.', again: 'Try again' },
  replaced: { title: 'You are playing in another tab', text: 'This game is open somewhere else in this browser. Only one tab can play at a time.', again: 'Play here' },
};

/* Shown instead of a room that cannot be opened: what happened, and what to do next */
export default function Trouble({ why, wait = 0, onAgain }) {
  const say = SAY[why] ?? SAY.room_not_found;
  const [typing, setTyping] = useState(false), [left, setLeft] = useState(wait);
  useEffect(() => { SoundKit.music('menu'); }, []);
  useEffect(() => { if (!left) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return (
    <div className="screen-trouble">
      <main>
        <Brand size={64} name={false} />
        <h1>{say.title}</h1>
        <p role="alert">{say.text}</p>
        <div className="trouble-go">
          <a href="#/">Home</a>
          {say.type ? <button type="button" onClick={() => setTyping(true)}>Type a code</button> : null}
          {say.create ? <a className="main" href="#/setup">Create a new game</a> : null}
          {say.again ? <button type="button" disabled={left > 0} onClick={onAgain}>{left ? 'Try again in ' + left : say.again}</button> : null}
        </div>
      </main>
      {typing ? <JoinGame onClose={() => setTyping(false)} onJoined={(room) => { setTyping(false); goTo('/' + room.code); }} /> : null}
    </div>
  );
}
