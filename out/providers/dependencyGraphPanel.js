"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.DependencyGraphPanel = void 0;
const vscode = __importStar(require("vscode"));
class DependencyGraphPanel {
    static createOrShow(context, tree) {
        const column = vscode.ViewColumn.Two;
        if (DependencyGraphPanel.currentPanel) {
            DependencyGraphPanel.currentPanel._panel.reveal(column);
            DependencyGraphPanel.currentPanel.update(tree);
            return;
        }
        const panel = vscode.window.createWebviewPanel('dependencyGraph', `Dependency Graph — ${tree.projectName}`, column, {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')]
        });
        DependencyGraphPanel.currentPanel = new DependencyGraphPanel(panel, tree);
    }
    constructor(panel, tree) {
        this._disposables = [];
        this._panel = panel;
        this.update(tree);
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    }
    update(tree) {
        this._panel.title = `Dependency Graph — ${tree.projectName}`;
        this._panel.webview.html = this.getWebviewContent(tree);
    }
    buildGraph(tree) {
        const nodes = [];
        const edges = [];
        const rootId = `project:${tree.projectName}`;
        nodes.push({ id: rootId, label: tree.projectName, type: 'project' });
        const addDeps = (deps, type) => {
            for (const dep of deps) {
                const nodeId = `dep:${dep.name}`;
                if (!nodes.find(n => n.id === nodeId)) {
                    nodes.push({
                        id: nodeId,
                        label: dep.name,
                        type: dep.isPeer ? 'peer' : type,
                        version: dep.versionConstraint || dep.version
                    });
                }
                edges.push({ source: rootId, target: nodeId, type: dep.isPeer ? 'peer' : type });
            }
        };
        addDeps(tree.dependencies, 'runtime');
        addDeps(tree.devDependencies, 'dev');
        return { nodes, edges };
    }
    getWebviewContent(tree) {
        const { nodes, edges } = this.buildGraph(tree);
        const graphData = JSON.stringify({ nodes, edges, projectName: tree.projectName })
            .replace(/<\//g, '<\\/');
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Dependency Graph</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: var(--vscode-font-family);
    color: var(--vscode-foreground);
    background: var(--vscode-editor-background);
    overflow: hidden;
    height: 100vh;
    display: flex;
    flex-direction: column;
  }
  #toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: var(--vscode-panel-background);
    border-bottom: 1px solid var(--vscode-panel-border);
    flex-shrink: 0;
    flex-wrap: wrap;
  }
  .legend {
    display: flex;
    gap: 12px;
    font-size: 0.8em;
    flex-wrap: wrap;
  }
  .legend-item {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .legend-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  #stats {
    margin-left: auto;
    font-size: 0.8em;
    color: var(--vscode-descriptionForeground);
  }
  #search {
    background: var(--vscode-input-background);
    color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border);
    border-radius: 4px;
    padding: 3px 8px;
    font-size: 0.85em;
    width: 160px;
  }
  #canvas-container {
    flex: 1;
    position: relative;
    overflow: hidden;
    cursor: grab;
  }
  #canvas-container:active { cursor: grabbing; }
  canvas { display: block; }
  #tooltip {
    position: absolute;
    background: var(--vscode-editorHoverWidget-background);
    border: 1px solid var(--vscode-editorHoverWidget-border);
    border-radius: 4px;
    padding: 6px 10px;
    font-size: 0.82em;
    pointer-events: none;
    display: none;
    max-width: 240px;
    z-index: 10;
    white-space: pre-line;
  }
  button {
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
    border: none;
    border-radius: 3px;
    padding: 3px 10px;
    cursor: pointer;
    font-size: 0.82em;
  }
  button:hover { background: var(--vscode-button-hoverBackground); }
</style>
</head>
<body>
<div id="toolbar">
  <div class="legend">
    <div class="legend-item"><div class="legend-dot" style="background:#4a9eff"></div><span>Project</span></div>
    <div class="legend-item"><div class="legend-dot" style="background:#4ade80"></div><span>Runtime</span></div>
    <div class="legend-item"><div class="legend-dot" style="background:#94a3b8"></div><span>Dev</span></div>
    <div class="legend-item"><div class="legend-dot" style="background:#fb923c"></div><span>Peer</span></div>
  </div>
  <input id="search" type="text" placeholder="Search dependencies…" oninput="onSearch(this.value)">
  <button onclick="resetLayout()">Reset View</button>
  <div id="stats"></div>
</div>
<div id="canvas-container">
  <canvas id="graph-canvas"></canvas>
  <div id="tooltip"></div>
</div>

<script>
const GRAPH_DATA = ${graphData};

const COLORS = {
  project: '#4a9eff',
  runtime: '#4ade80',
  dev: '#94a3b8',
  peer: '#fb923c',
  edge_runtime: 'rgba(74,222,128,0.5)',
  edge_dev: 'rgba(148,163,184,0.4)',
  edge_peer: 'rgba(251,146,60,0.5)',
  highlight: '#facc15',
  bg: 'rgba(30,30,30,0.9)'
};

let canvas, ctx, container;
let nodes = [], edges = [];
let transform = { x: 0, y: 0, scale: 1 };
let dragging = null, dragOffset = { x: 0, y: 0 };
let panStart = null, panOrigin = { x: 0, y: 0 };
let searchTerm = '';
let animFrame = null;

function init() {
  canvas = document.getElementById('graph-canvas');
  ctx = canvas.getContext('2d');
  container = document.getElementById('canvas-container');
  resize();

  // Build node positions using force-directed layout
  nodes = GRAPH_DATA.nodes.map((n, i) => ({
    ...n,
    x: Math.random() * 600 - 300,
    y: Math.random() * 600 - 300,
    vx: 0, vy: 0,
    radius: n.type === 'project' ? 22 : 14
  }));
  edges = GRAPH_DATA.edges;

  document.getElementById('stats').textContent =
    \`\${nodes.length} nodes · \${edges.length} edges\`;

  // Initial layout
  for (let i = 0; i < 200; i++) simulateStep();
  centerGraph();

  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', resize);

  requestAnimationFrame(tick);
}

let simRunning = true;
function tick() {
  if (simRunning) {
    for (let i = 0; i < 3; i++) simulateStep();
  }
  draw();
  animFrame = requestAnimationFrame(tick);
}

function simulateStep() {
  const k = 80; // ideal edge length
  const repulsion = 2500;

  // Repulsion between all nodes
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const dx = nodes[i].x - nodes[j].x;
      const dy = nodes[i].y - nodes[j].y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const force = repulsion / (dist * dist);
      nodes[i].vx += (dx / dist) * force;
      nodes[i].vy += (dy / dist) * force;
      nodes[j].vx -= (dx / dist) * force;
      nodes[j].vy -= (dy / dist) * force;
    }
  }

  // Attraction along edges
  for (const edge of edges) {
    const src = nodes.find(n => n.id === edge.source);
    const tgt = nodes.find(n => n.id === edge.target);
    if (!src || !tgt) continue;
    const dx = tgt.x - src.x;
    const dy = tgt.y - src.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const force = (dist - k) * 0.04;
    const fx = (dx / dist) * force;
    const fy = (dy / dist) * force;
    src.vx += fx; src.vy += fy;
    tgt.vx -= fx; tgt.vy -= fy;
  }

  // Center gravity
  for (const n of nodes) {
    n.vx -= n.x * 0.003;
    n.vy -= n.y * 0.003;
  }

  // Apply velocity with damping
  const damping = 0.85;
  for (const n of nodes) {
    if (n === dragging) continue;
    n.x += n.vx;
    n.y += n.vy;
    n.vx *= damping;
    n.vy *= damping;
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(transform.x, transform.y);
  ctx.scale(transform.scale, transform.scale);

  // Draw edges
  for (const edge of edges) {
    const src = nodes.find(n => n.id === edge.source);
    const tgt = nodes.find(n => n.id === edge.target);
    if (!src || !tgt) continue;

    const isHighlighted = !searchTerm ||
      src.label.toLowerCase().includes(searchTerm) ||
      tgt.label.toLowerCase().includes(searchTerm);

    ctx.globalAlpha = isHighlighted ? 0.9 : 0.2;
    ctx.strokeStyle = COLORS['edge_' + edge.type] || '#555';
    ctx.lineWidth = 1.5 / transform.scale;
    ctx.beginPath();
    ctx.moveTo(src.x, src.y);
    ctx.lineTo(tgt.x, tgt.y);
    ctx.stroke();

    // Arrow head
    if (isHighlighted) {
      drawArrow(src, tgt);
    }
  }

  // Draw nodes
  for (const node of nodes) {
    const isMatch = searchTerm && node.label.toLowerCase().includes(searchTerm);
    const isHidden = searchTerm && !isMatch &&
      !edges.some(e => (e.source === node.id || e.target === node.id) &&
        (nodes.find(n => n.id === (e.source === node.id ? e.target : e.source))?.label.toLowerCase().includes(searchTerm)));

    ctx.globalAlpha = isHidden ? 0.2 : 1;

    // Shadow
    ctx.shadowColor = isMatch ? COLORS.highlight : COLORS[node.type] || '#888';
    ctx.shadowBlur = isMatch ? 12 : 6;

    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = isMatch ? COLORS.highlight : COLORS[node.type] || '#888';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Label
    const fontSize = Math.max(9, 11 / transform.scale);
    ctx.font = \`\${node.type === 'project' ? 700 : 400} \${fontSize}px var(--vscode-font-family, monospace)\`;
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.fillText(
      node.label.length > 20 ? node.label.slice(0, 18) + '…' : node.label,
      node.x,
      node.y + node.radius + fontSize + 2
    );
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawArrow(src, tgt) {
  const dx = tgt.x - src.x;
  const dy = tgt.y - src.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 1) return;
  const angle = Math.atan2(dy, dx);
  const endX = tgt.x - (tgt.radius + 4) * (dx / dist);
  const endY = tgt.y - (tgt.radius + 4) * (dy / dist);
  const as = 6 / transform.scale;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath();
  ctx.moveTo(endX, endY);
  ctx.lineTo(endX - as * Math.cos(angle - 0.4), endY - as * Math.sin(angle - 0.4));
  ctx.lineTo(endX - as * Math.cos(angle + 0.4), endY - as * Math.sin(angle + 0.4));
  ctx.closePath();
  ctx.fill();
}

function getNodeAt(mx, my) {
  const wx = (mx - transform.x) / transform.scale;
  const wy = (my - transform.y) / transform.scale;
  for (const n of nodes) {
    const dx = wx - n.x, dy = wy - n.y;
    if (Math.sqrt(dx * dx + dy * dy) <= n.radius + 4) return n;
  }
  return null;
}

let lastClickTime = 0;
function onMouseDown(e) {
  const node = getNodeAt(e.offsetX, e.offsetY);
  if (node) {
    dragging = node;
    dragOffset.x = (e.offsetX - transform.x) / transform.scale - node.x;
    dragOffset.y = (e.offsetY - transform.y) / transform.scale - node.y;
    simRunning = true;
  } else {
    panStart = { x: e.offsetX, y: e.offsetY };
    panOrigin = { x: transform.x, y: transform.y };
  }
}

function onMouseMove(e) {
  if (dragging) {
    dragging.x = (e.offsetX - transform.x) / transform.scale - dragOffset.x;
    dragging.y = (e.offsetY - transform.y) / transform.scale - dragOffset.y;
    dragging.vx = 0; dragging.vy = 0;
    return;
  }
  if (panStart) {
    transform.x = panOrigin.x + (e.offsetX - panStart.x);
    transform.y = panOrigin.y + (e.offsetY - panStart.y);
    return;
  }
  const node = getNodeAt(e.offsetX, e.offsetY);
  const tip = document.getElementById('tooltip');
  if (node) {
    canvas.style.cursor = 'pointer';
    tip.style.display = 'block';
    tip.style.left = (e.offsetX + 12) + 'px';
    tip.style.top = (e.offsetY - 10) + 'px';
    tip.textContent = node.label + (node.version ? '\\n' + node.version : '') + '\\nType: ' + node.type;
  } else {
    canvas.style.cursor = panStart ? 'grabbing' : 'grab';
    tip.style.display = 'none';
  }
}

function onMouseUp() {
  dragging = null;
  panStart = null;
  setTimeout(() => { simRunning = false; }, 1000);
}

function onWheel(e) {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.1 : 0.9;
  const mx = e.offsetX, my = e.offsetY;
  transform.x = mx - (mx - transform.x) * factor;
  transform.y = my - (my - transform.y) * factor;
  transform.scale = Math.max(0.1, Math.min(5, transform.scale * factor));
}

function centerGraph() {
  const padding = 60;
  const w = canvas.width, h = canvas.height;
  if (nodes.length === 0) return;
  const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const gw = maxX - minX + padding * 2;
  const gh = maxY - minY + padding * 2;
  const scale = Math.min(w / gw, h / gh, 1.5);
  transform.scale = scale;
  transform.x = w / 2 - (minX + maxX) / 2 * scale;
  transform.y = h / 2 - (minY + maxY) / 2 * scale;
}

function resetLayout() {
  nodes.forEach(n => {
    n.x = Math.random() * 400 - 200;
    n.y = Math.random() * 400 - 200;
    n.vx = 0; n.vy = 0;
  });
  simRunning = true;
  setTimeout(() => centerGraph(), 2000);
}

function onSearch(val) {
  searchTerm = val.toLowerCase();
}

function resize() {
  canvas.width = container.clientWidth;
  canvas.height = container.clientHeight;
}

init();
</script>
</body>
</html>`;
    }
    dispose() {
        DependencyGraphPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const d = this._disposables.pop();
            if (d) {
                d.dispose();
            }
        }
    }
}
exports.DependencyGraphPanel = DependencyGraphPanel;
//# sourceMappingURL=dependencyGraphPanel.js.map