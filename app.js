/* ===========================================================
   Aura Light Photobooth
   เอฟเฟกต์แสงออร่าหลากสี ประมวลผลด้วย Canvas ในเบราว์เซอร์
   =========================================================== */

// ชุดสีออร่า (อิงโทนสีแบบจักระจากชาร์ตอ้างอิง)
// inner = สีใจกลางแสง (สว่าง), outer = สีรอบนอกที่ฟุ้งออกมา
const PRESETS = [
  { name: "เหลือง-เขียว",  inner: "#ffe14d", outer: "#3fae5a" }, // โทนรูปอ้างอิง
  { name: "เหลือง",        inner: "#ffe14d", outer: "#f5a623" },
  { name: "ส้ม",           inner: "#ffb347", outer: "#ff5e3a" },
  { name: "แดง",           inner: "#ff6b6b", outer: "#c0152f" },
  { name: "ชมพู",          inner: "#ffc0d4", outer: "#ff4f96" },
  { name: "เขียว",         inner: "#9ff5b0", outer: "#1f9d55" },
  { name: "ฟ้า (คอ)",      inner: "#bdf0ff", outer: "#36b3d6" },
  { name: "น้ำเงิน",       inner: "#8fb6ff", outer: "#2a4bd6" },
  { name: "ม่วง",          inner: "#d6a8ff", outer: "#7b32d6" },
  { name: "ขาวนวล",        inner: "#ffffff", outer: "#cfd6ff" },
];

const state = {
  img: null,           // HTMLImageElement ต้นฉบับ
  presetIndex: 0,
  intensity: 0.7,
  bloom: 0.55,
  vignette: 0.45,
  cx: 0.5,
  cy: 0.28,
};

const MAX_SIDE = 1600; // จำกัดความละเอียดเพื่อความเร็ว

// ---- DOM ----
const fileInput = document.getElementById("fileInput");
const dropzone = document.getElementById("dropzone");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const swatchesEl = document.getElementById("swatches");
const downloadBtn = document.getElementById("downloadBtn");
const resetBtn = document.getElementById("resetBtn");
const changeBtn = document.getElementById("changeBtn");
const posGrid = document.getElementById("posGrid");

const sliders = {
  intensity: { el: document.getElementById("intensity"), val: document.getElementById("intensityVal"), key: "intensity" },
  bloom:     { el: document.getElementById("bloom"),     val: document.getElementById("bloomVal"),     key: "bloom" },
  vignette:  { el: document.getElementById("vignette"),  val: document.getElementById("vignetteVal"),  key: "vignette" },
};

// ---- สร้าง swatches ----
PRESETS.forEach((p, i) => {
  const b = document.createElement("button");
  b.className = "swatch" + (i === 0 ? " active" : "");
  b.style.background = `radial-gradient(circle at 35% 30%, ${p.inner}, ${p.outer})`;
  b.dataset.name = p.name;
  b.title = p.name;
  b.addEventListener("click", () => {
    state.presetIndex = i;
    document.querySelectorAll(".swatch").forEach((s) => s.classList.remove("active"));
    b.classList.add("active");
    render();
  });
  swatchesEl.appendChild(b);
});

// ---- sliders ----
Object.values(sliders).forEach(({ el, val, key }) => {
  el.addEventListener("input", () => {
    state[key] = el.value / 100;
    val.textContent = `${el.value}%`;
    render();
  });
});

// ---- position grid ----
posGrid.querySelectorAll("button").forEach((b) => {
  b.addEventListener("click", () => {
    posGrid.querySelectorAll("button").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.cx = parseFloat(b.dataset.x);
    state.cy = parseFloat(b.dataset.y);
    render();
  });
});

// ---- การอัปโหลดรูป ----
dropzone.addEventListener("click", () => fileInput.click());
changeBtn.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", (e) => {
  if (e.target.files && e.target.files[0]) loadFile(e.target.files[0]);
});

["dragenter", "dragover"].forEach((ev) =>
  dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add("dragover"); })
);
["dragleave", "drop"].forEach((ev) =>
  dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove("dragover"); })
);
dropzone.addEventListener("drop", (e) => {
  const f = e.dataTransfer.files[0];
  if (f && f.type.startsWith("image/")) loadFile(f);
});

function loadFile(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      state.img = img;
      dropzone.hidden = true;
      canvas.hidden = false;
      changeBtn.hidden = false;
      downloadBtn.disabled = false;
      render();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// ---- helper: แปลง hex -> rgba string ----
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r},${g},${b},${a})`;
}

// ---- เรนเดอร์เอฟเฟกต์ ----
function render() {
  if (!state.img) return;

  // กำหนดขนาด canvas ตามรูป (จำกัดความละเอียด)
  let { naturalWidth: w, naturalHeight: h } = state.img;
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  w = Math.round(w * scale);
  h = Math.round(h * scale);
  canvas.width = w;
  canvas.height = h;

  const preset = PRESETS[state.presetIndex];
  const cx = state.cx * w;
  const cy = state.cy * h;
  const maxR = Math.hypot(w, h);

  // 1) วาดรูปต้นฉบับ
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.filter = "none";
  ctx.drawImage(state.img, 0, 0, w, h);

  // 2) Bloom — สำเนาที่เบลอแล้ว screen กลับเข้าไป ให้ฟุ้งนวล
  if (state.bloom > 0.01) {
    const tmp = document.createElement("canvas");
    tmp.width = w; tmp.height = h;
    const tctx = tmp.getContext("2d");
    const blurPx = Math.max(2, Math.round(Math.max(w, h) * 0.012));
    tctx.filter = `blur(${blurPx}px) brightness(1.2) saturate(1.1)`;
    tctx.drawImage(state.img, 0, 0, w, h);

    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = state.bloom * 0.8;
    ctx.filter = "none";
    ctx.drawImage(tmp, 0, 0);
    ctx.globalAlpha = 1;
  }

  // 3) ออร่า — ไล่สีรัศมีจากใจกลางออกไปขอบ
  ctx.globalCompositeOperation = "source-over";

  // 3a) ชั้นเคลือบสี (soft-light) ให้ภาพมีโทนสีของออร่า
  const wash = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.95);
  wash.addColorStop(0, rgba(preset.inner, 0.55 * state.intensity));
  wash.addColorStop(0.45, rgba(preset.outer, 0.45 * state.intensity));
  wash.addColorStop(1, rgba(preset.outer, 0.15 * state.intensity));
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  // 3b) ชั้นเรืองแสง (screen) เป็นรัศมีสว่างกลางภาพ
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.7);
  glow.addColorStop(0, rgba(preset.inner, 0.85 * state.intensity));
  glow.addColorStop(0.3, rgba(preset.inner, 0.45 * state.intensity));
  glow.addColorStop(0.6, rgba(preset.outer, 0.3 * state.intensity));
  glow.addColorStop(1, rgba(preset.outer, 0));
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // 4) Vignette — ขอบมืดเพื่อขับให้แสงเด่น
  if (state.vignette > 0.01) {
    const vig = ctx.createRadialGradient(cx, cy, maxR * 0.25, cx, cy, maxR * 0.75);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, `rgba(8,6,16,${state.vignette})`);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // reset
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.filter = "none";
}

// ---- ดาวน์โหลด ----
downloadBtn.addEventListener("click", () => {
  if (!state.img) return;
  const a = document.createElement("a");
  a.download = `aura-${PRESETS[state.presetIndex].name}-${Date.now()}.png`;
  a.href = canvas.toDataURL("image/png");
  a.click();
});

// ---- รีเซ็ตค่า ----
resetBtn.addEventListener("click", () => {
  state.intensity = 0.7; state.bloom = 0.55; state.vignette = 0.45;
  state.cx = 0.5; state.cy = 0.28; state.presetIndex = 0;

  sliders.intensity.el.value = 70; sliders.intensity.val.textContent = "70%";
  sliders.bloom.el.value = 55; sliders.bloom.val.textContent = "55%";
  sliders.vignette.el.value = 45; sliders.vignette.val.textContent = "45%";

  document.querySelectorAll(".swatch").forEach((s, i) => s.classList.toggle("active", i === 0));
  posGrid.querySelectorAll("button").forEach((b) =>
    b.classList.toggle("active", b.dataset.x === "0.5" && b.dataset.y === "0.28")
  );
  render();
});
