/**
 * Browser test for the admin portal on a phone.
 *
 * Walks every admin screen at iPhone 14 Pro size and at the narrowest common
 * Android size, and fails on anything that makes it stop feeling like an app:
 * a screen wider than the phone, a strip that scrolls sideways, a table, a
 * button too small to tap, a text field that makes iOS zoom, or a back gesture
 * that leaves the portal instead of closing what is open.
 *
 * Supabase and the portal's own API are faked in the browser, so this needs no
 * account and sends nothing. Run against a production build:
 *
 *   export NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test
 *   npx next build && npx next start -p 3399 & npm run test:admin-mobile
 *
 * SHOTS=<folder> also saves a screenshot of every screen.
 */

import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { mockAdmin } from "./admin-mock.mjs";

const BASE = process.env.BASE_URL || "http://localhost:3399";
const SHOTS = process.env.SHOTS || "";
const executablePath = ["/opt/pw-browsers/chromium"].find((path) => existsSync(path));

const PHONES = [
  { name: "iphone-14-pro", width: 393, height: 852, homeIndicator: 34 },
  { name: "android-360", width: 360, height: 740, homeIndicator: 0 },
];

let failures = 0;
function check(name, condition, detail = "") {
  if (condition) return console.log(`  ok    ${name}`);
  failures += 1;
  console.error(`  FAIL  ${name}${detail ? `\n        ${detail}` : ""}`);
}

/** Everything about the current screen that would not pass in a native app. */
const audit = (phoneWidth) => {
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && getComputedStyle(el).visibility !== "hidden";
  };
  const describe = (el) => `<${el.tagName.toLowerCase()}> "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40)}" ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`;
  const clipped = (el) => {
    for (let node = el.parentElement; node; node = node.parentElement) {
      if (node.matches(".cg-screen, .cg-sheet-body, body, html")) return false;
      if (getComputedStyle(node).overflowX !== "visible" && node.getBoundingClientRect().right <= phoneWidth + 1) return true;
    }
    return false;
  };
  const all = [...document.querySelectorAll(".cg-admin *")].filter(visible);
  return {
    pageWidth: document.scrollingElement.scrollWidth - phoneWidth,
    wide: all.filter((el) => (el.getBoundingClientRect().right > phoneWidth + 1 || el.getBoundingClientRect().left < -1) && !clipped(el)).map(describe),
    sideways: all.filter((el) => ["auto", "scroll"].includes(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1).map(describe),
    tables: all.filter((el) => el.tagName === "TABLE" && !el.closest(".cg-email-editor")).map(describe),
    small: all.filter((el) => el.matches("button, select, a[href], input:not([type=checkbox]):not([type=range])") && !el.closest("p, span, .cg-email-editor") && el.getBoundingClientRect().height < 39.5).map(describe),
    zoom: all.filter((el) => el.matches("input:not([type=checkbox]):not([type=range]), select, textarea") && parseFloat(getComputedStyle(el).fontSize) < 16).map(describe),
    tiny: all.filter((el) => !el.closest("iframe, .cg-email-editor") && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 11).map(describe),
  };
};

const browser = await chromium.launch(executablePath ? { executablePath } : {});

async function walk(phone) {
  const context = await browser.newContext({
    viewport: { width: phone.width, height: phone.height }, deviceScaleFactor: SHOTS ? 2 : 1,
    isMobile: true, hasTouch: true, locale: "id-ID", timezoneId: "Asia/Jakarta",
  });
  const page = await context.newPage();
  // An installed app on an iPhone keeps clear of the home indicator.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: phone.homeIndicator } }).catch(() => {});
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  await mockAdmin(page);
  const label = (text) => `[${phone.name}] ${text}`;

  let shot = 0;
  const screen = async (name) => {
    await page.waitForTimeout(450); // slide-in and sheet animations
    const result = await page.evaluate(audit, phone.width);
    const bad = Object.entries(result).filter(([, value]) => (Array.isArray(value) ? value.length > 0 : value > 0));
    check(label(name), bad.length === 0, bad.map(([rule, value]) => `${rule}: ${Array.isArray(value) ? value.slice(0, 4).join(" | ") : value}`).join("\n        "));
    if (SHOTS) {
      mkdirSync(`${SHOTS}/${phone.name}`, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/${phone.name}/${String(++shot).padStart(2, "0")}-${name.replace(/\W+/g, "-")}.png` });
    }
  };
  const tab = (name) => page.locator("nav.cg-tabbar").getByRole("button", { name, exact: true }).click();
  const part = (name) => page.locator(".cg-segmented:visible").getByRole("button", { name }).last().click();
  const tap = (name) => page.getByRole("button", { name, exact: true }).locator("visible=true").last().click();
  const inPortal = () => page.url().includes("/admin");

  await page.goto(`${BASE}/admin`);
  await page.locator("nav.cg-tabbar").waitFor();
  await page.getByText("PT Samudra Lintas Nusantara").waitFor();

  await screen("prospek");
  check(label("website navbar and footer are hidden"), (await page.locator("#site-header:visible, footer:visible").count()) === 0);
  await page.getByRole("button", { name: /Samudra Lintas/ }).click();
  await screen("detail prospek");
  await page.locator(".cg-screen").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await screen("detail prospek bawah");

  const slots = page.locator("form button", { hasText: /Siang|Pagi/ });
  await slots.first().click();
  const inThreeDays = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
  check(label("PILIH fills the date and time the customer chose"), (await page.locator("#meeting-date").inputValue()) === inThreeDays && (await page.locator("#meeting-time").inputValue()) === "13:30");
  check(label("a past or unreadable preference cannot be chosen"), (await slots.nth(1).isDisabled()) && (await slots.nth(2).isDisabled()));
  check(label("the meeting link is not made up"), (await page.locator("#meeting-url").inputValue()) === "");
  const saved = [];
  page.on("request", (request) => request.method() === "POST" && request.url().includes("/rest/v1/meetings") && saved.push(request.postDataJSON()));
  await page.getByRole("button", { name: /Kirim Undangan/ }).click();
  await page.waitForTimeout(300);
  check(label("no invitation without a link"), saved.length === 0);
  await page.locator("#meeting-url").fill("https://meet.google.com/abc-defg-hij");
  await screen("undangan meeting");
  await page.getByRole("button", { name: /Kirim Undangan/ }).click();
  await page.waitForTimeout(600);
  check(label("the invitation carries that time and link"), saved.length === 1 && saved[0].scheduled_time === `${inThreeDays}T13:30:00+07:00` && saved[0].meeting_url === "https://meet.google.com/abc-defg-hij", JSON.stringify(saved));
  await page.goBack();
  await page.waitForTimeout(450);
  check(label("back closes the prospect, not the portal"), inPortal() && (await page.locator(".cg-screen").count()) === 0);
  await part(/Draf/);
  check(label("status filter narrows the list"), (await page.locator(".cg-rows > button").count()) === 2);

  await tab("Meeting");
  await screen("meeting");
  await tab("Log Email");
  await screen("log email");
  await page.locator(".cg-rows > button").first().click();
  await screen("isi email");
  await page.goBack();
  await page.waitForTimeout(300);
  await page.goBack();
  await page.waitForTimeout(300);
  check(label("back from a tab returns to Prospek"), (await page.locator("h1:visible").textContent())?.trim() === "Prospek");

  await tab("Blasting");
  await page.getByText("Newsletter Agustus").first().waitFor();
  await screen("kampanye");
  await tap("Batalkan");
  await screen("konfirmasi batalkan");
  await tap("Batal");
  await page.getByRole("button", { name: "Detail", exact: true }).first().click();
  await screen("detail kampanye");
  await page.goBack();
  await page.waitForTimeout(300);
  await tap("Kampanye");
  await page.locator(".cg-screen").waitFor();
  await tap("Simpan");
  check(label("composer errors are visible on top"), await page.getByText("Nama kampanye wajib diisi.").isVisible());
  await screen("kampanye baru");
  await page.getByPlaceholder(/Newsletter Agustus/).fill("Promo Januari");
  await page.getByPlaceholder(/memangkas siklus/).fill("Halo {{company}}");
  const editor = page.locator(".cg-email-editor");
  await editor.click();
  await page.keyboard.type("Kabar baru untuk tim operasional");
  await page.keyboard.press("Control+A");
  await tap("Tebal");
  check(label("editor: bold applies to the selection"), /<b>|font-weight/.test(await editor.innerHTML()));
  await tap("Alat lainnya");
  await screen("alat editor");
  await tap("Judul 2");
  await page.waitForTimeout(300);
  check(label("editor: a tool in the sheet applies to the selection"), /<h2/.test(await editor.innerHTML()), await editor.innerHTML());
  await tap("Sisipkan blok");
  await screen("blok editor");
  await page.goBack();
  await page.waitForTimeout(400);
  check(label("back closes the sheet and keeps the composer"), (await page.locator(".cg-sheet").count()) === 0 && (await page.locator(".cg-screen").count()) === 1);
  await tap("Sisipkan tautan");
  await screen("tautan editor");
  await tap("Batal");
  await page.waitForTimeout(300);
  await page.locator(".cg-screen").getByRole("button", { name: "Pratinjau" }).click();
  await screen("pratinjau email");
  await tap("Cek spam");
  await page.getByText("Cek Spam & Deliverability").waitFor();
  await screen("hasil cek spam");
  await page.locator(".cg-screen").evaluate((el) => el.scrollTo(0, 0));
  await page.getByLabel("Semua kontak aktif").check();
  await screen("audiens");
  await tap("Kirim");
  await screen("jadwalkan");
  await tap("Jadwalkan");
  await screen("jadwalkan nanti");
  await page.goBack();
  await page.waitForTimeout(300);
  await page.goBack();
  await page.waitForTimeout(400);

  await part("Kontak");
  await page.getByText("budi.santoso").first().waitFor();
  await screen("kontak");
  await tap("Filter");
  await screen("filter kontak");
  await page.goBack();
  await page.waitForTimeout(300);
  await tap("Aksi kontak lainnya");
  await screen("aksi kontak");
  await tap("Import kontak");
  await screen("import");
  await page.getByLabel("Tempel data CSV").fill("email,nama lengkap,perusahaan\nbudi@firma.co.id,Budi,PT Firma");
  await tap("Baca Data Tempelan");
  await screen("import pemetaan");
  await page.goBack();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /^Pilih budi\.santoso/ }).click();
  await screen("pilih kontak");
  await tap("Ke grup");
  await screen("pilih grup");
  await page.goBack();
  await page.waitForTimeout(300);
  await page.goBack();
  await page.waitForTimeout(300);
  check(label("back clears the selection"), (await page.getByRole("toolbar").count()) === 0 && inPortal());
  await page.getByRole("button", { name: /^Siti/ }).first().click();
  await screen("ubah kontak");
  await page.goBack();
  await page.waitForTimeout(300);
  await part(/Grup/);
  await screen("grup");
  await part("Daftar Blokir");
  await screen("daftar blokir");

  await part("Template");
  await page.getByText("Newsletter Bulanan").first().waitFor();
  await screen("template");
  await tap("Ubah");
  await screen("ubah template");
  await page.goBack();
  await page.waitForTimeout(300);
  await part("Tracker");
  await page.getByText("Aktivitas Terbaru").waitFor();
  await screen("tracker");
  await page.evaluate(() => window.scrollTo(0, 900));
  await screen("tracker bawah");

  await tab("Lainnya");
  await page.getByText("Perangkat kamu").waitFor();
  await screen("lainnya");
  await tap("Keluar");
  await screen("konfirmasi keluar");

  await page.goto(`${BASE}/admin?inquiry=inq-3`);
  await page.locator(".cg-screen").getByText("PT Kirana Logistik").waitFor();
  check(label("a tapped notification opens its prospect"), true);

  check(label("no script errors"), problems.length === 0, problems.slice(0, 5).join("\n        "));
  await context.close();
}

async function login(phone) {
  const context = await browser.newContext({ viewport: { width: phone.width, height: phone.height }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await mockAdmin(page, { signedIn: false });
  for (const path of ["/admin", "/#admin"]) {
    await page.goto("about:blank");
    await page.goto(`${BASE}${path}`);
    await page.locator("#admin-email").waitFor();
    const result = await page.evaluate(audit, phone.width);
    check(`[${phone.name}] login at ${path}`, result.pageWidth <= 0 && !result.wide.length && !result.zoom.length, JSON.stringify(result));
    check(`[${phone.name}] website navbar is hidden at ${path}`, (await page.locator("#site-header:visible").count()) === 0);
    if (SHOTS && path === "/admin") await page.screenshot({ path: `${SHOTS}/${phone.name}/00-login.png` });
  }
  await context.close();
}

if (SHOTS) PHONES.forEach((phone) => mkdirSync(`${SHOTS}/${phone.name}`, { recursive: true }));
const runs = await Promise.allSettled(PHONES.flatMap((phone) => [walk(phone), login(phone)]));
for (const run of runs) if (run.status === "rejected") check("run finished", false, String(run.reason));
await browser.close();

console.log(failures ? `\n${failures} check(s) failed` : "\nAll admin mobile checks passed");
process.exit(failures ? 1 : 0);
