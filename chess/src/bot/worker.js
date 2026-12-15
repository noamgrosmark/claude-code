// Web Worker wrapper so the UI stays responsive while the bot thinks.
import { chooseMove } from './bot.js';

self.onmessage = ({ data: { id, fen, elo, history } }) => {
  self.postMessage({ id, move: chooseMove(fen, elo, { history }) });
};
