// DTD: talking. A box at the bottom of the screen: who's speaking, their
// line typed out, then the choices (1-3, or click). Space or E moves on.
// With friends in the room, everyone sees the lines; the one running the
// quest makes the choice once the others' votes are in (or the timer runs
// out), and a tie goes to them.

import type { Choice, Line } from "../../engine/Mission";

export class Dialogue {
  private readonly el: HTMLDivElement;
  private lines: Line[] = [];
  private choices: Choice[] = [];
  private i = 0;
  private shown = 0;
  private done: ((choice: number) => void) | null = null;
  private votes = new Map<number, number>();
  /** Seconds left to vote, when friends are voting. */
  voteLeft = 0;
  /** Whether this player chooses (false: a friend's quest, just watching). */
  private mine = true;
  open = false;

  constructor(host: HTMLElement) {
    this.el = document.createElement("div");
    this.el.className = "dp-talk";
    host.appendChild(this.el);
    this.el.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (b?.dataset.i) this.pick(Number(b.dataset.i));
      else this.next();
    });
  }

  /** Shows lines (and then choices); `done` gets the choice (or -1). */
  say(
    lines: Line[],
    choices: Choice[],
    done: ((choice: number) => void) | null,
    mine = true,
  ): void {
    this.lines = lines;
    this.choices = choices;
    this.i = 0;
    this.shown = 0;
    this.done = done;
    this.mine = mine;
    this.votes.clear();
    this.voteLeft = 0;
    this.open = true;
    this.el.classList.add("show");
    this.draw();
  }

  close(): void {
    this.open = false;
    this.el.classList.remove("show");
    this.done = null;
  }

  private get atChoices(): boolean {
    return (
      this.i >= this.lines.length - 1 &&
      this.shown >= (this.lines[this.i]?.say.length ?? 0) &&
      this.choices.length > 0
    );
  }

  /** Space / E / click: finish the line, or the next one, or close. */
  next(): void {
    if (!this.open) return;
    const line = this.lines[this.i];
    if (line && this.shown < line.say.length) {
      this.shown = line.say.length;
      this.draw();
      return;
    }
    if (this.i < this.lines.length - 1) {
      this.i++;
      this.shown = 0;
      this.draw();
      return;
    }
    if (this.choices.length) return;
    if (!this.mine) return;
    const d = this.done;
    this.close();
    d?.(-1);
  }

  /** A choice: chosen at once (alone), or a vote (with friends). */
  pick(i: number): void {
    if (!this.open || !this.atChoices || i < 0 || i >= this.choices.length)
      return;
    this.onPick?.(i);
    if (this.voting) {
      this.votes.set(this.me, i);
      this.draw();
      return;
    }
    if (!this.mine) return;
    const d = this.done;
    this.close();
    d?.(i);
  }

  /** Voting with friends: the room's members and this player's pid. */
  voting = false;
  me = 0;
  onPick: ((i: number) => void) | null = null;

  vote(pid: number, i: number): void {
    this.votes.set(pid, i);
    this.draw();
  }

  get allVotes(): Map<number, number> {
    return this.votes;
  }

  /** Each frame: types the line out. */
  update(dt: number): void {
    if (!this.open) return;
    const line = this.lines[this.i];
    if (line && this.shown < line.say.length) {
      this.shown = Math.min(line.say.length, this.shown + dt * 55);
      this.draw();
    }
    if (this.voteLeft > 0) {
      this.voteLeft -= dt;
      this.draw();
    }
  }

  /** The vote's over: the host's game says what won. */
  finishVote(choice: number): void {
    const d = this.done;
    this.close();
    d?.(choice);
  }

  private draw(): void {
    const line = this.lines[this.i];
    const text = line ? line.say.slice(0, Math.floor(this.shown)) : "";
    const choices = this.atChoices
      ? `<div class="dp-talk-choices">${this.choices
          .map((c, k) => {
            const n = [...this.votes.values()].filter((v) => v === k).length;
            return `<button data-i="${k}"><kbd>${k + 1}</kbd>${esc(c.text)}${this.voting && n ? ` <small>${n} vote${n > 1 ? "s" : ""}</small>` : ""}</button>`;
          })
          .join(
            "",
          )}${this.voting && this.voteLeft > 0 ? `<div class="dp-talk-timer">Voting: ${Math.ceil(this.voteLeft)}s</div>` : ""}${!this.mine && !this.voting ? `<div class="dp-talk-timer">Your friend is choosing…</div>` : ""}</div>`
      : `<div class="dp-talk-more">${this.i < this.lines.length - 1 || this.shown < (line?.say.length ?? 0) ? "Space ▸" : this.mine ? "Space to continue" : ""}</div>`;
    this.el.innerHTML = `<div class="dp-talk-box"><div class="dp-talk-who">${esc(line?.who ?? "")}</div><div class="dp-talk-say">${esc(text)}</div>${choices}</div>`;
  }

  dispose(): void {
    this.el.remove();
  }
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
