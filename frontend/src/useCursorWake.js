import { useEffect } from "react";

const GRID_SIZE = 48;
const RANGE = 210;
const CONTENT_GAP = 8;
const SURFACES = [
  ".sidebar", ".navbar", ".card", ".parking-slot-card", ".stat-card",
  ".booking-card", ".availability-stat", ".slot-toolbar", ".zone-filter",
  ".table-container",
].join(", ");
const BLOCKS = [
  SURFACES, ".sidebar-overlay", ".navbar-dropdown", ".modal-overlay",
  ".modal", ".confirm-dialog", ".auth-card", ".alert", ".empty-state",
  ".loading-container", "button", "input", "select", "textarea", "label",
  "a", "h1", "h2", "h3", "h4", "p",
].join(", ");
const BLOCK_EFFECT = ".modal-overlay, .modal, .confirm-dialog, .sidebar-overlay, .navbar-dropdown";
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const ease = (current, target, factor) => current + (target - current) * factor;

export default function useCursorWake() {
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.className = "cursor-grid-layer";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    document.body.appendChild(canvas);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const noHover = window.matchMedia("(hover: none)");

    let pointer = null;
    let point = null;
    let energy = 0;
    let frame = 0;
    let lastTime = 0;
    let width = 0;
    let height = 0;
    let scale = 1;
    const surfaceStates = new Map();

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(draw);
    }

    function resize() {
      const bounds = canvas.getBoundingClientRect();
      const nextScale = Math.min(window.devicePixelRatio || 1, 2);
      if (bounds.width === width && bounds.height === height && nextScale === scale) return;
      width = bounds.width;
      height = bounds.height;
      scale = nextScale;
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    }

    function contentRects() {
      return Array.from(document.querySelectorAll(BLOCKS), (element) => {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || getComputedStyle(element).visibility === "hidden") return null;
        return {
          left: rect.left - CONTENT_GAP,
          top: rect.top - CONTENT_GAP,
          right: rect.right + CONTENT_GAP,
          bottom: rect.bottom + CONTENT_GAP,
        };
      }).filter(Boolean);
    }

    function clearSurface(element) {
      element.removeAttribute("data-cursor-surface");
      element.style.removeProperty("--cursor-x");
      element.style.removeProperty("--cursor-y");
      element.style.removeProperty("--cursor-energy");
    }

    function updateSurfaces(active, factor, positionFactor) {
      let animating = false;
      if (active && !surfaceStates.has(active)) {
        const rect = active.getBoundingClientRect();
        surfaceStates.set(active, {
          x: clamp(pointer.x - rect.left, 0, rect.width),
          y: clamp(pointer.y - rect.top, 0, rect.height),
          energy: 0,
        });
        active.setAttribute("data-cursor-surface", "");
      }
      for (const [element, state] of surfaceStates) {
        if (!element.isConnected) {
          clearSurface(element);
          surfaceStates.delete(element);
          continue;
        }
        const isActive = element === active;
        const goal = isActive ? 1 : 0;
        state.energy = ease(state.energy, goal, factor);
        let moving = false;
        if (isActive && pointer) {
          const rect = element.getBoundingClientRect();
          const x = clamp(pointer.x - rect.left, 0, rect.width);
          const y = clamp(pointer.y - rect.top, 0, rect.height);
          state.x = ease(state.x, x, positionFactor);
          state.y = ease(state.y, y, positionFactor);
          moving = Math.abs(state.x - x) + Math.abs(state.y - y) > .3;
        }
        if (!isActive && state.energy < .012) {
          clearSurface(element);
          surfaceStates.delete(element);
          continue;
        }
        element.style.setProperty("--cursor-x", state.x.toFixed(1) + "px");
        element.style.setProperty("--cursor-y", state.y.toFixed(1) + "px");
        element.style.setProperty("--cursor-energy", state.energy.toFixed(3));
        animating ||= moving || Math.abs(state.energy - goal) > .012;
      }
      return animating;
    }

    function drawGrid(x, y, alpha) {
      const dark = document.body.classList.contains("dark-theme");
      const color = dark ? "245, 188, 100" : "164, 105, 35";
      const peak = (dark ? .85 : .58) * alpha;
      const rgba = (value) => "rgba(" + color + ", " + value + ")";
      function line(x1, y1, x2, y2, distance) {
        const strength = peak * Math.pow(Math.max(0, 1 - distance / RANGE), 1.35);
        if (strength < .006) return;
        const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
        gradient.addColorStop(0, rgba(0));
        gradient.addColorStop(.5, rgba(strength));
        gradient.addColorStop(1, rgba(0));
        ctx.strokeStyle = gradient;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      for (let gx = Math.ceil((x - RANGE) / GRID_SIZE) * GRID_SIZE; gx <= x + RANGE; gx += GRID_SIZE) {
        if (gx >= 0 && gx <= width) {
          line(gx + .5, y - RANGE, gx + .5, y + RANGE, Math.abs(gx - x));
        }
      }
      for (let gy = Math.ceil((y - RANGE) / GRID_SIZE) * GRID_SIZE; gy <= y + RANGE; gy += GRID_SIZE) {
        if (gy >= 0 && gy <= height) {
          line(x - RANGE, gy + .5, x + RANGE, gy + .5, Math.abs(gy - y));
        }
      }
      // The main grid remains behind every interface surface. Those surfaces
      // receive their own softer, clipped grid through the CSS layer above.
      for (const r of contentRects()) {
        if (r.right >= x - RANGE && r.left <= x + RANGE &&
            r.bottom >= y - RANGE && r.top <= y + RANGE) {
          ctx.clearRect(r.left, r.top, r.right - r.left, r.bottom - r.top);
        }
      }
    }

    function draw(time) {
      frame = 0;
      resize();
      ctx.clearRect(0, 0, width, height);

      if (!width || !height || reducedMotion.matches || noHover.matches) {
        for (const element of surfaceStates.keys()) clearSurface(element);
        surfaceStates.clear();
        point = null;
        energy = 0;
        lastTime = 0;
        return;
      }

      const dt = lastTime ? clamp(time - lastTime, 1, 34) : 16;
      lastTime = time;
      const positionFactor = 1 - Math.exp(-dt / 65);
      const fadeFactor = 1 - Math.exp(-dt / 105);
      const inViewport = pointer && pointer.x >= 0 && pointer.x < width && pointer.y >= 0 && pointer.y < height;
      const target = inViewport ? document.elementFromPoint(pointer.x, pointer.y) : null;
      const active = inViewport && !target?.closest(BLOCK_EFFECT);
      const surface = active ? target?.closest(SURFACES) : null;

      if (active) {
        if (!point) point = { ...pointer };
        point.x = ease(point.x, pointer.x, positionFactor);
        point.y = ease(point.y, pointer.y, positionFactor);
      }
      const goal = active ? 1 : 0;
      energy = ease(energy, goal, fadeFactor);

      if (point && energy >= .012) drawGrid(point.x, point.y, energy);
      const surfaceMoving = updateSurfaces(surface, fadeFactor, positionFactor);
      const moving = active && point && Math.abs(point.x - pointer.x) + Math.abs(point.y - pointer.y) > .3;
      if (moving || Math.abs(energy - goal) > .012 || surfaceMoving) {
        schedule();
      } else {
        lastTime = 0;
        if (!active) {
          energy = 0;
          point = null;
          ctx.clearRect(0, 0, width, height);
        }
      }
    }

    function onMove(event) {
      if (event.pointerType !== "mouse") {
        hide();
        return;
      }
      pointer = { x: event.clientX, y: event.clientY };
      schedule();
    }

    function hide() {
      pointer = null;
      schedule();
    }

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.addEventListener("blur", hide);
    document.documentElement.addEventListener("pointerleave", hide);
    document.addEventListener("transitionend", schedule);
    document.addEventListener("animationend", schedule);
    reducedMotion.addEventListener("change", schedule);
    noHover.addEventListener("change", schedule);

    // Exclude the inline style and data attributes this effect itself writes
    // to avoid an observer/animation loop once the pointer stops moving.
    const observer = new MutationObserver(schedule);
    const root = document.getElementById("root");
    if (root) observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden"] });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    schedule();

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("blur", hide);
      document.documentElement.removeEventListener("pointerleave", hide);
      document.removeEventListener("transitionend", schedule);
      document.removeEventListener("animationend", schedule);
      reducedMotion.removeEventListener("change", schedule);
      noHover.removeEventListener("change", schedule);
      for (const element of surfaceStates.keys()) clearSurface(element);
      surfaceStates.clear();
      canvas.remove();
    };
  }, []);
}
