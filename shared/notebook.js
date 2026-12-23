import { cardTitle } from './rules.js';

/** Facts one player learned this round, in words, with how long each one lasts. */
export function notebookFacts(view) {
  const notes = view?.you?.notes ?? [];
  const players = new Map((view?.players ?? []).map((player) => [player.id, player]));
  const mine = new Set((view?.you?.hand ?? []).map((card) => card.id));
  return notes.map((note) => fact(view, note, players, mine)).filter(Boolean);
}

function fact(view, note, players, mine) {
  const whoId = note.targetId || note.otherId;
  const who = players.get(whoId);
  const name = who?.name ?? 'They';
  if ((note.kind === 'priest' || note.kind === 'baron') && note.card) {
    const title = cardTitle(note.card.key, view.theme);
    const shown = new Set([...(who?.played ?? []), ...(who?.discarded ?? [])].map((card) => card.id));
    let shelf = 'Until that card is played, discarded, or traded, this is still what you saw.';
    if (mine.has(note.card.id)) shelf = 'That card is in your hand now.';
    else if (shown.has(note.card.id) && who?.out) shelf = 'That card was discarded, and they are out of the round.';
    else if (shown.has(note.card.id)) shelf = 'That card has been played or discarded.';
    else if (who?.out) shelf = 'They are out of the round.';
    else if (note.kind === 'priest') {
      shelf = 'On their turn they draw one more card and play one of the two. If this card is not on the table afterwards, they still hold it.';
    }
    const text = note.kind === 'priest'
      ? `You saw ${name} holding the ${title}.`
      : `${name} held the ${title} when you compared hands.`;
    return { id: `${note.kind}-${note.card.id}`, text, shelf };
  }
  if (note.kind === 'miss' && note.guess) {
    const title = cardTitle(note.guess, view.theme);
    return {
      id: `miss-${note.step}-${whoId}-${note.guess}`,
      text: `${name} did not hold the ${title} when you named it.`,
      shelf: who?.out
        ? 'They are out of the round.'
        : 'They draw a new card at the start of their next turn, so this can change.',
    };
  }
  return null;
}
