// Keyboard and pointer control for the table. Input is polled by the physics loop;
// this module only keeps the pressed state and forwards launches.

const LEFT_KEYS = new Set(["arrowleft", "z", "a"]);
const RIGHT_KEYS = new Set(["arrowright", "m", "d"]);

export function bindInput({ win, canvas, getTable, onChange, onLaunch }) {
  const pressed = { left: false, right: false };
  const pointers = new Map();

  const sync = () => {
    const table = getTable();
    if (!table) return;
    table.setFlippers({ left: pressed.left, right: pressed.right });
    onChange?.(table.snapshot());
  };

  const setSide = (side, down) => {
    if (pressed[side] === down) return;
    pressed[side] = down;
    sync();
  };

  const onKeyDown = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (LEFT_KEYS.has(key)) {
      event.preventDefault();
      setSide("left", true);
      return;
    }
    if (RIGHT_KEYS.has(key)) {
      event.preventDefault();
      setSide("right", true);
      return;
    }
    if (key === " " || key === "enter") {
      event.preventDefault();
      if (event.repeat) return;
      onLaunch();
    }
  };

  const onKeyUp = (event) => {
    const key = event.key.toLowerCase();
    if (LEFT_KEYS.has(key)) {
      event.preventDefault();
      setSide("left", false);
    } else if (RIGHT_KEYS.has(key)) {
      event.preventDefault();
      setSide("right", false);
    }
  };

  const release = () => {
    pressed.left = false;
    pressed.right = false;
    pointers.clear();
    sync();
  };

  const sideAt = (event) => {
    const rect = canvas.getBoundingClientRect();
    return event.clientX - rect.left < rect.width / 2 ? "left" : "right";
  };

  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    const table = getTable();
    if (!table) return;
    if (table.phase !== "playing") {
      onLaunch();
      return;
    }
    const side = sideAt(event);
    pointers.set(event.pointerId, side);
    setSide(side, true);
  });

  const onPointerUp = (event) => {
    const side = pointers.get(event.pointerId);
    if (!side) return;
    pointers.delete(event.pointerId);
    if (![...pointers.values()].includes(side)) setSide(side, false);
  };

  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  win.addEventListener("keydown", onKeyDown);
  win.addEventListener("keyup", onKeyUp);
  win.addEventListener("blur", release);
}
