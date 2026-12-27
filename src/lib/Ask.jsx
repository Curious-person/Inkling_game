import React, { useEffect, useRef } from 'react';
import './Ask.css';

/* Asks before something that cannot be undone. Escape and the main button both stay */
export default function Ask({ question, stay, go, onStay, onGo }) {
  const box = useRef(null);
  useEffect(() => { const el = box.current; el.showModal(); return () => { if (el.open) el.close(); }; }, []);
  return (
    <dialog ref={box} className="ask" role="alertdialog" aria-labelledby="ask-q" onClose={onStay}>
      <p id="ask-q">{question}</p>
      <div>
        <button type="button" className="ask-stay" autoFocus onClick={() => box.current.close()}>{stay}</button>
        <button type="button" onClick={onGo}>{go}</button>
      </div>
    </dialog>
  );
}
