/**
 * RF-87 — Reproductor y miniaturas locales para el modo simulación. Sin video real ni contenido
 * de terceros: una animación CSS generada aquí, con el nombre del canal ficticio.
 */
function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

function hue(channel: string) {
  let h = 0
  for (const c of channel) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}

const PLATFORM_STYLE: Record<string, { label: string; color: string }> = {
  twitch: { label: "Twitch", color: "#9146ff" },
  kick: { label: "Kick", color: "#53fc18" },
  youtube: { label: "YouTube", color: "#ff0033" },
}

/**
 * Reproductor local de prueba. Ciclo 8: indica la plataforma y, como el reproductor oficial de
 * YouTube, acepta los comandos `mute`/`unMute` por postMessage (para probar el control de audio).
 */
export function mockPlayerHtml(channel: string, title: string, platform = "twitch"): string {
  const h = hue(channel)
  const name = escapeHtml(channel)
  const ps = PLATFORM_STYLE[platform] ?? PLATFORM_STYLE.twitch
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<title>Reproductor simulado · ${name}</title>
<style>
  html,body{margin:0;height:100%;overflow:hidden;font-family:system-ui,sans-serif;color:#fff;background:#0b0d12}
  .stage{position:absolute;inset:0;background:linear-gradient(120deg,hsl(${h} 70% 22%),hsl(${(h + 60) % 360} 70% 14%),hsl(${(h + 140) % 360} 60% 20%));background-size:300% 300%;animation:drift 12s ease-in-out infinite}
  @keyframes drift{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}
  .orb{position:absolute;width:34%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,hsl(${h} 90% 60% / .55),transparent 70%);animation:float 9s ease-in-out infinite}
  .orb.b{right:6%;bottom:4%;animation-delay:-4s;background:radial-gradient(circle,hsl(${(h + 120) % 360} 90% 60% / .45),transparent 70%)}
  @keyframes float{0%,100%{transform:translate(8%,10%)}50%{transform:translate(40%,30%)}}
  .center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.4rem;text-align:center;padding:1rem}
  .channel{font-size:clamp(1.1rem,4vw,2.4rem);font-weight:800;letter-spacing:.02em}
  .title{opacity:.8;font-size:clamp(.75rem,1.8vw,1rem);max-width:80%}
  .tag{position:absolute;top:.6rem;left:.6rem;background:#e91916;font-weight:700;font-size:.7rem;padding:.15rem .45rem;border-radius:3px}
  .sim{position:absolute;top:.6rem;right:.6rem;background:#f5a524;color:#111;font-weight:800;font-size:.65rem;padding:.15rem .45rem;border-radius:3px;letter-spacing:.06em}
  .muted{position:absolute;bottom:.6rem;left:.6rem;font-size:.72rem;opacity:.85;background:#0008;padding:.2rem .5rem;border-radius:3px}
  .bar{position:absolute;left:0;right:0;bottom:0;height:3px;background:#fff2}.bar i{display:block;height:100%;width:30%;background:${ps.color};animation:load 6s linear infinite}
  @keyframes load{from{transform:translateX(-100%)}to{transform:translateX(340%)}}
  @media (prefers-reduced-motion:reduce){.stage,.orb,.bar i{animation:none}}
</style></head>
<body data-channel="${name}" data-platform="${escapeHtml(platform)}" data-muted="true"><div class="stage"></div><div class="orb"></div><div class="orb b"></div>
<span class="tag">EN DIRECTO · ${ps.label}</span><span class="sim">SIMULACIÓN</span>
<div class="center"><div class="channel">${name}</div><div class="title">${escapeHtml(title)}</div></div>
<span class="muted" id="audio">🔇 Silenciado · reproductor local de prueba</span><div class="bar"><i></i></div>
<script>addEventListener("message",function(e){try{var d=typeof e.data==="string"?JSON.parse(e.data):e.data;if(!d||d.event!=="command")return;var m=d.func==="mute";if(!m&&d.func!=="unMute")return;document.body.dataset.muted=String(m);document.getElementById("audio").textContent=m?"🔇 Silenciado · reproductor local de prueba":"🔊 Con audio · reproductor local de prueba"}catch(_){}})</script>
</body></html>`
}

export function mockThumbnailSvg(channel: string): string {
  const h = hue(channel)
  const name = escapeHtml(channel)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="248" viewBox="0 0 440 248">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},70%,32%)"/><stop offset="1" stop-color="hsl(${(h + 90) % 360},70%,16%)"/></linearGradient></defs>
<rect width="440" height="248" fill="url(#g)"/>
<circle cx="220" cy="104" r="46" fill="hsl(${h},80%,62%)" opacity=".85"/>
<text x="220" y="122" font-family="system-ui,sans-serif" font-size="48" font-weight="800" fill="#fff" text-anchor="middle">${escapeHtml(channel.charAt(0).toUpperCase())}</text>
<text x="220" y="196" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#fff" text-anchor="middle">${name}</text>
<rect x="10" y="10" width="78" height="22" rx="3" fill="#e91916"/><text x="49" y="26" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">EN DIRECTO</text>
<rect x="342" y="10" width="88" height="22" rx="3" fill="#f5a524"/><text x="386" y="26" font-family="system-ui,sans-serif" font-size="11" font-weight="800" fill="#111" text-anchor="middle">SIMULACIÓN</text>
</svg>`
}
