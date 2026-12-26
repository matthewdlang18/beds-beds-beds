// Static site generator for Beds Beds Beds. No dependencies.
// Usage: node build.mjs   ->  writes the finished site to ./public
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = join(ROOT, "public");
const c = JSON.parse(readFileSync(join(ROOT, "site.config.json"), "utf8"));
const TODAY = new Date().toISOString().slice(0, 10);
const UPDATED = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
const D = c.domain.replace(/\/$/, "");
// If the site lives in a subfolder (e.g. username.github.io/repo), prefix root-relative links with it.
const BASE = new URL(D).pathname.replace(/\/$/, "");
const rebase = (html) => BASE ? html.replace(/(href|src|poster)="\/(?!\/)/g, `$1="${BASE}/`) : html;
const A = c.address;
const ADDR = `${A.street}, ${A.city}, ${A.state} ${A.zip}`;
const TEL = `tel:${c.phoneE164}`;
const MAPQ = encodeURIComponent(`${c.name}, ${ADDR}`);
const DIRECTIONS = `https://www.google.com/maps/dir/?api=1&destination=${MAPQ}`;
const MAP_EMBED = `https://www.google.com/maps?q=${encodeURIComponent(ADDR)}&output=embed`;

if (D.includes("example.com")) console.warn("! domain in site.config.json is still the placeholder. Set it before launch.");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const strip = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const list = (arr) => arr.length < 2 ? arr.join("") : arr.slice(0, -1).join(", ") + " and " + arr.at(-1);

// ---------- languages ----------
// Each page is written once as a function of L. L.t(english, spanish) picks the text.
const LANGS = ["en", "es"].map((code) => ({ code, es: code === "es", t: (en, es) => (code === "es" ? es : en) }));
const R = {
  home: { en: "/", es: "/es/" },
  mattresses: { en: "/mattresses/", es: "/es/colchones/" },
  furniture: { en: "/furniture/", es: "/es/muebles/" },
  delivery: { en: "/delivery-pickup/", es: "/es/entrega-y-recogida/" },
  faq: { en: "/faq/", es: "/es/preguntas/" },
  visit: { en: "/visit/", es: "/es/visitenos/" },
};
const productPath = (L, d) => `${R.mattresses[L.code]}${d.slug}/`;
const DAYS_ES = { Monday: "lunes", Tuesday: "martes", Wednesday: "miércoles", Thursday: "jueves", Friday: "viernes", Saturday: "sábado", Sunday: "domingo" };
const listL = (L, arr) => arr.length < 2 ? arr.join("") : arr.slice(0, -1).join(", ") + L.t(" and ", " y ") + arr.at(-1);

// ---------- facts derived from config (never guessed) ----------
const fmtTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`; };
const hoursTextL = (L) => !c.hours ? null : c.hours.map((h) => {
  const day = (d) => L.es ? DAYS_ES[d] : d;
  return `${h.days.length > 1 ? day(h.days[0]) + L.t("–", " a ") + day(h.days.at(-1)) : day(h.days[0])}: ${fmtTime(h.opens)}–${fmtTime(h.closes)}`;
}).join("; ");
const hoursText = hoursTextL(LANGS[0]);
const hoursSentence = (L) => c.hours
  ? L.t(`Store hours are ${hoursTextL(L)}.`, `El horario es ${hoursTextL(L)}.`)
  : L.t(`Call ${c.phoneDisplay} for today's hours.`, `Llame al ${c.phoneDisplay} para conocer el horario de hoy.`);
const deliverySentence = (L) => c.deliveryArea
  ? L.t(`Delivery is available to ${c.deliveryArea}${c.deliveryFee ? `; ${c.deliveryFee}` : ""}.`, `Hacemos entregas en ${c.deliveryAreaEs || c.deliveryArea}${c.deliveryFee ? `; ${c.deliveryFeeEs || c.deliveryFee}` : ""}.`)
  : L.t(`Delivery areas and fees depend on your address and what you're buying, so call ${c.phoneDisplay} for a quote.`, `Las zonas y el costo de entrega dependen de su dirección y de lo que compre. Llame al ${c.phoneDisplay} para pedir un presupuesto.`);
const financingSentence = (L) => c.financingProvider
  ? L.t(`Pay-later options are available in store through ${c.financingProvider}.`, `Hay opciones para pagar después en la tienda a través de ${c.financingProvider}.`)
  : L.t(`Pay-later options are available in store. Ask a team member for current terms.`, `Hay opciones para pagar después en la tienda. Pregunte por las condiciones actuales.`);
const deals = c.showDeals ? c.deals : [];
const cheapest = deals[0] || null;
const asOf = (L) => L.t(c.dealsAsOf, c.dealsAsOfEs || c.dealsAsOf);
const dName = (L, d) => L.t(d.name, d.nameEs || d.name);
const dPrice = (L, d) => `${d.prefix ? L.t(d.prefix, "desde") + " " : ""}$${d.price}`;
const SIZE_DIMS = { Twin: ["38 × 75 in", "97 × 191 cm"], "Twin XL": ["38 × 80 in", "97 × 203 cm"], Full: ["54 × 75 in", "137 × 191 cm"], Queen: ["60 × 80 in", "152 × 203 cm"], King: ["76 × 80 in", "193 × 203 cm"], "California King": ["72 × 84 in", "183 × 213 cm"] };

// ---------- structured data ----------
const storeId = `${D}/#store`;
const storeSchema = {
  "@context": "https://schema.org",
  "@type": "FurnitureStore",
  "@id": storeId,
  name: c.name,
  slogan: c.tagline,
  description: `${c.name} is a mattress and furniture store in ${A.city}, Florida, selling in-stock mattresses, mattress sets, and living and dining room furniture, with delivery, curbside pickup and in-store pickup.`,
  url: D + "/",
  telephone: c.phoneE164,
  email: c.email,
  priceRange: c.priceRange,
  address: { "@type": "PostalAddress", streetAddress: A.street, addressLocality: A.city, addressRegion: A.state, postalCode: A.zip, addressCountry: A.country },
  hasMap: DIRECTIONS,
  areaServed: { "@type": "City", name: `${A.city}, Florida` },
  knowsAbout: ["Mattresses", "Mattress sets", "Mattress sizes", "Living room furniture", "Dining room furniture"],
  sameAs: [c.facebook, c.googleBusinessProfile].filter(Boolean),
  ...(c.brands.length ? { brand: c.brands.map((b) => ({ "@type": "Brand", name: b })) } : {}),
  ...(c.hours ? { openingHoursSpecification: c.hours.map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: h.days, opens: h.opens, closes: h.closes })) } : {}),
  hasOfferCatalog: {
    "@type": "OfferCatalog", name: "Mattresses and furniture",
    itemListElement: ["Mattresses", "Mattress sets", "Living room furniture", "Dining room furniture"].map((n) => ({ "@type": "OfferCatalog", name: n })),
  },
};
const siteSchema = { "@context": "https://schema.org", "@type": "WebSite", "@id": `${D}/#website`, url: D + "/", name: c.name, inLanguage: ["en-US", "es-US"], publisher: { "@id": storeId } };
const crumbSchema = (trail) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: D + path })),
});
const faqSchema = (qas, lang = "en") => ({
  "@context": "https://schema.org", "@type": "FAQPage", inLanguage: lang === "es" ? "es-US" : "en-US",
  mainEntity: qas.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: strip(a) } })),
});
const articleSchema = (p) => ({
  "@context": "https://schema.org", "@type": "Article", headline: p.h1, description: p.description,
  mainEntityOfPage: D + p.path, datePublished: TODAY, dateModified: TODAY,
  author: { "@id": storeId }, publisher: { "@id": storeId },
});
// A price only goes into structured data once the owner has confirmed it (pricesConfirmedOn in the config).
const productSchema = (L, d, description) => ({
  "@context": "https://schema.org", "@type": "Product",
  name: dName(L, d), description, category: d.kind === "set" ? "Mattress set" : "Mattress", size: d.size,
  ...(d.brand ? { brand: { "@type": "Brand", name: d.brand } } : {}),
  ...(d.model ? { model: d.model } : {}),
  ...(c.pricesConfirmedOn ? { offers: { "@type": "Offer", price: d.price, priceCurrency: "USD", url: D + productPath(L, d), itemCondition: "https://schema.org/NewCondition", seller: { "@id": storeId } } } : {}),
});

// ---------- layout ----------
const navFor = (L) => [
  [R.mattresses[L.code], L.t("Mattresses", "Colchones")],
  [R.furniture[L.code], L.t("Furniture", "Muebles")],
  [R.delivery[L.code], L.t("Delivery & pickup", "Entrega y recogida")],
  ...(L.es ? [] : [["/guides/", "Guides"]]),
  [R.faq[L.code], L.t("Questions", "Preguntas")],
  [R.visit[L.code], L.t("Visit", "Visítenos")],
];

function layout(p) {
  const L = LANGS.find((l) => l.code === (p.lang || "en"));
  const other = L.es ? "en" : "es";
  const url = D + p.path;
  const home = R.home[L.code];
  const schemas = [storeSchema, ...(p.path === "/" ? [siteSchema] : []), ...(p.trail ? [crumbSchema([[L.t("Home", "Inicio"), home], ...p.trail])] : []), ...(p.schema || [])];
  const crumbs = p.trail ? `<nav class="crumbs" aria-label="${L.t("Breadcrumb", "Ruta de navegación")}"><a href="${home}">${L.t("Home", "Inicio")}</a>${p.trail.map(([n, h], i) => i === p.trail.length - 1 ? ` / ${esc(n)}` : ` / <a href="${h}">${esc(n)}</a>`).join("")}</nav>` : "";
  const intro = p.intro ?? `<header class="intro plain"><div class="wrap">${crumbs}<h1>${p.h1}</h1>${p.lead ? `<p class="lead">${p.lead}</p>` : ""}</div></header>`;
  const alternates = p.alt ? `<link rel="alternate" hreflang="${L.es ? "es" : "en"}" href="${url}">
<link rel="alternate" hreflang="${other}" href="${D + p.alt}">
<link rel="alternate" hreflang="x-default" href="${D + (L.es ? p.alt : p.path)}">` : "";
  return `<!doctype html>
<html lang="${L.es ? "es-US" : "en-US"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${url}">
${alternates}
${p.noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">'}
<meta property="og:type" content="${p.path === "/" ? "website" : "article"}">
<meta property="og:site_name" content="${esc(c.name)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${L.es ? "es_US" : "en_US"}">
<meta name="twitter:card" content="summary">
<meta name="geo.region" content="US-FL">
<meta name="geo.placename" content="${esc(A.city)}">
<meta name="theme-color" content="#04081a">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@700;900&amp;family=Martian+Mono:wght@400;600&amp;family=Archivo:wght@400;600;700&amp;display=swap">
<link rel="stylesheet" href="/styles.css">
<script src="/site.js" defer></script>
${schemas.map((s) => `<script type="application/ld+json">${JSON.stringify(s).replace(/</g, "\\u003c")}</script>`).join("\n")}
</head>
<body>
<a class="skip" href="#main">${L.t("Skip to content", "Ir al contenido")}</a>
<div class="topbar"><div class="wrap"><span class="tele"><span><span class="dot"></span>${esc(A.city)}, ${A.state}</span><span>${esc(A.street)}</span><span class="opt">${L.t("Store time", "Hora en la tienda")} <b id="clock"></b></span></span><a href="${TEL}">${L.t("Call", "Llamar")} ${c.phoneDisplay}</a></div></div>
<header class="site-header"><div class="wrap">
<a class="logo" href="${home}" aria-label="${esc(c.name)}"><span>BEDS</span><span>BEDS</span><span>BEDS</span></a>
<nav class="nav" aria-label="${L.t("Main", "Principal")}">${navFor(L).map(([h, n]) => `<a href="${h}"${p.path.startsWith(h) ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</nav>
<div class="langswitch" role="group" aria-label="${L.t("Language", "Idioma")}">${["en", "es"].map((k) => k === L.code ? `<span aria-current="true" title="${k === "en" ? "English" : "Español"}">${k.toUpperCase()}</span>` : `<a href="${p.alt || R.home[k]}" lang="${k}" hreflang="${k}" title="${k === "en" ? "English" : "Español"}">${k.toUpperCase()}</a>`).join("")}</div>
</div></header>
<main id="main">
${intro}
${p.body}
</main>
<footer class="site-footer"><div class="wrap">
<address><strong>${esc(c.name)}</strong><br>${esc(A.street)}<br>${esc(A.city)}, ${A.state} ${A.zip}<br><a href="${TEL}">${c.phoneDisplay}</a><br><a href="mailto:${c.email}">${c.email}</a></address>
<ul>${navFor(L).filter(([h]) => h !== "/guides/" && h !== R.faq[L.code]).map(([h, n]) => `<li><a href="${h}">${n}</a></li>`).join("")}</ul>
<ul><li><a href="${R.faq[L.code]}">${L.t("Questions", "Preguntas")}</a></li><li><a href="/guides/mattress-size-guide/">${L.t("Mattress size guide", "Guía de tamaños (en inglés)")}</a></li>${L.es ? "" : `<li><a href="/guides/mattress-set-vs-mattress-only/">Set or mattress only?</a></li>`}<li><a href="${c.facebook}" rel="noopener">Facebook</a></li><li><a href="${p.alt || R.home[other]}" lang="${other}" hreflang="${other}">${L.es ? "English" : "Español"}</a></li></ul>
<p class="legal">${esc(hoursSentence(L))} ${L.t("Prices and stock change, so call before you make the trip.", "Los precios y el inventario cambian; llame antes de venir.")} ${L.t("Updated", "Actualizado:")} ${L.es ? TODAY : UPDATED}.</p>
</div></footer>
<div class="callbar"><a href="${TEL}">${L.t("Call", "Llamar")} ${c.phoneDisplay}</a><a href="${DIRECTIONS}" rel="noopener">${L.t("Directions", "Cómo llegar")}</a></div>
</body>
</html>
`;
}

// ---------- reusable blocks ----------
const contactLine = (L = LANGS[0]) => `<p class="contact-line"><a class="btn" href="${TEL}">${L.t("Call", "Llame al")} ${c.phoneDisplay}</a><a href="${DIRECTIONS}" rel="noopener">${L.t("Get directions", "Cómo llegar")}</a><a href="${c.messenger}" rel="noopener">${L.t("Message us on Facebook", "Escríbanos por Facebook")}</a></p>`;

const caveat = (L) => L.t(
  `These prices were advertised in ${esc(asOf(L))}. They change and things sell out, so call <a href="${TEL}">${c.phoneDisplay}</a> for today's price before you drive over.`,
  `Estos precios se anunciaron en ${esc(asOf(L))}. Cambian y la mercancía se agota, así que llame al <a href="${TEL}">${c.phoneDisplay}</a> para confirmar el precio de hoy antes de venir.`);
const priceStatus = (L) => c.pricesConfirmedOn
  ? L.t(`Price confirmed ${c.pricesConfirmedOn}`, `Precio confirmado el ${c.pricesConfirmedOn}`)
  : L.t(`Advertised ${asOf(L)}. Call to confirm today's price.`, `Anunciado en ${asOf(L)}. Llame para confirmar el precio de hoy.`);

const priceBoard = (L) => !deals.length ? "" : `
<section class="wash" id="prices"><div class="wrap">
<h2>${L.t("Advertised prices", "Precios anunciados")}</h2>
<table class="board"><tbody>
${deals.map((d) => `<tr><td class="item"><a href="${productPath(L, d)}">${esc(dName(L, d))}</a><span>${esc(L.t(d.note, d.noteEs || d.note))}</span></td><td class="amt">${d.prefix ? `<small>${esc(L.t(d.prefix, "desde"))}</small>` : ""}$${esc(d.price)}</td></tr>`).join("\n")}
</tbody></table>
<p class="caveat">${caveat(L)}</p>
</div></section>`;

const visitBlock = (L = LANGS[0]) => `
<section id="visit"><div class="wrap">
<div class="label">${L.t("Coordinates", "Coordenadas")}</div>
<h2>${L.t("Find the store", "Cómo encontrarnos")}</h2>
<div class="visit">
<div><dl class="info">
<dt>${L.t("Address", "Dirección")}</dt><dd>${esc(A.street)}<br>${esc(A.city)}, ${A.state} ${A.zip}</dd>
<dt>${L.t("Phone", "Teléfono")}</dt><dd><a href="${TEL}">${c.phoneDisplay}</a></dd>
<dt>${L.t("Email", "Correo")}</dt><dd><a href="mailto:${c.email}">${c.email}</a></dd>
<dt>${L.t("Hours", "Horario")}</dt><dd>${esc(hoursTextL(L) || L.t("Call for today's hours", "Llame para conocer el horario de hoy"))}</dd>
</dl>
<p style="margin-top:1em">${L.t("Look for the big white BEDS, BEDS, BEDS! sign over the door.", "Busque el letrero blanco grande que dice BEDS, BEDS, BEDS! sobre la entrada.")}</p>
${contactLine(L)}</div>
<iframe class="map" loading="lazy" title="${L.t("Map showing", "Mapa de")} ${esc(c.name)}, ${esc(ADDR)}" src="${MAP_EMBED}" referrerpolicy="no-referrer-when-downgrade"></iframe>
</div></div></section>`;

const qaHtml = (qas) => qas.map(([q, a]) => `<h3>${esc(q)}</h3>\n${a}`).join("\n");

// ---------- questions (single source for page + schema + llms.txt) ----------
const faqFor = (L) => {
  const N = c.name, P = c.phoneDisplay, t = L.t;
  const sizeGuide = `<a href="/guides/mattress-size-guide/">${t("size guide", "guía de tamaños (en inglés)")}</a>`;
  return {
    [t("The store", "La tienda")]: [
      [t(`Where is ${N} located?`, `¿Dónde queda ${N}?`), `<p>${t(`${N} is at ${ADDR}, on West McNab Road in Broward County.`, `${N} está en ${ADDR}, sobre West McNab Road, en el condado de Broward.`)} <a href="${DIRECTIONS}" rel="noopener">${t("Get directions", "Cómo llegar")}</a>.</p>`],
      [t(`What does ${N} sell?`, `¿Qué vende ${N}?`), `<p>${t(`Mattresses and mattress sets, plus living room and dining room furniture. Stock changes week to week, so call ${P} or message the store on Facebook to ask what is in.`, `Colchones y juegos de colchón, además de muebles de sala y de comedor. El inventario cambia cada semana; llame al ${P} o escriba a la tienda por Facebook para preguntar qué hay.`)}</p>`],
      [t("What are the store hours?", "¿Cuál es el horario de la tienda?"), `<p>${esc(hoursSentence(L))}</p>`],
      [t("How do I check whether something is in stock?", "¿Cómo sé si tienen algo en existencia?"), `<p>${t("Call", "Llame al")} <a href="${TEL}">${P}</a>, ${t("message the store on", "escriba a la tienda por")} <a href="${c.facebook}" rel="noopener">Facebook</a>${t(", or email", " o envíe un correo a")} <a href="mailto:${c.email}">${c.email}</a>.</p>`],
      [t("Which cities are close to the store?", "¿Qué ciudades quedan cerca de la tienda?"), `<p>${t(`The store is in ${A.city}, a short drive from ${listL(L, c.nearbyCities)}.`, `La tienda está en ${A.city}, a poca distancia en auto de ${listL(L, c.nearbyCities)}.`)}</p>`],
    ],
    [t("Mattresses and prices", "Colchones y precios")]: [
      ...deals.map((d) => [
        d.kind === "set" ? t(`How much does a ${d.size.toLowerCase()} mattress set cost at ${N}?`, `¿Cuánto cuesta un juego de colchón ${d.size.toLowerCase()} en ${N}?`) : t(`How much is the ${d.brand} ${d.model} ${d.size.toLowerCase()} mattress at ${N}?`, `¿Cuánto cuesta el colchón ${d.brand} ${d.model} ${d.size.toLowerCase()} en ${N}?`),
        `<p>${d.kind === "set"
          ? t(`${d.size} mattress sets have been advertised ${dPrice(L, d)} (${asOf(L)}).`, `Los juegos de colchón ${d.size.toLowerCase()} se han anunciado ${dPrice(L, d)} (${asOf(L)}).`)
          : t(`It has been advertised at ${dPrice(L, d)} (${asOf(L)}).`, `Se ha anunciado a ${dPrice(L, d)} (${asOf(L)}).`)} ${t(`Call ${P} for today's price.`, `Llame al ${P} para confirmar el precio de hoy.`)} <a href="${productPath(L, d)}">${t("Details", "Detalles")}</a>.</p>`]),
      ...(c.brands.length ? [[t(`Which mattress brands does ${N} carry?`, `¿Qué marcas de colchones tiene ${N}?`), `<p>${t(`The store has carried ${listL(L, c.brands)}. What is on the floor changes, so call ahead if you want a particular model.`, `La tienda ha tenido ${listL(L, c.brands)}. Lo que hay en exhibición cambia; llame antes si busca un modelo en particular.`)}</p>`]] : []),
      [t("Which mattress sizes are available?", "¿Qué tamaños de colchón tienen?"), `<p>${t(`Twin and queen mattress sets and king mattresses have been advertised. For full, twin XL or California king, call ${P} to check. The ${sizeGuide} has the measurements for each.`, `Se han anunciado juegos de colchón twin y queen y colchones king. Para full, twin XL o California king, llame al ${P}. La ${sizeGuide} tiene las medidas de cada uno.`)}</p>`],
      [t("Can I try a mattress before I buy it?", "¿Puedo probar un colchón antes de comprarlo?"), `<p>${t("Yes. It is a walk-in showroom, so you can lie on any mattress on the floor.", "Sí. Es una sala de exhibición abierta al público y puede acostarse en cualquier colchón que esté en exhibición.")}</p>`],
    ],
    [t("Delivery, pickup and paying", "Entrega, recogida y pago")]: [
      [t("Can I take a mattress home the same day?", "¿Puedo llevarme el colchón el mismo día?"), `<p>${t("Yes. Anything in stock can go home the day you buy it, from the store or at the curb.", "Sí. Todo lo que está en existencia se lo puede llevar el día de la compra, desde la tienda o en la acera.")}</p>`],
      [t(`Does ${N} deliver?`, `¿${N} hace entregas a domicilio?`), `<p>${t("Yes.", "Sí.")} ${esc(deliverySentence(L))} ${t("Curbside and in-store pickup are also available.", "También puede recoger su compra en la tienda o en la acera.")}</p>`],
      [t(`Does ${N} offer financing or pay-later options?`, `¿${N} ofrece financiamiento u opciones para pagar después?`), `<p>${t("Yes.", "Sí.")} ${esc(financingSentence(L))}</p>`],
    ],
  };
};
const homeQas = (L) => Object.values(faqFor(L)).flat().filter((_, i, all) => [1, 5, all.length - 3, all.length - 2, all.length - 1].includes(i));
const ALL_QAS = Object.values(faqFor(LANGS[0])).flat();

// ---------- pages ----------
const pages = [];

for (const L of LANGS) {
  const t = L.t, lang = L.code, o = L.es ? "en" : "es", N = c.name, P = c.phoneDisplay;
  const brands = listL(L, c.brands);
  const hablamos = L.es && c.spanishSpokenInStore ? " Hablamos español." : "";

  // Home
  const perks = [t("In stock", "En existencia"), t("Same-day pickup", "Recogida el mismo día"), t("Curbside pickup", "Recogida en la acera"), t("Delivery", "Entrega a domicilio"), t("Pay-later options", "Opciones para pagar después"), c.tagline];
  const tickerRun = perks.map((x) => `<span>${esc(x)}</span><span>✦</span>`).join("");
  const sceneData = {
    deals: deals.map((d) => ({ size: d.size, name: dName(L, d), price: dPrice(L, d), href: BASE + productPath(L, d) })),
    setsLabel: t("%s mattress sets", "Juegos de colchón %s"), callForPrice: t("Call for price", "Llame para el precio"),
  };
  const queen = deals.filter((d) => d.size === "Queen");
  pages.push({
    lang, path: R.home[lang], alt: R.home[o],
    title: t(`${N} | Mattress & Furniture Store in ${A.city}, FL`, `${N} | Tienda de colchones y muebles en ${A.city}, FL`),
    description: t(`${N} is a mattress and furniture store at ${ADDR}. In-stock mattresses to take home the same day, plus living and dining furniture. Call ${P}.`, `${N} es una tienda de colchones y muebles en ${ADDR}. Colchones en existencia para llevar el mismo día y muebles de sala y comedor. Llame al ${P}.`),
    intro: `<header class="hero" id="hero">
<canvas id="scene" role="img" aria-label="${t("Sheep jumping a fence at night. One is asleep on a stack of three mattresses.", "Ovejas saltando una cerca de noche. Una duerme sobre tres colchones apilados.")}"></canvas>
<div class="tally"><span class="label">${t("Sheep counted", "Ovejas contadas")}</span><b id="count">0</b><span class="label">${t("Asleep", "Dormidas")}</span><b id="asleep">1</b><span class="hint">${t("Tap a sheep to send it to bed", "Toque una oveja para mandarla a dormir")}</span></div>
<div class="copy"><div class="wrap">
<h1><span class="name" data-text="${t("Stop&#10;counting&#10;sheep.", "Deje de&#10;contar&#10;ovejas.")}">${t("<span>Stop</span><span>counting</span><span>sheep.</span>", "<span>Deje de</span><span>contar</span><span>ovejas.</span>")}</span><span class="desc">${t(`Start counting ${esc(N)}. Mattress and furniture store in ${esc(A.city)}`, `Empiece a contar ${esc(N)}. Tienda de colchones y muebles en ${esc(A.city)}`)}</span></h1>
<p class="sub">${t(`${esc(N)} is at ${esc(ADDR)}. What's on the floor is in stock.`, `${esc(N)} está en ${esc(ADDR)}. Lo que ve en la tienda está en existencia.${hablamos}`)} <em id="tonight" data-night="${t(`It's %s in ${esc(A.city)}. Still awake?`, `Son las %s en ${esc(A.city)}. ¿Sigue despierto?`)}">${t("Buy it today, sleep on it tonight.", "Cómprelo hoy, duerma en él esta noche.")}</em></p>
${contactLine(L)}
</div></div>
</header>
<div class="ticker" aria-hidden="true"><div>${tickerRun}${tickerRun}</div></div>`,
    schema: [faqSchema(homeQas(L), lang), { "@context": "https://schema.org", "@type": "VideoObject", name: `Stop counting sheep | ${N}`, description: `A 30-second spot for ${N}, the mattress and furniture store in ${A.city}, Florida.`, thumbnailUrl: `${D}/media/stop-counting-sheep.jpg`, contentUrl: `${D}/media/stop-counting-sheep.mp4`, uploadDate: "2026-12-26", duration: "PT30S", publisher: { "@id": storeId } }],
    body: `<section class="spot"><div class="wrap">
<div class="label">${t("The 30-second version", "La versión de 30 segundos")}</div>
<h2>${t("Watch: stop counting sheep", "Mire: deje de contar ovejas")}</h2>
<video controls preload="none" playsinline poster="/media/stop-counting-sheep.jpg" width="1280" height="720" aria-label="${t("Stop counting sheep: a 30-second video for", "Deje de contar ovejas: un video de 30 segundos de")} ${esc(N)}"><source src="/media/stop-counting-sheep.mp4" type="video/mp4"></video>
${L.es ? '<p class="small" style="margin-top:.8em">El video está en inglés.</p>' : ""}
</div></section>
${deals.length ? `<section id="prices"><div class="grid-bg"></div><div class="wrap">
<div class="label">${t("Advertised", "Anunciado en")} ${esc(asOf(L))}</div>
<h2>${t("Prices on the floor", "Precios en la tienda")}</h2>
<div class="units">
${deals.map((d) => `<a class="unit frame" href="${productPath(L, d)}"><div class="label">${d.size} · ${d.kind === "set" ? t("Mattress set", "Juego de colchón") : t("Mattress", "Colchón")}</div><div class="price"><small>${d.prefix ? esc(t(d.prefix, "desde")) : "&nbsp;"}</small>$${esc(d.price)}</div><h3>${esc(dName(L, d))}</h3><span class="go">${t("Details", "Detalles")} →</span></a>`).join("\n")}
</div>
<p class="caveat">${caveat(L)}</p>
</div></section>` : ""}
<section><div class="wrap">
<div class="label">${t("From showroom to bedroom", "De la tienda a su cuarto")}</div>
<h2>${t("Home the same day", "En casa el mismo día")}</h2>
<div class="flight frame">
<div><div class="label">${t("In the store", "En la tienda")}</div><h3><a href="${R.mattresses[lang]}">${t("Lie on it", "Pruébelo")}</a></h3><p>${t(`Twin and queen sets and king mattresses${c.brands.length ? `, including ${esc(brands)}` : ""}. The one you try is the one you take.`, `Juegos twin y queen y colchones king${c.brands.length ? `, entre ellos ${esc(brands)}` : ""}. El que prueba es el que se lleva.`)}</p></div>
<div><div class="label">${t("Also on the floor", "También en la tienda")}</div><h3><a href="${R.furniture[lang]}">${t("Furniture", "Muebles")}</a></h3><p>${t("Living room and dining room furniture. Ask what's in this week.", "Muebles de sala y de comedor. Pregunte qué llegó esta semana.")}</p></div>
<div><div class="label">${t("At the curb or your door", "En la acera o en su puerta")}</div><h3><a href="${R.delivery[lang]}">${t("Getting it home", "Cómo llevárselo")}</a></h3><p>${t("Take it with you, pick it up at the curb, or have it delivered.", "Lléveselo, recójalo en la acera o pida la entrega a domicilio.")}</p></div>
<div><div class="label">${t("At the register", "En la caja")}</div><h3><a href="${R.delivery[lang]}#pay-later">${t("Pay later", "Pague después")}</a></h3><p>${esc(financingSentence(L))}</p></div>
</div></div></section>
<section class="wash"><div class="wrap qa">
<div class="label">${t("Quick answers", "Respuestas rápidas")}</div>
<h2>${t("Questions people ask", "Preguntas frecuentes")}</h2>
${qaHtml(homeQas(L))}
<p style="margin-top:1.6em"><a href="${R.faq[lang]}">${t("More questions", "Más preguntas")}</a></p>
</div></section>
${visitBlock(L)}`,
  });

  // Mattresses
  const mLabel = t("Mattresses", "Colchones");
  pages.push({
    lang, path: R.mattresses[lang], alt: R.mattresses[o],
    trail: [[mLabel, R.mattresses[lang]]],
    title: t(`Mattresses & Mattress Sets in ${A.city}, FL | ${N}`, `Colchones y juegos de colchón en ${A.city}, FL | ${N}`),
    description: t(`Shop in-stock twin, queen and king mattresses and mattress sets at ${N}, ${ADDR}.${cheapest ? ` Queen sets advertised from $${cheapest.price}.` : ""} Same-day pickup and delivery.`, `Colchones y juegos de colchón twin, queen y king en existencia en ${N}, ${ADDR}.${cheapest ? ` Juegos queen anunciados desde $${cheapest.price}.` : ""} Recogida el mismo día y entrega a domicilio.`),
    h1: t(`Mattresses and mattress sets in ${esc(A.city)}`, `Colchones y juegos de colchón en ${esc(A.city)}`),
    lead: t(`${esc(N)} sells mattresses and mattress sets at ${esc(ADDR)}. Twin and queen sets${cheapest ? ` (queen from $${cheapest.price}, advertised ${esc(asOf(L))})` : ""} and king mattresses${c.brands.length ? ` from ${esc(brands)}` : ""} have been on the floor. Anything in stock can go home the same day.`, `${esc(N)} vende colchones y juegos de colchón en ${esc(ADDR)}. Ha tenido juegos twin y queen${cheapest ? ` (queen desde $${cheapest.price}, anunciado en ${esc(asOf(L))})` : ""} y colchones king${c.brands.length ? ` de ${esc(brands)}` : ""}. Todo lo que está en existencia se lo puede llevar el mismo día.${hablamos}`),
    body: `${priceBoard(L)}
<section><div class="wrap prose">
<h2>${t("What we stock", "Qué tenemos")}</h2>
<ul>
<li>${t("<strong>Twin and queen mattress sets.</strong> The lower-priced end: kids' rooms, guest rooms, rentals, first apartments.", "<strong>Juegos de colchón twin y queen.</strong> Los más económicos: cuartos de niños, cuartos de huéspedes, propiedades de alquiler, primer apartamento.")}</li>
<li>${t("<strong>King mattresses</strong>", "<strong>Colchones king</strong>")}${c.brands.length ? ` ${t("from", "de")} ${esc(brands)}` : ""}.</li>
<li>${t("<strong>Full, twin XL and California king</strong> when we have them. Call", "<strong>Full, twin XL y California king</strong> cuando los tenemos. Llame al")} <a href="${TEL}">${P}</a>${t(" to check.", " para preguntar.")}</li>
</ul>
<h2>${t("Buying here", "Comprar aquí")}</h2>
<ul>
<li>${t("The mattress you lie on in the store is the one you take home. No waiting on a shipment.", "El colchón que prueba en la tienda es el que se lleva. No hay que esperar un envío.")}</li>
<li>${t("Pick up in the store or at the curb the day you buy.", "Recójalo en la tienda o en la acera el mismo día de la compra.")}</li>
<li>${esc(deliverySentence(L))}</li>
<li>${esc(financingSentence(L))}</li>
</ul>
<h2>${t("Not sure what you need?", "¿No sabe qué necesita?")}</h2>
<p>${t(`The <a href="/guides/mattress-size-guide/">size guide</a> has the measurements for every standard size. If you're deciding whether you need the base as well, read <a href="/guides/mattress-set-vs-mattress-only/">set or mattress only</a>.`, `La <a href="/guides/mattress-size-guide/">guía de tamaños</a> (en inglés) tiene las medidas de cada tamaño estándar. Un juego de colchón incluye el colchón y una base (box spring); si su cama ya tiene plataforma o tablillas firmes, normalmente basta con el colchón.`)}</p>
</div></section>
${visitBlock(L)}`,
  });

  // One page per mattress
  for (const d of deals) {
    const name = dName(L, d), size = d.size, sz = size.toLowerCase(), dims = SIZE_DIMS[size], isSet = d.kind === "set";
    const full = isSet ? t(`${size} mattress sets`, `juegos de colchón ${sz}`) : t(`${d.brand} ${d.model} ${sz} mattress`, `colchón ${d.brand} ${d.model} ${sz}`);
    const priceQ = isSet ? t(`How much is a ${sz} mattress set at ${N}?`, `¿Cuánto cuesta un juego de colchón ${sz} en ${N}?`) : t(`How much is the ${d.brand} ${d.model} ${sz} at ${N}?`, `¿Cuánto cuesta el ${d.brand} ${d.model} ${sz} en ${N}?`);
    const lead = isSet
      ? t(`${N}, at ${ADDR}, has advertised ${sz} mattress sets ${dPrice(L, d)} (${asOf(L)}). Call ${P} to confirm today's price and what's in stock.`, `${N}, en ${ADDR}, ha anunciado juegos de colchón ${sz} ${dPrice(L, d)} (${asOf(L)}). Llame al ${P} para confirmar el precio de hoy y lo que hay en existencia.`)
      : t(`${N}, at ${ADDR}, has advertised the ${d.brand} ${d.model} in ${sz} size for ${dPrice(L, d)} (${asOf(L)}). Call ${P} to confirm today's price and that it's in stock.`, `${N}, en ${ADDR}, ha anunciado el ${d.brand} ${d.model} en tamaño ${sz} a ${dPrice(L, d)} (${asOf(L)}). Llame al ${P} para confirmar el precio de hoy y que esté en existencia.`);
    const qas = [
      [priceQ, `<p>${esc(lead)}</p>`],
      [t(`What size is a ${sz} mattress?`, `¿Cuánto mide un colchón ${sz}?`), `<p>${t(`A ${sz} mattress is ${dims[0]} (${dims[1]}).`, `Un colchón ${sz} mide ${dims[0]} (${dims[1]}).`)}</p>`],
      [t("Can I take it home the same day?", "¿Me lo puedo llevar el mismo día?"), `<p>${t(`Yes, if it's in stock. Pick up in the store or at the curb, or ask about delivery.`, `Sí, si está en existencia. Recójalo en la tienda o en la acera, o pregunte por la entrega a domicilio.`)}</p>`],
    ];
    const rows = [
      [t("Price", "Precio"), `<strong>${esc(dPrice(L, d))}</strong><br><span class="small">${esc(priceStatus(L))}</span>`],
      [t("Size", "Tamaño"), `${size}: ${dims[0]} (${dims[1]})`],
      ...(d.brand ? [[t("Brand", "Marca"), esc(d.brand)]] : []),
      ...(d.model ? [[t("Line", "Línea"), esc(d.model)]] : []),
      ...(d.type ? [[t("Type", "Tipo"), esc(t(d.type, d.typeEs || d.type))]] : []),
      ...(d.firmness ? [[t("Firmness", "Firmeza"), esc(t(d.firmness, d.firmnessEs || d.firmness))]] : []),
      [t("Where", "Dónde"), `${esc(N)}, ${esc(ADDR)}`],
      [t("Getting it home", "Cómo llevárselo"), t("In-store pickup, curbside pickup or delivery", "Recogida en la tienda, recogida en la acera o entrega a domicilio")],
      [t("Paying", "Pago"), esc(financingSentence(L))],
    ];
    const notes = isSet
      ? [
        t(`Ask exactly what the set includes. A set is normally the mattress plus a foundation or box spring; a bed frame is usually separate.`, `Pregunte exactamente qué incluye el juego. Normalmente es el colchón más una base o box spring; el marco de la cama suele venderse aparte.`),
        t(`"From" means the lowest advertised price. Ask what else is on the floor in ${sz} and what each one costs.`, `"Desde" indica el precio anunciado más bajo. Pregunte qué otros modelos ${sz} hay y cuánto cuesta cada uno.`),
        t(`A ${sz} is ${dims[0]}. It needs a pickup, a van or delivery; it won't go inside most cars.`, `Un ${sz} mide ${dims[0]}. Necesita una camioneta, una van o entrega a domicilio; no cabe dentro de la mayoría de los autos.`),
      ]
      : [
        t(`${d.model} is a ${d.brand} line with more than one model. Ask which model and firmness is on the floor, and lie on it before you decide.`, `${d.model} es una línea de ${d.brand} con más de un modelo. Pregunte qué modelo y qué firmeza hay en exhibición, y pruébelo antes de decidir.`),
        t(`Ask whether the price is for the mattress alone or includes a base.`, `Pregunte si el precio es solo por el colchón o si incluye la base.`),
        t(`A ${sz} is ${dims[0]}. Measure the bedroom, doorways and stairs first, and plan on a truck or delivery.`, `Un ${sz} mide ${dims[0]}. Mida primero el cuarto, las puertas y las escaleras, y cuente con una camioneta o con la entrega a domicilio.`),
      ];
    const others = deals.filter((x) => x !== d);
    pages.push({
      lang, path: productPath(L, d), alt: productPath(LANGS.find((l) => l.code === o), d),
      trail: [[mLabel, R.mattresses[lang]], [name, productPath(L, d)]],
      title: isSet ? t(`${size} Mattress Sets ${dPrice(L, d)} in ${A.city}, FL | ${N}`, `Juegos de colchón ${sz} ${dPrice(L, d)} en ${A.city}, FL | ${N}`) : t(`${d.brand} ${d.model} ${size} Mattress, ${dPrice(L, d)} | ${N}, ${A.city}`, `Colchón ${d.brand} ${d.model} ${sz}, ${dPrice(L, d)} | ${N}, ${A.city}`),
      description: lead,
      h1: isSet ? t(`${size} mattress sets in ${esc(A.city)}`, `Juegos de colchón ${sz} en ${esc(A.city)}`) : t(`${esc(d.brand)} ${esc(d.model)} ${sz} mattress in ${esc(A.city)}`, `Colchón ${esc(d.brand)} ${esc(d.model)} ${sz} en ${esc(A.city)}`),
      lead: esc(lead),
      schema: [productSchema(L, d, lead), faqSchema(qas, lang)],
      body: `<section><div class="wrap prose">
<div class="table-wrap"><table class="data facts"><tbody>
${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join("\n")}
</tbody></table></div>
${contactLine(L)}
<h2>${t("Before you buy", "Antes de comprar")}</h2>
<ul>${notes.map((n) => `<li>${n}</li>`).join("")}</ul>
<h2>${t("Questions", "Preguntas")}</h2>
${qaHtml(qas.slice(1))}
${others.length ? `<h2>${t("Other advertised prices", "Otros precios anunciados")}</h2>
<ul>${others.map((x) => `<li><a href="${productPath(L, x)}">${esc(dName(L, x))}</a>, ${esc(dPrice(L, x))}</li>`).join("")}</ul>` : ""}
</div></section>
${visitBlock(L)}`,
    });
  }

  // Furniture
  pages.push({
    lang, path: R.furniture[lang], alt: R.furniture[o],
    trail: [[t("Furniture", "Muebles"), R.furniture[lang]]],
    title: t(`Living & Dining Room Furniture in ${A.city}, FL | ${N}`, `Muebles de sala y comedor en ${A.city}, FL | ${N}`),
    description: t(`${N} sells living room and dining room furniture alongside mattresses at ${ADDR}. Delivery, curbside and in-store pickup. Call ${P} for availability.`, `${N} vende muebles de sala y de comedor, además de colchones, en ${ADDR}. Entrega a domicilio y recogida en la tienda o en la acera. Llame al ${P}.`),
    h1: t(`Living room and dining room furniture`, `Muebles de sala y de comedor`),
    lead: t(`${esc(N)} sells living room and dining room furniture as well as mattresses, from the same showroom at ${esc(ADDR)}.`, `${esc(N)} vende muebles de sala y de comedor, además de colchones, en la misma tienda de ${esc(ADDR)}.`),
    body: `<section><div class="wrap prose">
<h2>${t("What's in stock", "Qué hay en existencia")}</h2>
<p>${t(`Furniture moves fast and we don't list every piece online. Call <a href="${TEL}">${P}</a> or message us on <a href="${c.facebook}" rel="noopener">Facebook</a>, tell us the room and your budget, and we'll tell you what's on the floor. We post new arrivals on Facebook too.`, `Los muebles se venden rápido y no publicamos cada pieza en línea. Llame al <a href="${TEL}">${P}</a> o escríbanos por <a href="${c.facebook}" rel="noopener">Facebook</a>, díganos para qué cuarto es y su presupuesto, y le diremos qué tenemos. También publicamos lo nuevo en Facebook.`)}</p>
<h2>${t("Getting it home", "Cómo llevárselo")}</h2>
<p>${t("Pick up in the store or at the curb, or have it delivered.", "Recójalo en la tienda o en la acera, o pida la entrega a domicilio.")} ${esc(deliverySentence(L))} ${t(`Details are on the <a href="${R.delivery[lang]}">delivery and pickup</a> page.`, `Más información en <a href="${R.delivery[lang]}">entrega y recogida</a>.`)}</p>
<p>${t(`Need a bed as well? See <a href="${R.mattresses[lang]}">mattresses and mattress sets</a>.`, `¿También necesita cama? Vea <a href="${R.mattresses[lang]}">colchones y juegos de colchón</a>.`)}</p>
</div></section>
${visitBlock(L)}`,
  });

  // Delivery, pickup, paying
  pages.push({
    lang, path: R.delivery[lang], alt: R.delivery[o],
    trail: [[t("Delivery & pickup", "Entrega y recogida"), R.delivery[lang]]],
    title: t(`Mattress Delivery & Same-Day Pickup in ${A.city}, FL | ${N}`, `Entrega de colchones y recogida el mismo día en ${A.city}, FL | ${N}`),
    description: t(`${N} offers delivery, curbside pickup and in-store pickup from ${ADDR}. In-stock mattresses can go home the same day. Pay-later options available.`, `${N} ofrece entrega a domicilio y recogida en la tienda o en la acera desde ${ADDR}. Los colchones en existencia se pueden llevar el mismo día. Hay opciones para pagar después.`),
    h1: t(`Delivery, pickup and paying later`, `Entrega, recogida y pago`),
    lead: t(`${esc(N)} offers delivery, curbside pickup and in-store pickup from ${esc(ADDR)}. Anything in stock can go home the day you buy it.`, `${esc(N)} ofrece entrega a domicilio y recogida en la tienda o en la acera desde ${esc(ADDR)}. Todo lo que está en existencia se lo puede llevar el día de la compra.`),
    body: `<section><div class="wrap prose">
<h2>${t("Three ways to get it home", "Tres maneras de llevárselo")}</h2>
<dl class="terms">
<dt>${t("In-store pickup", "Recogida en la tienda")}</dt><dd>${t("Buy it and take it with you.", "Cómprelo y lléveselo.")}</dd>
<dt>${t("Curbside pickup", "Recogida en la acera")}</dt><dd>${t("Pull up out front and we bring it to your vehicle.", "Estaciónese al frente y se lo llevamos a su vehículo.")}</dd>
<dt>${t("Delivery", "Entrega a domicilio")}</dt><dd>${esc(deliverySentence(L))}</dd>
</dl>
<h2>${t("Will it fit in my car?", "¿Cabe en mi auto?")}</h2>
<p>${t("A twin (38 × 75 in) fits in most SUVs and minivans with the seats down. A queen (60 × 80 in) or king (76 × 80 in) usually needs a pickup, a van or delivery. Don't fold an innerspring mattress to make it fit, because bending can damage the coils. If you're tying one to the roof, bring real straps.", "Un twin (38 × 75 in) cabe en la mayoría de las SUV y minivans con los asientos abatidos. Un queen (60 × 80 in) o un king (76 × 80 in) normalmente necesita una camioneta, una van o entrega a domicilio. No doble un colchón de resortes para que quepa, porque puede dañar los resortes. Si lo va a amarrar al techo, traiga correas de verdad.")}</p>
<h2 id="pay-later">${t("Paying later", "Pagar después")}</h2>
<p>${esc(financingSentence(L))} ${t("Approval and terms depend on the provider and your application, so bring a valid ID and ask us to go through the options with you.", "La aprobación y las condiciones dependen del proveedor y de su solicitud; traiga una identificación vigente y pídanos que le expliquemos las opciones.")}</p>
<h2>${t("Before you come in", "Antes de venir")}</h2>
<ul>
<li>${t(`Measure the room and the bed frame you already have. The <a href="/guides/mattress-size-guide/">size guide</a> has standard measurements.`, `Mida el cuarto y el marco de cama que ya tiene. La <a href="/guides/mattress-size-guide/">guía de tamaños</a> (en inglés) tiene las medidas estándar.`)}</li>
<li>${t("For a king or large furniture, measure the doorways, stairs and hallway too.", "Para un king o muebles grandes, mida también las puertas, las escaleras y el pasillo.")}</li>
<li>${t("Call", "Llame al")} <a href="${TEL}">${P}</a> ${t("to check that what you want is in stock.", "para confirmar que lo que busca esté en existencia.")}</li>
</ul>
</div></section>
${visitBlock(L)}`,
  });

  // Questions
  const faq = faqFor(L);
  pages.push({
    lang, path: R.faq[lang], alt: R.faq[o],
    trail: [[t("Questions", "Preguntas"), R.faq[lang]]],
    title: t(`FAQ: Location, Prices, Delivery & Financing | ${N}`, `Preguntas frecuentes: ubicación, precios, entrega y pago | ${N}`),
    description: t(`Answers about ${N} in ${A.city}, FL: location, what the store sells, mattress prices and sizes, same-day pickup, delivery and pay-later options.`, `Respuestas sobre ${N} en ${A.city}, FL: ubicación, qué vende la tienda, precios y tamaños de colchones, recogida el mismo día, entrega y opciones para pagar después.`),
    h1: t(`Questions about ${esc(N)}`, `Preguntas sobre ${esc(N)}`),
    schema: [faqSchema(Object.values(faq).flat(), lang)],
    body: `<section><div class="wrap qa">
${Object.entries(faq).map(([h, qas]) => `<h2>${esc(h)}</h2>\n${qaHtml(qas)}`).join("\n")}
<p style="margin-top:2em">${t("Something else? Call", "¿Otra pregunta? Llame al")} <a href="${TEL}">${P}</a> ${t("or email", "o escriba a")} <a href="mailto:${c.email}">${c.email}</a>.</p>
</div></section>`,
  });

  // Visit
  pages.push({
    lang, path: R.visit[lang], alt: R.visit[o],
    trail: [[t("Visit", "Visítenos"), R.visit[lang]]],
    title: t(`Visit ${N} | ${ADDR}`, `Visite ${N} | ${ADDR}`),
    description: t(`Directions, phone and contact details for ${N}, the mattress and furniture store at ${ADDR}. Near ${c.nearbyCities.slice(0, 4).join(", ")}.`, `Dirección, teléfono y contacto de ${N}, la tienda de colchones y muebles en ${ADDR}. Cerca de ${c.nearbyCities.slice(0, 4).join(", ")}.`),
    h1: t(`Visit ${esc(N)}`, `Visite ${esc(N)}`),
    lead: t(`${esc(N)} is at ${esc(ADDR)}, on West McNab Road in Broward County.`, `${esc(N)} está en ${esc(ADDR)}, sobre West McNab Road, en el condado de Broward.${hablamos}`),
    body: `${visitBlock(L)}
<section class="wash"><div class="wrap prose">
<h2>${t("Coming from nearby", "Si viene de cerca")}</h2>
<p>${t("The store is a short drive from", "La tienda queda a poca distancia en auto de")} ${esc(listL(L, c.nearbyCities))}.</p>
<p>${esc(deliverySentence(L))}</p>
</div></section>`,
  });
}

// ----- guides -----
const guideFooter = (h) => `
<h2>${h}</h2>
<p>${esc(c.name)} is a mattress and furniture store at ${esc(ADDR)}. Call <a href="${TEL}">${c.phoneDisplay}</a> to ask what's in stock, or <a href="/visit/">come by</a>.</p>`;

pages.push({
  path: "/guides/",
  trail: [["Guides", "/guides/"]],
  title: `Mattress Buying Guides | ${c.name}, ${A.city} FL`,
  description: `Plain-English mattress guides from ${c.name} in ${A.city}, FL: mattress sizes and dimensions, and mattress sets versus mattresses sold on their own.`,
  h1: `Mattress guides`,
  body: `<section><div class="wrap prose">
<h3><a href="/guides/mattress-size-guide/">Mattress size guide</a></h3>
<p>Measurements for twin, twin XL, full, queen, king and California king, and how to pick one for your room.</p>
<h3><a href="/guides/mattress-set-vs-mattress-only/">Mattress set or mattress only?</a></h3>
<p>What a set includes, and how to tell whether you need the base.</p>
</div></section>`,
});

const SIZES = [
  ["Twin", "38 × 75 in", "97 × 191 cm", "Children, bunk beds, daybeds, small guest rooms"],
  ["Twin XL", "38 × 80 in", "97 × 203 cm", "Taller teens and adults, college dorms"],
  ["Full (double)", "54 × 75 in", "137 × 191 cm", "One adult who wants more width, smaller bedrooms"],
  ["Queen", "60 × 80 in", "152 × 203 cm", "Couples, most main bedrooms, guest rooms"],
  ["King", "76 × 80 in", "193 × 203 cm", "Couples who want the most width"],
  ["California king", "72 × 84 in", "183 × 213 cm", "Taller sleepers, longer and narrower rooms"],
];
const sizeQas = [
  ["What are the dimensions of a queen mattress?", "<p>A standard queen mattress is 60 inches wide by 80 inches long (152 × 203 cm).</p>"],
  ["Is a king or a California king bigger?", "<p>A king is wider (76 × 80 in) and a California king is longer (72 × 84 in). A standard king has slightly more total surface area.</p>"],
  ["What is the difference between a twin and a twin XL?", "<p>Both are 38 inches wide. A twin is 75 inches long and a twin XL is 80 inches long, the same length as a queen or king.</p>"],
  ["What size room do I need for a queen bed?", "<p>About 10 × 10 feet or larger, which leaves roughly two feet of walking space on three sides.</p>"],
];
pages.push({
  path: "/guides/mattress-size-guide/",
  trail: [["Guides", "/guides/"], ["Mattress size guide", "/guides/mattress-size-guide/"]],
  title: `Mattress Size Guide: Twin, Full, Queen & King Dimensions | ${c.name}`,
  description: `Standard US mattress sizes and dimensions in inches and centimeters: twin, twin XL, full, queen, king and California king, with advice on choosing by room size.`,
  h1: `Mattress size guide`,
  lead: `Standard US mattress sizes are twin (38 × 75 in), twin XL (38 × 80 in), full (54 × 75 in), queen (60 × 80 in), king (76 × 80 in) and California king (72 × 84 in). Queen is the most common choice for couples.`,
  get schema() { return [articleSchema(this), faqSchema(sizeQas)]; },
  body: `<section><div class="wrap prose">
<h2>Mattress dimensions</h2>
<div class="table-wrap"><table class="data">
<thead><tr><th>Size</th><th>Inches (W × L)</th><th>Centimeters</th><th>Suits</th></tr></thead>
<tbody>${SIZES.map((r) => `<tr>${r.map((x, i) => i ? `<td>${x}</td>` : `<th scope="row">${x}</th>`).join("")}</tr>`).join("")}</tbody>
</table></div>
<p class="small">US standard sizes. Individual mattresses can vary by about an inch.</p>
<h2>How to choose</h2>
<ol>
<li><strong>Who's sleeping in it?</strong> One person is fine on a twin, twin XL or full. Two adults usually want a queen or king.</li>
<li><strong>How tall are you?</strong> Over about 6 feet, pick a size that's 80 inches or longer: twin XL, queen, king or California king.</li>
<li><strong>How big is the room?</strong> Leave about two feet of floor on each side you walk along. A queen works in rooms from roughly 10 × 10 feet; a king is more comfortable from about 12 × 12.</li>
<li><strong>Can you get it in?</strong> Measure doorways, stairs and tight corners, especially for a king.</li>
<li><strong>Keeping your frame?</strong> Buy the size it was built for.</li>
</ol>
</div></section>
<section class="wash"><div class="wrap qa">
<h2>Size questions</h2>
${qaHtml(sizeQas)}
${guideFooter("See the sizes side by side")}
</div></section>`,
});

const setQas = [
  ["What is a mattress set?", "<p>A mattress sold together with a matching base, usually a foundation or box spring. Ask the store exactly what its set includes.</p>"],
  ["Do I need a box spring with a new mattress?", "<p>Not always. On a platform bed, a slatted frame with closely spaced slats, or an adjustable base, the mattress can usually sit directly on it. A basic metal frame with no slats needs a foundation or box spring.</p>"],
  ["Can I put a new mattress on an old box spring?", "<p>Yes, if the old base is flat, firm and undamaged. A sagging or broken base makes a new mattress feel worse and wear out faster, and some mattress warranties require proper support.</p>"],
];
pages.push({
  path: "/guides/mattress-set-vs-mattress-only/",
  trail: [["Guides", "/guides/"], ["Set or mattress only?", "/guides/mattress-set-vs-mattress-only/"]],
  title: `Mattress Set vs. Mattress Only: What's Included? | ${c.name}`,
  description: `What a mattress set includes, when you need a foundation or box spring, and when buying the mattress alone makes sense. A short guide from ${c.name}.`,
  h1: `Mattress set or mattress only?`,
  lead: `A mattress set is a mattress sold with a matching base, usually a foundation or box spring. Buy a set if your frame has no slats or solid surface, or if your old base is worn. Buy the mattress alone if you have a platform bed, a sturdy slatted frame or an adjustable base.`,
  get schema() { return [articleSchema(this), faqSchema(setQas)]; },
  body: `<section><div class="wrap prose">
<h2>Which one you need</h2>
<div class="table-wrap"><table class="data">
<thead><tr><th>What you have</th><th>What to buy</th></tr></thead>
<tbody>
<tr><td>Basic metal rail frame, no slats</td><td>Mattress set</td></tr>
<tr><td>Old box spring that sags, creaks or is damaged</td><td>Mattress set</td></tr>
<tr><td>Nothing yet, and a tight budget</td><td>Mattress set and a simple frame</td></tr>
<tr><td>Platform bed or solid-surface frame</td><td>Mattress only</td></tr>
<tr><td>Slatted frame, slats close together</td><td>Mattress only</td></tr>
<tr><td>Adjustable base</td><td>Mattress only (check it's compatible)</td></tr>
</tbody></table></div>
<h2>What to ask before buying a set</h2>
<ul>
<li>What exactly is included: mattress and foundation, or a frame as well?</li>
<li>Is the mattress innerspring, foam or hybrid?</li>
<li>How tall is the bed once the mattress is on the base?</li>
<li>Is it in stock, and can I take it today?</li>
</ul>
</div></section>
<section class="wash"><div class="wrap qa">
<h2>Common questions</h2>
${qaHtml(setQas)}
${guideFooter("Compare them in the store")}
</div></section>`,
});

pages.push({
  path: "/404.html",
  noindex: true,
  title: `Page not found | ${c.name}`,
  description: `That page doesn't exist.`,
  h1: `That page isn't here`,
  lead: `Go to the <a href="/">home page</a>, or call ${c.phoneDisplay}.`,
  body: ``,
});

// ---------- write ----------
rmSync(OUT, { recursive: true, force: true });
for (const p of pages) {
  const file = p.path.endsWith(".html") ? join(OUT, p.path) : join(OUT, p.path, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, rebase(layout(p)));
}
copyFileSync(join(ROOT, "src/theme.css"), join(OUT, "styles.css"));
copyFileSync(join(ROOT, "src/site.js"), join(OUT, "site.js"));
mkdirSync(join(OUT, "media"), { recursive: true });
for (const f of ["stop-counting-sheep.mp4", "stop-counting-sheep.jpg"]) copyFileSync(join(ROOT, "src/media", f), join(OUT, "media", f));

// The futuristic design used to live at /future/. It is now the main site, so that address just forwards home.
mkdirSync(join(OUT, "future"), { recursive: true });
writeFileSync(join(OUT, "future/index.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="${D}/"><meta http-equiv="refresh" content="0; url=${BASE}/"><title>${c.name}</title></head><body><a href="${BASE}/">${c.name}</a></body></html>\n`);
writeFileSync(join(OUT, "favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#04081a"/><text x="32" y="43" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="30" fill="#ffe500">B</text></svg>`);

const indexable = pages.filter((p) => !p.noindex);
writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexable.map((p) => `  <url><loc>${D}${p.path}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}
</urlset>
`);

// Search and AI crawlers are explicitly welcomed.
const BOTS = ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "GPTBot", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot", "Applebot-Extended", "DuckAssistBot", "meta-externalagent", "CCBot"];
writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\n\n${BOTS.map((b) => `User-agent: ${b}\nAllow: /`).join("\n\n")}\n\nSitemap: ${D}/sitemap.xml\n`);

writeFileSync(join(OUT, "llms.txt"), `# ${c.name}

> ${c.name} is a mattress and furniture store at ${ADDR} (Broward County, South Florida). It sells in-stock mattresses, mattress sets, and living and dining room furniture, with delivery, curbside pickup and in-store pickup. Slogan: "${c.tagline}".

## Key facts

- Business type: mattress store and furniture store (walk-in showroom)
- Address: ${ADDR}, United States
- Phone: ${c.phoneDisplay}
- Email: ${c.email}
- Hours: ${hoursText || "not published; call the store"}
- Languages on this site: English and Spanish (Spanish pages under /es/)
- Services: delivery, curbside pickup, in-store pickup, same-day take-home on in-stock items, pay-later options
- Products: mattresses, mattress sets, living room furniture, dining room furniture
${c.brands.length ? `- Mattress brands carried: ${c.brands.join(", ")} (stock varies)\n` : ""}${deals.length ? deals.map((d) => `- Advertised price (${c.dealsAsOf}, subject to change): ${d.name}, ${d.prefix ? d.prefix + " " : ""}$${d.price} (${D}${productPath(LANGS[0], d)})`).join("\n") + "\n" : ""}- Price range: ${c.priceRange}
- Nearby cities: ${c.nearbyCities.join(", ")}
- Facebook: ${c.facebook}

## Pages

${indexable.map((p) => `- [${p.title.split(" | ")[0]}](${D}${p.path}): ${p.description}`).join("\n")}

## Questions and answers

${ALL_QAS.map(([q, a]) => `### ${q}\n${strip(a)}`).join("\n\n")}
`);

console.log(`Built ${pages.length} pages -> public/`);
