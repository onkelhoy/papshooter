import type { Death, Mode, Round, Score, Size } from "./types";

export const ROUND_SECONDS = 600;
const PAUSE_SECONDS = 14;
/** Kills that end a round: your own, or your team's. */
export const LIMIT: Record<Mode, number> = { free: 20, teams: 40 };

export const newRound = (mode: Mode, hour: number, size: Size, number = 1, scores: Score[] = []): Round => ({ number, mode, size, left: ROUND_SECONDS, over: false, hour, scores: scores.map(score => ({ ...score, kills: 0, deaths: 0 })) });

export const teamKills = (round: Round, team: number) => round.scores.reduce((sum, score) => sum + (score.team === team ? score.kills : 0), 0);

/** Best first. */
export const ranked = (scores: readonly Score[]) => [...scores].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);

/** Someone came in: in the smaller team, or with their old score when they come `back`. */
export function enter(round: Round, id: string, name: string, back?: string) {
    const known = round.scores.find(score => score.id === id || score.id === back);
    if (known) { known.id = id; known.name = name; return; }
    const reds = round.scores.filter(({ team }) => team === 0).length;
    round.scores.push({ id, name, team: reds * 2 > round.scores.length ? 1 : 0, kills: 0, deaths: 0 });
}

export function count(round: Round, victim: string, { by }: Death) {
    if (round.over) return;
    const dead = round.scores.find(({ id }) => id === victim), killer = round.scores.find(({ id }) => id === by);
    if (dead) dead.deaths++;
    if (killer && killer !== dead) killer.kills++;
    const most = round.mode === "teams" ? Math.max(teamKills(round, 0), teamKills(round, 1)) : Math.max(0, ...round.scores.map(({ kills }) => kills));
    if (most >= LIMIT[round.mode]) { round.over = true; round.left = PAUSE_SECONDS; }
}

/** Time goes by. Returns the round to go on with. */
export function pass(round: Round, seconds: number): Round {
    round.left = Math.max(0, round.left - seconds);
    if (round.left > 0) return round;
    if (round.over) return newRound(round.mode, round.hour, round.size, round.number + 1, round.scores);
    round.over = true;
    round.left = PAUSE_SECONDS;
    return round;
}
