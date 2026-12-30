// DTD: keyboard and mouse (with the pointer locked to the game), and a
// gamepad if one's plugged in, read once a frame into one set of controls.

export interface Controls {
  /** -1..1: right, and forward. */
  moveX: number;
  moveY: number;
  /** Camera turn this frame (radians). */
  lookX: number;
  lookY: number;
  run: boolean;
  jump: boolean;
  handbrake: boolean;
  fire: boolean;
  aim: boolean;
  horn: boolean;
  /** Pressed this frame. */
  enter: boolean;
  interact: boolean;
  reload: boolean;
  weaponNext: boolean;
  weaponPrev: boolean;
  weaponSlot: number;
  map: boolean;
  pause: boolean;
  chat: boolean;
  camera: boolean;
  giveUp: boolean;
  /** Space, E or Enter pressed: the next line of dialogue. */
  next: boolean;
  /** Throttle -1..1 and steering -1..1 for driving. */
  throttle: number;
  steer: number;
}

const EDGES = [
  "KeyF",
  "KeyE",
  "KeyR",
  "KeyM",
  "Escape",
  "KeyT",
  "KeyV",
  "KeyQ",
  "KeyG",
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
];

export class Input {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private dx = 0;
  private dy = 0;
  private wheel = 0;
  private buttons = 0;
  private clicked = 0;
  /** Typing in the chat box: the game ignores keys. */
  typing = false;
  sensitivity = 1;
  invertY = false;
  private padPrev: boolean[] = [];

  constructor(private readonly el: HTMLElement) {
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    el.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("mousemove", this.onMove);
    el.addEventListener("wheel", this.onWheel, { passive: true });
    el.addEventListener("contextmenu", this.onContext);
  }

  get locked(): boolean {
    return document.pointerLockElement === this.el;
  }

  lock(): void {
    if (!this.locked) {
      try {
        const r = this.el.requestPointerLock() as unknown as
          | Promise<void>
          | undefined;
        r?.catch?.(() => {});
      } catch {
        // not allowed now (no click yet): the next click asks again
      }
    }
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  private onKey = (e: KeyboardEvent) => {
    if (this.typing) return;
    if (e.code === "Tab" || e.code === "Space" || e.code.startsWith("Arrow"))
      e.preventDefault();
    if (!this.down.has(e.code)) this.pressed.add(e.code);
    this.down.add(e.code);
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.down.delete(e.code);
  };
  private onBlur = () => {
    this.down.clear();
    this.buttons = 0;
  };
  private onMouseDown = (e: MouseEvent) => {
    if (!this.locked) {
      this.lock();
      return;
    }
    this.buttons |= 1 << e.button;
    this.clicked |= 1 << e.button;
  };
  private onMouseUp = (e: MouseEvent) => {
    this.buttons &= ~(1 << e.button);
  };
  private onMove = (e: MouseEvent) => {
    if (!this.locked) return;
    this.dx += e.movementX;
    this.dy += e.movementY;
  };
  private onWheel = (e: WheelEvent) => {
    this.wheel += Math.sign(e.deltaY);
  };
  private onContext = (e: Event) => e.preventDefault();

  /** The controls for this frame (clears this frame's presses). */
  read(): Controls {
    const k = (c: string) => this.down.has(c);
    const p = (c: string) => this.pressed.has(c);
    const s = 0.0022 * this.sensitivity;
    const c: Controls = {
      moveX:
        (k("KeyD") || k("ArrowRight") ? 1 : 0) -
        (k("KeyA") || k("ArrowLeft") ? 1 : 0),
      moveY:
        (k("KeyW") || k("ArrowUp") ? 1 : 0) -
        (k("KeyS") || k("ArrowDown") ? 1 : 0),
      lookX: this.dx * s,
      lookY: this.dy * s * (this.invertY ? -1 : 1),
      run: k("ShiftLeft") || k("ShiftRight"),
      jump: k("Space"),
      handbrake: k("Space"),
      fire: (this.buttons & 1) !== 0 || (this.clicked & 1) !== 0,
      aim: (this.buttons & 4) !== 0,
      horn: k("KeyH"),
      enter: p("KeyF"),
      interact: p("KeyE"),
      reload: p("KeyR"),
      weaponNext: this.wheel > 0,
      weaponPrev: this.wheel < 0,
      weaponSlot: [1, 2, 3, 4, 5].find((n) => p(`Digit${n}`)) ?? 0,
      map: p("KeyM"),
      pause: p("Escape") || p("KeyP"),
      chat: p("KeyT") || p("Enter"),
      camera: p("KeyV"),
      giveUp: p("KeyG"),
      next: p("Space") || p("KeyE") || p("Enter"),
      throttle: 0,
      steer: 0,
    };
    c.throttle = c.moveY;
    c.steer = c.moveX;
    this.pad(c);
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.clicked = 0;
    this.pressed.clear();
    return c;
  }

  /** A standard-mapping gamepad, if any. */
  private pad(c: Controls): void {
    const pads = navigator.getGamepads?.() ?? [];
    const g = [...pads].find((x) => x && x.mapping === "standard");
    if (!g) return;
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    const b = (i: number) => g.buttons[i]?.pressed ?? false;
    const edge = (i: number) => {
      const now = b(i);
      const was = this.padPrev[i] ?? false;
      this.padPrev[i] = now;
      return now && !was;
    };
    const lx = dz(g.axes[0] ?? 0);
    const ly = dz(g.axes[1] ?? 0);
    if (lx || ly) {
      c.moveX = lx;
      c.moveY = -ly;
      c.steer = lx;
    }
    c.lookX += dz(g.axes[2] ?? 0) * 0.05 * this.sensitivity;
    c.lookY +=
      dz(g.axes[3] ?? 0) * 0.04 * this.sensitivity * (this.invertY ? -1 : 1);
    const rt = g.buttons[7]?.value ?? 0;
    const lt = g.buttons[6]?.value ?? 0;
    if (rt > 0.05 || lt > 0.05) c.throttle = rt - lt;
    else if (ly) c.throttle = -ly;
    c.fire ||= rt > 0.5;
    c.aim ||= lt > 0.5;
    c.jump ||= b(0);
    c.handbrake ||= b(0) || b(5);
    c.run ||= b(10) || b(1);
    c.enter ||= edge(3);
    c.interact ||= edge(2);
    c.next ||= edge(0) || edge(2);
    c.reload ||= edge(4) && false;
    c.weaponNext ||= edge(5) && !b(0);
    c.weaponPrev ||= edge(4);
    c.map ||= edge(8);
    c.pause ||= edge(9);
    c.camera ||= edge(11);
    c.horn ||= b(11);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.el.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("mousemove", this.onMove);
    this.el.removeEventListener("wheel", this.onWheel);
    this.el.removeEventListener("contextmenu", this.onContext);
    this.unlock();
  }
}

export { EDGES };
