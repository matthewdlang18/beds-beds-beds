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
const rebase = (html) => BASE ? html.replace(/(href|src)="\/(?!\/)/g, `$1="${BASE}/`) : html;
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

// ---------- facts derived from config (never guessed) ----------
const fmtTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`; };
const hoursText = c.hours
  ? c.hours.map((h) => `${h.days.length > 1 ? h.days[0] + "–" + h.days.at(-1) : h.days[0]}: ${fmtTime(h.opens)}–${fmtTime(h.closes)}`).join("; ")
  : null;
const hoursSentence = hoursText ? `Store hours are ${hoursText}.` : `Call ${c.phoneDisplay} for today's hours.`;
const deliverySentence = c.deliveryArea
  ? `Delivery is available to ${c.deliveryArea}${c.deliveryFee ? `; ${c.deliveryFee}` : ""}.`
  : `Delivery areas and fees depend on your address and what you're buying, so call ${c.phoneDisplay} for a quote.`;
const financingSentence = c.financingProvider
  ? `Pay-later options are available in store through ${c.financingProvider}.`
  : `Pay-later options are available in store. Ask a team member for current terms.`;
const cheapest = c.showDeals && c.deals.length ? c.deals[0] : null;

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
const siteSchema = { "@context": "https://schema.org", "@type": "WebSite", "@id": `${D}/#website`, url: D + "/", name: c.name, publisher: { "@id": storeId } };
const crumbSchema = (trail) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: D + path })),
});
const faqSchema = (qas) => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: qas.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: strip(a) } })),
});
const articleSchema = (p) => ({
  "@context": "https://schema.org", "@type": "Article", headline: p.h1, description: p.description,
  mainEntityOfPage: D + p.path, datePublished: TODAY, dateModified: TODAY,
  author: { "@id": storeId }, publisher: { "@id": storeId },
});

// ---------- layout ----------
const NAV = [["/mattresses/", "Mattresses"], ["/furniture/", "Furniture"], ["/delivery-pickup/", "Delivery & pickup"], ["/guides/", "Guides"], ["/faq/", "Questions"], ["/visit/", "Visit"]];

function layout(p) {
  const url = D + p.path;
  const schemas = [storeSchema, ...(p.path === "/" ? [siteSchema] : []), ...(p.trail ? [crumbSchema([["Home", "/"], ...p.trail])] : []), ...(p.schema || [])];
  const crumbs = p.trail ? `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a>${p.trail.map(([n, h], i) => i === p.trail.length - 1 ? ` / ${esc(n)}` : ` / <a href="${h}">${esc(n)}</a>`).join("")}</nav>` : "";
  const intro = p.intro ?? `<header class="intro plain"><div class="wrap">${crumbs}<h1>${p.h1}</h1>${p.lead ? `<p class="lead">${p.lead}</p>` : ""}</div></header>`;
  return `<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${url}">
${p.noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">'}
<meta property="og:type" content="${p.path === "/" ? "website" : "article"}">
<meta property="og:site_name" content="${esc(c.name)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary">
<meta name="geo.region" content="US-FL">
<meta name="geo.placename" content="${esc(A.city)}">
<meta name="theme-color" content="#1a4aa8">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&amp;family=Archivo:wght@400;600;700;800&amp;display=swap">
<link rel="stylesheet" href="/styles.css">
${schemas.map((s) => `<script type="application/ld+json">${JSON.stringify(s).replace(/</g, "\\u003c")}</script>`).join("\n")}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="topbar"><div class="wrap"><span>${esc(ADDR)}</span><a href="${TEL}">${c.phoneDisplay}</a></div></div>
<header class="site-header"><div class="wrap">
<a class="logo" href="/" aria-label="${esc(c.name)} home"><span>BEDS</span><span>BEDS</span><span>BEDS</span></a>
<nav class="nav" aria-label="Main">${NAV.map(([h, n]) => `<a href="${h}"${p.path.startsWith(h) ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</nav>
</div></header>
<main id="main">
${intro}
${p.body}
</main>
<footer class="site-footer"><div class="wrap">
<address><strong>${esc(c.name)}</strong><br>${esc(A.street)}<br>${esc(A.city)}, ${A.state} ${A.zip}<br><a href="${TEL}">${c.phoneDisplay}</a><br><a href="mailto:${c.email}">${c.email}</a></address>
<ul><li><a href="/mattresses/">Mattresses</a></li><li><a href="/furniture/">Furniture</a></li><li><a href="/delivery-pickup/">Delivery &amp; pickup</a></li><li><a href="/visit/">Visit the store</a></li></ul>
<ul><li><a href="/faq/">Questions</a></li><li><a href="/guides/mattress-size-guide/">Mattress size guide</a></li><li><a href="/guides/mattress-set-vs-mattress-only/">Set or mattress only?</a></li><li><a href="${c.facebook}" rel="noopener">Facebook</a></li></ul>
<p class="legal">${esc(hoursSentence)} Prices and stock change, so call before you make the trip. Updated ${UPDATED}.</p>
</div></footer>
<div class="callbar"><a href="${TEL}">Call ${c.phoneDisplay}</a><a href="${DIRECTIONS}" rel="noopener">Directions</a></div>
</body>
</html>
`;
}

// ---------- reusable blocks ----------
const contactLine = () => `<p class="contact-line"><a class="btn" href="${TEL}">Call ${c.phoneDisplay}</a><a href="${DIRECTIONS}" rel="noopener">Get directions</a><a href="${c.messenger}" rel="noopener">Message us on Facebook</a></p>`;

const priceBoard = () => !c.showDeals || !c.deals.length ? "" : `
<section class="wash" id="prices"><div class="wrap">
<h2>Advertised prices</h2>
<table class="board"><tbody>
${c.deals.map((d) => `<tr><td class="item">${esc(d.name)}<span>${esc(d.note)}</span></td><td class="amt">${d.prefix ? `<small>${esc(d.prefix)}</small>` : ""}$${esc(d.price)}</td></tr>`).join("\n")}
</tbody></table>
<p class="caveat">These prices were advertised in ${esc(c.dealsAsOf)}. They change and things sell out, so call <a href="${TEL}">${c.phoneDisplay}</a> for today's price before you drive over.</p>
</div></section>`;

const visitBlock = () => `
<section id="visit"><div class="wrap">
<h2>Find the store</h2>
<div class="visit">
<div><dl class="info">
<dt>Address</dt><dd>${esc(A.street)}<br>${esc(A.city)}, ${A.state} ${A.zip}</dd>
<dt>Phone</dt><dd><a href="${TEL}">${c.phoneDisplay}</a></dd>
<dt>Email</dt><dd><a href="mailto:${c.email}">${c.email}</a></dd>
<dt>Hours</dt><dd>${esc(hoursText || "Call for today's hours")}</dd>
</dl>
<p style="margin-top:1em">Look for the big white BEDS, BEDS, BEDS! sign over the door.</p>
${contactLine()}</div>
<iframe class="map" loading="lazy" title="Map showing ${esc(c.name)} at ${esc(ADDR)}" src="${MAP_EMBED}" referrerpolicy="no-referrer-when-downgrade"></iframe>
</div></div></section>`;

const qaHtml = (qas) => qas.map(([q, a]) => `<h3>${esc(q)}</h3>\n${a}`).join("\n");

// ---------- questions (single source for page + schema + llms.txt) ----------
const FAQ = {
  "The store": [
    ["Where is Beds Beds Beds located?", `<p>${c.name} is at ${ADDR}, on West McNab Road in Broward County. <a href="${DIRECTIONS}" rel="noopener">Get directions</a>.</p>`],
    ["What does Beds Beds Beds sell?", `<p>Mattresses and mattress sets, plus living room and dining room furniture. Stock changes week to week, so call ${c.phoneDisplay} or message the store on Facebook to ask what is in.</p>`],
    ["What are the store hours?", `<p>${esc(hoursSentence)}</p>`],
    ["How do I check whether something is in stock?", `<p>Call <a href="${TEL}">${c.phoneDisplay}</a>, message the store on <a href="${c.facebook}" rel="noopener">Facebook</a>, or email <a href="mailto:${c.email}">${c.email}</a>.</p>`],
    ["Which cities are close to the store?", `<p>The store is in ${A.city}, a short drive from ${list(c.nearbyCities)}.</p>`],
  ],
  "Mattresses and prices": [
    ...(cheapest ? [["How much does a queen mattress set cost at Beds Beds Beds?", `<p>Queen mattress sets have been advertised from $${cheapest.price} (${c.dealsAsOf}). Call ${c.phoneDisplay} for today's price.</p>`]] : []),
    ...(c.brands.length ? [["Which mattress brands does Beds Beds Beds carry?", `<p>The store has carried ${list(c.brands)}. What is on the floor changes, so call ahead if you want a particular model.</p>`]] : []),
    ["Which mattress sizes are available?", `<p>Twin and queen mattress sets and king mattresses have been advertised. For full, twin XL or California king, call ${c.phoneDisplay} to check. The <a href="/guides/mattress-size-guide/">size guide</a> has the measurements for each.</p>`],
    ["Can I try a mattress before I buy it?", `<p>Yes. It is a walk-in showroom, so you can lie on any mattress on the floor.</p>`],
  ],
  "Delivery, pickup and paying": [
    ["Can I take a mattress home the same day?", `<p>Yes. Anything in stock can go home the day you buy it, from the store or at the curb.</p>`],
    ["Does Beds Beds Beds deliver?", `<p>Yes. ${esc(deliverySentence)} Curbside and in-store pickup are also available.</p>`],
    ["Does Beds Beds Beds offer financing or pay-later options?", `<p>Yes. ${esc(financingSentence)}</p>`],
  ],
};
const ALL_QAS = Object.values(FAQ).flat();
const HOME_QAS = ALL_QAS.filter(([q]) => /sell\?|same day|deliver\?|financing|queen mattress set/.test(q));

// ---------- pages ----------
const pages = [];

pages.push({
  path: "/",
  title: `${c.name} | Mattress & Furniture Store in ${A.city}, FL`,
  description: `${c.name} is a mattress and furniture store at ${ADDR}. In-stock mattresses to take home the same day, plus living and dining furniture. Call ${c.phoneDisplay}.`,
  intro: `<div class="sign" aria-hidden="true"><div class="wrap">BEDS, BEDS, BEDS!</div></div>
<header class="intro"><div class="wrap">
<div>
<h1>Mattress and furniture store in ${esc(A.city)}</h1>
<p class="lead">${esc(c.name)} is at ${esc(A.street)}. What you see on the floor is in stock. Buy it today and take it home today, or have it delivered.</p>
<ul class="perks"><li>In stock</li><li>Same-day pickup</li><li>Delivery</li><li>Pay-later options</li></ul>
${contactLine()}
</div>
${cheapest ? `<div class="salebanner"><div class="what">${esc(cheapest.name)} sale</div><div class="from">${esc(cheapest.prefix || "now")}</div><div class="amt">$${esc(cheapest.price)}</div><p class="fine">Advertised ${esc(c.dealsAsOf)}. Call to confirm today's price.</p></div>` : ""}
</div></header>`,
  schema: [faqSchema(HOME_QAS)],
  body: `${priceBoard()}
<section><div class="wrap">
<h2>What's in the store</h2>
<div class="cols">
<div><h3><a href="/mattresses/">Mattresses</a></h3><p>Twin and queen sets and king mattresses${c.brands.length ? `, including ${esc(list(c.brands))}` : ""}. Lie on them before you decide.</p></div>
<div><h3><a href="/furniture/">Furniture</a></h3><p>Living room and dining room furniture. Ask what's in this week.</p></div>
<div><h3><a href="/delivery-pickup/">Getting it home</a></h3><p>Take it with you, pick it up at the curb, or have it delivered.</p></div>
<div><h3><a href="/delivery-pickup/#pay-later">Paying</a></h3><p>Pay-later options are available. Ask in the store for the terms.</p></div>
</div></div></section>
<section class="wash"><div class="wrap qa">
<h2>Questions people ask</h2>
${qaHtml(HOME_QAS)}
<p style="margin-top:1.4em"><a href="/faq/">More questions</a></p>
</div></section>
${visitBlock()}`,
});

pages.push({
  path: "/mattresses/",
  trail: [["Mattresses", "/mattresses/"]],
  title: `Mattresses & Mattress Sets in ${A.city}, FL | ${c.name}`,
  description: `Shop in-stock twin, queen and king mattresses and mattress sets at ${c.name}, ${ADDR}.${cheapest ? ` Queen sets advertised from $${cheapest.price}.` : ""} Same-day pickup and delivery.`,
  h1: `Mattresses and mattress sets in ${esc(A.city)}`,
  lead: `${esc(c.name)} sells mattresses and mattress sets at ${esc(ADDR)}. Twin and queen sets${cheapest ? ` (queen from $${cheapest.price}, advertised ${esc(c.dealsAsOf)})` : ""} and king mattresses${c.brands.length ? ` from ${esc(list(c.brands))}` : ""} have been on the floor. Anything in stock can go home the same day.`,
  body: `${priceBoard()}
<section><div class="wrap prose">
<h2>What we stock</h2>
<ul>
<li><strong>Twin and queen mattress sets.</strong> The lower-priced end: kids' rooms, guest rooms, rentals, first apartments.</li>
<li><strong>King mattresses</strong>${c.brands.length ? ` from ${esc(list(c.brands))}` : ""}.</li>
<li><strong>Full, twin XL and California king</strong> when we have them. Call <a href="${TEL}">${c.phoneDisplay}</a> to check.</li>
</ul>
<h2>Buying here</h2>
<ul>
<li>The mattress you lie on in the store is the one you take home. No waiting on a shipment.</li>
<li>Pick up in the store or at the curb the day you buy.</li>
<li>${esc(deliverySentence)}</li>
<li>${esc(financingSentence)}</li>
</ul>
<h2>Not sure what you need?</h2>
<p>The <a href="/guides/mattress-size-guide/">size guide</a> has the measurements for every standard size. If you're deciding whether you need the base as well, read <a href="/guides/mattress-set-vs-mattress-only/">set or mattress only</a>.</p>
</div></section>
${visitBlock()}`,
});

pages.push({
  path: "/furniture/",
  trail: [["Furniture", "/furniture/"]],
  title: `Living & Dining Room Furniture in ${A.city}, FL | ${c.name}`,
  description: `${c.name} sells living room and dining room furniture alongside mattresses at ${ADDR}. Delivery, curbside and in-store pickup. Call ${c.phoneDisplay} for availability.`,
  h1: `Living room and dining room furniture`,
  lead: `${esc(c.name)} sells living room and dining room furniture as well as mattresses, from the same showroom at ${esc(ADDR)}.`,
  body: `<section><div class="wrap prose">
<h2>What's in stock</h2>
<p>Furniture moves fast and we don't list every piece online. Call <a href="${TEL}">${c.phoneDisplay}</a> or message us on <a href="${c.facebook}" rel="noopener">Facebook</a>, tell us the room and your budget, and we'll tell you what's on the floor. We post new arrivals on Facebook too.</p>
<h2>Getting it home</h2>
<p>Pick up in the store or at the curb, or have it delivered. ${esc(deliverySentence)} Details are on the <a href="/delivery-pickup/">delivery and pickup</a> page.</p>
<p>Need a bed as well? See <a href="/mattresses/">mattresses and mattress sets</a>.</p>
</div></section>
${visitBlock()}`,
});

pages.push({
  path: "/delivery-pickup/",
  trail: [["Delivery & pickup", "/delivery-pickup/"]],
  title: `Mattress Delivery & Same-Day Pickup in ${A.city}, FL | ${c.name}`,
  description: `${c.name} offers delivery, curbside pickup and in-store pickup from ${ADDR}. In-stock mattresses can go home the same day. Pay-later options available.`,
  h1: `Delivery, pickup and paying later`,
  lead: `${esc(c.name)} offers delivery, curbside pickup and in-store pickup from ${esc(ADDR)}. Anything in stock can go home the day you buy it.`,
  body: `<section><div class="wrap prose">
<h2>Three ways to get it home</h2>
<dl class="terms">
<dt>In-store pickup</dt><dd>Buy it and take it with you.</dd>
<dt>Curbside pickup</dt><dd>Pull up out front and we bring it to your vehicle.</dd>
<dt>Delivery</dt><dd>${esc(deliverySentence)}</dd>
</dl>
<h2>Will it fit in my car?</h2>
<p>A twin (38 × 75 in) fits in most SUVs and minivans with the seats down. A queen (60 × 80 in) or king (76 × 80 in) usually needs a pickup, a van or delivery. Don't fold an innerspring mattress to make it fit, because bending can damage the coils. If you're tying one to the roof, bring real straps.</p>
<h2 id="pay-later">Paying later</h2>
<p>${esc(financingSentence)} Approval and terms depend on the provider and your application, so bring a valid ID and ask us to go through the options with you.</p>
<h2>Before you come in</h2>
<ul>
<li>Measure the room and the bed frame you already have. The <a href="/guides/mattress-size-guide/">size guide</a> has standard measurements.</li>
<li>For a king or large furniture, measure the doorways, stairs and hallway too.</li>
<li>Call <a href="${TEL}">${c.phoneDisplay}</a> to check that what you want is in stock.</li>
</ul>
</div></section>
${visitBlock()}`,
});

pages.push({
  path: "/faq/",
  trail: [["Questions", "/faq/"]],
  title: `FAQ: Location, Prices, Delivery & Financing | ${c.name}`,
  description: `Answers about ${c.name} in ${A.city}, FL: location, what the store sells, mattress prices and sizes, same-day pickup, delivery and pay-later options.`,
  h1: `Questions about ${esc(c.name)}`,
  schema: [faqSchema(ALL_QAS)],
  body: `<section><div class="wrap qa">
${Object.entries(FAQ).map(([h, qas]) => `<h2>${esc(h)}</h2>\n${qaHtml(qas)}`).join("\n")}
<p style="margin-top:2em">Something else? Call <a href="${TEL}">${c.phoneDisplay}</a> or email <a href="mailto:${c.email}">${c.email}</a>.</p>
</div></section>`,
});

pages.push({
  path: "/visit/",
  trail: [["Visit", "/visit/"]],
  title: `Visit ${c.name} | ${ADDR}`,
  description: `Directions, phone and contact details for ${c.name}, the mattress and furniture store at ${ADDR}. Near ${c.nearbyCities.slice(0, 4).join(", ")}.`,
  h1: `Visit ${esc(c.name)}`,
  lead: `${esc(c.name)} is at ${esc(ADDR)}, on West McNab Road in Broward County.`,
  body: `${visitBlock()}
<section class="wash"><div class="wrap prose">
<h2>Coming from nearby</h2>
<p>The store is a short drive from ${esc(list(c.nearbyCities))}.</p>
<p>${esc(deliverySentence)}</p>
</div></section>`,
});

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
copyFileSync(join(ROOT, "src/styles.css"), join(OUT, "styles.css"));
writeFileSync(join(OUT, "favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#1a4aa8"/><text x="32" y="43" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="30" fill="#ffe500">B</text></svg>`);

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
- Services: delivery, curbside pickup, in-store pickup, same-day take-home on in-stock items, pay-later options
- Products: mattresses, mattress sets, living room furniture, dining room furniture
${c.brands.length ? `- Mattress brands carried: ${c.brands.join(", ")} (stock varies)\n` : ""}${c.showDeals ? c.deals.map((d) => `- Advertised price (${c.dealsAsOf}, subject to change): ${d.name}, ${d.prefix ? d.prefix + " " : ""}$${d.price}`).join("\n") + "\n" : ""}- Price range: ${c.priceRange}
- Nearby cities: ${c.nearbyCities.join(", ")}
- Facebook: ${c.facebook}

## Pages

${indexable.map((p) => `- [${p.title.split(" | ")[0]}](${D}${p.path}): ${p.description}`).join("\n")}

## Questions and answers

${ALL_QAS.map(([q, a]) => `### ${q}\n${strip(a)}`).join("\n\n")}
`);

console.log(`Built ${pages.length} pages -> public/`);
