// input.js — keyboard and mouse. Keys map to driving inputs; the mouse
// clicks menus and, held on either side of the car, steers. Every press is
// also queued as a one-shot event so menus can react on the tap, not the hold.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.taps = [];
    this.mouse = { x: 0, y: 0, down: false, clicked: false };
    this.canvas = canvas;

    window.addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.taps.push(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    const toGame = e => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      };
    };
    canvas.addEventListener('pointermove', e => { Object.assign(this.mouse, toGame(e)); });
    canvas.addEventListener('pointerdown', e => {
      Object.assign(this.mouse, toGame(e));
      this.mouse.down = true;
      this.mouse.clicked = true;
    });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
  }

  // Driving inputs for this frame. Mouse steering: hold left/right third.
  drive() {
    const k = this.keys;
    let left = k.has('arrowleft') || k.has('a');
    let right = k.has('arrowright') || k.has('d');
    if (this.mouse.down) {
      if (this.mouse.x < this.canvas.width * 0.42) left = true;
      if (this.mouse.x > this.canvas.width * 0.58) right = true;
    }
    return {
      left,
      right,
      up: k.has('arrowup') || k.has('w') || (this.mouse.down && this.mouse.y < this.canvas.height * 0.4),
      down: k.has('arrowdown') || k.has('s'),
      drift: k.has(' '),
    };
  }

  // Drain one-shot taps (menu navigation, pause, restart).
  takeTaps() {
    const taps = this.taps;
    this.taps = [];
    const clicked = this.mouse.clicked;
    this.mouse.clicked = false;
    return { taps, clicked, mouse: this.mouse };
  }

  tapped(taps, ...names) {
    return names.some(n => taps.includes(n));
  }
}
