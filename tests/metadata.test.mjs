import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("index.html", root), "utf8");
const readme = readFileSync(new URL("README.md", root), "utf8");

const CANONICAL = "https://erdalbirinci.github.io/SokeriBLE/";
const HUB = "https://erdalbirinci.github.io/SokeriLabs/";
const OG_IMAGE = "https://erdalbirinci.github.io/SokeriBLE/og.jpg";

/** Collect every attribute of every tag that starts with `name`. */
function tags(source, name) {
  const pattern = new RegExp(`<${name}\\b[^>]*>`, "gi");
  return source.match(pattern) ?? [];
}

function attrs(tag) {
  const map = {};
  for (const match of tag.matchAll(/([:\w-]+)\s*=\s*"([^"]*)"/g)) {
    map[match[1].toLowerCase()] = match[2];
  }
  return map;
}

const metaTags = tags(html, "meta").map(attrs);

function meta(key) {
  const lowered = key.toLowerCase();
  const found = metaTags.find(
    (tag) =>
      (tag.property && tag.property.toLowerCase() === lowered) ||
      (tag.name && tag.name.toLowerCase() === lowered),
  );
  return found ? found.content : undefined;
}

function link(rel) {
  const found = tags(html, "link")
    .map(attrs)
    .find((tag) => tag.rel && tag.rel.toLowerCase() === rel.toLowerCase());
  return found ? found.href : undefined;
}

test("canonical URL is present and absolute", () => {
  assert.equal(link("canonical"), CANONICAL);
});

test("og:url matches the canonical URL", () => {
  assert.equal(meta("og:url"), CANONICAL);
});

test("OG card metadata is complete", () => {
  assert.equal(meta("og:type"), "website");
  assert.equal(meta("og:site_name"), "Sokeri Labs");
  assert.equal(meta("og:image"), OG_IMAGE);
  assert.equal(meta("og:image:type"), "image/jpeg");
  assert.equal(meta("og:image:width"), "1200");
  assert.equal(meta("og:image:height"), "630");
  assert.ok(meta("og:image:alt")?.trim(), "og:image:alt must not be empty");
  assert.ok(meta("og:title")?.trim(), "og:title must not be empty");
  assert.ok(meta("og:description")?.trim(), "og:description must not be empty");
});

test("Twitter card points at the same share image", () => {
  assert.equal(meta("twitter:card"), "summary_large_image");
  assert.equal(meta("twitter:image"), OG_IMAGE);
  assert.ok(meta("twitter:image:alt")?.trim(), "twitter:image:alt must not be empty");
});

test("share image file exists and is a JPEG", () => {
  const file = new URL("public/og.jpg", root);
  assert.ok(statSync(fileURLToPath(file)).size > 0, "public/og.jpg is empty");

  const bytes = readFileSync(file);
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  assert.ok(isJpeg, "public/og.jpg is not a JPEG file");
});

test("header carries the hub family link", () => {
  const familyLink = tags(html, "a")
    .map(attrs)
    .find((tag) => (tag.class ?? "").split(/\s+/).includes("family-link"));

  assert.ok(familyLink, "index.html has no link.family-link");
  assert.equal(familyLink.href, HUB);
  assert.ok(familyLink["aria-label"]?.trim(), "family link needs an aria-label");
});

test("footer links back to the hub", () => {
  const anchors = tags(html, "a").map(attrs);
  const hubLinks = anchors.filter((tag) => tag.href === HUB);
  assert.ok(hubLinks.length >= 2, "expected the hub link in the header and the footer");
});

test("README points at the hub", () => {
  assert.ok(readme.includes(HUB), "README.md does not link to the hub");
});
