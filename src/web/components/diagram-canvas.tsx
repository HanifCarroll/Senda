import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
  type RefObject,
} from "react";
import { Minus, Plus } from "lucide-react";
import { safeSvg } from "@/lib/svg";
import { bindDiagramGestures } from "@/lib/diagram-gesture-machine";
import type { DiagramView, ModelElement } from "@/lib/types";
import { Alert, AlertTitle, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";

export interface CanvasControls {
  zoom: (factor: number) => void;
  fit: () => void;
  actual: () => void;
  // Pan, without zooming, until this element is centered sideways and wholly in view.
  show: (id: string) => void;
}
interface Camera {
  x: number;
  y: number;
  scale: number;
  fitted: boolean;
}
interface Props {
  view: DiagramView;
  elements: ModelElement[];
  selected?: string;
  focusRequest: number;
  storageKey: string;
  onSelect: (id: string) => void;
  onZoom: (zoom: number) => void;
  isSelectable?: (element: ModelElement) => boolean;
  // Open at this zoom from the view's top left corner when these elements fit side by side. When they don't,
  // open with the first centered sideways, as show() leaves it. A view opened this way always opens the same,
  // so its camera isn't remembered across page loads.
  frame?: { ids: string[]; scale: number };
  ref: Ref<CanvasControls>;
}

export function ZoomControls({ canvas, zoom }: { canvas: RefObject<CanvasControls | null>; zoom: number }) {
  return (
    <>
      <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => canvas.current?.zoom(1 / 1.2)}>
        <Minus />
      </Button>
      <Button variant="ghost" className="px-1.5 sm:px-2.5" aria-label={`${zoom}%, reset zoom to actual size`} title="Reset to actual size" onClick={() => canvas.current?.actual()}>
        <output className="min-w-8 text-center text-xs tabular-nums sm:min-w-10" aria-label="Zoom level">{zoom}%</output>
      </Button>
      <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => canvas.current?.zoom(1.2)}>
        <Plus />
      </Button>
      <Button variant="outline" className="px-2 text-xs sm:px-2.5 sm:text-sm" onClick={() => canvas.current?.fit()}>
        Fit view
      </Button>
    </>
  );
}

export function DiagramCanvas({
  view,
  elements,
  selected,
  focusRequest,
  storageKey,
  onSelect,
  onZoom,
  isSelectable,
  frame,
  ref,
}: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const controls = useRef<
    CanvasControls & {
      select?: (id: string | undefined, focus: boolean) => void;
    }
  >(null);
  const saved = useRef(new Map<string, Camera>());
  const consumedFocus = useRef(0);
  const callbacks = useRef({ onSelect, onZoom, isSelectable });
  callbacks.current = { onSelect, onZoom, isSelectable };
  const [error, setError] = useState("");
  useImperativeHandle(
    ref,
    () => ({
      zoom: (n) => controls.current?.zoom(n),
      fit: () => controls.current?.fit(),
      actual: () => controls.current?.actual(),
      show: (id) => controls.current?.show(id),
    }),
    [],
  );

  useEffect(() => {
    const host = stage.current!;
    const abort = new AbortController();
    let observer: ResizeObserver | undefined;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    let panFrame = 0;
    const key = `senda.camera.v1:${storageKey}:${view.elementId}`;
    let flush = () => {};
    try {
      const svg = safeSvg(view.svg);
      host.replaceChildren(svg);
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.setAttribute("preserveAspectRatio", "xMinYMin meet");
      const box = svg.viewBox.baseVal;
      const original = {
        x: box.x,
        y: box.y,
        width: box.width || view.width,
        height: box.height || view.height,
      };
      let stored: Camera | undefined;
      try {
        const candidate = frame ? null : JSON.parse(sessionStorage.getItem(key) || "null");
        if (
          candidate &&
          [candidate.x, candidate.y, candidate.scale].every(Number.isFinite) &&
          candidate.scale >= 0.05 &&
          candidate.scale <= 4
        )
          stored = { ...candidate, fitted: !!candidate.fitted };
      } catch {
        /* Camera persistence is optional. */
      }
      let camera: Camera = saved.current.get(view.elementId) ||
        stored || { ...original, scale: 1, fitted: true };
      flush = () => {
        if (frame) return;
        try {
          sessionStorage.setItem(key, JSON.stringify(camera));
        } catch {
          /* Browser storage is optional. */
        }
      };
      const size = () => ({
        width: host.clientWidth || 1,
        height: host.clientHeight || 1,
      });
      let previousSize = size();
      function draw() {
        if (!host.clientWidth || !host.clientHeight) return;
        const { width, height } = size();
        svg.setAttribute(
          "viewBox",
          `${camera.x} ${camera.y} ${width / camera.scale} ${height / camera.scale}`,
        );
        callbacks.current.onZoom(Math.round(camera.scale * 100));
        saved.current.set(view.elementId, { ...camera });
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flush, 120);
      }
      function fit(initial = false) {
        if (!host.clientWidth || !host.clientHeight) return;
        const { width, height } = size();
        const scale = Math.max(
          0.2,
          Math.min(1.4, width / original.width, height / original.height),
        );
        const narrow = width < 768;
        camera =
          initial && scale < 1 && !narrow
            ? { x: original.x, y: original.y, scale: 1, fitted: false }
            : {
                scale,
                x: original.x + original.width / 2 - width / scale / 2,
                y: original.y + original.height / 2 - height / scale / 2,
                fitted: !initial || narrow,
              };
        draw();
      }
      function zoomTo(
        scale: number,
        x = host.clientWidth / 2,
        y = host.clientHeight / 2,
      ) {
        scale = Math.min(4, Math.max(0.2, scale));
        camera.x += x / camera.scale - x / scale;
        camera.y += y / camera.scale - y / scale;
        camera.scale = scale;
        camera.fitted = false;
        draw();
      }
      const groups = [...svg.querySelectorAll<SVGGElement>("g[data-id]")];
      const catalog = new Map(elements.map((e) => [e.id, e]));
      const selectable = new Set(
        elements
          .filter((e) => !callbacks.current.isSelectable || callbacks.current.isSelectable(e))
          .map((e) => e.id),
      );
      const nodes = new Map(groups.map((g) => [g.dataset.id!, g]));
      for (const node of groups) {
        const item = catalog.get(node.dataset.id!);
        if (!item || !selectable.has(item.id)) continue;
        node.setAttribute("tabindex", "0");
        node.setAttribute("role", "button");
        node.setAttribute("aria-label", item.label);
        node.setAttribute("aria-pressed", "false");
        node.classList.add("diagram-element");
        if (item.source && item.target) {
          for (const line of node.querySelectorAll("path,polyline")) {
            const hit = line.cloneNode() as SVGElement;
            hit.removeAttribute("marker-start");
            hit.removeAttribute("marker-end");
            hit.classList.add("connection-hit");
            node.append(hit);
          }
        }
      }
      function select(id: string | undefined, focus: boolean) {
        for (const node of groups) {
          node.classList.toggle("is-selected", node.dataset.id === id);
          node.setAttribute("aria-pressed", String(node.dataset.id === id));
        }
        const node = id ? nodes.get(id) : undefined;
        if (focus && node) {
          const rect = node.getBoundingClientRect(),
            outer = host.getBoundingClientRect(),
            { width, height } = size();
          const x =
            camera.x + (rect.left - outer.left + rect.width / 2) / camera.scale;
          const y =
            camera.y + (rect.top - outer.top + rect.height / 2) / camera.scale;
          const scale = Math.max(
            0.2,
            Math.min(
              1.5,
              width / (rect.width / camera.scale + 100),
              height / (rect.height / camera.scale + 100),
            ),
          );
          camera = {
            scale,
            x: x - width / scale / 2,
            y: y - height / scale / 2,
            fitted: false,
          };
          draw();
          host.focus({ preventScroll: true });
        }
      }
      function show(id: string) {
        const node = nodes.get(id);
        if (!node || !host.clientWidth || !host.clientHeight) return;
        const box = node.getBBox(), { width, height } = size(), pad = 12;
        const dx = box.x + box.width / 2 - width / camera.scale / 2 - camera.x;
        // Up and down, move only as far as the element needs to be wholly in view.
        const dy = Math.min(Math.max(camera.y, box.y + box.height + pad - height / camera.scale), box.y - pad) - camera.y;
        cancelAnimationFrame(panFrame);
        const began = performance.now(), duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 250;
        let done = 0;
        // Each frame adds its share of the move, so a resize in the middle of it still counts.
        const step = (now: number) => {
          const t = duration ? Math.min(1, Math.max(0, now - began) / duration) : 1, eased = 1 - (1 - t) ** 3;
          camera.x += dx * (eased - done);
          camera.y += dy * (eased - done);
          camera.fitted = false;
          done = eased;
          draw();
          if (t < 1) panFrame = requestAnimationFrame(step);
        };
        if (duration) panFrame = requestAnimationFrame(step);
        else step(began);
      }
      // A drag takes over from a pan that is still moving.
      host.addEventListener("pointerdown", () => cancelAnimationFrame(panFrame), { signal: abort.signal });
      controls.current = {
        fit: () => fit(),
        zoom: (factor) => zoomTo(camera.scale * factor),
        actual: () => zoomTo(1),
        show,
        select,
      };
      function showFrame() {
        if (!frame || !host.clientWidth || !host.clientHeight) return false;
        const boxes = frame.ids.flatMap((id) => {
          const node = nodes.get(id);
          return node ? [node.getBBox()] : [];
        });
        if (!boxes.length) return false;
        const { width, height } = size(), { scale } = frame, pad = 8;
        // Start at the view's top left corner. Move only as far as the last element needs, and never past the first.
        const start = (edge: number, first: number, last: number, span: number) =>
          Math.min(Math.max(edge + 12, last + pad - span), first - pad);
        const left = Math.min(...boxes.map((b) => b.x)), right = Math.max(...boxes.map((b) => b.x + b.width));
        camera = {
          scale,
          x: right - left + 2 * pad > width / scale ? boxes[0].x + boxes[0].width / 2 - width / scale / 2 : start(original.x, boxes[0].x, right, width / scale),
          y: start(original.y, boxes[0].y, Math.max(...boxes.map((b) => b.y + b.height)), height / scale),
          fitted: false,
        };
        draw();
        return true;
      }
      if (saved.current.has(view.elementId) || stored) draw();
      else if (!showFrame()) fit(true);
      observer = new ResizeObserver(() => {
        if (!host.clientWidth || !host.clientHeight) return;
        const nextSize = size();
        if (!camera.fitted) {
          // Keep the same point in the center when a panel or viewport resizes.
          camera.x += (previousSize.width - nextSize.width) / (2 * camera.scale);
          camera.y += (previousSize.height - nextSize.height) / (2 * camera.scale);
        }
        previousSize = nextSize;
        camera.fitted ? fit() : draw();
      });
      observer.observe(host);
      bindDiagramGestures(host, {
        camera: () => camera,
        capture: (id) => host.setPointerCapture(id),
        pan: ({ cx, cy, dx, dy }) => {
          camera.x = cx - dx / camera.scale;
          camera.y = cy - dy / camera.scale;
          camera.fitted = false;
          draw();
        },
        select: (id) => {
          if (id && selectable.has(id)) callbacks.current.onSelect(id);
        },
      }, abort.signal);
      host.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Enter" || e.key === " ") {
            const id = (e.target as Element).closest<SVGGElement>("g[data-id]")
              ?.dataset.id;
            if (id && selectable.has(id)) {
              e.preventDefault();
              callbacks.current.onSelect(id);
              return;
            }
          }
          if (e.key === "+" || e.key === "=") zoomTo(camera.scale * 1.2);
          else if (e.key === "-") zoomTo(camera.scale / 1.2);
          else if (e.key === "Home") fit();
          else if (e.key.startsWith("Arrow")) {
            camera.x +=
              (e.key === "ArrowLeft" ? -60 : e.key === "ArrowRight" ? 60 : 0) /
              camera.scale;
            camera.y +=
              (e.key === "ArrowUp" ? -60 : e.key === "ArrowDown" ? 60 : 0) /
              camera.scale;
            camera.fitted = false;
            draw();
          } else return;
          e.preventDefault();
        },
        { signal: abort.signal },
      );
      host.addEventListener(
        "wheel",
        (e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          const rect = host.getBoundingClientRect();
          zoomTo(
            camera.scale * Math.exp(-e.deltaY * 0.003),
            e.clientX - rect.left,
            e.clientY - rect.top,
          );
        },
        { signal: abort.signal, passive: false },
      );
      setError("");
    } catch {
      setError(
        "This diagram could not be displayed. Download the BPMN model to inspect it.",
      );
    }
    const pageHide = () => flush();
    window.addEventListener("pagehide", pageHide);
    return () => {
      clearTimeout(saveTimer);
      cancelAnimationFrame(panFrame);
      flush();
      window.removeEventListener("pagehide", pageHide);
      abort.abort();
      observer?.disconnect();
      controls.current = null;
      host.replaceChildren();
    };
  }, [view, elements, storageKey]);

  useEffect(() => {
    const focus = focusRequest > consumedFocus.current;
    controls.current?.select?.(selected, focus);
    consumedFocus.current = focusRequest;
  }, [selected, focusRequest, view]);
  return (
    <div className="canvas-wrap relative min-w-0">
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Diagram unavailable</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div
        ref={stage}
        id="diagram-stage"
        role="region"
        tabIndex={0}
        aria-label={`${view.title} diagram. Drag to pan; use plus and minus to zoom.`}
        className="diagram-stage"
      />
    </div>
  );
}
