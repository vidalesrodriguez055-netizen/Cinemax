const express = require("express");

const app = express();
const PORT = process.env.PORT || 7000;
const BASE_URL = (process.env.BASE_URL || "").replace(/\/+$/, "");
const IA_SEARCH = "https://archive.org/advancedsearch.php";
const IA_METADATA = "https://archive.org/metadata/";
const PUBLIC_DOMAIN_MARK = "creativecommons.org/publicdomain/mark/1.0";

const manifest = {
  id: "mx.cinemax.publicdomain",
  version: "0.1.0",
  name: "CineMax - Películas",
  description: "Catálogo de películas de dominio público. Las fuentes se comprueban antes de ofrecer reproducción.",
  types: ["movie"],
  resources: ["catalog", "meta", "stream", "subtitles"],
  catalogs: [{
    type: "movie",
    id: "public-domain",
    name: "CineMax · Cine de dominio público",
    extra: [
      { name: "search" },
      { name: "genre", options: ["Drama", "Comedia", "Ciencia ficción", "Aventura", "Terror", "Documental"] },
      { name: "skip" }
    ],
    pageSize: 20,
    showInHome: true
  }]
};

const cache = new Map();
const TTL = 10 * 60 * 1000;

function cached(key) {
  const entry = cache.get(key);
  if (entry && entry.expires > Date.now()) return entry.value;
  cache.delete(key);
  return null;
}
function saveCache(key, value) {
  cache.set(key, { value, expires: Date.now() + TTL });
  return value;
}
function decodeSegment(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}
function parseExtras(segment = "") {
  const out = {};
  for (const pair of segment.split("&")) {
    const i = pair.indexOf("=");
    if (i < 0) continue;
    out[decodeSegment(pair.slice(0, i))] = decodeSegment(pair.slice(i + 1));
  }
  return out;
}
function cleanText(value) {
  if (Array.isArray(value)) return value.join(", ");
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function normalizeGenre(subjects) {
  const s = (Array.isArray(subjects) ? subjects : [subjects]).map(x => String(x).toLowerCase());
  const map = [
    ["Drama", ["drama"]],
    ["Comedia", ["comedy", "comedies"]],
    ["Ciencia ficción", ["science fiction", "sci-fi"]],
    ["Aventura", ["adventure"]],
    ["Terror", ["horror"]],
    ["Documental", ["documentary"]]
  ];
  return map.filter(([, keys]) => s.some(v => keys.some(k => v.includes(k)))).map(([name]) => name);
}
async function iaSearch({ query = "", genre = "", page = 0 } = {}) {
  const key = `search:${query}:${genre}:${page}`;
  const hit = cached(key);
  if (hit) return hit;

  // Solo se consultan registros etiquetados con la marca de dominio público.
  let q = `mediatype:movies AND licenseurl:"http://${PUBLIC_DOMAIN_MARK}/"`;
  if (query) q += ` AND title:(${query.replace(/[+\-&|!(){}\[\]^"~*?:\\/]/g, " ")})`;
  const url = new URL(IA_SEARCH);
  url.searchParams.set("q", q);
  url.searchParams.set("fl[]", "identifier,title,year,description,creator,subject,licenseurl");
  url.searchParams.set("rows", "40");
  url.searchParams.set("page", String(page + 1));
  url.searchParams.set("output", "json");
  const response = await fetch(url, { headers: { "User-Agent": "CineMaxAddon/0.1 contact: admin" } });
  if (!response.ok) throw new Error(`Internet Archive respondió ${response.status}`);
  const data = await response.json();
  const docs = (data.response?.docs || []).filter(d =>
    String(d.licenseurl || "").includes(PUBLIC_DOMAIN_MARK)
  );
  const metas = docs.map(d => {
    const id = `ia:${d.identifier}`;
    const genres = normalizeGenre(d.subject);
    return {
      id, type: "movie", name: cleanText(d.title) || d.identifier,
      poster: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
      description: cleanText(d.description).slice(0, 1800),
      releaseInfo: String(d.year || ""),
      genres: genres.length ? genres : ["Cine clásico"],
      director: cleanText(d.creator)
    };
  }).filter(m => !genre || m.genres.some(g => g.toLowerCase() === genre.toLowerCase()));
  return saveCache(key, metas);
}

async function getItem(identifier) {
  const key = `item:${identifier}`;
  const hit = cached(key);
  if (hit) return hit;
  const response = await fetch(IA_METADATA + encodeURIComponent(identifier), {
    headers: { "User-Agent": "CineMaxAddon/0.1" }
  });
  if (!response.ok) throw new Error(`No se pudo consultar el registro (${response.status})`);
  const data = await response.json();
  const license = String(data.metadata?.licenseurl || "");
  if (!license.includes(PUBLIC_DOMAIN_MARK)) {
    throw new Error("La licencia del registro no confirma dominio público.");
  }
  return saveCache(key, data);
}

app.use((req, res, next) => {
  res.set({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "public, max-age=300"
  });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/manifest.json", (_req, res) => res.json(manifest));
app.get("/", (_req, res) => res.type("html").send(
  "<h1>CineMax · Películas</h1><p>Addon de catálogo de dominio público para clientes compatibles con Nuvio/Stremio.</p><p><a href='/manifest.json'>Ver manifest.json</a></p>"
));

app.get("/catalog/movie/public-domain.json", async (req, res) => {
  try {
    const extras = parseExtras(req.query.extra || "");
    const metas = await iaSearch({
      query: extras.search || "",
      genre: extras.genre || "",
      page: Math.max(0, Number(extras.skip || 0) / 20)
    });
    res.json({ metas: metas.slice(0, 20) });
  } catch (err) {
    res.status(502).json({ metas: [], error: "No se pudo cargar el catálogo. Intenta de nuevo más tarde." });
  }
});

app.get("/catalog/movie/public-domain/:extra.json", async (req, res) => {
  try {
    const extras = parseExtras(decodeSegment(req.params.extra));
    const metas = await iaSearch({
      query: extras.search || "",
      genre: extras.genre || "",
      page: Math.max(0, Number(extras.skip || 0) / 20)
    });
    res.json({ metas: metas.slice(0, 20) });
  } catch {
    res.status(502).json({ metas: [] });
  }
});

app.get("/meta/movie/:id.json", async (req, res) => {
  try {
    const id = decodeSegment(req.params.id);
    if (!id.startsWith("ia:")) return res.json({ meta: null });
    const identifier = id.slice(3);
    const data = await getItem(identifier);
    const m = data.metadata || {};
    const subjects = Array.isArray(m.subject) ? m.subject : [m.subject].filter(Boolean);
    res.json({ meta: {
      id, type: "movie", name: cleanText(m.title) || identifier,
      poster: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      background: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      description: cleanText(m.description).slice(0, 3000),
      releaseInfo: String(m.year || ""),
      genres: normalizeGenre(subjects).length ? normalizeGenre(subjects) : ["Cine clásico"],
      director: cleanText(m.creator),
      runtime: cleanText(m.runtime)
    }});
  } catch {
    res.status(404).json({ meta: null });
  }
});

app.get("/stream/movie/:id.json", async (req, res) => {
  try {
    const id = decodeSegment(req.params.id);
    if (!id.startsWith("ia:")) return res.json({ streams: [] });
    const identifier = id.slice(3);
    const data = await getItem(identifier);
    const files = data.files || [];
    const candidates = files.filter(f => {
      const name = String(f.name || "").toLowerCase();
      const format = String(f.format || "").toLowerCase();
      return name.endsWith(".mp4") && (format.includes("mpeg4") || format.includes("h.264") || format.includes("mpeg-4"));
    }).sort((a, b) => Number(a.size || 0) - Number(b.size || 0));
    const file = candidates[0];
    if (!file) return res.json({ streams: [] });
    const mediaUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${file.name.split("/").map(encodeURIComponent).join("/")}`;
    res.json({ streams: [{
      name: "Internet Archive · Dominio público",
      title: `${file.name} · ${file.size ? (Number(file.size) / 1048576).toFixed(0) + " MB" : "MP4"}`,
      url: mediaUrl,
      behaviorHints: { notWebReady: false }
    }]});
  } catch {
    res.json({ streams: [] });
  }
});

app.get("/subtitles/movie/:id.json", (_req, res) => res.json({ subtitles: [] }));

app.listen(PORT, () => {
  console.log(`CineMax escuchando en el puerto ${PORT}`);
  if (BASE_URL) console.log(`Manifest: ${BASE_URL}/manifest.json`);
});
