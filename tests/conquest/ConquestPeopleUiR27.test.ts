// @vitest-environment jsdom
// PEOPLE (r27): every face opens its sitter's page, through one handler
// (`openPerson`): a face in a list, a scene, the family tree, a name. Faces
// look it (a pointer, a ring on hover, a focus outline) and answer the
// keyboard (Enter and Space). A window they're clicked from steps aside, with
// a way back while it's still there.

import { readFileSync } from "fs";
import { html, render, type TemplateResult } from "lit";
import { describe, expect, test } from "vitest";
import {
  charLink,
  faceOpen,
  type GameUi,
  type Modal,
  openPerson,
  token,
} from "../../src/conquest/client/ui/Context";
import {
  dynastyPage,
  dynastyPick,
} from "../../src/conquest/client/ui/Dynasty";
import { familyTreeModal } from "../../src/conquest/client/ui/FamilyTree";
import { canUnpark, parkedName } from "../../src/conquest/client/ui/Park";
import { stage } from "../../src/conquest/client/ui/Scene";
import { makeCharacter, marry } from "../../src/conquest/engine/Characters";
import { meOf, peopleHere } from "../../src/conquest/engine/LifeQueries";
import type { Character } from "../../src/conquest/engine/Types";
import { lifeOf, map, world } from "./LifeUtil";

function game(withPerson = true) {
  const g = world({ start: 1700, seed: 21 });
  g.aiEnabled = false;
  const life = lifeOf(g);
  const me = meOf(g.s, life)!;
  const people: number[] = [];
  const opened: unknown[] = [];
  const modals: unknown[] = [];
  const ui = {
    s: g.s,
    w: g.w,
    life,
    me,
    map,
    seat: life.seat,
    open: (v: unknown) => opened.push(v),
    modal: (m: unknown) => modals.push(m),
    redraw: () => undefined,
    ...(withPerson ? { person: (c: number) => people.push(c) } : {}),
  } as unknown as GameUi;
  const other = peopleHere(g.s, life.prov, life).find(
    (c) => !g.s.lives.some((l) => l.c === c.id),
  )!;
  return { g, life, me, ui, people, opened, modals, other };
}

function mount(t: TemplateResult): HTMLDivElement {
  const div = document.createElement("div");
  document.body.appendChild(div);
  render(t, div);
  return div;
}

const key = (el: Element, k: string) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

describe("a face opens its sitter's page", () => {
  test("by click, Enter or Space, and it says so", () => {
    const { ui, people, other } = game();
    const div = mount(html`${token(ui, other, "small")}`);
    const face = div.querySelector<HTMLElement>(".cq-portrait")!;
    expect(face.classList.contains("cq-face")).toBe(true);
    expect(face.getAttribute("role")).toBe("button");
    expect(face.getAttribute("tabindex")).toBe("0");
    expect(face.getAttribute("aria-label")).toMatch(/open their page/);
    face.click();
    key(face, "Enter");
    key(face, " ");
    key(face, "a");
    expect(people).toEqual([other.id, other.id, other.id]);
  });

  test("your own face opens your page; no face, or one inside what opens it already, stays a picture", () => {
    const { ui, people, me, other } = game();
    const div = mount(
      html`${token(ui, me, "small")} ${token(ui, undefined, "small")}
      ${token(ui, other, "small", false)}`,
    );
    const faces = div.querySelectorAll<HTMLElement>(".cq-portrait");
    expect(faces[0].getAttribute("aria-label")).toBe("Your page");
    faces[0].click();
    expect(people).toEqual([me.id]);
    expect(faces[1].classList.contains("empty")).toBe(true);
    expect(faces[1].getAttribute("role")).toBeNull();
    expect(faces[2].getAttribute("role")).toBe("img");
    expect(faces[2].hasAttribute("tabindex")).toBe(false);
    faces[2].click();
    expect(people).toEqual([me.id]);
    expect(faceOpen(ui, undefined)).toBeUndefined();
  });

  test("a face in a row that does something else opens the page, and not the row's own deed", () => {
    const { ui, people, other } = game();
    let toggled = 0;
    const div = mount(
      html`<button class="row" @click=${() => toggled++}>
        ${token(ui, other, "small")} <b>${other.first}</b>
      </button>`,
    );
    div.querySelector<HTMLElement>(".cq-face")!.click();
    expect(people).toEqual([other.id]);
    expect(toggled).toBe(0);
    div.querySelector<HTMLElement>("b")!.click();
    expect(toggled).toBe(1);
  });

  test("in a scene (a letter, a word with someone) both faces open their pages", () => {
    const { g, ui, people, me, other } = game();
    const div = mount(
      stage(ui, {
        scene: "tavern",
        other,
        me: "neutral",
        them: "smile",
        day: g.s.day,
      }),
    );
    const them = div.querySelector<HTMLElement>(
      ".cq-scene-figure.them .cq-face",
    )!;
    const you = div.querySelector<HTMLElement>(
      ".cq-scene-figure.you .cq-face",
    )!;
    them.click();
    you.click();
    expect(people).toEqual([other.id, me.id]);
  });

  test("names go the same way, and without the window's help the drawer opens", () => {
    const a = game();
    const div = mount(charLink(a.ui, a.other));
    div.querySelector<HTMLButtonElement>("button")!.click();
    expect(a.people).toEqual([a.other.id]);
    const b = game(false);
    openPerson(b.ui, b.other.id);
    openPerson(b.ui, 987654); // nobody: nothing happens
    expect(b.opened).toEqual([{ k: "char", c: b.other.id }]);
  });

  test("the family tree's big window steps aside for a card, rather than closing", () => {
    const { g, life, ui, people, modals } = game();
    const me = meOf(g.s, life)!;
    const wife: Character = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: g.s.nations[me.nation].culture,
      religion: me.religion,
      female: true,
      age: 22,
      first: "Mary",
      family: "Cole",
    });
    marry(g.s, me, wife);
    const div = mount(familyTreeModal(ui));
    const card = [
      ...div.querySelectorAll<HTMLButtonElement>(".cq-kin-card"),
    ].find((b) => /Mary/.test(b.textContent ?? ""))!;
    expect(card).toBeDefined();
    card.click(); // a key's click (detail 0)
    expect(people).toEqual([wife.id]);
    expect(modals).toEqual([]);
  });

  test("in the dynasty, the chosen one's face opens their page; on the chart a face chooses", () => {
    const { ui, people, me } = game();
    dynastyPick({ house: -1, who: null, view: "tree" });
    const div = mount(dynastyPage(ui));
    expect(div.querySelectorAll(".cq-dyn-card .cq-face")).toHaveLength(0);
    const face = div.querySelector<HTMLElement>(".cq-dyn-life-face.cq-face");
    expect(face).not.toBeNull();
    face!.click();
    expect(people).toEqual([me.id]);
  });

  test("a window set aside can be gone back to while it's still there", () => {
    const { life } = game();
    const ev: Modal = { k: "event", id: 4242 };
    expect(parkedName(ev)).toBe("the scene");
    expect(parkedName({ k: "tree" })).toBe("the family tree");
    expect(parkedName({ k: "menu" })).toBe("the window");
    expect(canUnpark({ k: "tree" }, life)).toBe(true);
    expect(canUnpark(ev, life)).toBe(false); // answered meanwhile
    life.events.push({
      id: 4242,
      key: "x",
      title: "",
      text: "",
      choices: [],
      ctx: {},
      day: 0,
    } as never);
    expect(canUnpark(ev, life)).toBe(true);
    expect(canUnpark(null, life)).toBe(false);
  });

  test("faces look clickable: a pointer, a ring on hover, a focus outline", () => {
    const css = readFileSync("src/conquest/client/people.css", "utf8");
    expect(css).toMatch(/\.cq-portrait\.cq-face\s*\{[^}]*cursor:\s*pointer/);
    expect(css).toMatch(/\.cq-portrait\.cq-face:hover/);
    expect(css).toMatch(/\.cq-portrait\.cq-face:focus-visible/);
    const main = readFileSync("src/conquest/client/Main.ts", "utf8");
    expect(main).toMatch(/import "\.\/people\.css"/);
  });
});
