import React, { useLayoutEffect } from 'react';
import { SoundKit } from '../engines/sound.js';
import { Live } from '../lib/live.js';
import { isRemembered } from '../lib/me.js';
import { cleanCode } from '../lib/rooms.js';
import { goTo } from '../lib/route.js';
import Game from './Game.jsx';
import Guest from './Guest.jsx';
import Lobby from './Lobby.jsx';
import Results from './Results.jsx';
import Trouble from './Trouble.jsx';
import './Room.css';

const LINGER = 1800; // ms the finished grid stays, so the last moment can land
export const NOT_SAVED = 'This browser does not save anything, so a refresh means joining again.';

/* The lobby, the game and the results share one address, so without this a new screen would keep the last one's scroll */
function Top({ of, round }) {
  useLayoutEffect(() => { scrollTo(0, 0); }, [of, round]);
  return null;
}

/* One room, at "/k7tqmz". It owns the live connection and shows whichever screen the server's state calls for,
   so a refresh puts anyone back where they were. */
export default class Room extends React.Component {
  constructor(props) {
    super(props);
    const { code } = cleanCode(props.code);
    this.whole = code.length === 6 && code === props.code.toLowerCase(); // anything else cannot be a room
    this.code = code; this.state = { linger: null, calling: false };
    this.leave = async () => { this.setState({ calling: true }); await this.live.leave(); if (!this.gone) goTo('/'); };
    this.cancel = () => { this.cancelled = this.live.cancel(); };
  }
  componentDidMount() {
    if (!this.whole) return;
    if (location.pathname !== '/' + this.code) history.replaceState(null, '', '/' + this.code);
    this.live = new Live(this.code);
    this.live.subscribe(() => this.changed());
    this.forceUpdate();
  }
  componentWillUnmount() { this.gone = true; clearTimeout(this.starting); clearTimeout(this.lingering); this.live?.close(); }
  changed() {
    if (this.gone) return;
    const { live } = this, { room } = live;
    if (this.cancelled && live.phase === 'no') { goTo('/'); return; }
    if (live.phase === 'in' && !this.greeted) { this.greeted = true; if (!isRemembered() && !live.note) { live.say(NOT_SAVED, 9000); return; } }
    if (room?.status === 'results' && this.shown === 'game' && this.state.linger !== room.game?.id) {
      SoundKit.music(null);
      this.setState({ linger: room.game?.id }); clearTimeout(this.lingering);
      this.lingering = setTimeout(() => { this.shown = ''; this.setState({ linger: null }); }, LINGER);
    }
    // The grid opens at the same moment for everyone, by the server's clock
    clearTimeout(this.starting);
    const wait = room?.status === 'playing' ? room.game.startsAt - live.now() : 0;
    if (wait > 0) this.starting = setTimeout(() => this.changed(), Math.min(wait + 5, 2 ** 30));
    this.forceUpdate();
  }
  /* Which screen, or null while connecting */
  screen() {
    const { live } = this;
    if (!this.whole) return <Trouble why="incomplete" />;
    if (!live) return null;
    if (live.phase === 'no') return <Trouble why={live.why} wait={live.wait} onAgain={() => live.again()} />;
    if (live.phase === 'replaced') return <Trouble why="replaced" onAgain={() => live.again()} />;
    if (live.phase === 'guest') return <Guest live={live} preview={live.preview} joining={live.joining} problem={live.problem} freed={live.freed} />;
    if (live.phase !== 'in') return null;
    const { room } = live, { game } = room, props = { room, live, onLeave: this.leave };
    if (room.status === 'playing' && live.now() >= game.startsAt || (room.status === 'results' && this.state.linger === game?.id)) { this.shown = 'game'; return <Game key={game.id} {...props} />; }
    if (room.status === 'results' && game.players.some((p) => p.id === room.you)) { this.shown = 'results'; return <Results key={game.id} {...props} early={live.early} />; }
    this.shown = 'lobby'; return <Lobby {...props} onCancel={this.cancel} />;
  }
  render() {
    const { live } = this, screen = this.screen();
    const note = live?.lost && live.phase !== 'connecting' ? 'Reconnecting' : live?.note?.text;
    return (
      <div className="screen-room">
        <Top of={screen?.type} round={screen?.key} />
        {screen ?? <main className="room-wait"><p role="status">{live?.lost ? 'We could not reach the game. Trying again.' : 'Opening the game'}</p></main>}
        <div className="room-note" role="status">{note ? <span key={live.lost ? 'lost' : live.note.key}>{live.lost ? <i aria-hidden="true" /> : null}{note}</span> : null}</div>
      </div>
    );
  }
}
