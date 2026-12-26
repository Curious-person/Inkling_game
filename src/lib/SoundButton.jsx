import React, { useSyncExternalStore } from 'react';
import { SoundKit } from '../engines/sound.js';

/* Turns the sound effects on or off, or the music with <SoundButton music />. Each choice is remembered in this browser. */
export default function SoundButton({ music = false }) {
  const kind = music ? 'music' : 'effects', off = useSyncExternalStore(SoundKit.subscribe, () => SoundKit.isOff(kind));
  const label = 'Turn ' + (music ? 'music ' : 'sound effects ') + (off ? 'on' : 'off');
  return (
    <button type="button" data-ui="true" aria-label={label} title={label} onClick={() => SoundKit.turn(kind, off)} style={{ flex: 'none', display: 'grid', placeItems: 'center', width: '44px', height: '44px', padding: 0, border: '1px solid #cfcfcf', borderRadius: '50%', background: '#ffffff', color: '#151515' }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {music ? (
          <><path d="M9 17.5V6l10-2v11.5" /><ellipse cx="6.5" cy="17.5" rx="2.5" ry="2.2" fill="currentColor" /><ellipse cx="16.5" cy="15.5" rx="2.5" ry="2.2" fill="currentColor" />{off ? <path d="M3.5 3.5l17 17" /> : null}</>
        ) : (
          <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor" />{off ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />}</>
        )}
      </svg>
    </button>
  );
}
