import express from "express";
import OpenAI from "openai";
import dotenv from "dotenv";
dotenv.config();

const app = express();
app.use(express.json({ limit: "1mb" }));
const PORT = process.env.PORT || 3000;

const regionNote = (r) => {
  const region = (r || "cataluna").toLowerCase();
  if (region === "cataluna") return "Prioriza el CCCat y normativa catalana; cita LEC cuando aplique (procedimiento civil).";
  if (region === "espana") return "Usa Código Civil, LEC, LECrim y normativa estatal; si hay diferencias autonómicas, indícalas.";
  return `Asume España en general; si hay particularidades para la región '${region}', sugiere verificarlas.`;
};
const structureBasico = `1) Resumen claro (3-5 frases)\n2) Pasos prácticos\n3) Documentos\n4) Dónde acudir\n5) Modelo corto (si procede)`;
const structureTecnico = `1) Objeto\n2) Fundamento jurídico (si dudas del nº: "verificar artículo exacto")\n3) Procedimiento y plazos (hábiles/naturales)\n4) Modelo breve\n5) Riesgos\n6) Checklist docs`;
const disclaimer = `Aviso: No es asesoramiento jurídico. Verifica en BOE/DOGC o con profesional.`;

const makeSystemPrompt = (modo, region) =>
  `Eres un asistente legal prudente para España. ${regionNote(region)}\n` +
  (modo==="tecnico"?structureTecnico:structureBasico) + `\n${disclaimer}\nEstilo claro y accionable. Pide datos clave al final si faltan.`;
const makeUserPrompt = (preg, region, modo) =>
  `Consulta del usuario: ${preg}\nRegión: ${region}\nModo: ${modo}`;

app.post("/api/consult", async (req, res) => {
  try {
    const { pregunta, region="cataluna", modo="basico", doble=false, modelo="gpt-4o-mini", max=null } = req.body || {};
    if (!pregunta?.trim()) return res.status(400).json({ error: "Falta 'pregunta'" });
    if (!process.env.OPENAI_API_KEY) return res.status(500).json({ error: "Falta OPENAI_API_KEY en el servidor" });

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const gen = async (m) => {
      const r = await client.responses.create({
        model: modelo,
        input: [
          { role: "system", content: makeSystemPrompt(m, region) },
          { role: "user", content: makeUserPrompt(pregunta, region, m) },
        ],
        ...(max ? { max_output_tokens: Number(max) } : {}),
      });
      if (r.output_text) return r.output_text.trim();
      const txt = (r.output||[]).map(p => (p.content||[]).map(c=>c.text||"").join("")).join("");
      return txt.trim();
    };

    const out = { basico:"", tecnico:"" };
    if (doble || modo==="basico")  out.basico  = await gen("basico");
    if (doble || modo==="tecnico") out.tecnico = await gen("tecnico");
    res.json(out);
  } catch (e) {
    console.error("API error:", e?.message || e);
    res.status(e?.status || 500).json({ error: e?.message || "Error interno" });
  }
});

const HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Consultorio Legal</title>
<style>
body{font-family:system-ui,Segoe UI,Roboto,Ubuntu;max-width:900px;margin:2rem auto;padding:0 1rem}
.row{display:grid;gap:.75rem;margin:.75rem 0}
.grid{display:grid;gap:1rem;grid-template-columns:1fr 1fr}
textarea,input,select,button{font-size:1rem;padding:.65rem;border:1px solid #ccc;border-radius:.5rem}
.out{white-space:pre-wrap;border:1px solid #eee;border-radius:.5rem;padding:1rem;background:#fafafa}
.muted{color:#666}
</style></head><body>
<h1>⚖️ Consultorio Legal (demo)</h1>
<p class="muted">Tu clave queda en el servidor. Genera <b>básico</b> y/o <b>técnico</b> y descarga .md.</p>
<form id="f" class="row">
<label>Pregunta</label>
<textarea id="pregunta" rows="4" placeholder="Ej.: Le di un tortazo a mi cuñado y me denunció la policía. ¿Es civil o penal? ¿Multa?" required></textarea>
<div class="grid">
  <div><label>Región</label><select id="region"><option value="cataluna" selected>Cataluña</option><option value="espana">España (general)</option></select></div>
  <div><label>Modo</label><select id="modo"><option value="basico" selected>Básico</option><option value="tecnico">Técnico</option></select></div>
</div>
<label><input type="checkbox" id="doble"> Generar básico + técnico</label>
<button type="submit">Generar</button>
</form>
<h2>Salida</h2>
<div class="grid">
  <div><h3>Básico</h3><div id="outB" class="out"></div></div>
  <div><h3>Técnico</h3><div id="outT" class="out"></div></div>
</div>
<p><button id="dl">Descargar .md</button> <span id="status" class="muted"></span></p>
<script>
const el=id=>document.getElementById(id);
document.getElementById('f').addEventListener('submit', async (e)=>{
  e.preventDefault(); el('status').textContent='Generando…'; el('outB').textContent=''; el('outT').textContent='';
  try{
    const body={pregunta:el('pregunta').value.trim(), region:el('region').value, modo:el('modo').value, doble:el('doble').checked};
    const r=await fetch('/api/consult',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const d=await r.json(); if(!r.ok) throw new Error(d.error||'Error');
    el('outB').textContent=d.basico||'(sin contenido)'; el('outT').textContent=d.tecnico||'(sin contenido)';
    el('status').textContent='Listo';
  }catch(err){ el('status').textContent='Error: '+(err.message||err); }
});
document.getElementById('dl').addEventListener('click', ()=>{
  const p=el('pregunta').value.trim()||'consulta', b=el('outB').textContent, t=el('outT').textContent;
  const doc='# Consultorio legal\\n\\n- **Fecha:** '+new Date().toISOString().slice(0,10)+'\\n- **Pregunta:** '+p+'\\n\\n'
    +(b?'## Versión básica\\n\\n'+b+'\\n\\n':'')+(t?'## Versión técnica\\n\\n'+t+'\\n':'');
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([doc],{type:'text/markdown'})); a.download='consulta.md'; a.click();
});
</script></body></html>`;
app.get("/", (_req,res)=>res.type("html").send(HTML));

// Solo localhost (no abre tu red)
app.listen(PORT, "127.0.0.1", ()=>console.log(`✅ Consultorio Legal Web en http://localhost:${PORT}`));
