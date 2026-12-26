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
const NAV = [["/mattresses/", "Mattresses"], ["/furniture/", "Furniture"], ["/delivery-pickup/", "Delivery & pickup"], ["/guides/", "Guides"], ["/faq/", "FAQ"], ["/visit/", "Visit"]];

function layout(p) {
  const url = D + p.path;
  const schemas = [storeSchema, ...(p.path === "/" ? [siteSchema] : []), ...(p.trail ? [crumbSchema([["Home", "/"], ...p.trail])] : []), ...(p.schema || [])];
  const crumbs = p.trail ? `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a>${p.trail.map(([n, h], i) => i === p.trail.length - 1 ? ` / <span>${esc(n)}</span>` : ` / <a href="${h}">${esc(n)}</a>`).join("")}</nav>` : "";
  const hero = p.hero ?? `<header class="page-hero"><div class="wrap">${crumbs}<p class="eyebrow">${esc(p.eyebrow || c.name)}</p><h1>${p.h1}</h1>${p.lede ? `<p class="lede">${p.lede}</p>` : ""}</div></header>`;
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
<meta name="theme-color" content="#14233a">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/styles.css">
${schemas.map((s) => `<script type="application/ld+json">${JSON.stringify(s).replace(/</g, "\\u003c")}</script>`).join("\n")}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="topbar"><div class="wrap"><span>${esc(ADDR)}</span><span class="hide-sm">Delivery · Curbside pickup · In-store pickup</span><a href="${TEL}">Call ${c.phoneDisplay}</a></div></div>
<header class="site-header"><div class="wrap">
<a class="logo" href="/" aria-label="${esc(c.name)} home"><span>BEDS</span><span>BEDS</span><span>BEDS</span></a>
<nav class="nav" aria-label="Main">${NAV.map(([h, n]) => `<a href="${h}"${p.path.startsWith(h) ? ' aria-current="page"' : ""}>${n}</a>`).join("")}<a class="btn btn-primary" href="${TEL}">Call ${c.phoneDisplay}</a></nav>
</div></header>
<main id="main">
${hero}
${p.body}
</main>
<footer class="site-footer"><div class="wrap">
<div class="foot-grid">
<div><h3>${esc(c.name)}</h3>
<address class="nap">${esc(A.street)}<br>${esc(A.city)}, ${A.state} ${A.zip}<br><a href="${TEL}">${c.phoneDisplay}</a><br><a href="mailto:${c.email}">${c.email}</a></address>
<p class="small" style="margin-top:1em">${esc(hoursSentence)}</p></div>
<div><h3>Shop</h3><ul><li><a href="/mattresses/">Mattresses &amp; mattress sets</a></li><li><a href="/furniture/">Living &amp; dining furniture</a></li><li><a href="/delivery-pickup/">Delivery &amp; pickup</a></li><li><a href="/visit/">Visit the store</a></li></ul></div>
<div><h3>Help</h3><ul><li><a href="/faq/">FAQ</a></li><li><a href="/guides/mattress-size-guide/">Mattress size guide</a></li><li><a href="/guides/mattress-set-vs-mattress-only/">Mattress set vs. mattress only</a></li><li><a href="${c.facebook}" rel="noopener">Facebook</a></li></ul></div>
</div>
<p class="legal">© ${new Date().getFullYear()} ${esc(c.name)}, ${esc(A.city)}, Florida. Prices and stock change often; call to confirm before you visit. Page updated ${UPDATED}.</p>
</div></footer>
<div class="callbar"><a class="btn btn-primary" href="${TEL}">Call the store</a><a class="btn btn-ghost" href="${DIRECTIONS}" rel="noopener">Directions</a></div>
</body>
</html>
`;
}

// ---------- reusable blocks ----------
const ctaRow = (dark = false) => `<div class="btn-row"><a class="btn btn-primary" href="${TEL}">Call ${c.phoneDisplay}</a><a class="btn ${dark ? "btn-ghost" : "btn-outline"}" href="${DIRECTIONS}" rel="noopener">Get directions</a><a class="btn ${dark ? "btn-ghost" : "btn-outline"}" href="${c.messenger}" rel="noopener">Message us on Facebook</a></div>`;

const dealsBlock = () => !c.showDeals || !c.deals.length ? "" : `
<section class="tint" id="deals"><div class="wrap">
<div class="section-head"><p class="eyebrow">Recently advertised in store</p><h2>Mattress prices at ${esc(c.name)}</h2>
<p>These are prices the store has advertised. Stock moves quickly, so treat them as a guide and call to confirm what is on the floor today.</p></div>
<div class="grid g3">${c.deals.map((d) => `<div class="card deal"><div class="price">${d.prefix ? `<small>${esc(d.prefix)}</small>` : ""}$${esc(d.price)}</div><h3>${esc(d.name)}</h3><p class="muted">${esc(d.note)}</p></div>`).join("")}</div>
<p class="notice"><strong>Prices as advertised in ${esc(c.dealsAsOf)}.</strong> They can change or sell out. Call <a href="${TEL}">${c.phoneDisplay}</a> for today's price and availability.</p>
</div></section>`;

const visitBlock = () => `
<section id="visit"><div class="wrap"><div class="grid g2">
<div><p class="eyebrow">Visit the store</p><h2>${esc(A.street)}, ${esc(A.city)}</h2>
<dl class="info">
<dt>Address</dt><dd>${esc(ADDR)}</dd>
<dt>Phone</dt><dd><a href="${TEL}">${c.phoneDisplay}</a></dd>
<dt>Email</dt><dd><a href="mailto:${c.email}">${c.email}</a></dd>
<dt>Hours</dt><dd>${esc(hoursText || `Call for today's hours`)}</dd>
<dt>Services</dt><dd>Delivery, curbside pickup, in-store pickup</dd>
</dl>${ctaRow()}</div>
<div><iframe class="map" loading="lazy" title="Map showing ${esc(c.name)} at ${esc(ADDR)}" src="${MAP_EMBED}" referrerpolicy="no-referrer-when-downgrade"></iframe></div>
</div></div></section>`;

const faqHtml = (qas) => qas.map(([q, a]) => `<details><summary>${esc(q)}</summary><div class="a">${a}</div></details>`).join("\n");

// ---------- FAQ content (single source for page + schema + llms.txt) ----------
const FAQ = {
  "About the store": [
    ["Where is Beds Beds Beds located?", `<p>${c.name} is at ${ADDR}, on West McNab Road in Broward County, Florida. <a href="${DIRECTIONS}" rel="noopener">Get directions</a>.</p>`],
    ["What does Beds Beds Beds sell?", `<p>${c.name} sells mattresses and mattress sets, plus living room and dining room furniture. Stock changes often, so call ${c.phoneDisplay} or message the store on Facebook to check what is available.</p>`],
    ["What are the store hours?", `<p>${esc(hoursSentence)}</p>`],
    ["How do I check whether something is in stock?", `<p>Call <a href="${TEL}">${c.phoneDisplay}</a>, send a message on <a href="${c.facebook}" rel="noopener">Facebook</a>, or email <a href="mailto:${c.email}">${c.email}</a>. The team will tell you what is on the floor today.</p>`],
    ["Which cities are close to the store?", `<p>The store is in ${A.city}, a short drive from ${list(c.nearbyCities)}.</p>`],
  ],
  "Mattresses and prices": [
    ...(cheapest ? [["How much does a queen mattress set cost at Beds Beds Beds?", `<p>The store has advertised queen mattress sets from $${cheapest.price} (as of ${c.dealsAsOf}). Prices and stock change, so call ${c.phoneDisplay} to confirm today's price.</p>`]] : []),
    ...(c.brands.length ? [["Which mattress brands does Beds Beds Beds carry?", `<p>The store has carried ${list(c.brands)} mattresses. Brands and models on the floor change, so call ahead if you want a specific one.</p>`]] : []),
    ["Which mattress sizes are available?", `<p>The store has advertised twin and queen mattress sets and king mattresses. For full, twin XL or California king, call ${c.phoneDisplay} to check stock. The <a href="/guides/mattress-size-guide/">mattress size guide</a> lists the dimensions of each size.</p>`],
    ["Can I try a mattress before I buy it?", `<p>Yes. ${c.name} is a walk-in showroom, so you can lie on the mattresses on the floor before choosing.</p>`],
  ],
  "Delivery, pickup and payment": [
    ["Can I take a mattress home the same day?", `<p>Yes. In-stock mattresses can be taken home the same day, using in-store or curbside pickup.</p>`],
    ["Does Beds Beds Beds deliver?", `<p>Yes. ${c.name} offers delivery, curbside pickup and in-store pickup. ${esc(deliverySentence)}</p>`],
    ["Does Beds Beds Beds offer financing or pay-later options?", `<p>Yes. ${esc(financingSentence)}</p>`],
  ],
};
const ALL_QAS = Object.values(FAQ).flat();
const HOME_QAS = ALL_QAS.filter(([q]) => /located|sell\?|same day|deliver\?|financing|queen mattress set/.test(q));

// ---------- pages ----------
const pages = [];

pages.push({
  path: "/",
  title: `${c.name} | Mattress & Furniture Store in ${A.city}, FL`,
  description: `${c.name} is a mattress and furniture store at ${ADDR}. In-stock mattresses to take home the same day, plus living and dining furniture. Call ${c.phoneDisplay}.`,
  hero: `<header class="hero"><div class="wrap">
<p class="eyebrow">Mattress &amp; furniture store · ${esc(A.city)}, Florida</p>
<h1>Premium comfort <em>without the markup.</em></h1>
<p class="lede">${esc(c.name)} is a mattress and furniture store at ${esc(A.street)} in ${esc(A.city)}. Pick from mattresses that are in stock, take yours home the same day or have it delivered, and pay later if you need to.</p>
${ctaRow(true)}
</div></header>`,
  schema: [faqSchema(HOME_QAS)],
  body: `
<div class="facts"><div class="wrap"><ul>
<li><strong>In stock today</strong><span>Mattresses on the floor, ready to go</span></li>
<li><strong>Take it home same day</strong><span>In-store and curbside pickup</span></li>
<li><strong>Delivery available</strong><span>Call for a quote to your address</span></li>
<li><strong>Pay-later options</strong><span>Ask in store for current terms</span></li>
</ul></div></div>

<section><div class="wrap">
<div class="section-head"><p class="eyebrow">What we sell</p><h2>Mattresses, living room and dining room furniture</h2>
<p>One showroom on West McNab Road for the things a home needs most. Come in, try it, and leave with it.</p></div>
<div class="grid g3">
<a class="card" href="/mattresses/"><h3>Mattresses &amp; mattress sets</h3><p>Twin, queen and king, from value sets to ${c.brands.length ? "names like " + esc(list(c.brands)) : "well-known brands"}.</p><p class="more">Shop mattresses →</p></a>
<a class="card" href="/furniture/"><h3>Living &amp; dining furniture</h3><p>Seating and tables for the rooms you use every day, at the same no-markup prices.</p><p class="more">See furniture →</p></a>
<a class="card" href="/delivery-pickup/"><h3>Delivery &amp; pickup</h3><p>Delivery, curbside pickup or in-store pickup. In-stock items can go home the day you buy them.</p><p class="more">How it works →</p></a>
</div></div></section>
${dealsBlock()}
<section><div class="wrap">
<div class="section-head"><p class="eyebrow">How it works</p><h2>From the showroom to your bedroom in a day</h2></div>
<ol class="steps">
<li><h3>Call or stop in</h3><p>Ask what's in stock at <a href="${TEL}">${c.phoneDisplay}</a>, or walk into the showroom at ${esc(A.street)}.</p></li>
<li><h3>Try it and choose</h3><p>Lie on the mattresses, compare sizes and prices, and pick what fits your room and budget.</p></li>
<li><h3>Take it home or get it delivered</h3><p>Load up at the curb the same day, or arrange delivery to your address.</p></li>
</ol></div></section>

<section class="tint"><div class="wrap">
<div class="section-head"><p class="eyebrow">Quick answers</p><h2>Common questions about ${esc(c.name)}</h2></div>
<div class="faq">${faqHtml(HOME_QAS)}</div>
<p style="margin-top:1.4em"><a href="/faq/">See all questions and answers →</a></p>
</div></section>
${visitBlock()}`,
});

pages.push({
  path: "/mattresses/",
  trail: [["Mattresses", "/mattresses/"]],
  eyebrow: `Mattress store in ${A.city}, FL`,
  title: `Mattresses & Mattress Sets in ${A.city}, FL | ${c.name}`,
  description: `Shop in-stock twin, queen and king mattresses and mattress sets at ${c.name}, ${ADDR}.${cheapest ? ` Queen sets advertised from $${cheapest.price}.` : ""} Same-day pickup and delivery.`,
  h1: `Mattresses and mattress sets in ${esc(A.city)}`,
  lede: `In-stock mattresses you can try in the showroom and take home the same day.`,
  body: `
<section><div class="wrap prose">
<div class="answer"><p><strong>${esc(c.name)}</strong> sells mattresses and mattress sets at ${esc(ADDR)}. The store has advertised twin and queen mattress sets${cheapest ? ` (queen sets from $${cheapest.price} as of ${esc(c.dealsAsOf)})` : ""} and king mattresses${c.brands.length ? ` from ${esc(list(c.brands))}` : ""}. In-stock mattresses can go home the same day, and delivery and pay-later options are available.</p></div>

<h2>What you'll find in the showroom</h2>
<ul>
<li><strong>Mattress sets</strong> in twin and queen, priced for guest rooms, kids' rooms, rentals and first apartments.</li>
<li><strong>King mattresses</strong>${c.brands.length ? ` from ${esc(list(c.brands))}` : ""}, for people who want more room and a step up in comfort.</li>
<li><strong>Other sizes</strong>, such as full, twin XL and California king, depending on what is in stock. Call <a href="${TEL}">${c.phoneDisplay}</a> to check.</li>
</ul>
<p>Not sure which size fits your room? The <a href="/guides/mattress-size-guide/">mattress size guide</a> has the dimensions of every standard size. Deciding between a set and a mattress on its own? Read <a href="/guides/mattress-set-vs-mattress-only/">mattress set vs. mattress only</a>.</p>

<h2>Why buy a mattress here</h2>
<ul>
<li><strong>It's in stock.</strong> What you try on the floor is what you take home, with no waiting weeks for a shipment.</li>
<li><strong>Same-day pickup.</strong> Use in-store or curbside pickup on the day you buy.</li>
<li><strong>Delivery if you need it.</strong> ${esc(deliverySentence)}</li>
<li><strong>Pay later.</strong> ${esc(financingSentence)}</li>
<li><strong>Try before you buy.</strong> A mattress is easier to judge lying down than from a product page.</li>
</ul>
${ctaRow()}
</div></section>
${dealsBlock()}
${visitBlock()}`,
});

pages.push({
  path: "/furniture/",
  trail: [["Furniture", "/furniture/"]],
  eyebrow: `Furniture store in ${A.city}, FL`,
  title: `Living & Dining Room Furniture in ${A.city}, FL | ${c.name}`,
  description: `${c.name} sells living room and dining room furniture alongside mattresses at ${ADDR}. Delivery, curbside and in-store pickup. Call ${c.phoneDisplay} for availability.`,
  h1: `Living room and dining room furniture`,
  lede: `Furniture for the rooms you use every day, sold from the same showroom as our mattresses.`,
  body: `
<section><div class="wrap prose">
<div class="answer"><p><strong>${esc(c.name)}</strong> sells living room and dining room furniture as well as mattresses at ${esc(ADDR)}. What's on the floor changes often, so call ${c.phoneDisplay} or message the store on Facebook to ask what is available today.</p></div>
<h2>What we carry</h2>
<div class="grid g2" style="margin:1.2em 0">
<div class="card"><h3>Living room</h3><p>Seating and living room pieces for apartments, family rooms and first homes.</p></div>
<div class="card"><h3>Dining room</h3><p>Dining tables and chairs for kitchens and dining rooms.</p></div>
</div>
<p>Buying a bed at the same time? See <a href="/mattresses/">mattresses and mattress sets</a>.</p>
<h2>How to check availability</h2>
<p>Furniture stock turns over quickly. The fastest way to find out what's in the showroom is to call <a href="${TEL}">${c.phoneDisplay}</a>, send a message on <a href="${c.facebook}" rel="noopener">Facebook</a>, or stop by. Tell us the room, the size of the space and your budget, and we'll tell you what we have.</p>
<h2>Getting it home</h2>
<p>${esc(c.name)} offers delivery, curbside pickup and in-store pickup. ${esc(deliverySentence)} More on the <a href="/delivery-pickup/">delivery and pickup</a> page.</p>
${ctaRow()}
</div></section>
${visitBlock()}`,
});

pages.push({
  path: "/delivery-pickup/",
  trail: [["Delivery & pickup", "/delivery-pickup/"]],
  title: `Mattress Delivery & Same-Day Pickup in ${A.city}, FL | ${c.name}`,
  description: `${c.name} offers delivery, curbside pickup and in-store pickup from ${ADDR}. In-stock mattresses can go home the same day. Pay-later options available.`,
  h1: `Delivery, pickup and paying later`,
  lede: `Three ways to get your mattress or furniture home, including the same day you buy it.`,
  body: `
<section><div class="wrap prose">
<div class="answer"><p><strong>${esc(c.name)}</strong> offers delivery, curbside pickup and in-store pickup from its store at ${esc(ADDR)}. In-stock mattresses can be taken home the same day. ${esc(deliverySentence)}</p></div>
<div class="grid g3" style="margin:1.4em 0">
<div class="card"><h3>In-store pickup</h3><p>Buy in the showroom and take it with you.</p></div>
<div class="card"><h3>Curbside pickup</h3><p>Pull up outside and we'll bring your order to your vehicle.</p></div>
<div class="card"><h3>Delivery</h3><p>Have it brought to your home. Call for areas, timing and cost.</p></div>
</div>
<h2>Will a mattress fit in my car?</h2>
<p>A twin (38 × 75 in) fits in most SUVs and minivans with the seats folded. A queen (60 × 80 in) or king (76 × 80 in) usually needs a pickup truck, a van or delivery. If you plan to carry a mattress on a roof, bring proper straps, and never fold an innerspring mattress, because bending can damage the coils. If you're unsure, ask about delivery when you call.</p>
<h2>Pay-later options</h2>
<p>${esc(financingSentence)} Approval and terms depend on the provider and your application, so bring a valid ID and ask the team to walk you through the options before you choose.</p>
<h2>Before you come in</h2>
<ul>
<li>Measure the room and the bed frame you already have. The <a href="/guides/mattress-size-guide/">size guide</a> lists standard dimensions.</li>
<li>Measure doorways, stairs and hallways if you're buying a king or large furniture.</li>
<li>Call <a href="${TEL}">${c.phoneDisplay}</a> to confirm the item you want is in stock.</li>
</ul>
${ctaRow()}
</div></section>
${visitBlock()}`,
});

pages.push({
  path: "/faq/",
  trail: [["FAQ", "/faq/"]],
  title: `FAQ: Location, Prices, Delivery & Financing | ${c.name}`,
  description: `Answers about ${c.name} in ${A.city}, FL: location, what the store sells, mattress prices and sizes, same-day pickup, delivery and pay-later options.`,
  h1: `Questions and answers`,
  lede: `Straight answers about the store, our mattresses, and how to get your purchase home.`,
  schema: [faqSchema(ALL_QAS)],
  body: `<section><div class="wrap faq">
${Object.entries(FAQ).map(([h, qas]) => `<h2>${esc(h)}</h2>\n${faqHtml(qas)}`).join("\n")}
<p style="margin-top:2em">Still have a question? Call <a href="${TEL}">${c.phoneDisplay}</a> or email <a href="mailto:${c.email}">${c.email}</a>.</p>
</div></section>`,
});

pages.push({
  path: "/visit/",
  trail: [["Visit", "/visit/"]],
  title: `Visit ${c.name} | ${ADDR}`,
  description: `Directions, phone and contact details for ${c.name}, the mattress and furniture store at ${ADDR}. Near ${c.nearbyCities.slice(0, 4).join(", ")}.`,
  h1: `Visit ${esc(c.name)} in ${esc(A.city)}`,
  lede: `${esc(ADDR)}. Walk in, call, or message us to check what's in stock.`,
  body: `${visitBlock()}
<section class="tint"><div class="wrap prose">
<h2>Where we are</h2>
<p>${esc(c.name)} is on West McNab Road in ${esc(A.city)}, in Broward County, South Florida. Look for the large "BEDS, BEDS, BEDS!" sign above the storefront.</p>
<h2>Close to these cities</h2>
<p>The store is a short drive from:</p>
<ul class="chips">${c.nearbyCities.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
<p style="margin-top:1.2em">${esc(deliverySentence)}</p>
<h2>Ways to reach us</h2>
<ul>
<li><strong>Phone:</strong> <a href="${TEL}">${c.phoneDisplay}</a></li>
<li><strong>Email:</strong> <a href="mailto:${c.email}">${c.email}</a></li>
<li><strong>Facebook:</strong> <a href="${c.facebook}" rel="noopener">facebook.com/Bedsbedsbedsnl</a> (send a message for availability)</li>
</ul>
</div></section>`,
});

// ----- guides -----
const guideFooter = `
<h2>See these sizes in person</h2>
<p>${esc(c.name)} is a mattress and furniture store at ${esc(ADDR)}. Call <a href="${TEL}">${c.phoneDisplay}</a> to check which sizes are in stock, or <a href="/visit/">visit the showroom</a>.</p>
${ctaRow()}`;

pages.push({
  path: "/guides/",
  trail: [["Guides", "/guides/"]],
  title: `Mattress Buying Guides | ${c.name}, ${A.city} FL`,
  description: `Plain-English mattress guides from ${c.name} in ${A.city}, FL: mattress sizes and dimensions, and mattress sets versus mattresses sold on their own.`,
  h1: `Mattress buying guides`,
  lede: `Short, practical answers to the questions people ask before they buy a bed.`,
  body: `<section><div class="wrap"><div class="grid g2">
<a class="card" href="/guides/mattress-size-guide/"><h3>Mattress size guide</h3><p>Dimensions for twin, twin XL, full, queen, king and California king, and how to pick the right one for your room.</p><p class="more">Read the guide →</p></a>
<a class="card" href="/guides/mattress-set-vs-mattress-only/"><h3>Mattress set vs. mattress only</h3><p>What a mattress set includes, when you need a foundation, and when the mattress alone is enough.</p><p class="more">Read the guide →</p></a>
</div></div></section>`,
});

const SIZES = [
  ["Twin", "38 × 75 in", "97 × 191 cm", "Children, bunk beds, daybeds, small guest rooms"],
  ["Twin XL", "38 × 80 in", "97 × 203 cm", "Taller teens and adults, college dorms"],
  ["Full (double)", "54 × 75 in", "137 × 191 cm", "One adult who wants more width, smaller bedrooms"],
  ["Queen", "60 × 80 in", "152 × 203 cm", "Couples, most primary bedrooms, guest rooms"],
  ["King", "76 × 80 in", "193 × 203 cm", "Couples who want the most width, families who share the bed"],
  ["California king", "72 × 84 in", "183 × 213 cm", "Taller sleepers, longer and narrower rooms"],
];
const sizeQas = [
  ["What are the dimensions of a queen mattress?", "<p>A standard queen mattress is 60 inches wide by 80 inches long (152 × 203 cm).</p>"],
  ["Is a king or a California king bigger?", "<p>A king is wider (76 × 80 in) and a California king is longer (72 × 84 in). A standard king has slightly more total surface area.</p>"],
  ["What is the difference between a twin and a twin XL?", "<p>Both are 38 inches wide. A twin is 75 inches long and a twin XL is 80 inches long, the same length as a queen or king.</p>"],
  ["What size room do I need for a queen bed?", "<p>A queen bed fits comfortably in a room of about 10 × 10 feet or larger, which leaves roughly two feet of walking space on three sides.</p>"],
];
pages.push({
  path: "/guides/mattress-size-guide/",
  trail: [["Guides", "/guides/"], ["Mattress size guide", "/guides/mattress-size-guide/"]],
  eyebrow: "Guide",
  title: `Mattress Size Guide: Twin, Full, Queen & King Dimensions | ${c.name}`,
  description: `Standard US mattress sizes and dimensions in inches and centimeters: twin, twin XL, full, queen, king and California king, with advice on choosing by room size.`,
  h1: `Mattress size guide: dimensions for every standard size`,
  lede: `Standard US mattress dimensions, who each size suits, and how to choose for your room.`,
  get schema() { return [articleSchema(this), faqSchema(sizeQas)]; },
  body: `<section><div class="wrap prose">
<div class="answer"><p>Standard US mattress sizes are: <strong>twin</strong> 38 × 75 in, <strong>twin XL</strong> 38 × 80 in, <strong>full</strong> 54 × 75 in, <strong>queen</strong> 60 × 80 in, <strong>king</strong> 76 × 80 in and <strong>California king</strong> 72 × 84 in. Queen is the most popular size for couples and primary bedrooms.</p></div>
<h2>Mattress dimensions chart</h2>
<div class="table-wrap"><table>
<thead><tr><th>Size</th><th>Inches (W × L)</th><th>Centimeters</th><th>Best for</th></tr></thead>
<tbody>${SIZES.map((r) => `<tr>${r.map((x, i) => i ? `<td>${x}</td>` : `<th scope="row" style="background:#fff;color:var(--navy)">${x}</th>`).join("")}</tr>`).join("")}</tbody>
</table></div>
<p class="small muted">Dimensions are US industry standards. Individual mattresses can vary by about an inch.</p>

<h2>How to choose a mattress size</h2>
<ol>
<li><strong>Count the sleepers.</strong> One person is comfortable on a twin, twin XL or full. Two adults usually want a queen or king.</li>
<li><strong>Check your height.</strong> If you're over about 6 feet tall, pick a size that is 80 inches or longer: twin XL, queen, king or California king.</li>
<li><strong>Measure the room.</strong> Leave about two feet of clear floor on each side you need to walk along. A queen suits rooms of roughly 10 × 10 feet and up; a king is more comfortable at about 12 × 12 feet and up.</li>
<li><strong>Measure the way in.</strong> Check doorways, stairs and tight corners, especially for a king.</li>
<li><strong>Match your frame.</strong> If you're keeping your bed frame, buy the size it was built for.</li>
</ol>

<h2>Common questions about mattress sizes</h2>
<div class="faq">${faqHtml(sizeQas)}</div>
${guideFooter}
</div></section>`,
});

const setQas = [
  ["What is a mattress set?", "<p>A mattress set is a mattress sold together with a matching base, usually a foundation or box spring. Always ask the store exactly what its set includes.</p>"],
  ["Do I need a box spring with a new mattress?", "<p>Not always. If you have a platform bed, a slatted frame with closely spaced slats, or an adjustable base, the mattress can usually sit directly on it. A basic metal frame with no slats needs a foundation or box spring.</p>"],
  ["Can I put a new mattress on an old box spring?", "<p>You can if the old base is flat, firm and undamaged. A sagging or broken base will make a new mattress feel worse and wear out faster, and some mattress warranties require proper support.</p>"],
];
pages.push({
  path: "/guides/mattress-set-vs-mattress-only/",
  trail: [["Guides", "/guides/"], ["Mattress set vs. mattress only", "/guides/mattress-set-vs-mattress-only/"]],
  eyebrow: "Guide",
  title: `Mattress Set vs. Mattress Only: What's Included? | ${c.name}`,
  description: `What a mattress set includes, when you need a foundation or box spring, and when buying the mattress alone makes sense. A short guide from ${c.name}.`,
  h1: `Mattress set vs. mattress only: which should you buy?`,
  lede: `What a "set" means on a price tag, and how to tell whether you need one.`,
  get schema() { return [articleSchema(this), faqSchema(setQas)]; },
  body: `<section><div class="wrap prose">
<div class="answer"><p>A <strong>mattress set</strong> is a mattress sold with a matching base, usually a foundation or box spring. Buy a set if your bed frame has no slats or solid surface, or if your current base is worn. Buy the <strong>mattress only</strong> if you already have a platform bed, a sturdy slatted frame or an adjustable base.</p></div>
<h2>Set or mattress only: a quick comparison</h2>
<div class="table-wrap"><table>
<thead><tr><th>Your situation</th><th>What to buy</th></tr></thead>
<tbody>
<tr><td>Basic metal rail frame with no slats</td><td>Mattress set</td></tr>
<tr><td>Old box spring that sags, creaks or is damaged</td><td>Mattress set</td></tr>
<tr><td>Furnishing a room from scratch on a budget</td><td>Mattress set, plus a simple frame</td></tr>
<tr><td>Platform bed or solid-surface frame</td><td>Mattress only</td></tr>
<tr><td>Slatted frame with slats close together</td><td>Mattress only</td></tr>
<tr><td>Adjustable base</td><td>Mattress only (check that it is compatible)</td></tr>
</tbody></table></div>
<h2>Questions to ask before you buy a set</h2>
<ul>
<li>What exactly is included: mattress and foundation, or a frame as well?</li>
<li>What type of mattress is it: innerspring, foam or hybrid?</li>
<li>How tall will the bed be once the mattress is on the base?</li>
<li>Is it in stock, and can I take it today?</li>
</ul>
<h2>Common questions</h2>
<div class="faq">${faqHtml(setQas)}</div>
${guideFooter.replace("See these sizes in person", "Compare sets and mattresses in person")}
</div></section>`,
});

pages.push({
  path: "/404.html",
  noindex: true,
  title: `Page not found | ${c.name}`,
  description: `That page doesn't exist.`,
  h1: `We couldn't find that page`,
  lede: `Try the <a href="/" style="color:#fff">home page</a>, or call ${c.phoneDisplay}.`,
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
writeFileSync(join(OUT, "favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#14233a"/><text x="32" y="43" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="30" fill="#ffd91a">B</text></svg>`);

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
