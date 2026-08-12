import React, { useState, useRef, useCallback } from "react";

const INK = "#100E0C";
const PAPER = "#EFE9DD";
const DIM = "#9C927C";
const OXBLOOD = "#6B1F24";

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`, file, url, img });
    img.onerror = reject;
    img.src = url;
  });
}

// Score how well the bottom `o` rows of A match the top `o` rows of B.
function rowDiff(dataA, wA, rowA, dataB, wB, rowB, width, colStep) {
  let diff = 0, n = 0;
  for (let x = 0; x < width; x += colStep) {
    const ia = (rowA * wA + x) * 4;
    const ib = (rowB * wB + x) * 4;
    diff += Math.abs(dataA[ia] - dataB[ib]) + Math.abs(dataA[ia + 1] - dataB[ib + 1]) + Math.abs(dataA[ia + 2] - dataB[ib + 2]);
    n++;
  }
  return diff / (n * 3);
}

function findOverlap(a, b, width) {
  const hA = a.height, hB = b.height;
  const dataA = a.data, dataB = b.data;
  const maxOverlap = Math.floor(Math.min(hA, hB) * 0.95);
  const minOverlap = Math.min(20, maxOverlap);
  if (maxOverlap < minOverlap) return { overlap: 0, confident: false };

  const colStep = Math.max(1, Math.floor(width / 220));
  const rowStep = Math.max(1, Math.floor(maxOverlap / 260));
  const sampleRows = 12;

  let bestOverlap = 0, bestScore = Infinity;
  for (let o = minOverlap; o <= maxOverlap; o += rowStep) {
    let total = 0;
    for (let s = 0; s < sampleRows; s++) {
      const frac = sampleRows === 1 ? 0 : s / (sampleRows - 1);
      const rA = hA - o + Math.round(frac * (o - 1));
      const rB = Math.round(frac * (o - 1));
      total += rowDiff(dataA, width, rA, dataB, width, rB, width, colStep);
    }
    const score = total / sampleRows;
    if (score < bestScore) { bestScore = score; bestOverlap = o; }
  }
  return { overlap: bestOverlap, confident: bestScore < 22, score: bestScore };
}

function prepare(raw) {
  const targetWidth = Math.min(...raw.map((r) => r.img.naturalWidth));
  return raw.map((r) => {
    const scale = targetWidth / r.img.naturalWidth;
    const h = Math.max(1, Math.round(r.img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(r.img, 0, 0, targetWidth, h);
    return { ...r, canvas, width: targetWidth, height: h, imageData: ctx.getImageData(0, 0, targetWidth, h) };
  });
}

function buildMerged(prepared, overlaps) {
  const width = prepared[0].width;
  let totalHeight = prepared[0].height;
  for (let i = 1; i < prepared.length; i++) totalHeight += prepared[i].height - overlaps[i - 1];

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.max(1, totalHeight);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(prepared[0].canvas, 0, 0);
  let y = prepared[0].height;
  const seams = [];
  for (let i = 1; i < prepared.length; i++) {
    y -= overlaps[i - 1];
    seams.push(y);
    ctx.drawImage(prepared[i].canvas, 0, y);
    y += prepared[i].height;
  }
  return { url: canvas.toDataURL("image/png"), width, height: canvas.height, seams };
}

export default function App() {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("idle"); // idle | detecting | done
  const [overlaps, setOverlaps] = useState([]);
  const [confidences, setConfidences] = useState([]);
  const [merged, setMerged] = useState(null);
  const [showSeams, setShowSeams] = useState(true);
  const [error, setError] = useState("");
  const preparedRef = useRef([]);
  const fileInputRef = useRef(null);

  const handleFiles = useCallback(async (fileList) => {
    setError("");
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    try {
      const loaded = await Promise.all(files.map(loadImageFile));
      setItems((prev) => [...prev, ...loaded]);
      setStatus("idle");
      setMerged(null);
    } catch {
      setError("有圖片讀取失敗，請重試。");
    }
  }, []);

  const moveItem = (idx, dir) => {
    setItems((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setStatus("idle");
    setMerged(null);
  };

  const removeItem = (idx) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setStatus("idle");
    setMerged(null);
  };

  const runDetect = async () => {
    if (items.length < 2) {
      setError("最少要2張圖先可以合併。");
      return;
    }
    setError("");
    setStatus("detecting");
    await new Promise((r) => setTimeout(r, 30)); // let UI paint spinner
    try {
      const prepared = prepare(items);
      preparedRef.current = prepared;
      const nextOverlaps = [];
      const nextConf = [];
      for (let i = 0; i < prepared.length - 1; i++) {
        const { overlap, confident } = findOverlap(prepared[i].imageData, prepared[i + 1].imageData, prepared[0].width);
        nextOverlaps.push(overlap);
        nextConf.push(confident);
      }
      setOverlaps(nextOverlaps);
      setConfidences(nextConf);
      setMerged(buildMerged(prepared, nextOverlaps));
      setStatus("done");
    } catch (e) {
      setError("處理失敗，請確認上傳嘅係有效圖片檔。");
      setStatus("idle");
    }
  };

  const adjustOverlap = (idx, delta) => {
    setOverlaps((prev) => {
      const next = [...prev];
      const prepared = preparedRef.current;
      const cap = prepared[idx] && prepared[idx + 1] ? Math.min(prepared[idx].height, prepared[idx + 1].height) - 1 : 999999;
      next[idx] = Math.max(0, Math.min(cap, next[idx] + delta));
      setMerged(buildMerged(prepared, next));
      return next;
    });
  };

  const download = () => {
    if (!merged) return;
    const a = document.createElement("a");
    a.href = merged.url;
    a.download = `合併截圖_${Date.now()}.png`;
    a.click();
  };

  return (
    <div style={{ background: INK, minHeight: "100vh", color: PAPER, fontFamily: "'Inter', system-ui, sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600&family=Inter:wght@400;500;600&display=swap');
        .display { font-family: 'Fraunces', serif; }
        input[type=range]::-webkit-slider-thumb { background: ${OXBLOOD}; }
      `}</style>

      <div className="max-w-3xl mx-auto px-5 py-10">
        <div className="mb-8">
          <div className="text-xs tracking-widest uppercase mb-2" style={{ color: DIM }}>接合工具</div>
          <h1 className="display text-3xl md:text-4xl mb-2" style={{ color: PAPER }}>截圖縫合</h1>
          <p className="text-sm leading-relaxed" style={{ color: DIM }}>
            上傳同一個 post 拆開嚟嘅幾張截圖，會自動搵出重疊部分，接埋做一張完整記錄圖。
          </p>
        </div>

        {/* Upload */}
        <div
          className="border border-dashed rounded-lg p-6 text-center cursor-pointer mb-6 transition-colors"
          style={{ borderColor: DIM }}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}
        >
          <input ref={fileInputRef} type="file" accept="image/*" multiple hidden onChange={(e) => handleFiles(e.target.files)} />
          <div className="text-sm" style={{ color: PAPER }}>撳呢度揀圖，或者直接拖入嚟</div>
          <div className="text-xs mt-1" style={{ color: DIM }}>支援 PNG / JPG，可以一次揀幾張</div>
        </div>

        {error && <div className="text-sm mb-4 px-3 py-2 rounded" style={{ background: "rgba(107,31,36,0.25)", color: "#e7b9bb" }}>{error}</div>}

        {/* Thumbnail list */}
        {items.length > 0 && (
          <div className="mb-6">
            <div className="text-xs tracking-widest uppercase mb-3" style={{ color: DIM }}>順序（由上到下）</div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={it.id} className="flex items-center gap-3 rounded-md p-2" style={{ background: "rgba(239,233,221,0.05)" }}>
                  <span className="text-xs w-5 text-center" style={{ color: DIM }}>{idx + 1}</span>
                  <img src={it.url} alt="" className="h-14 w-14 object-cover rounded" style={{ border: `1px solid ${DIM}` }} />
                  <span className="text-xs flex-1 truncate" style={{ color: PAPER }}>{it.file.name}</span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => moveItem(idx, -1)} disabled={idx === 0} className="w-7 h-7 rounded text-xs disabled:opacity-30" style={{ border: `1px solid ${DIM}`, color: PAPER }}>↑</button>
                    <button onClick={() => moveItem(idx, 1)} disabled={idx === items.length - 1} className="w-7 h-7 rounded text-xs disabled:opacity-30" style={{ border: `1px solid ${DIM}`, color: PAPER }}>↓</button>
                    <button onClick={() => removeItem(idx)} className="w-7 h-7 rounded text-xs" style={{ border: `1px solid ${OXBLOOD}`, color: "#e7b9bb" }}>✕</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action */}
        {items.length >= 2 && (
          <button
            onClick={runDetect}
            disabled={status === "detecting"}
            className="w-full py-3 rounded-md text-sm font-medium mb-8 transition-opacity disabled:opacity-60"
            style={{ background: OXBLOOD, color: PAPER }}
          >
            {status === "detecting" ? "偵測緊重疊位置…" : status === "done" ? "重新偵測 & 合併" : "自動偵測重疊 & 合併"}
          </button>
        )}

        {/* Overlap fine-tune */}
        {status === "done" && overlaps.length > 0 && (
          <div className="mb-8">
            <div className="text-xs tracking-widest uppercase mb-3" style={{ color: DIM }}>接合位微調</div>
            <div className="space-y-3">
              {overlaps.map((o, idx) => (
                <div key={idx} className="flex items-center gap-3 text-xs" style={{ color: PAPER }}>
                  <span style={{ color: DIM, width: 64 }}>第{idx + 1}接位</span>
                  <button onClick={() => adjustOverlap(idx, -5)} className="w-7 h-7 rounded" style={{ border: `1px solid ${DIM}` }}>−</button>
                  <span className="w-14 text-center">{o}px</span>
                  <button onClick={() => adjustOverlap(idx, 5)} className="w-7 h-7 rounded" style={{ border: `1px solid ${DIM}` }}>+</button>
                  {!confidences[idx] && <span style={{ color: "#e7b9bb" }}>⚠ 信心度低，建議手動核對</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Result */}
        {merged && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs tracking-widest uppercase" style={{ color: DIM }}>合併結果 · {merged.width}×{merged.height}px</div>
              <label className="text-xs flex items-center gap-1.5 cursor-pointer" style={{ color: DIM }}>
                <input type="checkbox" checked={showSeams} onChange={(e) => setShowSeams(e.target.checked)} />
                顯示接合線
              </label>
            </div>
            <div className="relative rounded-md overflow-hidden mb-4" style={{ border: `1px solid ${DIM}` }}>
              <img src={merged.url} alt="合併結果" className="w-full block" />
              {showSeams && merged.seams.map((s, i) => (
                <div
                  key={i}
                  className="absolute left-0 right-0"
                  style={{ top: `${(s / merged.height) * 100}%`, borderTop: `1.5px dashed ${OXBLOOD}` }}
                />
              ))}
            </div>
            <button onClick={download} className="w-full py-3 rounded-md text-sm font-medium" style={{ background: PAPER, color: INK }}>
              下載合併圖 (PNG)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
